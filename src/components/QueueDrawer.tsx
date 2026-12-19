import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Pause,
  Play,
  Square,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useState } from "react";
import { formatEta } from "../lib/format";
import type { QueueJobState } from "../types/ipc";

interface QueueDrawerProps {
  open: boolean;
  items: QueueJobState[];
  onClose: () => void;
  onStart: () => void;
  onPause: () => void;
  onCancelCurrent: () => void;
  onRemove: (jobId: string) => void;
  onClearDone: () => void;
  onOpenFolder: (path: string) => void;
}

function statusPill(item: QueueJobState) {
  switch (item.status) {
    case "pending":
      return (
        <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular bg-[#262626] text-[#A3A3A3] border border-[#383838]">
          Pending
        </span>
      );
    case "running":
      return (
        <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular bg-[#E59A38]/20 text-[#E59A38] border border-[#E59A38]/50">
          Muxing {item.percent.toFixed(0)}%
        </span>
      );
    case "done":
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular bg-[#3FB950]/15 text-[#3FB950] border border-[#3FB950]/40">
          <CheckCircle2 className="w-3 h-3" />
          Done
        </span>
      );
    case "failed":
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular bg-[#F85149]/15 text-[#F85149] border border-[#F85149]/40">
          <XCircle className="w-3 h-3" />
          Failed
        </span>
      );
    case "cancelled":
      return (
        <span className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular bg-[#262626] text-[#A3A3A3] border border-[#383838]">
          Cancelled
        </span>
      );
  }
}

export function QueueDrawer({
  open,
  items,
  onClose,
  onStart,
  onPause,
  onCancelCurrent,
  onRemove,
  onClearDone,
  onOpenFolder,
}: QueueDrawerProps) {
  const [expandedLogs, setExpandedLogs] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hasPending = items.some((i) => i.status === "pending");
  const hasRunning = items.some((i) => i.status === "running");
  const hasFinished = items.some(
    (i) =>
      i.status === "done" || i.status === "failed" || i.status === "cancelled"
  );

  const toggleLog = (id: string) => {
    setExpandedLogs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/45" onClick={onClose}>
      <aside
        className="w-full max-w-[460px] h-full bg-[#1E1E1E] border-l border-[#383838] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="h-10 px-3 flex items-center justify-between border-b border-[#383838] bg-[#262626] shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-[12px] font-semibold text-[#E6E6E6]">
              Batch Queue
            </span>
            <span className="px-1.5 py-0 rounded-[2px] text-[10px] font-mono-tabular bg-[#181818] text-[#A3A3A3] border border-[#383838]">
              {items.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-[3px] text-[#A3A3A3] hover:text-[#E6E6E6] hover:bg-[#2E2E2E] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-3 py-2 flex items-center gap-1.5 flex-wrap border-b border-[#383838] bg-[#1E1E1E] shrink-0">
          <button
            type="button"
            disabled={!hasPending || hasRunning}
            onClick={onStart}
            className="h-6 px-2.5 flex items-center gap-1 rounded-[3px] text-[11px] font-semibold bg-[#E59A38] hover:bg-[#EEAB51] text-[#181818] disabled:opacity-40 cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            Start
          </button>
          <button
            type="button"
            disabled={!hasRunning}
            onClick={onPause}
            className="h-6 px-2.5 flex items-center gap-1 rounded-[3px] text-[11px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] disabled:opacity-40 cursor-pointer"
          >
            <Pause className="w-3 h-3" />
            Pause
          </button>
          <button
            type="button"
            disabled={!hasRunning}
            onClick={onCancelCurrent}
            className="h-6 px-2.5 flex items-center gap-1 rounded-[3px] text-[11px] bg-[#F85149]/15 hover:bg-[#F85149]/25 text-[#F85149] border border-[#F85149]/40 disabled:opacity-40 cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" />
            Cancel
          </button>
          <button
            type="button"
            disabled={!hasFinished}
            onClick={onClearDone}
            className="h-6 px-2.5 ml-auto rounded-[3px] text-[11px] bg-[#262626] hover:bg-[#2E2E2E] text-[#A3A3A3] border border-[#383838] disabled:opacity-40 cursor-pointer"
          >
            Clear Done
          </button>
        </div>

        {/* Job List */}
        <div className="flex-1 overflow-auto p-2 flex flex-col gap-2 min-h-0">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-6 gap-1.5">
              <div className="text-[12px] text-[#A3A3A3]">Queue is empty</div>
              <div className="text-[11px] text-[#737373]">
                Use &ldquo;Add to Queue&rdquo; or &ldquo;Batch Season&rdquo; to
                line up lossless remux jobs.
              </div>
            </div>
          ) : (
            items.map((item) => {
              const showLog = expandedLogs.has(item.jobId);
              return (
                <div
                  key={item.jobId}
                  className="bg-[#181818] border border-[#383838] rounded-[4px] p-2.5 flex flex-col gap-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className="text-[12px] font-medium text-[#E6E6E6] truncate font-mono-tabular"
                        title={item.outputPath}
                      >
                        {item.label}
                      </div>
                      <div
                        className="text-[10px] text-[#737373] truncate font-mono-tabular"
                        title={item.outputPath}
                      >
                        {item.outputPath}
                      </div>
                    </div>
                    {statusPill(item)}
                  </div>

                  {item.status === "running" && (
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-[#262626] rounded-[2px] overflow-hidden border border-[#383838]">
                        <div
                          className="h-full bg-[#E59A38] transition-all duration-150"
                          style={{
                            width: `${Math.min(100, Math.max(2, item.percent))}%`,
                          }}
                        />
                      </div>
                      <span className="text-[10px] font-mono-tabular text-[#A3A3A3] shrink-0">
                        {item.speed ? `${item.speed} · ` : ""}
                        ETA {formatEta(item.etaSecs)}
                      </span>
                    </div>
                  )}

                  {item.error && (
                    <div className="text-[11px] text-[#F85149] bg-[#F85149]/10 border border-[#F85149]/30 rounded-[3px] px-2 py-1 break-words">
                      {item.error}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => toggleLog(item.jobId)}
                      disabled={item.logs.length === 0}
                      className="h-5 px-1.5 flex items-center gap-1 rounded-[2px] text-[10px] text-[#A3A3A3] hover:text-[#E6E6E6] disabled:opacity-35 cursor-pointer"
                    >
                      {showLog ? (
                        <ChevronDown className="w-3 h-3" />
                      ) : (
                        <ChevronRight className="w-3 h-3" />
                      )}
                      Logs ({item.logs.length})
                    </button>

                    <div className="flex items-center gap-1">
                      {item.status === "done" && (
                        <button
                          type="button"
                          onClick={() => onOpenFolder(item.outputPath)}
                          className="h-5 px-1.5 flex items-center gap-1 rounded-[2px] text-[10px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer"
                        >
                          <FolderOpen className="w-3 h-3" />
                          Open Folder
                        </button>
                      )}
                      {item.status !== "running" && (
                        <button
                          type="button"
                          onClick={() => onRemove(item.jobId)}
                          className="h-5 w-5 flex items-center justify-center rounded-[2px] text-[#737373] hover:text-[#F85149] hover:bg-[#F85149]/15 cursor-pointer"
                          title="Remove from queue"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {showLog && item.logs.length > 0 && (
                    <pre className="m-0 p-2 rounded-[3px] bg-[#121212] border border-[#383838] text-[10px] font-mono-tabular text-[#A3A3A3] max-h-32 overflow-auto whitespace-pre-wrap">
                      {item.logs.slice(-60).join("\n")}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
