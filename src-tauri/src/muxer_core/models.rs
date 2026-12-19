use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ContainerFormat {
    Mp4,
    M4v,
    Mkv,
    Mov,
    Webm,
}

impl ContainerFormat {
    pub fn is_mp4_family(self) -> bool {
        matches!(self, ContainerFormat::Mp4 | ContainerFormat::M4v)
    }

    pub fn extension(self) -> &'static str {
        match self {
            ContainerFormat::Mp4 => "mp4",
            ContainerFormat::M4v => "m4v",
            ContainerFormat::Mkv => "mkv",
            ContainerFormat::Mov => "mov",
            ContainerFormat::Webm => "webm",
        }
    }

    pub fn ffmpeg_format(self) -> &'static str {
        match self {
            ContainerFormat::Mp4 | ContainerFormat::M4v => "mp4",
            ContainerFormat::Mkv => "matroska",
            ContainerFormat::Mov => "mov",
            ContainerFormat::Webm => "webm",
        }
    }

    pub fn from_path(path: &Path) -> Option<Self> {
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        match ext.as_str() {
            "mp4" => Some(ContainerFormat::Mp4),
            "m4v" => Some(ContainerFormat::M4v),
            "mkv" => Some(ContainerFormat::Mkv),
            "mov" => Some(ContainerFormat::Mov),
            "webm" => Some(ContainerFormat::Webm),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TrackType {
    Video,
    Audio,
    Subtitle,
    Attachment,
    Data,
    Unknown,
}

impl TrackType {
    pub fn from_ffprobe_codec_type(s: &str) -> Self {
        match s.to_ascii_lowercase().as_str() {
            "video" => TrackType::Video,
            "audio" => TrackType::Audio,
            "subtitle" => TrackType::Subtitle,
            "attachment" => TrackType::Attachment,
            "data" => TrackType::Data,
            _ => TrackType::Unknown,
        }
    }

    pub fn ffmpeg_selector(self) -> Option<&'static str> {
        match self {
            TrackType::Video => Some("v"),
            TrackType::Audio => Some("a"),
            TrackType::Subtitle => Some("s"),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum AudioAction {
    Copy,
    #[serde(rename_all = "camelCase")]
    ConvertAac {
        bitrate_kbps: Option<u32>,
    },
    #[serde(rename_all = "camelCase")]
    PassthruPlusAacFallback {
        bitrate_kbps: Option<u32>,
    },
}

impl Default for AudioAction {
    fn default() -> Self {
        AudioAction::Copy
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SubtitleMode {
    Soft,
    BurnIn,
}

impl Default for SubtitleMode {
    fn default() -> Self {
        SubtitleMode::Soft
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BurnInStyle {
    pub font_name: String,
    pub font_size: u32,
    pub primary_color: String,
    pub outline_color: String,
    pub outline_width: u32,
    pub shadow_depth: u32,
    pub opaque_box: bool,
    pub box_opacity: u8,
    pub bold: bool,
    pub italic: bool,
    pub alignment: u8,
    pub margin_v: u32,
}

impl Default for BurnInStyle {
    fn default() -> Self {
        Self {
            font_name: "Arial".to_string(),
            font_size: 24,
            primary_color: "#FFFFFF".to_string(),
            outline_color: "#000000".to_string(),
            outline_width: 2,
            shadow_depth: 1,
            opaque_box: false,
            box_opacity: 75,
            bold: false,
            italic: false,
            alignment: 2,
            margin_v: 24,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackSpec {
    pub id: String,
    pub enabled: bool,
    pub is_original: bool,
    pub source_path: String,
    pub source_stream_index: usize,
    pub track_type: TrackType,
    pub codec_name: String,
    pub title: Option<String>,
    pub language: Option<String>,
    pub is_default: bool,
    pub is_forced: bool,
    pub is_hearing_impaired: bool,
    pub delay_ms: i64,
    pub audio_action: Option<AudioAction>,
    #[serde(default)]
    pub subtitle_mode: Option<SubtitleMode>,
    #[serde(default)]
    pub burn_in_style: Option<BurnInStyle>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub channels: Option<u32>,
    pub channel_layout: Option<String>,
    pub bit_rate: Option<u64>,
    pub sample_rate: Option<u32>,
    pub fps: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaStreamInfo {
    pub index: usize,
    pub track_type: TrackType,
    pub codec_name: String,
    pub codec_long_name: Option<String>,
    pub profile: Option<String>,
    pub title: Option<String>,
    pub language: Option<String>,
    pub is_default: bool,
    pub is_forced: bool,
    pub is_hearing_impaired: bool,
    pub is_attached_pic: bool,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fps: Option<String>,
    pub channels: Option<u32>,
    pub channel_layout: Option<String>,
    pub sample_rate: Option<u32>,
    pub bit_rate: Option<u64>,
    pub pix_fmt: Option<String>,
    pub duration_ms: Option<u64>,
    pub tags: BTreeMap<String, String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Chapter {
    pub id: String,
    pub title: String,
    pub start_ms: u64,
    pub end_ms: Option<u64>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaMetadata {
    pub title: Option<String>,
    pub show: Option<String>,
    pub season_number: Option<u32>,
    pub episode_number: Option<u32>,
    pub year: Option<String>,
    pub genre: Option<String>,
    pub comment: Option<String>,
    pub artwork_path: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    pub path: String,
    pub format_name: String,
    pub container: Option<ContainerFormat>,
    pub duration_ms: u64,
    pub size_bytes: u64,
    pub bit_rate: Option<u64>,
    pub streams: Vec<MediaStreamInfo>,
    pub chapters: Vec<Chapter>,
    pub metadata: MediaMetadata,
    pub raw_tags: BTreeMap<String, String>,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuxJobSpec {
    pub id: String,
    pub primary_input: String,
    pub output_path: String,
    pub output_container: ContainerFormat,
    pub replace_original: bool,
    pub faststart: bool,
    #[serde(default = "default_true")]
    pub auto_utf8_subtitles: bool,
    pub total_duration_ms: u64,
    pub tracks: Vec<TrackSpec>,
    pub chapters: Option<Vec<Chapter>>,
    pub metadata: Option<MediaMetadata>,
    pub artwork_path: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CompatSeverity {
    Info,
    Warning,
    Error,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompatIssue {
    pub track_id: Option<String>,
    pub severity: CompatSeverity,
    pub code: String,
    pub message: String,
    pub suggestion: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TrackPlanBadge {
    Copy,
    Convert,
    Incompatible,
    Excluded,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackPlanSummary {
    pub track_id: String,
    pub badge: TrackPlanBadge,
    pub detail: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuxPlanPreview {
    pub argv: Vec<String>,
    pub display_command: String,
    pub summary_pills: Vec<String>,
    pub track_plans: Vec<TrackPlanSummary>,
    pub issues: Vec<CompatIssue>,
    pub has_blocking_errors: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryPaths {
    pub ffmpeg: std::path::PathBuf,
    pub ffprobe: std::path::PathBuf,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryInfo {
    pub path: String,
    pub version: String,
    pub source: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryStatus {
    pub ffmpeg: Option<BinaryInfo>,
    pub ffprobe: Option<BinaryInfo>,
    pub ready: bool,
    pub message: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MuxProgress {
    pub job_id: String,
    pub percent: f64,
    pub speed: Option<String>,
    pub eta_secs: Option<u64>,
    pub out_time_ms: u64,
    pub total_duration_ms: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum JobStatus {
    Pending,
    Running,
    Done,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionSubtitle {
    pub path: String,
    pub file_name: String,
    pub extension: String,
    pub language: Option<String>,
    pub label: String,
    pub is_forced: bool,
    pub is_hearing_impaired: bool,
    pub relative_dir: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonMatchRow {
    pub episode_key: String,
    pub video_path: String,
    pub video_file_name: String,
    pub subtitles: Vec<CompanionSubtitle>,
    pub missing_subtitle: bool,
}
