import {
  ArrowUpDown,
  Download,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  formatChapterMs,
  makeTrackId,
  parseChapterMs,
  stemName,
} from "../lib/format";
import {
  exportChaptersFile,
  importChaptersFile,
  openChaptersDialog,
  saveChaptersDialog,
} from "../lib/tauri";
import type { Chapter, MediaInfo } from "../types/ipc";

interface ChaptersTabProps {
  mediaInfo: MediaInfo | null;
  chapters: Chapter[];
  onSetChapters: (chapters: Chapter[]) => void;
  onAddChapter: (chapter: Chapter) => void;
  onUpdateChapter: (id: string, patch: Partial<Chapter>) => void;
  onRemoveChapter: (id: string) => void;
  onInsertIntro: () => void;
  onNotify: (msg: string) => void;
}

function TimestampInput({
  valueMs,
  onCommit,
}: {
  valueMs: number;
  onCommit: (nextMs: number) => void;
}) {
  const [draft, setDraft] = useState(formatChapterMs(valueMs));
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(formatChapterMs(valueMs));
    setInvalid(false);
  }, [valueMs]);

  const commit = () => {
    const parsed = parseChapterMs(draft);
    if (parsed === null) {
      setInvalid(true);
      setDraft(formatChapterMs(valueMs));
      return;
    }
    setInvalid(false);
    if (parsed !== valueMs) onCommit(parsed);
  };

  return (
    <input
      type="text"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        setInvalid(false);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className={`w-32 h-6 px-1.5 rounded-[3px] bg-[#262626] border text-[11px] font-mono-tabular text-[#E6E6E6] outline-none ${
        invalid
          ? "border-[#F85149]"
          : "border-[#383838] focus:border-[#E59A38]"
      }`}
    />
  );
}

export function ChaptersTab({
  mediaInfo,
  chapters,
  onSetChapters,
  onAddChapter,
  onUpdateChapter,
  onRemoveChapter,
  onInsertIntro,
  onNotify,
}: ChaptersTabProps) {
  if (!mediaInfo) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-[#737373] text-[12px]">
        Open a video file to view or edit chapters.
      </div>
    );
  }

  const hasIntro = chapters.some((c) => c.startMs === 0);

  const handleAdd = () => {
    const lastStart =
      chapters.length > 0 ? chapters[chapters.length - 1].startMs : -60_000;
    const nextMs = Math.min(
      mediaInfo.durationMs || lastStart + 60_000,
      Math.max(0, lastStart + 60_000)
    );
    onAddChapter({
      id: makeTrackId("ch"),
      title: `Chapter ${chapters.length + 1}`,
      startMs: nextMs,
      endMs: null,
    });
  };

  const handleSort = () => {
    const sorted = [...chapters].sort((a, b) => a.startMs - b.startMs);
    onSetChapters(sorted);
  };

  const handleImport = async () => {
    const path = await openChaptersDialog();
    if (!path) return;
    try {
      const imported = await importChaptersFile(path);
      if (imported.length === 0) {
        onNotify("No chapters found in selected file.");
        return;
      }
      onSetChapters(imported);
      onNotify(`Imported ${imported.length} chapters.`);
    } catch (err) {
      onNotify(`Chapter import failed: ${String(err)}`);
    }
  };

  const handleExport = async (format: "txt" | "xml") => {
    if (chapters.length === 0) return;
    const outPath = await saveChaptersDialog(
      format,
      `${stemName(mediaInfo.path)}.chapters`
    );
    if (!outPath) return;
    try {
      await exportChaptersFile(outPath, format, chapters);
      onNotify(`Exported chapters to .${format}`);
    } catch (err) {
      onNotify(`Chapter export failed: ${String(err)}`);
    }
  };

  const btnCls =
    "h-6 px-2.5 flex items-center gap-1.5 rounded-[3px] text-[11px] font-medium bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] disabled:opacity-40 cursor-pointer";

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#181818]">
      <div className="h-9 px-3 flex items-center justify-between gap-2 bg-[#1E1E1E] border-b border-[#383838] shrink-0">
        <div className="flex items-center gap-1.5">
          <button type="button" onClick={handleAdd} className={btnCls}>
            <Plus className="w-3.5 h-3.5 text-[#E59A38]" />
            Add Chapter
          </button>
          <button
            type="button"
            disabled={hasIntro}
            onClick={onInsertIntro}
            className={btnCls}
            title="Insert a 00:00:00.000 Intro chapter"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#E59A38]" />
            Insert 00:00:00 Intro
          </button>
          <button
            type="button"
            disabled={chapters.length < 2}
            onClick={handleSort}
            className={btnCls}
          >
            <ArrowUpDown className="w-3 h-3 text-[#A3A3A3]" />
            Sort
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button type="button" onClick={handleImport} className={btnCls}>
            <Upload className="w-3 h-3 text-[#A3A3A3]" />
            Import .txt/.xml
          </button>
          <button
            type="button"
            disabled={chapters.length === 0}
            onClick={() => handleExport("txt")}
            className={btnCls}
          >
            <Download className="w-3 h-3 text-[#A3A3A3]" />
            Export .txt
          </button>
          <button
            type="button"
            disabled={chapters.length === 0}
            onClick={() => handleExport("xml")}
            className={btnCls}
          >
            <Download className="w-3 h-3 text-[#A3A3A3]" />
            Export .xml
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto min-h-0">
        {chapters.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center p-6 text-center gap-2">
            <div className="text-[12px] text-[#A3A3A3]">
              No chapters defined yet.
            </div>
            <div className="text-[11px] text-[#737373]">
              Add chapters manually, insert a 00:00:00 Intro, or import an OGM{" "}
              <code className="font-mono-tabular">.txt</code> / Matroska{" "}
              <code className="font-mono-tabular">.xml</code> file.
            </div>
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-[#262626] border-b border-[#383838] text-[10px] font-semibold uppercase tracking-wider text-[#A3A3A3]">
              <tr className="h-7">
                <th className="w-12 px-3">#</th>
                <th className="w-40 px-2">Start (HH:MM:SS.mmm)</th>
                <th className="px-2">Chapter Title</th>
                <th className="w-14 px-2 text-right">Del</th>
              </tr>
            </thead>
            <tbody>
              {chapters.map((ch, idx) => (
                <tr
                  key={ch.id}
                  className={`h-9 border-b border-[#383838]/60 hover:bg-[#2E2E2E]/50 ${
                    idx % 2 === 0 ? "bg-[#181818]" : "bg-[#1B1B1B]"
                  }`}
                >
                  <td className="px-3 text-[11px] font-mono-tabular text-[#737373]">
                    {String(idx + 1).padStart(2, "0")}
                  </td>
                  <td className="px-2">
                    <TimestampInput
                      valueMs={ch.startMs}
                      onCommit={(nextMs) =>
                        onUpdateChapter(ch.id, { startMs: nextMs })
                      }
                    />
                  </td>
                  <td className="px-2">
                    <input
                      type="text"
                      value={ch.title}
                      onChange={(e) =>
                        onUpdateChapter(ch.id, { title: e.target.value })
                      }
                      placeholder={`Chapter ${idx + 1}`}
                      className="w-full h-6 px-1.5 rounded-[3px] bg-[#262626] border border-[#383838] focus:border-[#E59A38] text-[11px] text-[#E6E6E6] outline-none"
                    />
                  </td>
                  <td className="px-2 text-right">
                    <button
                      type="button"
                      onClick={() => onRemoveChapter(ch.id)}
                      className="w-6 h-6 inline-flex items-center justify-center rounded-[2px] text-[#737373] hover:text-[#F85149] hover:bg-[#F85149]/15 cursor-pointer"
                      title="Delete chapter"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
