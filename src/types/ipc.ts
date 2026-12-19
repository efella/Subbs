export type ContainerFormat = "mp4" | "m4v" | "mkv" | "mov" | "webm";

export type TrackType =
  | "video"
  | "audio"
  | "subtitle"
  | "attachment"
  | "data"
  | "unknown";

export type AudioAction =
  | { kind: "copy" }
  | { kind: "convertAac"; bitrateKbps?: number | null }
  | { kind: "passthruPlusAacFallback"; bitrateKbps?: number | null };

export type SubtitleMode = "soft" | "burnIn";

export interface BurnInStyle {
  fontName: string;
  fontSize: number;
  primaryColor: string;
  outlineColor: string;
  outlineWidth: number;
  shadowDepth: number;
  opaqueBox: boolean;
  boxOpacity: number;
  bold: boolean;
  italic: boolean;
  alignment: number;
  marginV: number;
}

export const DEFAULT_BURN_IN_STYLE: BurnInStyle = {
  fontName: "Arial",
  fontSize: 24,
  primaryColor: "#FFFFFF",
  outlineColor: "#000000",
  outlineWidth: 2,
  shadowDepth: 1,
  opaqueBox: false,
  boxOpacity: 75,
  bold: false,
  italic: false,
  alignment: 2,
  marginV: 24,
};

export interface TrackSpec {
  id: string;
  enabled: boolean;
  isOriginal: boolean;
  sourcePath: string;
  sourceStreamIndex: number;
  trackType: TrackType;
  codecName: string;
  title?: string | null;
  language?: string | null;
  isDefault: boolean;
  isForced: boolean;
  isHearingImpaired: boolean;
  delayMs: number;
  audioAction?: AudioAction | null;
  subtitleMode?: SubtitleMode | null;
  burnInStyle?: BurnInStyle | null;
  width?: number | null;
  height?: number | null;
  channels?: number | null;
  channelLayout?: string | null;
  bitRate?: number | null;
  sampleRate?: number | null;
  fps?: string | null;
}

export interface MediaStreamInfo {
  index: number;
  trackType: TrackType;
  codecName: string;
  codecLongName?: string | null;
  profile?: string | null;
  title?: string | null;
  language?: string | null;
  isDefault: boolean;
  isForced: boolean;
  isHearingImpaired: boolean;
  isAttachedPic: boolean;
  width?: number | null;
  height?: number | null;
  fps?: string | null;
  channels?: number | null;
  channelLayout?: string | null;
  sampleRate?: number | null;
  bitRate?: number | null;
  pixFmt?: string | null;
  durationMs?: number | null;
  tags: Record<string, string>;
}

export interface Chapter {
  id: string;
  title: string;
  startMs: number;
  endMs?: number | null;
}

export interface MediaMetadata {
  title?: string | null;
  show?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  year?: string | null;
  genre?: string | null;
  comment?: string | null;
  artworkPath?: string | null;
}

export interface MediaInfo {
  path: string;
  formatName: string;
  container?: ContainerFormat | null;
  durationMs: number;
  sizeBytes: number;
  bitRate?: number | null;
  streams: MediaStreamInfo[];
  chapters: Chapter[];
  metadata: MediaMetadata;
  rawTags: Record<string, string>;
}

export interface MuxJobSpec {
  id: string;
  primaryInput: string;
  outputPath: string;
  outputContainer: ContainerFormat;
  replaceOriginal: boolean;
  faststart: boolean;
  autoUtf8Subtitles?: boolean;
  totalDurationMs: number;
  tracks: TrackSpec[];
  chapters?: Chapter[] | null;
  metadata?: MediaMetadata | null;
  artworkPath?: string | null;
}

export type CompatSeverity = "info" | "warning" | "error";

export interface CompatIssue {
  trackId?: string | null;
  severity: CompatSeverity;
  code: string;
  message: string;
  suggestion: string;
}

export type TrackPlanBadge = "copy" | "convert" | "incompatible" | "excluded";

export interface TrackPlanSummary {
  trackId: string;
  badge: TrackPlanBadge;
  detail: string;
}

export interface MuxPlanPreview {
  argv: string[];
  displayCommand: string;
  summaryPills: string[];
  trackPlans: TrackPlanSummary[];
  issues: CompatIssue[];
  hasBlockingErrors: boolean;
}

export interface BinaryInfo {
  path: string;
  version: string;
  source: string;
}

export interface BinaryStatus {
  ffmpeg?: BinaryInfo | null;
  ffprobe?: BinaryInfo | null;
  ready: boolean;
  message: string;
}

export interface MuxProgress {
  jobId: string;
  percent: number;
  speed?: string | null;
  etaSecs?: number | null;
  outTimeMs: number;
  totalDurationMs: number;
}

export type JobStatus =
  | "pending"
  | "running"
  | "done"
  | "failed"
  | "cancelled";

export interface CompanionSubtitle {
  path: string;
  fileName: string;
  extension: string;
  language?: string | null;
  label: string;
  isForced: boolean;
  isHearingImpaired: boolean;
  relativeDir: string;
}

export interface SeasonMatchRow {
  episodeKey: string;
  videoPath: string;
  videoFileName: string;
  subtitles: CompanionSubtitle[];
  missingSubtitle: boolean;
}

export interface Preferences {
  defaultContainer: string;
  defaultOutputDir?: string | null;
  defaultSubtitleLanguage: string;
  autoUtf8Subtitles: boolean;
  faststart: boolean;
  ffmpegPath?: string | null;
  ffprobePath?: string | null;
  tmdbApiKey?: string | null;
}

export interface QueueJobState {
  jobId: string;
  label: string;
  outputPath: string;
  status: JobStatus;
  percent: number;
  speed?: string | null;
  etaSecs?: number | null;
  error?: string | null;
  logs: string[];
  job: MuxJobSpec;
}

export interface MuxStatusEvent {
  jobId: string;
  status: JobStatus;
  outputPath?: string | null;
  error?: string | null;
}

export interface MuxLogEvent {
  jobId: string;
  line: string;
}

export interface TmdbResult {
  id: number;
  mediaType: "movie" | "tv";
  title: string;
  year?: string | null;
  genre?: string | null;
  overview?: string | null;
  posterUrl?: string | null;
}

export interface SeasonEpisodeEnqueue {
  videoPath: string;
  subtitles: CompanionSubtitle[];
}

export interface SeasonBuildRequest {
  episodes: SeasonEpisodeEnqueue[];
  outputContainer: string;
  outputDir?: string | null;
  replaceOriginal: boolean;
  faststart: boolean;
  setFirstSubDefault: boolean;
  autoUtf8Subtitles: boolean;
  subtitleMode?: SubtitleMode | null;
  burnInStyle?: BurnInStyle | null;
}

