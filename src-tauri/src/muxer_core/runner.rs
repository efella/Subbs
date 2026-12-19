use crate::muxer_core::builder::build_ffmpeg_args;
use crate::muxer_core::chapters::to_ffmetadata;
use crate::muxer_core::compat::{evaluate_job_compatibility, is_bitmap_subtitle};
use crate::muxer_core::configure_no_window_tokio;
use crate::muxer_core::encoding::normalize_subtitle_to_utf8;
use crate::muxer_core::models::{
    BinaryPaths, CompatSeverity, MuxJobSpec, MuxProgress, SubtitleMode, TrackType,
};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use thiserror::Error;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum RunnerError {
    #[error("Blocking compatibility errors prevent muxing: {0}")]
    Incompatible(String),
    #[error("Subtitle normalization failed: {0}")]
    Encoding(#[from] crate::muxer_core::encoding::EncodingError),
    #[error("Build error: {0}")]
    Build(#[from] crate::muxer_core::builder::BuildError),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("ffmpeg exited with code {code:?}: {stderr_tail}")]
    FfmpegFailed {
        code: Option<i32>,
        stderr_tail: String,
    },
    #[error("Mux job was cancelled")]
    Cancelled,
}

/// RAII cleanup guard for temp directories and partial output files.
struct TempCleanup {
    dirs: Vec<PathBuf>,
    files: Vec<PathBuf>,
    disarmed_files: bool,
}

impl TempCleanup {
    fn new() -> Self {
        Self {
            dirs: Vec::new(),
            files: Vec::new(),
            disarmed_files: false,
        }
    }

    fn track_dir(&mut self, dir: PathBuf) {
        self.dirs.push(dir);
    }

    fn track_file(&mut self, file: PathBuf) {
        self.files.push(file);
    }

    fn disarm_files(&mut self) {
        self.disarmed_files = true;
    }
}

impl Drop for TempCleanup {
    fn drop(&mut self) {
        if !self.disarmed_files {
            for f in &self.files {
                let _ = fs::remove_file(f);
            }
        }
        for d in &self.dirs {
            let _ = fs::remove_dir_all(d);
        }
    }
}

fn build_temp_output_path(final_path: &Path) -> PathBuf {
    let parent = final_path.parent().unwrap_or_else(|| Path::new("."));
    let stem = final_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");
    let ext = final_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("mkv");
    let short_id = &Uuid::new_v4().simple().to_string()[..8];
    parent.join(format!("{stem}.subbs_tmp_{short_id}.{ext}"))
}

/// Windows-safe atomic backup-and-swap with rollback if renaming fails.
fn atomic_replace(temp_path: &Path, target_path: &Path) -> Result<(), std::io::Error> {
    if !target_path.exists() {
        return fs::rename(temp_path, target_path);
    }

    let parent = target_path.parent().unwrap_or_else(|| Path::new("."));
    let name = target_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("target");
    let short_id = &Uuid::new_v4().simple().to_string()[..8];
    let backup_path = parent.join(format!("{name}.subbs_bak_{short_id}"));

    fs::rename(target_path, &backup_path)?;
    match fs::rename(temp_path, target_path) {
        Ok(()) => {
            let _ = fs::remove_file(&backup_path);
            Ok(())
        }
        Err(err) => {
            // Roll back original file if swap failed.
            let _ = fs::rename(&backup_path, target_path);
            Err(err)
        }
    }
}

fn parse_speed_factor(speed: &str) -> Option<f64> {
    let cleaned = speed.trim().trim_end_matches('x').trim();
    let v: f64 = cleaned.parse().ok()?;
    if v > 0.0 && v.is_finite() {
        Some(v)
    } else {
        None
    }
}

fn is_external_subtitle_file(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_ascii_lowercase())
            .as_deref(),
        Some("srt") | Some("ass") | Some("ssa") | Some("vtt")
    )
}

/// Execute a mux job end-to-end with real `ffmpeg`, live `-progress pipe:1` parsing,
/// clean cancellation, temp subtitle normalization, and safe atomic replacement.
pub async fn run_mux_job<FProgress, FLog>(
    binaries: &BinaryPaths,
    job: &MuxJobSpec,
    cancel_flag: Arc<AtomicBool>,
    mut on_progress: FProgress,
    mut on_log: FLog,
) -> Result<PathBuf, RunnerError>
where
    FProgress: FnMut(MuxProgress) + Send,
    FLog: FnMut(String) + Send,
{
    // 1. Validate compatibility first
    let (_, issues) = evaluate_job_compatibility(job);
    let blocking: Vec<String> = issues
        .iter()
        .filter(|i| i.severity == CompatSeverity::Error)
        .map(|i| i.message.clone())
        .collect();
    if !blocking.is_empty() {
        return Err(RunnerError::Incompatible(blocking.join(" | ")));
    }

    if cancel_flag.load(Ordering::SeqCst) {
        return Err(RunnerError::Cancelled);
    }

    // 2. Prepare temp workspace
    let mut cleanup = TempCleanup::new();
    let work_dir = std::env::temp_dir().join(format!("subbs_job_{}", Uuid::new_v4().simple()));
    fs::create_dir_all(&work_dir)?;
    cleanup.track_dir(work_dir.clone());

    // 3. Prepare subtitle inputs:
    //    - Burn-in text subs: normalize/copy/extract to clean ASCII paths (`burn_<n>.<ext>`) so Windows libass never chokes on paths.
    //    - Soft external text subs: normalize non-UTF-8 files when auto_utf8_subtitles is enabled.
    let mut resolved_sub_paths: HashMap<String, PathBuf> = HashMap::new();
    let mut burn_idx: usize = 0;
    for track in &job.tracks {
        if !track.enabled || track.track_type != TrackType::Subtitle {
            continue;
        }
        let src_path = Path::new(&track.source_path);
        let is_text_burn_in =
            track.subtitle_mode == Some(SubtitleMode::BurnIn) && !is_bitmap_subtitle(track);

        if is_text_burn_in {
            if is_external_subtitle_file(src_path) && src_path.is_file() {
                let ext = src_path
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|s| s.to_ascii_lowercase())
                    .unwrap_or_else(|| "srt".to_string());
                let clean_burn_path = work_dir.join(format!("burn_{burn_idx}.{ext}"));
                burn_idx += 1;

                if job.auto_utf8_subtitles {
                    let norm = normalize_subtitle_to_utf8(
                        src_path,
                        track.language.as_deref(),
                        &work_dir,
                    )?;
                    if norm.was_converted {
                        on_log(format!(
                            "Normalized burn-in subtitle '{}' ({} → UTF-8)",
                            src_path.file_name().and_then(|n| n.to_str()).unwrap_or(""),
                            norm.detected_encoding
                        ));
                    }
                    fs::copy(&norm.path, &clean_burn_path)?;
                } else {
                    fs::copy(src_path, &clean_burn_path)?;
                }
                resolved_sub_paths.insert(track.id.clone(), clean_burn_path);
            } else {
                // Embedded text subtitle stream inside a container — extract to ASS for libass burn-in.
                let extracted_path = work_dir.join(format!("burn_{burn_idx}.ass"));
                burn_idx += 1;
                let mut ext_cmd = Command::new(&binaries.ffmpeg);
                ext_cmd
                    .args(["-hide_banner", "-y", "-nostdin", "-i"])
                    .arg(src_path)
                    .args(["-map", &format!("0:{}", track.source_stream_index)])
                    .arg(&extracted_path);
                configure_no_window_tokio(&mut ext_cmd);
                let out = ext_cmd.output().await?;
                if !out.status.success() {
                    let tail = String::from_utf8_lossy(&out.stderr)
                        .lines()
                        .rev()
                        .take(5)
                        .collect::<Vec<_>>()
                        .into_iter()
                        .rev()
                        .collect::<Vec<_>>()
                        .join("\n");
                    return Err(RunnerError::FfmpegFailed {
                        code: out.status.code(),
                        stderr_tail: format!("Failed to extract subtitle for burn-in:\n{tail}"),
                    });
                }
                on_log(format!(
                    "Extracted embedded subtitle stream 0:{} for burn-in",
                    track.source_stream_index
                ));
                resolved_sub_paths.insert(track.id.clone(), extracted_path);
            }
            continue;
        }

        if job.auto_utf8_subtitles && is_external_subtitle_file(src_path) && src_path.is_file() {
            let norm = normalize_subtitle_to_utf8(src_path, track.language.as_deref(), &work_dir)?;
            if norm.was_converted {
                on_log(format!(
                    "Normalized subtitle '{}' ({} → UTF-8)",
                    src_path.file_name().and_then(|n| n.to_str()).unwrap_or(""),
                    norm.detected_encoding
                ));
            }
            resolved_sub_paths.insert(track.id.clone(), norm.path);
        }
    }

    // 4. Write edited chapters ffmetadata if provided
    let ffmetadata_path = if let Some(chapters) = job.chapters.as_ref().filter(|c| !c.is_empty()) {
        let meta_content = to_ffmetadata(chapters, job.total_duration_ms);
        let meta_file = work_dir.join("chapters.ffmetadata");
        fs::write(&meta_file, meta_content.as_bytes())?;
        Some(meta_file)
    } else {
        None
    };

    // 5. Build temp output path inside destination directory
    let final_output = if job.replace_original {
        PathBuf::from(&job.primary_input)
    } else {
        PathBuf::from(&job.output_path)
    };
    if let Some(parent) = final_output.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent)?;
        }
    }
    let temp_output = build_temp_output_path(&final_output);
    cleanup.track_file(temp_output.clone());

    // 6. Build exact ffmpeg args and inject -progress pipe:1 -nostats
    let mut args = build_ffmpeg_args(
        job,
        &resolved_sub_paths,
        ffmetadata_path.as_deref(),
        &temp_output,
    )?;
    let insert_at = args.len().saturating_sub(1);
    args.insert(insert_at, "-nostats".to_string());
    args.insert(insert_at, "pipe:1".to_string());
    args.insert(insert_at, "-progress".to_string());

    on_log(format!("Running ffmpeg with {} arguments", args.len()));

    let mut cmd = Command::new(&binaries.ffmpeg);
    cmd.args(&args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .stdin(Stdio::null());
    configure_no_window_tokio(&mut cmd);

    let mut child = cmd.spawn()?;
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let mut stderr_lines: Vec<String> = Vec::new();
    let stderr_handle = tokio::spawn(async move {
        let mut collected = Vec::new();
        if let Some(err) = stderr {
            let mut reader = BufReader::new(err).lines();
            while let Ok(Some(line)) = reader.next_line().await {
                collected.push(line);
            }
        }
        collected
    });

    let total_ms = job.total_duration_ms;
    let mut out_time_ms: u64 = 0;
    let mut current_speed: Option<String> = None;

    let mut stdout_reader = stdout.map(|s| BufReader::new(s).lines());
    let mut cancel_poll = tokio::time::interval(Duration::from_millis(120));

    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            let _ = child.kill().await;
            let _ = child.wait().await;
            return Err(RunnerError::Cancelled);
        }

        tokio::select! {
            _ = cancel_poll.tick() => {
                if cancel_flag.load(Ordering::SeqCst) {
                    let _ = child.kill().await;
                    let _ = child.wait().await;
                    return Err(RunnerError::Cancelled);
                }
            }
            next = async {
                match stdout_reader.as_mut() {
                    Some(r) => r.next_line().await,
                    None => Ok(None),
                }
            } => {
                match next {
                    Ok(Some(line)) => {
                        if let Some(val) = line.strip_prefix("out_time_us=") {
                            if let Ok(us) = val.trim().parse::<i64>() {
                                if us >= 0 {
                                    out_time_ms = (us / 1_000) as u64;
                                }
                            }
                        } else if let Some(val) = line.strip_prefix("out_time_ms=") {
                            // ffmpeg emits microseconds under out_time_ms on most builds.
                            if let Ok(us) = val.trim().parse::<i64>() {
                                if us >= 0 {
                                    out_time_ms = (us / 1_000) as u64;
                                }
                            }
                        } else if let Some(val) = line.strip_prefix("speed=") {
                            let s = val.trim();
                            if !s.is_empty() && s != "N/A" {
                                current_speed = Some(s.to_string());
                            }
                        } else if line.starts_with("progress=") {
                            let is_end = line.trim() == "progress=end";
                            let percent = if is_end {
                                100.0
                            } else if total_ms > 0 {
                                ((out_time_ms as f64 / total_ms as f64) * 100.0).clamp(0.0, 99.9)
                            } else {
                                0.0
                            };
                            let eta_secs = if is_end || total_ms == 0 || out_time_ms >= total_ms {
                                Some(0)
                            } else {
                                current_speed
                                    .as_deref()
                                    .and_then(parse_speed_factor)
                                    .map(|sf| {
                                        let rem_secs = (total_ms - out_time_ms) as f64 / 1000.0;
                                        (rem_secs / sf).ceil() as u64
                                    })
                            };
                            on_progress(MuxProgress {
                                job_id: job.id.clone(),
                                percent,
                                speed: current_speed.clone(),
                                eta_secs,
                                out_time_ms,
                                total_duration_ms: total_ms,
                            });
                        }
                    }
                    Ok(None) => break,
                    Err(_) => break,
                }
            }
        }
    }

    let status = child.wait().await?;
    if let Ok(lines) = stderr_handle.await {
        for l in &lines {
            on_log(l.clone());
        }
        stderr_lines = lines;
    }

    if cancel_flag.load(Ordering::SeqCst) {
        return Err(RunnerError::Cancelled);
    }

    if !status.success() {
        let mut tail = stderr_lines
            .iter()
            .rev()
            .take(8)
            .cloned()
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join("\n");
        if tail.contains("No such filter: 'subtitles'") {
            tail = format!(
                "Your ffmpeg build does not include the 'subtitles' (libass) filter required for Burn-In. On macOS, run: brew install ffmpeg-full — or switch the subtitle to CC Menu / Soft.\n{tail}"
            );
        }
        return Err(RunnerError::FfmpegFailed {
            code: status.code(),
            stderr_tail: tail,
        });
    }

    // 7. Atomic swap into final output path
    atomic_replace(&temp_output, &final_output)?;
    cleanup.disarm_files();
    on_log(format!("Saved output to '{}'", final_output.display()));

    Ok(final_output)
}
