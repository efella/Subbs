use crate::muxer_core::binary::{discover_binaries, resolve_paths};
use crate::muxer_core::builder::preview_mux_plan as core_preview_mux_plan;
use crate::muxer_core::chapters::{
    export_chapters_to_file, import_chapters_from_file,
};
use crate::muxer_core::companion::{
    find_companion_subtitles, scan_season_folder as core_scan_season_folder,
};
#[cfg(windows)]
use crate::muxer_core::configure_no_window_std;
use crate::muxer_core::models::{
    AudioAction, BinaryStatus, BurnInStyle, Chapter, CompanionSubtitle, ContainerFormat, JobStatus,
    MediaInfo, MuxJobSpec, MuxPlanPreview, SeasonMatchRow, SubtitleMode, TrackSpec, TrackType,
};
use crate::muxer_core::probe::probe_media as core_probe_media;
use crate::muxer_core::queue::{QueueEvent, QueueJobState, QueueManager};
use crate::muxer_core::runner::{run_mux_job, RunnerError};
use crate::preferences::{load_preferences, save_preferences as persist_preferences, Preferences};
use crate::tmdb::{download_tmdb_poster, search_itunes, search_tmdb, TmdbResult};
use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use tokio::sync::Mutex;
use uuid::Uuid;

pub struct AppState {
    pub initial_file: Mutex<Option<String>>,
    pub active_jobs: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
    pub queue: QueueManager,
}

impl AppState {
    pub fn new(initial_file: Option<String>) -> Self {
        Self {
            initial_file: Mutex::new(initial_file),
            active_jobs: Arc::new(Mutex::new(HashMap::new())),
            queue: QueueManager::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MuxStatusPayload {
    pub job_id: String,
    pub status: JobStatus,
    pub output_path: Option<String>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MuxLogPayload {
    pub job_id: String,
    pub line: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonEpisodeEnqueue {
    pub video_path: String,
    pub subtitles: Vec<CompanionSubtitle>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonBuildRequest {
    pub episodes: Vec<SeasonEpisodeEnqueue>,
    pub output_container: String,
    pub output_dir: Option<String>,
    pub replace_original: bool,
    pub faststart: bool,
    pub set_first_sub_default: bool,
    pub auto_utf8_subtitles: bool,
    #[serde(default)]
    pub subtitle_mode: Option<SubtitleMode>,
    #[serde(default)]
    pub burn_in_style: Option<BurnInStyle>,
}

fn sidecar_dir() -> Option<PathBuf> {
    std::env::current_exe().ok()?.parent().map(|p| p.to_path_buf())
}

fn resolve_current_binaries(prefs: &Preferences) -> BinaryStatus {
    let ff_ov = prefs
        .ffmpeg_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(Path::new);
    let fp_ov = prefs
        .ffprobe_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(Path::new);
    let sidecar = sidecar_dir();
    discover_binaries(ff_ov, fp_ov, sidecar.as_deref())
}

fn infer_sub_codec_from_ext(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "ass" => "ass",
        "ssa" => "ssa",
        "vtt" => "webvtt",
        "sup" => "hdmv_pgs_subtitle",
        _ => "subrip",
    }
}

fn resolve_season_container(video_info: &MediaInfo, requested: &str) -> ContainerFormat {
    match requested.to_ascii_lowercase().as_str() {
        "mkv" => ContainerFormat::Mkv,
        "mp4" => ContainerFormat::Mp4,
        "m4v" => ContainerFormat::M4v,
        _ => match video_info.container {
            Some(ContainerFormat::Mp4) => ContainerFormat::Mp4,
            Some(ContainerFormat::M4v) => ContainerFormat::M4v,
            _ => ContainerFormat::Mkv,
        },
    }
}

fn build_output_path_for(
    video_path: &Path,
    container: ContainerFormat,
    output_dir: Option<&str>,
    replace_original: bool,
    same_container: bool,
) -> String {
    if replace_original && same_container {
        return video_path.to_string_lossy().to_string();
    }
    let dir = output_dir
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
        .or_else(|| video_path.parent().map(|p| p.to_path_buf()))
        .unwrap_or_else(|| PathBuf::from("."));
    let stem = video_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");
    dir.join(format!("{stem}.subbs.{}", container.extension()))
        .to_string_lossy()
        .to_string()
}

#[tauri::command]
pub async fn get_initial_file(state: State<'_, AppState>) -> Result<Option<String>, String> {
    let mut guard = state.initial_file.lock().await;
    Ok(guard.take())
}

#[tauri::command]
pub fn detect_binaries() -> BinaryStatus {
    let prefs = load_preferences();
    resolve_current_binaries(&prefs)
}

#[tauri::command]
pub fn is_directory(path: String) -> bool {
    Path::new(&path).is_dir()
}

#[tauri::command]
pub fn read_image_data_url(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    let meta = fs::metadata(p).map_err(|e| format!("Failed to read image metadata: {e}"))?;
    if meta.len() > 20 * 1024 * 1024 {
        return Err("Image file exceeds 20 MB limit.".to_string());
    }
    let bytes = fs::read(p).map_err(|e| format!("Failed to read image: {e}"))?;
    let mime = match p
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("png") => "image/png",
        _ => "image/jpeg",
    };
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:{mime};base64,{b64}"))
}

#[tauri::command]
pub async fn probe_media(path: String) -> Result<MediaInfo, String> {
    let prefs = load_preferences();
    let status = resolve_current_binaries(&prefs);
    let bins = resolve_paths(&status).ok_or_else(|| status.message.clone())?;
    let input = PathBuf::from(path);
    tokio::task::spawn_blocking(move || core_probe_media(&bins.ffprobe, &input))
        .await
        .map_err(|e| format!("Probe task panicked: {e}"))?
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn scan_companion_subtitles(video_path: String) -> Vec<CompanionSubtitle> {
    find_companion_subtitles(Path::new(&video_path))
}

#[tauri::command]
pub fn scan_season_folder(folder_path: String) -> Vec<SeasonMatchRow> {
    core_scan_season_folder(Path::new(&folder_path))
}

#[tauri::command]
pub fn preview_mux_plan(job: MuxJobSpec) -> MuxPlanPreview {
    core_preview_mux_plan(&job)
}

#[tauri::command]
pub async fn start_mux_job(
    app: AppHandle,
    state: State<'_, AppState>,
    job: MuxJobSpec,
) -> Result<String, String> {
    let prefs = load_preferences();
    let status = resolve_current_binaries(&prefs);
    let bins = resolve_paths(&status).ok_or_else(|| status.message.clone())?;

    let job_id = job.id.clone();
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut active = state.active_jobs.lock().await;
        active.insert(job_id.clone(), cancel_flag.clone());
    }

    let _ = app.emit(
        "mux://status",
        MuxStatusPayload {
            job_id: job_id.clone(),
            status: JobStatus::Running,
            output_path: None,
            error: None,
        },
    );

    let active_jobs_ref = state.active_jobs.clone();
    let app_handle = app.clone();
    let task_job_id = job_id.clone();

    tokio::spawn(async move {
        let progress_app = app_handle.clone();
        let log_app = app_handle.clone();
        let log_job_id = task_job_id.clone();

        let result = run_mux_job(
            &bins,
            &job,
            cancel_flag,
            move |progress| {
                let _ = progress_app.emit("mux://progress", progress);
            },
            move |line| {
                let _ = log_app.emit(
                    "mux://log",
                    MuxLogPayload {
                        job_id: log_job_id.clone(),
                        line,
                    },
                );
            },
        )
        .await;

        {
            let mut active = active_jobs_ref.lock().await;
            active.remove(&task_job_id);
        }

        let payload = match result {
            Ok(path) => MuxStatusPayload {
                job_id: task_job_id,
                status: JobStatus::Done,
                output_path: Some(path.to_string_lossy().to_string()),
                error: None,
            },
            Err(RunnerError::Cancelled) => MuxStatusPayload {
                job_id: task_job_id,
                status: JobStatus::Cancelled,
                output_path: None,
                error: None,
            },
            Err(err) => MuxStatusPayload {
                job_id: task_job_id,
                status: JobStatus::Failed,
                output_path: None,
                error: Some(err.to_string()),
            },
        };

        let _ = app_handle.emit("mux://status", payload);
    });

    Ok(job_id)
}

#[tauri::command]
pub async fn cancel_mux_job(state: State<'_, AppState>, job_id: String) -> Result<(), String> {
    let active = state.active_jobs.lock().await;
    if let Some(flag) = active.get(&job_id) {
        flag.store(true, Ordering::SeqCst);
    }
    Ok(())
}

#[tauri::command]
pub async fn enqueue_jobs(
    state: State<'_, AppState>,
    jobs: Vec<MuxJobSpec>,
) -> Result<Vec<QueueJobState>, String> {
    Ok(state.queue.enqueue(jobs).await)
}

#[tauri::command]
pub async fn build_and_enqueue_season(
    state: State<'_, AppState>,
    req: SeasonBuildRequest,
) -> Result<Vec<QueueJobState>, String> {
    let prefs = load_preferences();
    let status = resolve_current_binaries(&prefs);
    let bins = resolve_paths(&status).ok_or_else(|| status.message.clone())?;

    let mut jobs = Vec::with_capacity(req.episodes.len());

    for ep in req.episodes {
        let ffprobe_path = bins.ffprobe.clone();
        let vid_path = PathBuf::from(&ep.video_path);
        let probed = tokio::task::spawn_blocking(move || core_probe_media(&ffprobe_path, &vid_path))
            .await
            .map_err(|e| format!("Probe task panicked: {e}"))?
            .map_err(|e| format!("Failed to probe '{}': {e}", ep.video_path))?;

        let out_container = resolve_season_container(&probed, &req.output_container);
        let same_container = probed.container == Some(out_container);
        let output_path = build_output_path_for(
            Path::new(&ep.video_path),
            out_container,
            req.output_dir.as_deref(),
            req.replace_original,
            same_container,
        );

        let mut tracks: Vec<TrackSpec> = probed
            .streams
            .iter()
            .filter(|s| {
                !s.is_attached_pic
                    && matches!(
                        s.track_type,
                        TrackType::Video | TrackType::Audio | TrackType::Subtitle
                    )
            })
            .map(|s| TrackSpec {
                id: format!("orig-{}-{}", s.index, &Uuid::new_v4().simple().to_string()[..6]),
                enabled: true,
                is_original: true,
                source_path: ep.video_path.clone(),
                source_stream_index: s.index,
                track_type: s.track_type,
                codec_name: s.codec_name.clone(),
                title: s.title.clone(),
                language: s.language.clone().or_else(|| Some("und".to_string())),
                is_default: s.is_default,
                is_forced: s.is_forced,
                is_hearing_impaired: s.is_hearing_impaired,
                delay_ms: 0,
                audio_action: if s.track_type == TrackType::Audio {
                    Some(AudioAction::Copy)
                } else {
                    None
                },
                subtitle_mode: if s.track_type == TrackType::Subtitle {
                    Some(SubtitleMode::Soft)
                } else {
                    None
                },
                burn_in_style: None,
                width: s.width,
                height: s.height,
                channels: s.channels,
                channel_layout: s.channel_layout.clone(),
                bit_rate: s.bit_rate,
                sample_rate: s.sample_rate,
                fps: s.fps.clone(),
            })
            .collect();

        for (idx, sub) in ep.subtitles.iter().enumerate() {
            tracks.push(TrackSpec {
                id: format!("sub-{idx}-{}", &Uuid::new_v4().simple().to_string()[..6]),
                enabled: true,
                is_original: false,
                source_path: sub.path.clone(),
                source_stream_index: 0,
                track_type: TrackType::Subtitle,
                codec_name: infer_sub_codec_from_ext(&sub.extension).to_string(),
                title: Some(sub.label.clone()),
                language: sub
                    .language
                    .clone()
                    .or_else(|| Some(prefs.default_subtitle_language.clone())),
                is_default: req.set_first_sub_default && idx == 0,
                is_forced: sub.is_forced,
                is_hearing_impaired: sub.is_hearing_impaired,
                delay_ms: 0,
                audio_action: None,
                subtitle_mode: Some(req.subtitle_mode.unwrap_or(SubtitleMode::Soft)),
                burn_in_style: req.burn_in_style.clone(),
                width: None,
                height: None,
                channels: None,
                channel_layout: None,
                bit_rate: None,
                sample_rate: None,
                fps: None,
            });
        }

        jobs.push(MuxJobSpec {
            id: format!("season-{}", &Uuid::new_v4().simple().to_string()[..10]),
            primary_input: ep.video_path,
            output_path,
            output_container: out_container,
            replace_original: req.replace_original && same_container,
            faststart: req.faststart,
            auto_utf8_subtitles: req.auto_utf8_subtitles,
            total_duration_ms: probed.duration_ms,
            tracks,
            chapters: None,
            metadata: None,
            artwork_path: None,
        });
    }

    Ok(state.queue.enqueue(jobs).await)
}

#[tauri::command]
pub async fn queue_control(
    app: AppHandle,
    state: State<'_, AppState>,
    action: String,
    job_id: Option<String>,
) -> Result<Vec<QueueJobState>, String> {
    match action.as_str() {
        "start" => {
            let prefs = load_preferences();
            let status = resolve_current_binaries(&prefs);
            let bins = resolve_paths(&status).ok_or_else(|| status.message.clone())?;
            let app_handle = app.clone();
            state
                .queue
                .start(bins, move |ev| match ev {
                    QueueEvent::Status {
                        job_id,
                        status,
                        output_path,
                        error,
                    } => {
                        let _ = app_handle.emit(
                            "queue://status",
                            MuxStatusPayload {
                                job_id,
                                status,
                                output_path,
                                error,
                            },
                        );
                    }
                    QueueEvent::Progress(progress) => {
                        let _ = app_handle.emit("queue://progress", progress);
                    }
                    QueueEvent::Log { job_id, line } => {
                        let _ = app_handle.emit("queue://log", MuxLogPayload { job_id, line });
                    }
                })
                .await;
            Ok(state.queue.snapshot().await)
        }
        "pause" => Ok(state.queue.pause().await),
        "cancel_current" => Ok(state.queue.cancel_current().await),
        "remove" => {
            let id = job_id.ok_or_else(|| "Missing jobId for remove".to_string())?;
            Ok(state.queue.remove(&id).await)
        }
        "clear_done" => Ok(state.queue.clear_done().await),
        other => Err(format!("Unknown queue action: {other}")),
    }
}

#[tauri::command]
pub async fn get_queue_state(state: State<'_, AppState>) -> Result<Vec<QueueJobState>, String> {
    Ok(state.queue.snapshot().await)
}

#[tauri::command]
pub fn import_chapters_file(path: String) -> Result<Vec<Chapter>, String> {
    import_chapters_from_file(Path::new(&path)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn export_chapters_file(
    path: String,
    format: String,
    chapters: Vec<Chapter>,
) -> Result<(), String> {
    export_chapters_to_file(Path::new(&path), &format, &chapters).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn tmdb_search(query: String, media_type: String) -> Result<Vec<TmdbResult>, String> {
    let prefs = load_preferences();
    let key = prefs.tmdb_api_key.unwrap_or_default();
    search_tmdb(&key, &query, &media_type).await
}

#[tauri::command]
pub async fn itunes_search(query: String, media_type: String) -> Result<Vec<TmdbResult>, String> {
    search_itunes(&query, &media_type).await
}

#[tauri::command]
pub async fn tmdb_download_poster(poster_url: String) -> Result<String, String> {
    download_tmdb_poster(&poster_url).await
}

#[tauri::command]
pub fn get_preferences() -> Preferences {
    load_preferences()
}

#[tauri::command]
pub fn save_preferences(prefs: Preferences) -> Result<Preferences, String> {
    persist_preferences(&prefs)?;
    Ok(prefs)
}

#[tauri::command]
pub fn open_in_explorer(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    #[cfg(windows)]
    {
        let mut cmd = Command::new("explorer.exe");
        if target.is_file() {
            cmd.arg(format!("/select,{}", target.to_string_lossy()));
        } else if target.is_dir() {
            cmd.arg(target);
        } else if let Some(parent) = target.parent() {
            cmd.arg(parent);
        } else {
            return Err(format!("Path does not exist: {path}"));
        }
        configure_no_window_std(&mut cmd);
        cmd.spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        Ok(())
    }
    #[cfg(target_os = "macos")]
    {
        let mut cmd = Command::new("open");
        if target.is_file() {
            cmd.args(["-R", &path]);
        } else if let Some(parent) = target.parent() {
            cmd.arg(parent);
        } else {
            cmd.arg(&path);
        }
        cmd.spawn()
            .map_err(|e| format!("Failed to open Finder: {e}"))?;
        Ok(())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let dir = if target.is_dir() {
            target
        } else {
            target.parent().unwrap_or(target)
        };
        Command::new("xdg-open")
            .arg(dir)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
        Ok(())
    }
}
