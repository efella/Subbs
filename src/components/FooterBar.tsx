import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderOpen,
  ListPlus,
  Play,
  Square,
  Terminal,
  X,
} from "lucide-react";
import { useState } from "react";
import { baseName, formatEta } from "../lib/format";
import type {
  ContainerFormat,
  JobStatus,
  MuxPlanPreview,
  MuxProgress,
} from "../types/ipc";

export interface ActiveExportState {
  jobId: string | null;
  status: JobStatus | null;
  progress: MuxProgress | null;
  outputPath: string | null;
  error: string | null;
  logs: string[];
}

interface FooterBarProps {
  hasProject: boolean;
  outputContainer: ContainerFormat;
  outputPath: string;
  replaceOriginal: boolean;
  canReplaceOriginal: boolean;
  faststart: boolean;
  planPreview: MuxPlanPreview | null;
  exportState: ActiveExportState;
  canExport: boolean;
  onChangeContainer: (c: ContainerFormat) => void;
  onToggleFaststart: (v: boolean) => void;
  onToggleReplaceOriginal: (v: boolean) => void;
  onPickOutputPath: () => void;
  onAddToQueue: () => void;
  onExport: () => void;
  onCancelExport: () => void;
  onDismissStatus: () => void;
  onOpenOutputFolder: (path: string) => void;
}

export function FooterBar({
  hasProject,
  outputContainer,
  outputPath,
  replaceOriginal,
  canReplaceOriginal,
  faststart,
  planPreview,
  exportState,
  canExport,
  onChangeContainer,
  onToggleFaststart,
  onToggleReplaceOriginal,
  onPickOutputPath,
  onAddToQueue,
  onExport,
  onCancelExport,
  onDismissStatus,
  onOpenOutputFolder,
}: FooterBarProps) {
  const [showCommand, setShowCommand] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [copied, setCopied] = useState(false);

  const isMp4Family = outputContainer === "mp4" || outputContainer === "m4v";
  const isRunning = exportState.status === "running";

  const copyCommand = async () => {
    if (!planPreview?.displayCommand) return;
    try {
      await navigator.clipboard.writeText(planPreview.displayCommand);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard blocked
    }
  };

  return (
    <footer className="shrink-0 bg-[#1E1E1E] border-t border-[#383838] flex flex-col">
      {/* Collapsible FFmpeg Command Preview Drawer */}
      {showCommand && hasProject && (
        <div className="bg-[#141414] border-b border-[#383838] px-3 py-2 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A3A3A3] flex items-center gap-1.5">
              <Terminal className="w-3 h-3 text-[#E59A38]" />
              Preview FFmpeg Command
            </span>
            <button
              type="button"
              onClick={copyCommand}
              className="h-5 px-2 flex items-center gap-1 rounded-[2px] text-[10px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-[#3FB950]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  Copy
                </>
              )}
            </button>
          </div>
          <pre className="m-0 p-2 rounded-[3px] bg-[#181818] border border-[#383838] text-[11px] font-mono-tabular text-[#D4D4D4] whitespace-pre-wrap break-all max-h-28 overflow-auto">
            {planPreview?.displayCommand || "No command generated."}
          </pre>
        </div>
      )}

      {/* Optional live stderr log drawer */}
      {showLogs && exportState.logs.length > 0 && (
        <div className="bg-[#141414] border-b border-[#383838] px-3 py-2">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#A3A3A3]">
              FFmpeg Output Log
            </span>
            <button
              type="button"
              onClick={() => setShowLogs(false)}
              className="text-[#737373] hover:text-[#E6E6E6] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <pre className="m-0 p-2 rounded-[3px] bg-[#181818] border border-[#383838] text-[10px] font-mono-tabular text-[#A3A3A3] max-h-28 overflow-auto whitespace-pre-wrap">
            {exportState.logs.slice(-80).join("\n")}
          </pre>
        </div>
      )}

      {/* Active export progress strip */}
      {isRunning && (
        <div className="px-3 py-1.5 border-b border-[#383838] bg-[#181818] flex items-center gap-3">
          <div className="flex-1 h-2 bg-[#262626] rounded-[2px] overflow-hidden border border-[#383838]">
            <div
              className="h-full bg-[#E59A38] transition-all duration-150"
              style={{
                width: `${Math.min(100, Math.max(2, exportState.progress?.percent ?? 0))}%`,
              }}
            />
          </div>
          <span className="text-[11px] font-mono-tabular text-[#E6E6E6] shrink-0">
            {(exportState.progress?.percent ?? 0).toFixed(1)}%
            {exportState.progress?.speed
              ? ` · ${exportState.progress.speed}`
              : ""}
            {` · ETA ${formatEta(exportState.progress?.etaSecs)}`}
          </span>
          <button
            type="button"
            onClick={() => setShowLogs((v) => !v)}
            className="h-6 px-2 rounded-[3px] text-[11px] bg-[#262626] hover:bg-[#2E2E2E] text-[#A3A3A3] border border-[#383838] cursor-pointer"
          >
            Logs
          </button>
          <button
            type="button"
            onClick={onCancelExport}
            className="h-6 px-2.5 flex items-center gap-1 rounded-[3px] text-[11px] font-medium bg-[#F85149]/15 hover:bg-[#F85149]/25 text-[#F85149] border border-[#F85149]/50 cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" />
            Cancel
          </button>
        </div>
      )}

      {/* Done / Failed / Cancelled banner */}
      {!isRunning && exportState.status && (
        <div
          className={`px-3 py-1.5 border-b border-[#383838] flex items-center justify-between gap-2 text-[11px] ${
            exportState.status === "done"
              ? "bg-[#3FB950]/10 text-[#3FB950]"
              : exportState.status === "cancelled"
                ? "bg-[#262626] text-[#A3A3A3]"
                : "bg-[#F85149]/10 text-[#F85149]"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium shrink-0">
              {exportState.status === "done"
                ? "Export complete"
                : exportState.status === "cancelled"
                  ? "Export cancelled (temp files removed)"
                  : "Export failed"}
            </span>
            {exportState.outputPath && (
              <span className="font-mono-tabular text-[#D4D4D4] truncate">
                {exportState.outputPath}
              </span>
            )}
            {exportState.error && (
              <span className="truncate text-[#E6E6E6]/90">
                {exportState.error}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {exportState.logs.length > 0 && (
              <button
                type="button"
                onClick={() => setShowLogs((v) => !v)}
                className="h-5 px-2 rounded-[2px] text-[10px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer"
              >
                Logs
              </button>
            )}
            {exportState.status === "done" && exportState.outputPath && (
              <button
                type="button"
                onClick={() => onOpenOutputFolder(exportState.outputPath!)}
                className="h-5 px-2 flex items-center gap-1 rounded-[2px] text-[10px] bg-[#262626] hover:bg-[#2E2E2E] text-[#E6E6E6] border border-[#383838] cursor-pointer"
              >
                <FolderOpen className="w-3 h-3" />
                Open Output Folder
              </button>
            )}
            <button
              type="button"
              onClick={onDismissStatus}
              className="w-5 h-5 flex items-center justify-center rounded-[2px] hover:bg-[#2E2E2E] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Power-User Footer */}
      <div className="h-11 px-3 flex items-center justify-between gap-2">
        {/* Left: summary pill + command preview toggle */}
        <div className="flex items-center gap-2 min-w-0">
          {hasProject && planPreview ? (
            <div
              className={`px-2 py-0.5 rounded-[3px] border text-[11px] font-mono-tabular truncate ${
                planPreview.hasBlockingErrors
                  ? "bg-[#F85149]/12 border-[#F85149]/40 text-[#F85149]"
                  : planPreview.summaryPills.some((p) => p.includes("→"))
                    ? "bg-[#E59A38]/10 border-[#E59A38]/35 text-[#E59A38]"
                    : "bg-[#3FB950]/10 border-[#3FB950]/35 text-[#3FB950]"
              }`}
            >
              {planPreview.summaryPills.join(" · ")}
            </div>
          ) : (
            <span className="text-[11px] text-[#737373]">
              No file loaded
            </span>
          )}

          {hasProject && (
            <button
              type="button"
              onClick={() => setShowCommand((v) => !v)}
              className="h-6 px-2 flex items-center gap-1 rounded-[3px] text-[11px] text-[#A3A3A3] hover:text-[#E6E6E6] bg-[#262626] hover:bg-[#2E2E2E] border border-[#383838] cursor-pointer shrink-0"
            >
              <Terminal className="w-3 h-3" />
              <span>Preview FFmpeg Command</span>
              {showCommand ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronUp className="w-3 h-3" />
              )}
            </button>
          )}
        </div>

        {/* Right: Container, Faststart, Replace Original, Output Path, Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {hasProject && (
            <>
              <select
                value={outputContainer}
                onChange={(e) =>
                  onChangeContainer(e.target.value as ContainerFormat)
                }
                disabled={isRunning}
                className="h-7 px-1.5 rounded-[3px] bg-[#262626] border border-[#383838] text-[11px] font-mono-tabular text-[#E6E6E6] outline-none focus:border-[#E59A38] cursor-pointer"
                title="Output container format"
              >
                <option value="mkv">.mkv</option>
                <option value="mp4">.mp4</option>
                <option value="m4v">.m4v</option>
              </select>

              {isMp4Family && (
                <label className="flex items-center gap-1 text-[11px] text-[#A3A3A3] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={faststart}
                    disabled={isRunning}
                    onChange={(e) => onToggleFaststart(e.target.checked)}
                    className="accent-[#E59A38] cursor-pointer"
                  />
                  <span>faststart</span>
                </label>
              )}

              <label
                className={`flex items-center gap-1 px-1.5 h-7 rounded-[3px] border text-[11px] select-none ${
                  canReplaceOriginal
                    ? "cursor-pointer"
                    : "opacity-40 cursor-not-allowed"
                } ${
                  replaceOriginal
                    ? "bg-[#E59A38]/15 border-[#E59A38]/60 text-[#E59A38]"
                    : "bg-[#262626] border-[#383838] text-[#A3A3A3]"
                }`}
                title="Atomically replace the original file only after ffmpeg exits with code 0"
              >
                <input
                  type="checkbox"
                  checked={replaceOriginal}
                  disabled={!canReplaceOriginal || isRunning}
                  onChange={(e) => onToggleReplaceOriginal(e.target.checked)}
                  className="accent-[#E59A38] cursor-pointer"
                />
                <span>Replace Original</span>
              </label>

              {!replaceOriginal && (
                <button
                  type="button"
                  onClick={onPickOutputPath}
                  disabled={isRunning}
                  title={outputPath}
                  className="h-7 px-2 max-w-[180px] rounded-[3px] bg-[#262626] hover:bg-[#2E2E2E] border border-[#383838] text-[11px] font-mono-tabular text-[#D4D4D4] truncate cursor-pointer"
                >
                  {outputPath ? baseName(outputPath) : "Save As..."}
                </button>
              )}
            </>
          )}

          <button
            type="button"
            disabled={!canExport || isRunning}
            onClick={onAddToQueue}
            className="h-7 px-2.5 flex items-center gap-1.5 rounded-[3px] text-[12px] font-medium bg-[#262626] hover:bg-[#2E2E2E] text-[#E6E6E6] border border-[#383838] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            <ListPlus className="w-3.5 h-3.5 text-[#A3A3A3]" />
            <span>Add to Queue</span>
          </button>

          <button
            type="button"
            disabled={!canExport || isRunning}
            onClick={onExport}
            className="h-7 px-3 flex items-center gap-1.5 rounded-[3px] text-[12px] font-semibold bg-[#E59A38] hover:bg-[#EEAB51] text-[#181818] disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Export / Save</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
