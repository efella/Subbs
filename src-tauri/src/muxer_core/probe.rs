use crate::muxer_core::configure_no_window_std;
use crate::muxer_core::models::{
    Chapter, ContainerFormat, MediaInfo, MediaMetadata, MediaStreamInfo, TrackType,
};
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::Path;
use std::process::Command;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ProbeError {
    #[error("Failed to execute ffprobe at '{path}': {source}")]
    Spawn {
        path: String,
        source: std::io::Error,
    },
    #[error("ffprobe failed (exit {code:?}) for '{input}': {stderr}")]
    NonZeroExit {
        input: String,
        code: Option<i32>,
        stderr: String,
    },
    #[error("Failed to parse ffprobe JSON output: {0}")]
    ParseJson(#[from] serde_json::Error),
}

#[derive(Debug, Deserialize, Default)]
struct FfprobeRoot {
    format: Option<FfprobeFormat>,
    #[serde(default)]
    streams: Vec<FfprobeStream>,
    #[serde(default)]
    chapters: Vec<FfprobeChapter>,
}

#[derive(Debug, Deserialize, Default)]
struct FfprobeFormat {
    format_name: Option<String>,
    duration: Option<String>,
    size: Option<String>,
    bit_rate: Option<String>,
    #[serde(default)]
    tags: BTreeMap<String, String>,
}

#[derive(Debug, Deserialize, Default)]
struct FfprobeDisposition {
    #[serde(default)]
    default: i64,
    #[serde(default)]
    forced: i64,
    #[serde(default)]
    hearing_impaired: i64,
    #[serde(default)]
    attached_pic: i64,
}

#[derive(Debug, Deserialize, Default)]
struct FfprobeStream {
    index: usize,
    codec_name: Option<String>,
    codec_long_name: Option<String>,
    profile: Option<String>,
    codec_type: Option<String>,
    width: Option<u32>,
    height: Option<u32>,
    r_frame_rate: Option<String>,
    avg_frame_rate: Option<String>,
    channels: Option<u32>,
    channel_layout: Option<String>,
    sample_rate: Option<String>,
    bit_rate: Option<String>,
    pix_fmt: Option<String>,
    duration: Option<String>,
    #[serde(default)]
    disposition: FfprobeDisposition,
    #[serde(default)]
    tags: BTreeMap<String, String>,
}

#[derive(Debug, Deserialize, Default)]
struct FfprobeChapter {
    id: Option<serde_json::Value>,
    time_base: Option<String>,
    start: Option<i64>,
    end: Option<i64>,
    start_time: Option<String>,
    end_time: Option<String>,
    #[serde(default)]
    tags: BTreeMap<String, String>,
}

fn tag_ci(tags: &BTreeMap<String, String>, keys: &[&str]) -> Option<String> {
    for key in keys {
        for (k, v) in tags {
            if k.eq_ignore_ascii_case(key) && !v.trim().is_empty() {
                return Some(v.trim().to_string());
            }
        }
    }
    None
}

fn parse_secs_to_ms(s: &str) -> Option<u64> {
    let val: f64 = s.trim().parse().ok()?;
    if val < 0.0 || !val.is_finite() {
        return None;
    }
    Some((val * 1000.0).round() as u64)
}

fn parse_time_base(tb: &str) -> Option<f64> {
    let mut parts = tb.split('/');
    let num: f64 = parts.next()?.trim().parse().ok()?;
    let den: f64 = parts.next()?.trim().parse().ok()?;
    if den == 0.0 {
        return None;
    }
    Some(num / den)
}

fn normalize_fps(avg: Option<&str>, r_fps: Option<&str>) -> Option<String> {
    let raw = avg
        .filter(|s| *s != "0/0" && !s.is_empty())
        .or_else(|| r_fps.filter(|s| *s != "0/0" && !s.is_empty()))?;
    if let Some((n, d)) = raw.split_once('/') {
        let num: f64 = n.parse().ok()?;
        let den: f64 = d.parse().ok()?;
        if den <= 0.0 || num <= 0.0 {
            return None;
        }
        let fps = num / den;
        if (fps - fps.round()).abs() < 0.01 {
            return Some(format!("{}", fps.round() as u32));
        }
        return Some(format!("{fps:.3}"));
    }
    Some(raw.to_string())
}

/// Probe a media file on disk using real `ffprobe`.
pub fn probe_media(ffprobe_path: &Path, input_path: &Path) -> Result<MediaInfo, ProbeError> {
    let mut cmd = Command::new(ffprobe_path);
    cmd.args([
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        "-show_chapters",
    ])
    .arg(input_path);
    configure_no_window_std(&mut cmd);

    let output = cmd.output().map_err(|source| ProbeError::Spawn {
        path: ffprobe_path.to_string_lossy().to_string(),
        source,
    })?;

    if !output.status.success() {
        return Err(ProbeError::NonZeroExit {
            input: input_path.to_string_lossy().to_string(),
            code: output.status.code(),
            stderr: String::from_utf8_lossy(&output.stderr).trim().to_string(),
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    parse_ffprobe_json(input_path, &stdout)
}

/// Parse raw `ffprobe -print_format json` output into a typed `MediaInfo`.
pub fn parse_ffprobe_json(input_path: &Path, json_str: &str) -> Result<MediaInfo, ProbeError> {
    let root: FfprobeRoot = serde_json::from_str(json_str)?;
    let fmt = root.format.unwrap_or_default();

    let duration_ms = fmt
        .duration
        .as_deref()
        .and_then(parse_secs_to_ms)
        .unwrap_or(0);
    let size_bytes = fmt
        .size
        .as_deref()
        .and_then(|s| s.parse::<u64>().ok())
        .unwrap_or(0);
    let bit_rate = fmt
        .bit_rate
        .as_deref()
        .and_then(|s| s.parse::<u64>().ok());

    let metadata = MediaMetadata {
        title: tag_ci(&fmt.tags, &["title"]),
        show: tag_ci(&fmt.tags, &["show"]),
        season_number: tag_ci(&fmt.tags, &["season_number", "season"])
            .and_then(|s| s.parse::<u32>().ok()),
        episode_number: tag_ci(&fmt.tags, &["episode_sort", "episode_id", "episode"])
            .and_then(|s| s.parse::<u32>().ok()),
        year: tag_ci(&fmt.tags, &["date", "year"]),
        genre: tag_ci(&fmt.tags, &["genre"]),
        comment: tag_ci(&fmt.tags, &["comment", "description", "synopsis"]),
        artwork_path: None,
    };

    let streams = root
        .streams
        .into_iter()
        .map(|s| {
            let track_type = s
                .codec_type
                .as_deref()
                .map(TrackType::from_ffprobe_codec_type)
                .unwrap_or(TrackType::Unknown);
            let title = tag_ci(&s.tags, &["title", "name"]);
            let language = tag_ci(&s.tags, &["language", "lang"]).map(|l| l.to_ascii_lowercase());
            let stream_bit_rate = s
                .bit_rate
                .as_deref()
                .and_then(|v| v.parse::<u64>().ok())
                .or_else(|| {
                    tag_ci(&s.tags, &["bps", "bps-eng"])
                        .and_then(|v| v.parse::<u64>().ok())
                });

            MediaStreamInfo {
                index: s.index,
                track_type,
                codec_name: s.codec_name.unwrap_or_else(|| "unknown".to_string()),
                codec_long_name: s.codec_long_name,
                profile: s.profile,
                title,
                language,
                is_default: s.disposition.default != 0,
                is_forced: s.disposition.forced != 0,
                is_hearing_impaired: s.disposition.hearing_impaired != 0,
                is_attached_pic: s.disposition.attached_pic != 0,
                width: s.width,
                height: s.height,
                fps: if track_type == TrackType::Video {
                    normalize_fps(s.avg_frame_rate.as_deref(), s.r_frame_rate.as_deref())
                } else {
                    None
                },
                channels: s.channels,
                channel_layout: s.channel_layout,
                sample_rate: s.sample_rate.as_deref().and_then(|v| v.parse::<u32>().ok()),
                bit_rate: stream_bit_rate,
                pix_fmt: s.pix_fmt,
                duration_ms: s.duration.as_deref().and_then(parse_secs_to_ms),
                tags: s.tags,
            }
        })
        .collect();

    let chapters = root
        .chapters
        .into_iter()
        .enumerate()
        .map(|(idx, c)| {
            let tb = c
                .time_base
                .as_deref()
                .and_then(parse_time_base)
                .unwrap_or(1.0 / 1000.0);
            let start_ms = c
                .start_time
                .as_deref()
                .and_then(parse_secs_to_ms)
                .or_else(|| c.start.map(|st| (st as f64 * tb * 1000.0).round() as u64))
                .unwrap_or(0);
            let end_ms = c
                .end_time
                .as_deref()
                .and_then(parse_secs_to_ms)
                .or_else(|| c.end.map(|en| (en as f64 * tb * 1000.0).round() as u64));
            let title = tag_ci(&c.tags, &["title"])
                .unwrap_or_else(|| format!("Chapter {}", idx + 1));
            let id = c
                .id
                .map(|v| v.to_string().trim_matches('"').to_string())
                .unwrap_or_else(|| format!("ch-{}", idx + 1));
            Chapter {
                id,
                title,
                start_ms,
                end_ms,
            }
        })
        .collect();

    Ok(MediaInfo {
        path: input_path.to_string_lossy().to_string(),
        format_name: fmt.format_name.unwrap_or_default(),
        container: ContainerFormat::from_path(input_path),
        duration_ms,
        size_bytes,
        bit_rate,
        streams,
        chapters,
        metadata,
        raw_tags: fmt.tags,
    })
}
