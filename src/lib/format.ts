import type { ContainerFormat } from "../types/ipc";

const CONTAINER_EXTS = new Set(["mp4", "m4v", "mkv", "mov", "webm"]);
const RAW_VIDEO_EXTS = new Set(["h264", "264", "h265", "hevc"]);
const RAW_AUDIO_EXTS = new Set([
  "aac",
  "ac3",
  "eac3",
  "mp3",
  "flac",
  "opus",
  "mka",
  "dts",
  "wav",
  "m4a",
]);
const SUBTITLE_EXTS = new Set(["srt", "ass", "ssa", "vtt", "sup", "sub", "idx"]);
const IMAGE_EXTS = new Set(["jpg", "jpeg", "png"]);

export function getExtension(path: string): string {
  const file = baseName(path);
  const dot = file.lastIndexOf(".");
  if (dot <= 0) return "";
  return file.slice(dot + 1).toLowerCase();
}

export function baseName(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  const idx = normalized.lastIndexOf("/");
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}

export function dirName(path: string): string {
  const idx = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return idx > 0 ? path.slice(0, idx) : "";
}

export function stemName(path: string): string {
  const file = baseName(path);
  const dot = file.lastIndexOf(".");
  return dot > 0 ? file.slice(0, dot) : file;
}

export function pathSeparator(path: string): string {
  return path.includes("\\") ? "\\" : "/";
}

export function isContainerPath(path: string): boolean {
  return CONTAINER_EXTS.has(getExtension(path));
}

export function isRawVideoPath(path: string): boolean {
  return RAW_VIDEO_EXTS.has(getExtension(path));
}

export function inferVideoCodec(path: string): string {
  const ext = getExtension(path);
  return ext === "h265" || ext === "hevc" ? "hevc" : "h264";
}

export function isRawAudioPath(path: string): boolean {
  return RAW_AUDIO_EXTS.has(getExtension(path));
}

export function isSubtitlePath(path: string): boolean {
  return SUBTITLE_EXTS.has(getExtension(path));
}

export function isImagePath(path: string): boolean {
  return IMAGE_EXTS.has(getExtension(path));
}

export function formatChapterMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const h = Math.floor(safe / 3_600_000);
  const m = Math.floor((safe % 3_600_000) / 60_000);
  const s = Math.floor((safe % 60_000) / 1_000);
  const rem = safe % 1_000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(rem).padStart(3, "0")}`;
}

export function parseChapterMs(input: string): number | null {
  const trimmed = input.trim();
  const match = /^(\d+):(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(trimmed);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3]);
  const ms = match[4] ? Number(match[4].padEnd(3, "0")) : 0;
  if (m > 59 || s > 59) return null;
  return h * 3_600_000 + m * 60_000 + s * 1_000 + ms;
}

export function inferSubtitleCodec(path: string): string {
  switch (getExtension(path)) {
    case "ass":
      return "ass";
    case "ssa":
      return "ssa";
    case "vtt":
      return "webvtt";
    case "sup":
      return "hdmv_pgs_subtitle";
    case "sub":
    case "idx":
      return "dvd_subtitle";
    default:
      return "subrip";
  }
}

export function inferAudioCodec(path: string): string {
  switch (getExtension(path)) {
    case "ac3":
      return "ac3";
    case "eac3":
      return "eac3";
    case "mp3":
      return "mp3";
    case "flac":
      return "flac";
    case "opus":
      return "opus";
    case "dts":
      return "dts";
    case "wav":
      return "pcm_s16le";
    default:
      return "aac";
  }
}

export function buildDefaultOutputPath(
  inputPath: string,
  container: ContainerFormat,
  defaultDir?: string | null
): string {
  const dir = defaultDir?.trim() || dirName(inputPath);
  const sep = pathSeparator(dir || inputPath);
  const stem = stemName(inputPath);
  if (!dir) return `${stem}.subbs.${container}`;
  const trimmedDir = dir.endsWith("\\") || dir.endsWith("/") ? dir.slice(0, -1) : dir;
  return `${trimmedDir}${sep}${stem}.subbs.${container}`;
}

export function replaceOutputExtension(
  outputPath: string,
  container: ContainerFormat
): string {
  if (!outputPath) return outputPath;
  const dir = dirName(outputPath);
  const sep = pathSeparator(outputPath);
  const stem = stemName(outputPath);
  return dir ? `${dir}${sep}${stem}.${container}` : `${stem}.${container}`;
}

export function formatDurationMs(ms: number): string {
  const totalSecs = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = totalSecs % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let val = bytes;
  let u = 0;
  while (val >= 1024 && u < units.length - 1) {
    val /= 1024;
    u++;
  }
  return u >= 2 ? `${val.toFixed(2)} ${units[u]}` : `${val.toFixed(0)} ${units[u]}`;
}

export function formatBitrate(bps?: number | null): string | null {
  if (!bps || bps <= 0) return null;
  if (bps >= 1_000_000) {
    return `${(bps / 1_000_000).toFixed(1)} Mbps`;
  }
  return `${Math.round(bps / 1000).toLocaleString()} kbps`;
}

export function formatEta(secs?: number | null): string {
  if (secs == null || secs < 0 || !Number.isFinite(secs)) return "--:--";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function formatChannels(
  channels?: number | null,
  layout?: string | null
): string | null {
  if (layout) {
    const clean = layout.replace(/\(side\)|\(back\)/g, "").trim();
    if (clean === "stereo") return "2.0";
    if (clean === "mono") return "1.0";
    if (/^\d+\.\d+$/.test(clean)) return clean;
  }
  if (!channels) return null;
  if (channels === 8) return "7.1";
  if (channels === 6) return "5.1";
  if (channels === 2) return "2.0";
  if (channels === 1) return "1.0";
  return `${channels}ch`;
}

export function isMp4IncompatibleAudio(codec: string): boolean {
  const c = codec.toLowerCase();
  return (
    c === "dts" ||
    c === "dca" ||
    c === "truehd" ||
    c === "mlp" ||
    c === "vorbis" ||
    c === "flac" ||
    c.startsWith("pcm_")
  );
}

export function makeTrackId(prefix = "trk"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
