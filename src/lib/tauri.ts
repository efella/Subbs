import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { isMacOs } from "./platform";
import type {
  BinaryStatus,
  Chapter,
  CompanionSubtitle,
  ContainerFormat,
  MediaInfo,
  MuxJobSpec,
  MuxLogEvent,
  MuxPlanPreview,
  MuxProgress,
  MuxStatusEvent,
  Preferences,
  QueueJobState,
  SeasonBuildRequest,
  SeasonMatchRow,
  TmdbResult,
} from "../types/ipc";

export const getInitialFile = (): Promise<string | null> =>
  invoke("get_initial_file");

export const detectBinaries = (): Promise<BinaryStatus> =>
  invoke("detect_binaries");

export const isDirectory = (path: string): Promise<boolean> =>
  invoke("is_directory", { path });

export const readImageDataUrl = (path: string): Promise<string> =>
  invoke("read_image_data_url", { path });

export const probeMedia = (path: string): Promise<MediaInfo> =>
  invoke("probe_media", { path });

export const scanCompanionSubtitles = (
  videoPath: string
): Promise<CompanionSubtitle[]> =>
  invoke("scan_companion_subtitles", { videoPath });

export const scanSeasonFolder = (
  folderPath: string
): Promise<SeasonMatchRow[]> =>
  invoke("scan_season_folder", { folderPath });

export const previewMuxPlan = (job: MuxJobSpec): Promise<MuxPlanPreview> =>
  invoke("preview_mux_plan", { job });

export const startMuxJob = (job: MuxJobSpec): Promise<string> =>
  invoke("start_mux_job", { job });

export const cancelMuxJob = (jobId: string): Promise<void> =>
  invoke("cancel_mux_job", { jobId });

export const enqueueJobs = (jobs: MuxJobSpec[]): Promise<QueueJobState[]> =>
  invoke("enqueue_jobs", { jobs });

export const buildAndEnqueueSeason = (
  req: SeasonBuildRequest
): Promise<QueueJobState[]> =>
  invoke("build_and_enqueue_season", { req });

export const queueControl = (
  action: "start" | "pause" | "cancel_current" | "remove" | "clear_done",
  jobId?: string
): Promise<QueueJobState[]> =>
  invoke("queue_control", { action, jobId });

export const getQueueState = (): Promise<QueueJobState[]> =>
  invoke("get_queue_state");

export const importChaptersFile = (path: string): Promise<Chapter[]> =>
  invoke("import_chapters_file", { path });

export const exportChaptersFile = (
  path: string,
  format: "txt" | "xml",
  chapters: Chapter[]
): Promise<void> =>
  invoke("export_chapters_file", { path, format, chapters });

export const tmdbSearch = (
  query: string,
  mediaType: "movie" | "tv"
): Promise<TmdbResult[]> =>
  invoke("tmdb_search", { query, mediaType });

export const itunesSearch = (
  query: string,
  mediaType: "movie" | "tv"
): Promise<TmdbResult[]> =>
  invoke("itunes_search", { query, mediaType });

export const tmdbDownloadPoster = (posterUrl: string): Promise<string> =>
  invoke("tmdb_download_poster", { posterUrl });

export const getPreferences = (): Promise<Preferences> =>
  invoke("get_preferences");

export const savePreferences = (prefs: Preferences): Promise<Preferences> =>
  invoke("save_preferences", { prefs });

export const openInExplorer = (path: string): Promise<void> =>
  invoke("open_in_explorer", { path });

export const onMuxProgress = (
  handler: (payload: MuxProgress) => void
): Promise<UnlistenFn> =>
  listen<MuxProgress>("mux://progress", (event) => handler(event.payload));

export const onMuxStatus = (
  handler: (payload: MuxStatusEvent) => void
): Promise<UnlistenFn> =>
  listen<MuxStatusEvent>("mux://status", (event) => handler(event.payload));

export const onMuxLog = (
  handler: (payload: MuxLogEvent) => void
): Promise<UnlistenFn> =>
  listen<MuxLogEvent>("mux://log", (event) => handler(event.payload));

export const onQueueProgress = (
  handler: (payload: MuxProgress) => void
): Promise<UnlistenFn> =>
  listen<MuxProgress>("queue://progress", (event) => handler(event.payload));

export const onQueueStatus = (
  handler: (payload: MuxStatusEvent) => void
): Promise<UnlistenFn> =>
  listen<MuxStatusEvent>("queue://status", (event) => handler(event.payload));

export const onQueueLog = (
  handler: (payload: MuxLogEvent) => void
): Promise<UnlistenFn> =>
  listen<MuxLogEvent>("queue://log", (event) => handler(event.payload));

export const onAppOpenFile = (
  handler: (payload: { path: string }) => void
): Promise<UnlistenFn> =>
  listen<{ path: string }>("app://open-file", (event) =>
    handler(event.payload)
  );

export async function openVideoDialog(): Promise<string | null> {
  const result = await open({
    title: "Open Video File",
    multiple: false,
    filters: [
      {
        name: "Video Files",
        extensions: ["mp4", "m4v", "mkv", "mov", "webm"],
      },
    ],
  });
  return typeof result === "string" ? result : null;
}

export async function openAddTracksDialog(): Promise<string[]> {
  const result = await open({
    title: "Add Tracks from Video, Audio, or Subtitle Files",
    multiple: true,
    filters: [
      {
        name: "Media & Subtitles",
        extensions: [
          "mkv",
          "mp4",
          "m4v",
          "mov",
          "webm",
          "h264",
          "264",
          "h265",
          "hevc",
          "srt",
          "ass",
          "ssa",
          "vtt",
          "sup",
          "aac",
          "ac3",
          "eac3",
          "mp3",
          "flac",
          "opus",
          "mka",
          "dts",
        ],
      },
    ],
  });
  if (!result) return [];
  return Array.isArray(result) ? result : [result];
}

export async function saveOutputDialog(
  defaultPath: string,
  container: ContainerFormat
): Promise<string | null> {
  return save({
    title: "Save Muxed Video As",
    defaultPath,
    filters: [
      {
        name: `${container.toUpperCase()} Video`,
        extensions: [container],
      },
    ],
  });
}

export async function openImageDialog(): Promise<string | null> {
  const result = await open({
    title: "Select Cover Artwork",
    multiple: false,
    filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png"] }],
  });
  return typeof result === "string" ? result : null;
}

export async function openFolderDialog(title = "Select Folder"): Promise<string | null> {
  const result = await open({
    title,
    directory: true,
    multiple: false,
  });
  return typeof result === "string" ? result : null;
}

export async function openChaptersDialog(): Promise<string | null> {
  const result = await open({
    title: "Import Chapters File",
    multiple: false,
    filters: [{ name: "Chapter Files", extensions: ["txt", "xml"] }],
  });
  return typeof result === "string" ? result : null;
}

export async function saveChaptersDialog(
  format: "txt" | "xml",
  defaultName = "chapters"
): Promise<string | null> {
  return save({
    title: `Export Chapters (.${format})`,
    defaultPath: `${defaultName}.${format}`,
    filters: [
      {
        name: format === "xml" ? "Matroska Chapters XML" : "OGM Chapters TXT",
        extensions: [format],
      },
    ],
  });
}

export async function openBinaryDialog(name: string): Promise<string | null> {
  const result = await open({
    title: `Locate ${name} Executable`,
    multiple: false,
    filters: isMacOs()
      ? undefined
      : [{ name: "Executable", extensions: ["exe", "*"] }],
  });
  return typeof result === "string" ? result : null;
}
