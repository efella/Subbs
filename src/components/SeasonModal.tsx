import {
  AlertTriangle,
  CheckCircle2,
  FolderOpen,
  Layers,
  ListPlus,
  Palette,
  Play,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { openFolderDialog, scanSeasonFolder } from "../lib/tauri";
import type {
  BurnInStyle,
  SeasonBuildRequest,
  SeasonMatchRow,
  SubtitleMode,
} from "../types/ipc";
import { BurnInStyleModal } from "./BurnInStyleModal";

interface SeasonModalProps {
  initialFolder?: string | null;
  defaultContainer: string;
  defaultOutputDir?: string | null;
  defaultFaststart: boolean;
  defaultAutoUtf8: boolean;
  onClose: () => void;
  onQueue: (req: SeasonBuildRequest, autoStart: boolean) => Promise<void>;
}

export function SeasonModal({
  initialFolder,
  defaultContainer,
  defaultOutputDir,
  defaultFaststart,
  defaultAutoUtf8,
  onClose,
  onQueue,
}: SeasonModalProps) {
  const [folderPath, setFolderPath] = useState(initialFolder ?? "");
  const [rows, setRows] = useState<SeasonMatchRow[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [scanning, setScanning] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [outputContainer, setOutputContainer] = useState(defaultContainer || "keep");
  const [outputDir, setOutputDir] = useState(defaultOutputDir ?? "");
  const [faststart, setFaststart] = useState(defaultFaststart);
  const [setFirstSubDefault, setSetFirstSubDefault] = useState(true);
  const [subtitleMode, setSubtitleMode] = useState<SubtitleMode>("soft");
  const [burnInStyle, setBurnInStyle] = useState<BurnInStyle | null>(null);
  const [showStyleModal, setShowStyleModal] = useState(false);
  const [replaceOriginal, setReplaceOriginal] = useState(false);

  const scan = async (dir: string) => {
    if (!dir.trim()) return;
    setScanning(true);
    try {
      const matched = await scanSeasonFolder(dir);
      setRows(matched);
      setSelected(
        new Set(
          matched.filter((r) => !r.missingSubtitle).map((r) => r.videoPath)
        )
      );
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (initialFolder) {
      scan(initialFolder);
    }
  }, [initialFolder]);

  const handleBrowseFolder = async () => {
    const dir = await openFolderDialog("Select TV Season Folder");
    if (!dir) return;
    setFolderPath(dir);
    await scan(dir);
  };

  const handleBrowseOutputDir = async () => {
    const dir = await openFolderDialog("Select Output Folder");
    if (dir) setOutputDir(dir);
  };

  const toggleRow = (videoPath: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(videoPath)) next.delete(videoPath);
      else next.add(videoPath);
      return next;
    });
  };

  const missingCount = rows.filter((r) => r.missingSubtitle).length;
  const selectedRows = rows.filter((r) => selected.has(r.videoPath));

  const submit = async (autoStart: boolean) => {
    if (selectedRows.length === 0) return;
    setSubmitting(true);
    try {
      await onQueue(
        {
          episodes: selectedRows.map((r) => ({
            videoPath: r.videoPath,
            subtitles: r.subtitles,
          })),
          outputContainer,
          outputDir: outputDir.trim() || null,
          replaceOriginal,
          faststart,
          setFirstSubDefault,
          autoUtf8Subtitles: defaultAutoUtf8,
          subtitleMode,
          burnInStyle: subtitleMode === "burnIn" ? burnInStyle : null,
        },
        autoStart
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-4xl bg-[#1E1E1E] border border-[#383838] rounded-[4px] shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
        <div className="h-10 px-3 flex items-center justify-between border-b border-[#383838] bg-[#262626] shrink-0">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#E59A38]" />
            <span className="text-[12px] font-semibold text-[#E6E6E6]">
              Batch Season Auto-Embedder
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

        {/* Folder Picker */}
        <div className="px-3 py-2.5 flex items-center gap-2 border-b border-[#383838] bg-[#1E1E1E] shrink-0">
          <input
            type="text"
            value={folderPath}
            readOnly
            placeholder="Select a TV season folder containing episodes and subs/..."
            className="flex-1 h-7 px-2 rounded-[3px] bg-[#262626] border border-[#383838] text-[11px] font-mono-tabular text-[#D4D4D4] outline-none"
          />
          <button
            type="button"
            onClick={handleBrowseFolder}
            className="h-7 px-3 flex items-center gap-1.5 rounded-[3px] text-[11px] font-medium bg-[#262626] hover:bg-[#2E2E2E] text-[#E6E6E6] border border-[#383838] cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[#E59A38]" />
            Browse Folder
          </button>
        </div>

        {/* Options */}
        <div className="px-3 py-2 flex items-center gap-3 flex-wrap border-b border-[#383838] bg-[#181818] text-[11px] shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[#A3A3A3]">Output:</span>
            <select
              value={outputContainer}
              onChange={(e) => setOutputContainer(e.target.value)}
              className="h-6 px-1.5 rounded-[3px] bg-[#262626] border border-[#383838] text-[#E6E6E6] font-mono-tabular outline-none"
            >
              <option value="keep">Keep Original</option>
              <option value="mkv">.mkv</option>
              <option value="mp4">.mp4</option>
              <option value="m4v">.m4v</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[#A3A3A3]">Subtitles:</span>
            <select
              value={subtitleMode}
              onChange={(e) => setSubtitleMode(e.target.value as SubtitleMode)}
              className="h-6 px-1.5 rounded-[3px] bg-[#262626] border border-[#383838] text-[#E6E6E6] outline-none"
            >
              <option value="soft">CC Menu (Lossless)</option>
              <option value="burnIn">Burn-In (Hardcode)</option>
            </select>
            {subtitleMode === "burnIn" && (
              <button
                type="button"
                onClick={() => setShowStyleModal(true)}
                className="h-6 px-2 flex items-center gap-1 rounded-[3px] bg-[#262626] hover:bg-[#2E2E2E] text-[#E59A38] border border-[#E59A38]/50 text-[11px] cursor-pointer"
              >
                <Palette className="w-3 h-3" />
                {burnInStyle ? `${burnInStyle.fontSize}px` : "Style..."}
              </button>
            )}
          </div>

          <label className="flex items-center gap-1 text-[#D4D4D4] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={setFirstSubDefault}
              onChange={(e) => setSetFirstSubDefault(e.target.checked)}
              className="accent-[#E59A38]"
            />
            Set 1st sub Default
          </label>

          <label className="flex items-center gap-1 text-[#D4D4D4] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={faststart}
              onChange={(e) => setFaststart(e.target.checked)}
              className="accent-[#E59A38]"
            />
            faststart (MP4)
          </label>

          <label
            className={`flex items-center gap-1 px-1.5 h-6 rounded-[3px] border cursor-pointer select-none ${
              replaceOriginal
                ? "bg-[#E59A38]/15 border-[#E59A38]/60 text-[#E59A38]"
                : "bg-[#262626] border-[#383838] text-[#A3A3A3]"
            }`}
          >
            <input
              type="checkbox"
              checked={replaceOriginal}
              onChange={(e) => setReplaceOriginal(e.target.checked)}
              className="accent-[#E59A38]"
            />
            Replace Original
          </label>

          {!replaceOriginal && (
            <button
              type="button"
              onClick={handleBrowseOutputDir}
              className="h-6 px-2 ml-auto rounded-[3px] bg-[#262626] hover:bg-[#2E2E2E] text-[#A3A3A3] border border-[#383838] font-mono-tabular truncate max-w-[200px] cursor-pointer"
              title={outputDir || "Default: same folder as source"}
            >
              {outputDir ? outputDir : "Output: same folder"}
            </button>
          )}
        </div>

        {/* Matched Table */}
        <div className="flex-1 overflow-auto min-h-0">
          {scanning ? (
            <div className="py-12 text-center text-[12px] text-[#A3A3A3]">
              Scanning episodes and companion subtitles...
            </div>
          ) : rows.length === 0 ? (
            <div className="py-12 text-center text-[12px] text-[#737373]">
              {folderPath
                ? "No video files found in this folder."
                : "Choose a season folder to preview matched episode/subtitle pairs."}
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 bg-[#262626] border-b border-[#383838] text-[10px] uppercase tracking-wider text-[#A3A3A3]">
                <tr className="h-7">
                  <th className="w-10 px-2.5">Use</th>
                  <th className="w-20 px-2">Episode</th>
                  <th className="px-2">Video File</th>
                  <th className="px-2">Matched Subtitles</th>
                  <th className="w-28 px-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isChecked = selected.has(row.videoPath);
                  return (
                    <tr
                      key={row.videoPath}
                      className="h-9 border-b border-[#383838]/60 hover:bg-[#2E2E2E]/40 text-[11px]"
                    >
                      <td className="px-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleRow(row.videoPath)}
                          className="accent-[#E59A38] w-3.5 h-3.5 cursor-pointer"
                        />
                      </td>
                      <td className="px-2 font-mono-tabular font-medium text-[#E59A38]">
                        {row.episodeKey}
                      </td>
                      <td
                        className="px-2 font-mono-tabular text-[#E6E6E6] truncate max-w-[260px]"
                        title={row.videoFileName}
                      >
                        {row.videoFileName}
                      </td>
                      <td className="px-2">
                        {row.subtitles.length === 0 ? (
                          <span className="text-[#737373]">None</span>
                        ) : (
                          <div className="flex items-center gap-1 flex-wrap py-1">
                            {row.subtitles.map((s) => (
                              <span
                                key={s.path}
                                title={s.path}
                                className="px-1.5 py-0.5 rounded-[2px] text-[10px] font-mono-tabular bg-[#262626] border border-[#383838] text-[#D4D4D4]"
                              >
                                {(s.language ?? "und").toUpperCase()}
                                {s.isForced ? " FRC" : ""}
                                {s.isHearingImpaired ? " SDH" : ""} · .{s.extension}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-2">
                        {row.missingSubtitle ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-[#F85149]">
                            <AlertTriangle className="w-3 h-3" />
                            Missing sub
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono-tabular text-[#3FB950]">
                            <CheckCircle2 className="w-3 h-3" />
                            Matched ({row.subtitles.length})
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="h-11 px-3 flex items-center justify-between border-t border-[#383838] bg-[#262626] shrink-0">
          <span className="text-[11px] font-mono-tabular text-[#A3A3A3]">
            {selectedRows.length} of {rows.length} episodes selected
            {missingCount > 0 ? ` · ${missingCount} missing subtitle` : ""}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-7 px-3 rounded-[3px] text-[12px] bg-[#1E1E1E] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedRows.length === 0 || submitting}
              onClick={() => submit(false)}
              className="h-7 px-3 flex items-center gap-1.5 rounded-[3px] text-[12px] bg-[#1E1E1E] hover:bg-[#2E2E2E] text-[#E6E6E6] border border-[#383838] disabled:opacity-40 cursor-pointer"
            >
              <ListPlus className="w-3.5 h-3.5 text-[#A3A3A3]" />
              Queue {selectedRows.length}
            </button>
            <button
              type="button"
              disabled={selectedRows.length === 0 || submitting}
              onClick={() => submit(true)}
              className="h-7 px-3 flex items-center gap-1.5 rounded-[3px] text-[12px] font-semibold bg-[#E59A38] hover:bg-[#EEAB51] text-[#181818] disabled:opacity-40 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {submitting ? "Queueing..." : "Queue & Start"}
            </button>
          </div>
        </div>
      </div>

      {showStyleModal && (
        <BurnInStyleModal
          initialStyle={burnInStyle}
          trackLabel="Season Batch Default"
          onApply={(next) => {
            setBurnInStyle(next);
            setShowStyleModal(false);
          }}
          onCancel={() => setShowStyleModal(false)}
        />
      )}
    </div>
  );
}
