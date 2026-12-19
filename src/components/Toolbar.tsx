import {
  FolderOpen,
  Layers,
  ListVideo,
  Plus,
  Redo2,
  Settings,
  Undo2,
} from "lucide-react";
import { baseName, formatBytes, formatDurationMs } from "../lib/format";
import { shortcutLabel } from "../lib/platform";
import type { BinaryStatus, MediaInfo } from "../types/ipc";

interface ToolbarProps {
  mediaInfo: MediaInfo | null;
  binaryStatus: BinaryStatus | null;
  queueCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onOpen: () => void;
  onAddTracks: () => void;
  onBatchSeason: () => void;
  onToggleQueue: () => void;
  onOpenPreferences: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function Toolbar({
  mediaInfo,
  binaryStatus,
  queueCount,
  canUndo,
  canRedo,
  onOpen,
  onAddTracks,
  onBatchSeason,
  onToggleQueue,
  onOpenPreferences,
  onUndo,
  onRedo,
}: ToolbarProps) {
  const btnClass =
    "h-7 px-2.5 flex items-center gap-1.5 rounded-[3px] text-[12px] font-medium text-[#D4D4D4] bg-[#262626] hover:bg-[#2E2E2E] border border-[#383838] transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer";

  const iconBtnClass =
    "h-7 w-7 flex items-center justify-center rounded-[3px] text-[#A3A3A3] hover:text-[#E6E6E6] hover:bg-[#2E2E2E] border border-transparent hover:border-[#383838] transition-colors disabled:opacity-30 disabled:pointer-events-none cursor-pointer";

  return (
    <header className="h-10 px-2.5 flex items-center justify-between gap-2 bg-[#1E1E1E] border-b border-[#383838] shrink-0">
      <div className="flex items-center gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 pr-2 mr-1 border-r border-[#383838]">
          <span className="inline-block w-2.5 h-2.5 rounded-[2px] bg-[#E59A38]" />
          <span className="font-semibold tracking-wider text-[11px] uppercase text-[#E6E6E6]">
            Subbs
          </span>
        </div>

        <button type="button" onClick={onOpen} className={btnClass} title={`Open video file (${shortcutLabel("O")})`}>
          <FolderOpen className="w-3.5 h-3.5 text-[#E59A38]" />
          <span>Open</span>
        </button>

        <button
          type="button"
          onClick={onAddTracks}
          disabled={!mediaInfo}
          className={btnClass}
          title="Import tracks from video, audio, or subtitle files"
        >
          <Plus className="w-3.5 h-3.5 text-[#A3A3A3]" />
          <span>Add Tracks</span>
        </button>

        <button
          type="button"
          onClick={onBatchSeason}
          className={btnClass}
          title="Batch Season Auto-Embedder"
        >
          <Layers className="w-3.5 h-3.5 text-[#A3A3A3]" />
          <span>Batch Season</span>
        </button>

        <button
          type="button"
          onClick={onToggleQueue}
          className={btnClass}
          title={`Show Queue (${shortcutLabel("J")})`}
        >
          <ListVideo className="w-3.5 h-3.5 text-[#A3A3A3]" />
          <span>Queue</span>
          {queueCount > 0 && (
            <span className="ml-0.5 px-1.5 py-0 rounded-[2px] bg-[#E59A38]/20 text-[#E59A38] text-[10px] font-mono-tabular leading-4">
              {queueCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenPreferences}
          className={btnClass}
          title={`Preferences (${shortcutLabel(",")})`}
        >
          <Settings className="w-3.5 h-3.5 text-[#A3A3A3]" />
          <span className="hidden xl:inline">Prefs</span>
        </button>

        <div className="flex items-center gap-0.5 pl-1.5 ml-0.5 border-l border-[#383838]">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className={iconBtnClass}
            title={`Undo track edit (${shortcutLabel("Z")})`}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className={iconBtnClass}
            title={`Redo track edit (${shortcutLabel("Y")})`}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 min-w-0 shrink">
        {mediaInfo && (
          <div
            className="hidden md:flex items-center gap-2 px-2 py-0.5 rounded-[3px] bg-[#181818] border border-[#383838] text-[11px] min-w-0 max-w-[380px]"
            title={mediaInfo.path}
          >
            <span className="text-[#E6E6E6] truncate">{baseName(mediaInfo.path)}</span>
            <span className="text-[#737373] shrink-0">·</span>
            <span className="text-[#A3A3A3] font-mono-tabular shrink-0">
              {formatDurationMs(mediaInfo.durationMs)}
            </span>
            <span className="text-[#737373] shrink-0">·</span>
            <span className="text-[#A3A3A3] font-mono-tabular shrink-0">
              {formatBytes(mediaInfo.sizeBytes)}
            </span>
          </div>
        )}

        <div
          className={`flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] border text-[11px] shrink-0 ${
            binaryStatus?.ready
              ? "bg-[#3FB950]/10 border-[#3FB950]/30 text-[#3FB950]"
              : "bg-[#F85149]/10 border-[#F85149]/40 text-[#F85149]"
          }`}
          title={binaryStatus?.message ?? "Checking ffmpeg..."}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              binaryStatus?.ready ? "bg-[#3FB950]" : "bg-[#F85149]"
            }`}
          />
          <span className="font-mono-tabular">
            {binaryStatus?.ready
              ? "ffmpeg ready"
              : binaryStatus
                ? "ffmpeg missing"
                : "probing..."}
          </span>
        </div>
      </div>
    </header>
  );
}
