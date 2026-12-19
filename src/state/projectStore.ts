import { useCallback, useReducer } from "react";
import { buildDefaultOutputPath, makeTrackId, replaceOutputExtension } from "../lib/format";
import type {
  Chapter,
  CompanionSubtitle,
  ContainerFormat,
  MediaInfo,
  MediaMetadata,
  TrackSpec,
} from "../types/ipc";

const MAX_HISTORY = 50;

export interface ProjectState {
  mediaInfo: MediaInfo | null;
  tracks: TrackSpec[];
  metadata: MediaMetadata;
  metadataDirty: boolean;
  artworkPath: string | null;
  chapters: Chapter[];
  chaptersDirty: boolean;
  outputContainer: ContainerFormat;
  outputPath: string;
  replaceOriginal: boolean;
  faststart: boolean;
  companionSubtitles: CompanionSubtitle[];
  bannerDismissed: boolean;
  past: TrackSpec[][];
  future: TrackSpec[][];
}

const initialState: ProjectState = {
  mediaInfo: null,
  tracks: [],
  metadata: {},
  metadataDirty: false,
  artworkPath: null,
  chapters: [],
  chaptersDirty: false,
  outputContainer: "mkv",
  outputPath: "",
  replaceOriginal: false,
  faststart: true,
  companionSubtitles: [],
  bannerDismissed: false,
  past: [],
  future: [],
};

export function mediaInfoToTracks(info: MediaInfo): TrackSpec[] {
  return info.streams
    .filter(
      (s) =>
        !s.isAttachedPic &&
        (s.trackType === "video" ||
          s.trackType === "audio" ||
          s.trackType === "subtitle")
    )
    .map((s) => ({
      id: makeTrackId(`orig-${s.index}`),
      enabled: true,
      isOriginal: true,
      sourcePath: info.path,
      sourceStreamIndex: s.index,
      trackType: s.trackType,
      codecName: s.codecName,
      title: s.title ?? null,
      language: s.language ?? "und",
      isDefault: s.isDefault,
      isForced: s.isForced,
      isHearingImpaired: s.isHearingImpaired,
      delayMs: 0,
      audioAction: s.trackType === "audio" ? { kind: "copy" } : null,
      subtitleMode: s.trackType === "subtitle" ? "soft" : null,
      width: s.width ?? null,
      height: s.height ?? null,
      channels: s.channels ?? null,
      channelLayout: s.channelLayout ?? null,
      bitRate: s.bitRate ?? null,
      sampleRate: s.sampleRate ?? null,
      fps: s.fps ?? null,
    }));
}

type Action =
  | {
      type: "LOAD_PROJECT";
      info: MediaInfo;
      container: ContainerFormat;
      defaultOutputDir?: string | null;
      faststart: boolean;
      companions: CompanionSubtitle[];
    }
  | { type: "SET_COMPANIONS"; companions: CompanionSubtitle[] }
  | { type: "SET_TRACKS"; tracks: TrackSpec[] }
  | { type: "UPDATE_TRACK"; id: string; patch: Partial<TrackSpec> }
  | { type: "REORDER_TRACKS"; fromIndex: number; toIndex: number }
  | { type: "ADD_TRACKS"; tracks: TrackSpec[] }
  | { type: "REMOVE_TRACK"; id: string }
  | { type: "EXCLUDE_TRACK_IDS"; ids: string[] }
  | { type: "UPDATE_METADATA"; patch: Partial<MediaMetadata> }
  | { type: "SET_ARTWORK_PATH"; path: string | null }
  | { type: "SET_CHAPTERS"; chapters: Chapter[] }
  | { type: "ADD_CHAPTER"; chapter: Chapter }
  | { type: "UPDATE_CHAPTER"; id: string; patch: Partial<Chapter> }
  | { type: "REMOVE_CHAPTER"; id: string }
  | { type: "INSERT_INTRO_CHAPTER" }
  | { type: "SET_CONTAINER"; container: ContainerFormat }
  | { type: "SET_OUTPUT_PATH"; path: string }
  | { type: "SET_REPLACE_ORIGINAL"; replace: boolean }
  | { type: "SET_FASTSTART"; faststart: boolean }
  | { type: "DISMISS_BANNER" }
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "CLEAR" };

function pushHistory(state: ProjectState, nextTracks: TrackSpec[]): ProjectState {
  const past = [...state.past, state.tracks];
  if (past.length > MAX_HISTORY) {
    past.splice(0, past.length - MAX_HISTORY);
  }
  return {
    ...state,
    tracks: nextTracks,
    past,
    future: [],
  };
}

function projectReducer(state: ProjectState, action: Action): ProjectState {
  switch (action.type) {
    case "LOAD_PROJECT": {
      const tracks = mediaInfoToTracks(action.info);
      const outputPath = buildDefaultOutputPath(
        action.info.path,
        action.container,
        action.defaultOutputDir
      );
      return {
        mediaInfo: action.info,
        tracks,
        metadata: { ...action.info.metadata },
        metadataDirty: false,
        artworkPath: null,
        chapters: action.info.chapters.map((c) => ({ ...c })),
        chaptersDirty: false,
        outputContainer: action.container,
        outputPath,
        replaceOriginal: false,
        faststart: action.faststart,
        companionSubtitles: action.companions,
        bannerDismissed: false,
        past: [],
        future: [],
      };
    }
    case "SET_COMPANIONS":
      return {
        ...state,
        companionSubtitles: action.companions,
        bannerDismissed: false,
      };
    case "SET_TRACKS":
      return pushHistory(state, action.tracks);
    case "UPDATE_TRACK": {
      const next = state.tracks.map((t) =>
        t.id === action.id ? { ...t, ...action.patch } : t
      );
      return pushHistory(state, next);
    }
    case "REORDER_TRACKS": {
      const { fromIndex, toIndex } = action;
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.tracks.length ||
        toIndex >= state.tracks.length
      ) {
        return state;
      }
      const next = [...state.tracks];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return pushHistory(state, next);
    }
    case "ADD_TRACKS":
      if (action.tracks.length === 0) return state;
      return pushHistory(state, [...state.tracks, ...action.tracks]);
    case "REMOVE_TRACK":
      return pushHistory(
        state,
        state.tracks.filter((t) => t.id !== action.id)
      );
    case "EXCLUDE_TRACK_IDS": {
      if (action.ids.length === 0) return state;
      const idSet = new Set(action.ids);
      const next = state.tracks.map((t) =>
        idSet.has(t.id) ? { ...t, enabled: false } : t
      );
      return pushHistory(state, next);
    }
    case "UPDATE_METADATA":
      return {
        ...state,
        metadata: { ...state.metadata, ...action.patch },
        metadataDirty: true,
      };
    case "SET_ARTWORK_PATH":
      return {
        ...state,
        artworkPath: action.path,
      };
    case "SET_CHAPTERS":
      return {
        ...state,
        chapters: action.chapters,
        chaptersDirty: true,
      };
    case "ADD_CHAPTER":
      return {
        ...state,
        chapters: [...state.chapters, action.chapter].sort(
          (a, b) => a.startMs - b.startMs
        ),
        chaptersDirty: true,
      };
    case "UPDATE_CHAPTER":
      return {
        ...state,
        chapters: state.chapters.map((c) =>
          c.id === action.id ? { ...c, ...action.patch } : c
        ),
        chaptersDirty: true,
      };
    case "REMOVE_CHAPTER":
      return {
        ...state,
        chapters: state.chapters.filter((c) => c.id !== action.id),
        chaptersDirty: true,
      };
    case "INSERT_INTRO_CHAPTER": {
      const hasZero = state.chapters.some((c) => c.startMs === 0);
      if (hasZero) return state;
      const intro: Chapter = {
        id: makeTrackId("ch"),
        title: "Intro",
        startMs: 0,
        endMs: null,
      };
      return {
        ...state,
        chapters: [intro, ...state.chapters].sort(
          (a, b) => a.startMs - b.startMs
        ),
        chaptersDirty: true,
      };
    }
    case "SET_CONTAINER": {
      const nextPath = state.outputPath
        ? replaceOutputExtension(state.outputPath, action.container)
        : state.mediaInfo
          ? buildDefaultOutputPath(state.mediaInfo.path, action.container)
          : "";
      const canReplace =
        state.mediaInfo?.container === action.container && state.replaceOriginal;
      return {
        ...state,
        outputContainer: action.container,
        outputPath: nextPath,
        replaceOriginal: canReplace,
      };
    }
    case "SET_OUTPUT_PATH":
      return { ...state, outputPath: action.path, replaceOriginal: false };
    case "SET_REPLACE_ORIGINAL":
      return { ...state, replaceOriginal: action.replace };
    case "SET_FASTSTART":
      return { ...state, faststart: action.faststart };
    case "DISMISS_BANNER":
      return { ...state, bannerDismissed: true };
    case "UNDO": {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return {
        ...state,
        tracks: previous,
        past: state.past.slice(0, -1),
        future: [state.tracks, ...state.future].slice(0, MAX_HISTORY),
      };
    }
    case "REDO": {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      return {
        ...state,
        tracks: next,
        past: [...state.past, state.tracks].slice(-MAX_HISTORY),
        future: state.future.slice(1),
      };
    }
    case "CLEAR":
      return initialState;
  }
}

export function useProjectStore() {
  const [state, dispatch] = useReducer(projectReducer, initialState);

  const loadProject = useCallback(
    (
      info: MediaInfo,
      container: ContainerFormat,
      defaultOutputDir: string | null | undefined,
      faststart: boolean,
      companions: CompanionSubtitle[]
    ) =>
      dispatch({
        type: "LOAD_PROJECT",
        info,
        container,
        defaultOutputDir,
        faststart,
        companions,
      }),
    []
  );

  const setCompanions = useCallback(
    (companions: CompanionSubtitle[]) =>
      dispatch({ type: "SET_COMPANIONS", companions }),
    []
  );

  const updateTrack = useCallback(
    (id: string, patch: Partial<TrackSpec>) =>
      dispatch({ type: "UPDATE_TRACK", id, patch }),
    []
  );

  const reorderTracks = useCallback(
    (fromIndex: number, toIndex: number) =>
      dispatch({ type: "REORDER_TRACKS", fromIndex, toIndex }),
    []
  );

  const addTracks = useCallback(
    (tracks: TrackSpec[]) => dispatch({ type: "ADD_TRACKS", tracks }),
    []
  );

  const removeTrack = useCallback(
    (id: string) => dispatch({ type: "REMOVE_TRACK", id }),
    []
  );

  const excludeTrackIds = useCallback(
    (ids: string[]) => dispatch({ type: "EXCLUDE_TRACK_IDS", ids }),
    []
  );

  const updateMetadata = useCallback(
    (patch: Partial<MediaMetadata>) =>
      dispatch({ type: "UPDATE_METADATA", patch }),
    []
  );

  const setArtworkPath = useCallback(
    (path: string | null) => dispatch({ type: "SET_ARTWORK_PATH", path }),
    []
  );

  const setChapters = useCallback(
    (chapters: Chapter[]) => dispatch({ type: "SET_CHAPTERS", chapters }),
    []
  );

  const addChapter = useCallback(
    (chapter: Chapter) => dispatch({ type: "ADD_CHAPTER", chapter }),
    []
  );

  const updateChapter = useCallback(
    (id: string, patch: Partial<Chapter>) =>
      dispatch({ type: "UPDATE_CHAPTER", id, patch }),
    []
  );

  const removeChapter = useCallback(
    (id: string) => dispatch({ type: "REMOVE_CHAPTER", id }),
    []
  );

  const insertIntroChapter = useCallback(
    () => dispatch({ type: "INSERT_INTRO_CHAPTER" }),
    []
  );

  const setOutputContainer = useCallback(
    (container: ContainerFormat) =>
      dispatch({ type: "SET_CONTAINER", container }),
    []
  );

  const setOutputPath = useCallback(
    (path: string) => dispatch({ type: "SET_OUTPUT_PATH", path }),
    []
  );

  const setReplaceOriginal = useCallback(
    (replace: boolean) => dispatch({ type: "SET_REPLACE_ORIGINAL", replace }),
    []
  );

  const setFaststart = useCallback(
    (faststart: boolean) => dispatch({ type: "SET_FASTSTART", faststart }),
    []
  );

  const dismissBanner = useCallback(
    () => dispatch({ type: "DISMISS_BANNER" }),
    []
  );

  const undo = useCallback(() => dispatch({ type: "UNDO" }), []);
  const redo = useCallback(() => dispatch({ type: "REDO" }), []);
  const clearProject = useCallback(() => dispatch({ type: "CLEAR" }), []);

  return {
    state,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    loadProject,
    setCompanions,
    updateTrack,
    reorderTracks,
    addTracks,
    removeTrack,
    excludeTrackIds,
    updateMetadata,
    setArtworkPath,
    setChapters,
    addChapter,
    updateChapter,
    removeChapter,
    insertIntroChapter,
    setOutputContainer,
    setOutputPath,
    setReplaceOriginal,
    setFaststart,
    dismissBanner,
    undo,
    redo,
    clearProject,
  };
}
