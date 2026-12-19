import {
  CheckCircle2,
  Eye,
  EyeOff,
  FolderOpen,
  RefreshCw,
  Settings,
  X,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { isMacOs } from "../lib/platform";
import { openBinaryDialog, openFolderDialog } from "../lib/tauri";
import type { BinaryStatus, Preferences } from "../types/ipc";
import { LanguageSelect } from "./LanguageSelect";

interface PreferencesModalProps {
  prefs: Preferences;
  binaryStatus: BinaryStatus | null;
  onSave: (prefs: Preferences) => Promise<void>;
  onRedetectBinaries: () => Promise<void>;
  onClose: () => void;
}

export function PreferencesModal({
  prefs,
  binaryStatus,
  onSave,
  onRedetectBinaries,
  onClose,
}: PreferencesModalProps) {
  const [draft, setDraft] = useState<Preferences>({ ...prefs });
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [redetecting, setRedetecting] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        ...draft,
        defaultOutputDir: draft.defaultOutputDir?.trim() || null,
        ffmpegPath: draft.ffmpegPath?.trim() || null,
        ffprobePath: draft.ffprobePath?.trim() || null,
        tmdbApiKey: draft.tmdbApiKey?.trim() || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleRedetect = async () => {
    setRedetecting(true);
    try {
      await onRedetectBinaries();
    } finally {
      setRedetecting(false);
    }
  };

  const inputCls =
    "flex-1 h-7 px-2 rounded-[3px] bg-[#262626] border border-[#383838] focus:border-[#E59A38] text-[11px] font-mono-tabular text-[#E6E6E6] placeholder-[#525252] outline-none";
  const labelCls =
    "block text-[10px] font-semibold uppercase tracking-wider text-[#A3A3A3] mb-1";
  const browseBtnCls =
    "h-7 px-2.5 flex items-center gap-1 rounded-[3px] text-[11px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer shrink-0";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-xl bg-[#1E1E1E] border border-[#383838] rounded-[4px] shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        <div className="h-10 px-3 flex items-center justify-between border-b border-[#383838] bg-[#262626] shrink-0">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-[#E59A38]" />
            <span className="text-[12px] font-semibold text-[#E6E6E6]">
              Preferences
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

        <div className="flex-1 overflow-auto p-4 flex flex-col gap-5">
          {/* Binaries */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-[#383838] pb-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#E6E6E6]">
                FFmpeg &amp; FFprobe Binaries
              </span>
              <button
                type="button"
                disabled={redetecting}
                onClick={handleRedetect}
                className="h-6 px-2 flex items-center gap-1 rounded-[3px] text-[10px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 ${redetecting ? "animate-spin" : ""}`}
                />
                Re-detect
              </button>
            </div>

            <div
              className={`px-2.5 py-2 rounded-[3px] border text-[11px] flex items-start gap-2 ${
                binaryStatus?.ready
                  ? "bg-[#3FB950]/10 border-[#3FB950]/35 text-[#3FB950]"
                  : "bg-[#F85149]/10 border-[#F85149]/40 text-[#F85149]"
              }`}
            >
              {binaryStatus?.ready ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="font-medium font-mono-tabular">
                  {binaryStatus?.message ?? "Checking binaries..."}
                </div>
                {!binaryStatus?.ready && (
                  <div className="text-[10px] text-[#E6E6E6]/90 mt-1">
                    {isMacOs() ? (
                      <>
                        Install via Homebrew:{" "}
                        <code className="font-mono-tabular bg-[#181818] px-1 rounded-[2px]">
                          brew install ffmpeg
                        </code>{" "}
                        or browse manually below.
                      </>
                    ) : (
                      <>
                        Install via PowerShell:{" "}
                        <code className="font-mono-tabular bg-[#181818] px-1 rounded-[2px]">
                          winget install Gyan.FFmpeg
                        </code>{" "}
                        or browse manually below.
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className={labelCls}>ffmpeg path override (optional)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draft.ffmpegPath ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, ffmpegPath: e.target.value })
                  }
                  placeholder={binaryStatus?.ffmpeg?.path ?? "Auto-detected from PATH"}
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={async () => {
                    const p = await openBinaryDialog("ffmpeg");
                    if (p) setDraft({ ...draft, ffmpegPath: p });
                  }}
                  className={browseBtnCls}
                >
                  <FolderOpen className="w-3 h-3" />
                  Browse
                </button>
              </div>
            </div>

            <div>
              <label className={labelCls}>ffprobe path override (optional)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draft.ffprobePath ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, ffprobePath: e.target.value })
                  }
                  placeholder={binaryStatus?.ffprobe?.path ?? "Auto-detected from PATH"}
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={async () => {
                    const p = await openBinaryDialog("ffprobe");
                    if (p) setDraft({ ...draft, ffprobePath: p });
                  }}
                  className={browseBtnCls}
                >
                  <FolderOpen className="w-3 h-3" />
                  Browse
                </button>
              </div>
            </div>
          </section>

          {/* Defaults */}
          <section className="flex flex-col gap-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#E6E6E6] border-b border-[#383838] pb-1.5">
              Output &amp; Subtitle Defaults
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelCls}>Default Output Container</label>
                <select
                  value={draft.defaultContainer}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultContainer: e.target.value })
                  }
                  className="w-full h-7 px-2 rounded-[3px] bg-[#262626] border border-[#383838] focus:border-[#E59A38] text-[12px] text-[#E6E6E6] outline-none"
                >
                  <option value="keep">Keep Original</option>
                  <option value="mkv">.mkv</option>
                  <option value="mp4">.mp4</option>
                  <option value="m4v">.m4v</option>
                </select>
              </div>

              <div>
                <label className={labelCls}>Default Subtitle Language</label>
                <LanguageSelect
                  value={draft.defaultSubtitleLanguage}
                  onChange={(code) =>
                    setDraft({ ...draft, defaultSubtitleLanguage: code })
                  }
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>
                Default &ldquo;Save As&rdquo; Folder (optional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draft.defaultOutputDir ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, defaultOutputDir: e.target.value })
                  }
                  placeholder="Same folder as input video"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={async () => {
                    const p = await openFolderDialog(
                      "Select Default Output Folder"
                    );
                    if (p) setDraft({ ...draft, defaultOutputDir: p });
                  }}
                  className={browseBtnCls}
                >
                  <FolderOpen className="w-3 h-3" />
                  Browse
                </button>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[12px] text-[#D4D4D4] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draft.autoUtf8Subtitles}
                onChange={(e) =>
                  setDraft({ ...draft, autoUtf8Subtitles: e.target.checked })
                }
                className="accent-[#E59A38]"
              />
              Auto-normalize non-UTF-8 subtitles (Windows-1254 / CP1252 → UTF-8)
            </label>

            <label className="flex items-center gap-2 text-[12px] text-[#D4D4D4] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draft.faststart}
                onChange={(e) =>
                  setDraft({ ...draft, faststart: e.target.checked })
                }
                className="accent-[#E59A38]"
              />
              Apply <code className="font-mono-tabular text-[#E59A38]">-movflags +faststart</code>{" "}
              for MP4/M4V outputs
            </label>
          </section>

          {/* TMDB */}
          <section className="flex flex-col gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#E6E6E6] border-b border-[#383838] pb-1.5">
              Online Metadata (Optional)
            </div>
            <div>
              <label className={labelCls}>TMDB API Key or Read Access Token</label>
              <div className="flex items-center gap-1.5">
                <input
                  type={showKey ? "text" : "password"}
                  value={draft.tmdbApiKey ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, tmdbApiKey: e.target.value })
                  }
                  placeholder="Stored locally in your OS app-config JSON"
                  className={inputCls}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className={browseBtnCls}
                  title={showKey ? "Hide key" : "Show key"}
                >
                  {showKey ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
              <p className="text-[10px] text-[#737373] mt-1 m-0">
                Subbs never ships a hardcoded key. Get a free key at themoviedb.org to enable poster and tag lookup.
              </p>
            </div>
          </section>
        </div>

        <div className="h-11 px-3 flex items-center justify-end gap-2 border-t border-[#383838] bg-[#262626] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-7 px-3 rounded-[3px] text-[12px] bg-[#1E1E1E] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="h-7 px-3 rounded-[3px] text-[12px] font-semibold bg-[#E59A38] hover:bg-[#EEAB51] text-[#181818] disabled:opacity-40 cursor-pointer"
          >
            {saving ? "Saving..." : "Save Preferences"}
          </button>
        </div>
      </div>
    </div>
  );
}
