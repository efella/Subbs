import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { Film, List, Tag } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChaptersTab } from "./components/ChaptersTab";
import { CompanionBanner } from "./components/CompanionBanner";
import { FooterBar, type ActiveExportState } from "./components/FooterBar";
import { MetadataTab } from "./components/MetadataTab";
import { PreferencesModal } from "./components/PreferencesModal";
import { QueueDrawer } from "./components/QueueDrawer";
import { SeasonModal } from "./components/SeasonModal";
import { Toolbar } from "./components/Toolbar";
import { TrackImportModal } from "./components/TrackImportModal";
import { TracksTab } from "./components/TracksTab";
import {
  baseName,
  inferAudioCodec,
  inferSubtitleCodec,
  inferVideoCodec,
  isContainerPath,
  isImagePath,
  isRawAudioPath,
  isRawVideoPath,
  isSubtitlePath,
  makeTrackId,
} from "./lib/format";
import { findLanguageLabel, inferLanguageFromFilename } from "./lib/iso639";
import {
  cancelMuxJob,
  detectBinaries,
  getInitialFile,
  getPreferences,
  isDirectory,
  onAppOpenFile,
  onMuxLog,
  onMuxProgress,
  onMuxStatus,
  openAddTracksDialog,
  openInExplorer,
  openVideoDialog,
  previewMuxPlan,
  probeMedia,
  saveOutputDialog,
  savePreferences,
  scanCompanionSubtitles,
  startMuxJob,
} from "./lib/tauri";
import { useProjectStore } from "./state/projectStore";
import { useQueueStore } from "./state/queueStore";
import type {
  BinaryStatus,
  CompanionSubtitle,
  ContainerFormat,
  MediaInfo,
  MuxJobSpec,
  MuxPlanPreview,
  Preferences,
  SeasonBuildRequest,
  TrackSpec,
} from "./types/ipc";

type WorkspaceTab = "tracks" | "metadata" | "chapters";

const DEFAULT_PREFS: Preferences = {
  defaultContainer: "keep",
  defaultOutputDir: null,
  defaultSubtitleLanguage: "eng",
  autoUtf8Subtitles: true,
  faststart: true,
  ffmpegPath: null,
  ffprobePath: null,
  tmdbApiKey: null,
};

const EMPTY_EXPORT: ActiveExportState = {
  jobId: null,
  status: null,
  progress: null,
  outputPath: null,
  error: null,
  logs: [],
};

function resolveInitialContainer(
  probed: MediaInfo,
  prefs: Preferences | null
): ContainerFormat {
  const pref = prefs?.defaultContainer;
  if (pref === "mkv" || pref === "mp4" || pref === "m4v") {
    return pref;
  }
  if (probed.container === "mp4" || probed.container === "m4v") {
    return probed.container;
  }
  return "mkv";
}

function buildSubtitleTrackFromFile(
  path: string,
  opts?: {
    language?: string | null;
    title?: string | null;
    isForced?: boolean;
    isHearingImpaired?: boolean;
  },
  defaultLang = "und",
  makeDefault = false
): TrackSpec {
  const file = baseName(path);
  const lower = file.toLowerCase();
  const lang = opts?.language ?? inferLanguageFromFilename(file) ?? defaultLang;
  const isForced = opts?.isForced ?? lower.includes("forced");
  const isHearingImpaired =
    opts?.isHearingImpaired ??
    (lower.includes("sdh") || lower.includes(".hi.") || lower.includes("_hi."));
  const resolvedTitle =
    opts?.title ?? (lang !== "und" ? findLanguageLabel(lang) : null);

  return {
    id: makeTrackId("sub"),
    enabled: true,
    isOriginal: false,
    sourcePath: path,
    sourceStreamIndex: 0,
    trackType: "subtitle",
    codecName: inferSubtitleCodec(path),
    title: resolvedTitle,
    language: lang,
    isDefault: makeDefault,
    isForced,
    isHearingImpaired,
    delayMs: 0,
    audioAction: null,
    subtitleMode: "soft",
  };
}

export default function App() {
  const store = useProjectStore();
  const queue = useQueueStore();
  const { state } = store;

  const [activeTab, setActiveTab] = useState<WorkspaceTab>("tracks");
  const [binaryStatus, setBinaryStatus] = useState<BinaryStatus | null>(null);
  const [prefs, setPrefs] = useState<Preferences>(DEFAULT_PREFS);
  const [planPreview, setPlanPreview] = useState<MuxPlanPreview | null>(null);
  const [importCandidate, setImportCandidate] = useState<MediaInfo | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [seasonFolder, setSeasonFolder] = useState<string | null | undefined>(
    undefined
  );
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [exportState, setExportState] = useState<ActiveExportState>(EMPTY_EXPORT);
  const [toast, setToast] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const activeJobIdRef = useRef<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const currentJobSpec = useMemo<MuxJobSpec | null>(() => {
    if (!state.mediaInfo) return null;
    const outputPath = state.replaceOriginal
      ? state.mediaInfo.path
      : state.outputPath;
    return {
      id: `job-${Date.now().toString(36)}`,
      primaryInput: state.mediaInfo.path,
      outputPath,
      outputContainer: state.outputContainer,
      replaceOriginal: state.replaceOriginal,
      faststart: state.faststart,
      autoUtf8Subtitles: prefs.autoUtf8Subtitles,
      totalDurationMs: state.mediaInfo.durationMs,
      tracks: state.tracks,
      chapters: state.chaptersDirty ? state.chapters : null,
      metadata: state.metadataDirty ? state.metadata : null,
      artworkPath: state.artworkPath,
    };
  }, [
    state.mediaInfo,
    state.outputPath,
    state.outputContainer,
    state.replaceOriginal,
    state.faststart,
    state.tracks,
    state.chaptersDirty,
    state.chapters,
    state.metadataDirty,
    state.metadata,
    state.artworkPath,
    prefs.autoUtf8Subtitles,
  ]);

  const openPrimaryVideo = useCallback(
    async (path: string) => {
      try {
        const info = await probeMedia(path);
        const companions = await scanCompanionSubtitles(path).catch(
          () => [] as CompanionSubtitle[]
        );
        const container = resolveInitialContainer(info, prefs);
        store.loadProject(
          info,
          container,
          prefs.defaultOutputDir,
          prefs.faststart,
          companions
        );
        setActiveTab("tracks");
        setExportState(EMPTY_EXPORT);
      } catch (err) {
        showToast(`Failed to open file: ${String(err)}`);
      }
    },
    [prefs, showToast, store.loadProject]
  );

  const addFilesToProject = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;

      const defaultLang = prefs.defaultSubtitleLanguage || "und";
      const quickTracks: TrackSpec[] = [];

      for (const path of paths) {
        if (isImagePath(path)) {
          if (!state.mediaInfo) {
            showToast("Open a video file first before attaching cover artwork.");
          } else {
            store.setArtworkPath(path);
            showToast(`Attached cover artwork: ${baseName(path)}`);
          }
          continue;
        }

        if (isContainerPath(path)) {
          if (!state.mediaInfo) {
            await openPrimaryVideo(path);
          } else {
            try {
              const probed = await probeMedia(path);
              setImportCandidate(probed);
            } catch (err) {
              showToast(`Failed to inspect '${baseName(path)}': ${String(err)}`);
            }
          }
          continue;
        }

        if (isSubtitlePath(path)) {
          let probedCodec: string | null = null;
          let probedLang: string | null = null;
          try {
            const info = await probeMedia(path);
            const sub = info.streams.find((s) => s.trackType === "subtitle");
            if (sub) {
              probedCodec = sub.codecName;
              probedLang = sub.language ?? null;
            }
          } catch {
            // fallback to filename inference
          }
          const hasDefaultSub =
            state.tracks.some(
              (t) => t.enabled && t.trackType === "subtitle" && t.isDefault
            ) ||
            quickTracks.some(
              (t) => t.enabled && t.trackType === "subtitle" && t.isDefault
            );
          const track = buildSubtitleTrackFromFile(
            path,
            { language: probedLang },
            defaultLang,
            !hasDefaultSub
          );
          if (probedCodec) track.codecName = probedCodec;
          quickTracks.push(track);
          continue;
        }

        if (isRawVideoPath(path)) {
          let codec = inferVideoCodec(path);
          let streamIdx = 0;
          let width: number | null = null;
          let height: number | null = null;
          let fps: string | null = null;
          let bitRate: number | null = null;

          try {
            const info = await probeMedia(path);
            const vid = info.streams.find((s) => s.trackType === "video");
            if (vid) {
              codec = vid.codecName;
              streamIdx = vid.index;
              width = vid.width ?? null;
              height = vid.height ?? null;
              fps = vid.fps ?? null;
              bitRate = vid.bitRate ?? null;
            }
          } catch {
            // keep inferred codec and index 0
          }

          quickTracks.push({
            id: makeTrackId("vid"),
            enabled: true,
            isOriginal: false,
            sourcePath: path,
            sourceStreamIndex: streamIdx,
            trackType: "video",
            codecName: codec,
            title: null,
            language: "und",
            isDefault: false,
            isForced: false,
            isHearingImpaired: false,
            delayMs: 0,
            audioAction: null,
            subtitleMode: null,
            burnInStyle: null,
            width,
            height,
            fps,
            bitRate,
          });
          continue;
        }

        if (isRawAudioPath(path)) {
          let codec = inferAudioCodec(path);
          let streamIdx = 0;
          let channels: number | null = null;
          let channelLayout: string | null = null;
          let bitRate: number | null = null;
          let sampleRate: number | null = null;
          let lang: string | null =
            inferLanguageFromFilename(baseName(path)) ?? "und";

          try {
            const info = await probeMedia(path);
            const aud = info.streams.find((s) => s.trackType === "audio");
            if (aud) {
              codec = aud.codecName;
              streamIdx = aud.index;
              channels = aud.channels ?? null;
              channelLayout = aud.channelLayout ?? null;
              bitRate = aud.bitRate ?? null;
              sampleRate = aud.sampleRate ?? null;
              if (aud.language) lang = aud.language;
            }
          } catch {
            // keep inferred values
          }

          quickTracks.push({
            id: makeTrackId("aud"),
            enabled: true,
            isOriginal: false,
            sourcePath: path,
            sourceStreamIndex: streamIdx,
            trackType: "audio",
            codecName: codec,
            title: null,
            language: lang,
            isDefault: false,
            isForced: false,
            isHearingImpaired: false,
            delayMs: 0,
            audioAction: { kind: "copy" },
            channels,
            channelLayout,
            bitRate,
            sampleRate,
          });
        }
      }

      if (quickTracks.length > 0) {
        if (!state.mediaInfo) {
          showToast(
            "Open a video file first before adding audio or subtitle tracks."
          );
        } else {
          store.addTracks(quickTracks);
        }
      }
    },
    [
      openPrimaryVideo,
      prefs.defaultSubtitleLanguage,
      showToast,
      state.mediaInfo,
      store.addTracks,
      store.setArtworkPath,
    ]
  );

  // Refs for native event handlers
  const addFilesRef = useRef(addFilesToProject);
  const openPrimaryRef = useRef(openPrimaryVideo);
  const hasMediaRef = useRef(Boolean(state.mediaInfo));
  addFilesRef.current = addFilesToProject;
  openPrimaryRef.current = openPrimaryVideo;
  hasMediaRef.current = Boolean(state.mediaInfo);

  // Startup initialization
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [bins, loadedPrefs, initFile] = await Promise.all([
        detectBinaries().catch(() => null),
        getPreferences().catch(() => null),
        getInitialFile().catch(() => null),
      ]);
      if (!mounted) return;
      if (bins) setBinaryStatus(bins);
      if (loadedPrefs) {
        setPrefs(loadedPrefs);
        store.setFaststart(loadedPrefs.faststart);
      }
      if (initFile) {
        try {
          const info = await probeMedia(initFile);
          const comps = await scanCompanionSubtitles(initFile).catch(() => []);
          if (!mounted) return;
          store.loadProject(
            info,
            resolveInitialContainer(info, loadedPrefs),
            loadedPrefs?.defaultOutputDir,
            loadedPrefs?.faststart ?? true,
            comps
          );
        } catch (err) {
          if (mounted) showToast(`Failed to open initial file: ${String(err)}`);
        }
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Second-instance Explorer "Open With" event
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    onAppOpenFile(({ path }) => {
      if (path) openPrimaryRef.current(path);
    })
      .then((u) => {
        unlisten = u;
      })
      .catch(() => {});
    return () => unlisten?.();
  }, []);

  // Native Tauri v2 drag-and-drop (real OS paths, folders -> Season modal, images -> artwork)
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        unlisten = await getCurrentWebviewWindow().onDragDropEvent((event) => {
          const payload = event.payload;
          if (payload.type === "enter" || payload.type === "over") {
            setIsDraggingOver(true);
          } else if (payload.type === "leave") {
            setIsDraggingOver(false);
          } else if (payload.type === "drop") {
            setIsDraggingOver(false);
            const paths = payload.paths ?? [];
            if (paths.length === 0) return;

            (async () => {
              // If first dropped item is a directory, launch Batch Season Embedder modal
              if (await isDirectory(paths[0]).catch(() => false)) {
                setSeasonFolder(paths[0]);
                return;
              }

              if (!hasMediaRef.current) {
                const firstVideo = paths.find(isContainerPath);
                if (firstVideo) {
                  const rest = paths.filter((p) => p !== firstVideo);
                  await openPrimaryRef.current(firstVideo);
                  if (rest.length > 0) await addFilesRef.current(rest);
                } else {
                  await addFilesRef.current(paths);
                }
              } else {
                await addFilesRef.current(paths);
              }
            })();
          }
        });
      } catch {
        // plain browser preview
      }
    })();
    return () => {
      unlisten?.();
    };
  }, []);

  // Live single-export mux:// events
  useEffect(() => {
    let unsubs: Array<() => void> = [];
    (async () => {
      const [u1, u2, u3] = await Promise.all([
        onMuxProgress((p) => {
          if (p.jobId !== activeJobIdRef.current) return;
          setExportState((prev) => ({
            ...prev,
            status: "running",
            progress: p,
          }));
        }),
        onMuxStatus((s) => {
          if (s.jobId !== activeJobIdRef.current) return;
          setExportState((prev) => ({
            ...prev,
            status: s.status,
            outputPath: s.outputPath ?? prev.outputPath,
            error: s.error ?? null,
          }));
          if (s.status !== "running") {
            activeJobIdRef.current = null;
          }
        }),
        onMuxLog((l) => {
          if (l.jobId !== activeJobIdRef.current) return;
          setExportState((prev) => ({
            ...prev,
            logs: [...prev.logs.slice(-199), l.line],
          }));
        }),
      ]);
      unsubs = [u1, u2, u3];
    })();
    return () => {
      for (const u of unsubs) u();
    };
  }, []);

  // Live debounced mux plan preview
  useEffect(() => {
    if (!currentJobSpec) {
      setPlanPreview(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      previewMuxPlan(currentJobSpec)
        .then((res) => {
          if (!cancelled) setPlanPreview(res);
        })
        .catch(() => {
          if (!cancelled) setPlanPreview(null);
        });
    }, 60);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [currentJobSpec]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === "j") {
        e.preventDefault();
        setQueueOpen((v) => !v);
        return;
      }
      if (mod && e.key === ",") {
        e.preventDefault();
        setPrefsOpen((v) => !v);
        return;
      }
      if (mod && key === "o") {
        e.preventDefault();
        openVideoDialog().then((p) => {
          if (p) openPrimaryVideo(p);
        });
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTextInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT");
      if (isTextInput) return;

      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault();
        store.undo();
      } else if (mod && (key === "y" || (key === "z" && e.shiftKey))) {
        e.preventDefault();
        store.redo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openPrimaryVideo, store.undo, store.redo]);

  const handleOpenClick = async () => {
    const path = await openVideoDialog();
    if (path) await openPrimaryVideo(path);
  };

  const handleAddTracksClick = async () => {
    const paths = await openAddTracksDialog();
    if (paths.length > 0) await addFilesToProject(paths);
  };

  const handleImportCompanions = () => {
    const existing = new Set(state.tracks.map((t) => t.sourcePath));
    const defaultLang = prefs.defaultSubtitleLanguage || "und";
    const hasDefaultSub = state.tracks.some(
      (t) => t.enabled && t.trackType === "subtitle" && t.isDefault
    );
    const toAdd = state.companionSubtitles
      .filter((c) => !existing.has(c.path))
      .map((c, idx) =>
        buildSubtitleTrackFromFile(
          c.path,
          {
            language: c.language ?? defaultLang,
            title: c.label,
            isForced: c.isForced,
            isHearingImpaired: c.isHearingImpaired,
          },
          defaultLang,
          !hasDefaultSub && idx === 0
        )
      );
    if (toAdd.length > 0) {
      store.addTracks(toAdd);
    }
    store.dismissBanner();
  };

  const handlePickOutputPath = async () => {
    if (!state.mediaInfo) return;
    const chosen = await saveOutputDialog(
      state.outputPath || state.mediaInfo.path,
      state.outputContainer
    );
    if (chosen) {
      store.setOutputPath(chosen);
    }
  };

  const handleExport = async () => {
    if (!currentJobSpec) return;
    if (!binaryStatus?.ready) {
      showToast("ffmpeg/ffprobe not detected. Configure in Preferences (Ctrl+,).");
      setPrefsOpen(true);
      return;
    }
    const jobId = `job-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const job: MuxJobSpec = { ...currentJobSpec, id: jobId };
    activeJobIdRef.current = jobId;
    setExportState({
      jobId,
      status: "running",
      progress: null,
      outputPath: null,
      error: null,
      logs: [],
    });
    try {
      await startMuxJob(job);
    } catch (err) {
      activeJobIdRef.current = null;
      setExportState({
        jobId,
        status: "failed",
        progress: null,
        outputPath: null,
        error: String(err),
        logs: [],
      });
    }
  };

  const handleCancelExport = async () => {
    if (!exportState.jobId) return;
    await cancelMuxJob(exportState.jobId).catch(() => {});
  };

  const handleAddToQueue = async () => {
    if (!currentJobSpec) return;
    const jobId = `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      await queue.enqueue([{ ...currentJobSpec, id: jobId }]);
      showToast(`Added "${baseName(currentJobSpec.outputPath)}" to queue`);
    } catch (err) {
      showToast(`Failed to queue job: ${String(err)}`);
    }
  };

  const handleSeasonQueue = async (
    req: SeasonBuildRequest,
    autoStart: boolean
  ) => {
    try {
      await queue.enqueueSeason(req);
      setQueueOpen(true);
      if (autoStart) {
        await queue.start();
      }
      showToast(`Queued ${req.episodes.length} episode(s).`);
    } catch (err) {
      showToast(`Season queue failed: ${String(err)}`);
      throw err;
    }
  };

  const handleSavePrefs = async (next: Preferences) => {
    const saved = await savePreferences(next);
    setPrefs(saved);
    store.setFaststart(saved.faststart);
    const bins = await detectBinaries().catch(() => null);
    if (bins) setBinaryStatus(bins);
    showToast("Preferences saved.");
  };

  const enabledTrackCount = state.tracks.filter((t) => t.enabled).length;
  const canReplaceOriginal =
    state.mediaInfo?.container === state.outputContainer;
  const canExport =
    Boolean(state.mediaInfo) &&
    enabledTrackCount > 0 &&
    !planPreview?.hasBlockingErrors &&
    Boolean(binaryStatus?.ready);

  const tabBtn = (tab: WorkspaceTab, label: string, Icon: typeof Film) => {
    const active = activeTab === tab;
    return (
      <button
        type="button"
        onClick={() => setActiveTab(tab)}
        className={`h-8 px-3 flex items-center gap-1.5 text-[12px] font-medium border-b-2 transition-colors cursor-pointer ${
          active
            ? "border-[#E59A38] text-[#E6E6E6] bg-[#181818]"
            : "border-transparent text-[#A3A3A3] hover:text-[#D4D4D4]"
        }`}
      >
        <Icon className={`w-3.5 h-3.5 ${active ? "text-[#E59A38]" : ""}`} />
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="h-full flex flex-col bg-[#181818] text-[#E6E6E6] relative overflow-hidden">
      <Toolbar
        mediaInfo={state.mediaInfo}
        binaryStatus={binaryStatus}
        queueCount={queue.items.length}
        canUndo={store.canUndo}
        canRedo={store.canRedo}
        onOpen={handleOpenClick}
        onAddTracks={handleAddTracksClick}
        onBatchSeason={() => setSeasonFolder(null)}
        onToggleQueue={() => setQueueOpen((v) => !v)}
        onOpenPreferences={() => setPrefsOpen(true)}
        onUndo={store.undo}
        onRedo={store.redo}
      />

      {/* Workspace Tabs */}
      <nav className="h-8 px-2 flex items-center gap-1 bg-[#1E1E1E] border-b border-[#383838] shrink-0">
        {tabBtn("tracks", "Tracks", Film)}
        {tabBtn("metadata", "Metadata", Tag)}
        {tabBtn("chapters", "Chapters", List)}
      </nav>

      {/* Smart Companion Subtitle Banner */}
      {state.mediaInfo &&
        !state.bannerDismissed &&
        state.companionSubtitles.length > 0 && (
          <CompanionBanner
            companions={state.companionSubtitles}
            onImport={handleImportCompanions}
            onDismiss={store.dismissBanner}
          />
        )}

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {activeTab === "tracks" && (
          <TracksTab
            mediaInfo={state.mediaInfo}
            tracks={state.tracks}
            outputContainer={state.outputContainer}
            planPreview={planPreview}
            binaryStatus={binaryStatus}
            onOpen={handleOpenClick}
            onUpdateTrack={store.updateTrack}
            onReorderTracks={store.reorderTracks}
            onRemoveTrack={store.removeTrack}
            onSwitchToMkv={() => store.setOutputContainer("mkv")}
            onExcludeIncompatible={store.excludeTrackIds}
          />
        )}

        {activeTab === "metadata" && (
          <MetadataTab
            mediaInfo={state.mediaInfo}
            metadata={state.metadata}
            artworkPath={state.artworkPath}
            hasTmdbKey={Boolean(prefs.tmdbApiKey?.trim())}
            onUpdateMetadata={store.updateMetadata}
            onSetArtworkPath={store.setArtworkPath}
            onOpenPreferences={() => setPrefsOpen(true)}
            onNotify={showToast}
          />
        )}

        {activeTab === "chapters" && (
          <ChaptersTab
            mediaInfo={state.mediaInfo}
            chapters={state.chapters}
            onSetChapters={store.setChapters}
            onAddChapter={store.addChapter}
            onUpdateChapter={store.updateChapter}
            onRemoveChapter={store.removeChapter}
            onInsertIntro={store.insertIntroChapter}
            onNotify={showToast}
          />
        )}
      </main>

      <FooterBar
        hasProject={Boolean(state.mediaInfo)}
        outputContainer={state.outputContainer}
        outputPath={state.outputPath}
        replaceOriginal={state.replaceOriginal}
        canReplaceOriginal={canReplaceOriginal}
        faststart={state.faststart}
        planPreview={planPreview}
        exportState={exportState}
        canExport={canExport}
        onChangeContainer={store.setOutputContainer}
        onToggleFaststart={store.setFaststart}
        onToggleReplaceOriginal={store.setReplaceOriginal}
        onPickOutputPath={handlePickOutputPath}
        onAddToQueue={handleAddToQueue}
        onExport={handleExport}
        onCancelExport={handleCancelExport}
        onDismissStatus={() => setExportState(EMPTY_EXPORT)}
        onOpenOutputFolder={(path) => {
          openInExplorer(path).catch((err) =>
            showToast(`Could not open folder: ${String(err)}`)
          );
        }}
      />

      {/* Multi-File Track Importer Modal */}
      {importCandidate && (
        <TrackImportModal
          mediaInfo={importCandidate}
          onCancel={() => setImportCandidate(null)}
          onImport={(tracks) => {
            store.addTracks(tracks);
            setImportCandidate(null);
          }}
        />
      )}

      {/* Batch Queue Slide-Over Drawer (Ctrl+J) */}
      <QueueDrawer
        open={queueOpen}
        items={queue.items}
        onClose={() => setQueueOpen(false)}
        onStart={() => {
          queue.start().catch((err) => showToast(String(err)));
        }}
        onPause={() => {
          queue.pause().catch(() => {});
        }}
        onCancelCurrent={() => {
          queue.cancelCurrent().catch(() => {});
        }}
        onRemove={(id) => {
          queue.remove(id).catch(() => {});
        }}
        onClearDone={() => {
          queue.clearDone().catch(() => {});
        }}
        onOpenFolder={(path) => {
          openInExplorer(path).catch((err) =>
            showToast(`Could not open folder: ${String(err)}`)
          );
        }}
      />

      {/* Batch Season Auto-Embedder Modal */}
      {seasonFolder !== undefined && (
        <SeasonModal
          initialFolder={seasonFolder}
          defaultContainer={prefs.defaultContainer}
          defaultOutputDir={prefs.defaultOutputDir}
          defaultFaststart={prefs.faststart}
          defaultAutoUtf8={prefs.autoUtf8Subtitles}
          onClose={() => setSeasonFolder(undefined)}
          onQueue={handleSeasonQueue}
        />
      )}

      {/* Preferences Modal (Ctrl+,) */}
      {prefsOpen && (
        <PreferencesModal
          prefs={prefs}
          binaryStatus={binaryStatus}
          onSave={handleSavePrefs}
          onRedetectBinaries={async () => {
            const bins = await detectBinaries().catch(() => null);
            if (bins) setBinaryStatus(bins);
          }}
          onClose={() => setPrefsOpen(false)}
        />
      )}

      {/* Native Tauri Drag-Drop Overlay */}
      {isDraggingOver && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/55 border-2 border-dashed border-[#E59A38]">
          <div className="px-5 py-3 rounded-[4px] bg-[#1E1E1E] border border-[#E59A38] text-[13px] font-medium text-[#E59A38]">
            {state.mediaInfo
              ? "Drop video/audio/subtitle, artwork image, or season folder"
              : "Drop a video file or TV season folder"}
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-14 right-4 z-50 max-w-sm px-3 py-2 rounded-[3px] bg-[#262626] border border-[#E59A38]/60 text-[11px] text-[#E6E6E6] shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
