import { Check, Film, Subtitles, Volume2, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  baseName,
  formatChannels,
  formatDurationMs,
  makeTrackId,
} from "../lib/format";
import type { MediaInfo, MediaStreamInfo, TrackSpec } from "../types/ipc";

interface TrackImportModalProps {
  mediaInfo: MediaInfo;
  onCancel: () => void;
  onImport: (tracks: TrackSpec[]) => void;
}

export function TrackImportModal({
  mediaInfo,
  onCancel,
  onImport,
}: TrackImportModalProps) {
  const importable = useMemo(
    () =>
      mediaInfo.streams.filter(
        (s) =>
          !s.isAttachedPic &&
          (s.trackType === "video" ||
            s.trackType === "audio" ||
            s.trackType === "subtitle")
      ),
    [mediaInfo]
  );

  const [selected, setSelected] = useState<Set<number>>(() => {
    const initial = new Set<number>();
    for (const s of importable) {
      if (s.trackType === "audio" || s.trackType === "subtitle") {
        initial.add(s.index);
      }
    }
    return initial;
  });

  const [focusedIndex, setFocusedIndex] = useState<number | null>(
    importable[0]?.index ?? null
  );

  const toggle = (index: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(importable.map((s) => s.index)));
  const selectNone = () => setSelected(new Set());
  const selectType = (type: "audio" | "subtitle") =>
    setSelected(
      new Set(importable.filter((s) => s.trackType === type).map((s) => s.index))
    );
  const checkOnlySelected = () => {
    if (focusedIndex !== null) {
      setSelected(new Set([focusedIndex]));
    }
  };

  const handleConfirm = () => {
    const tracks: TrackSpec[] = importable
      .filter((s) => selected.has(s.index))
      .map((s: MediaStreamInfo) => ({
        id: makeTrackId(`imp-${s.index}`),
        enabled: true,
        isOriginal: false,
        sourcePath: mediaInfo.path,
        sourceStreamIndex: s.index,
        trackType: s.trackType,
        codecName: s.codecName,
        title: s.title ?? null,
        language: s.language ?? "und",
        isDefault: false,
        isForced: s.isForced,
        isHearingImpaired: s.isHearingImpaired,
        delayMs: 0,
        audioAction: s.trackType === "audio" ? { kind: "copy" } : null,
        width: s.width ?? null,
        height: s.height ?? null,
        channels: s.channels ?? null,
        channelLayout: s.channelLayout ?? null,
        bitRate: s.bitRate ?? null,
        sampleRate: s.sampleRate ?? null,
        fps: s.fps ?? null,
      }));
    onImport(tracks);
  };

  const quickBtn =
    "h-6 px-2 rounded-[3px] text-[11px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-2xl bg-[#1E1E1E] border border-[#383838] rounded-[4px] shadow-2xl flex flex-col max-h-[80vh] overflow-hidden">
        <div className="h-10 px-3 flex items-center justify-between border-b border-[#383838] bg-[#262626] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[12px] font-semibold text-[#E6E6E6]">
              Import Tracks
            </span>
            <span className="text-[11px] text-[#A3A3A3] truncate font-mono-tabular">
              {baseName(mediaInfo.path)} · {formatDurationMs(mediaInfo.durationMs)}
            </span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="w-6 h-6 flex items-center justify-center rounded-[3px] text-[#A3A3A3] hover:text-[#E6E6E6] hover:bg-[#2E2E2E] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="px-3 py-2 flex items-center gap-1.5 flex-wrap border-b border-[#383838] bg-[#1E1E1E] shrink-0">
          <button type="button" onClick={selectAll} className={quickBtn}>
            Select All
          </button>
          <button
            type="button"
            onClick={() => selectType("audio")}
            className={quickBtn}
          >
            Audio Only
          </button>
          <button
            type="button"
            onClick={() => selectType("subtitle")}
            className={quickBtn}
          >
            Subtitles Only
          </button>
          <button
            type="button"
            onClick={checkOnlySelected}
            disabled={focusedIndex === null}
            className={`${quickBtn} disabled:opacity-40`}
            title="Check only the currently highlighted row"
          >
            Check only selected track
          </button>
          <button type="button" onClick={selectNone} className={quickBtn}>
            Clear
          </button>
        </div>

        <div className="flex-1 overflow-auto min-h-0">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 bg-[#262626] border-b border-[#383838] text-[10px] uppercase tracking-wider text-[#A3A3A3]">
              <tr className="h-7">
                <th className="w-10 px-2.5">Pick</th>
                <th className="w-16 px-2">Type</th>
                <th className="w-32 px-2">Codec</th>
                <th className="w-16 px-2">Lang</th>
                <th className="px-2">Title / Details</th>
              </tr>
            </thead>
            <tbody>
              {importable.map((s) => {
                const isChecked = selected.has(s.index);
                const isFocused = focusedIndex === s.index;
                const Icon =
                  s.trackType === "video"
                    ? Film
                    : s.trackType === "audio"
                      ? Volume2
                      : Subtitles;
                const ch = formatChannels(s.channels, s.channelLayout);

                return (
                  <tr
                    key={s.index}
                    onClick={() => setFocusedIndex(s.index)}
                    onDoubleClick={() => toggle(s.index)}
                    className={`h-8 border-b border-[#383838]/60 text-[11px] cursor-pointer ${
                      isFocused
                        ? "bg-[#E59A38]/12"
                        : "hover:bg-[#2E2E2E]/60"
                    }`}
                  >
                    <td className="px-2.5">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => toggle(s.index)}
                        onClick={(e) => e.stopPropagation()}
                        className="accent-[#E59A38] w-3.5 h-3.5 cursor-pointer"
                      />
                    </td>
                    <td className="px-2">
                      <span className="inline-flex items-center gap-1 uppercase font-mono-tabular text-[10px] text-[#D4D4D4]">
                        <Icon className="w-3 h-3 text-[#A3A3A3]" />
                        {s.trackType.slice(0, 3)}
                      </span>
                    </td>
                    <td className="px-2 font-mono-tabular text-[#E6E6E6] uppercase">
                      {s.codecName}
                      {ch ? (
                        <span className="text-[#A3A3A3] ml-1.5 normal-case">
                          {ch}
                        </span>
                      ) : null}
                      {s.width && s.height ? (
                        <span className="text-[#A3A3A3] ml-1.5 normal-case">
                          {s.width}×{s.height}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-2 font-mono-tabular uppercase text-[#E59A38]">
                      {s.language ?? "und"}
                    </td>
                    <td className="px-2 text-[#D4D4D4] truncate">
                      {s.title ?? (
                        <span className="text-[#737373]">Untitled</span>
                      )}
                      {s.isForced && (
                        <span className="ml-2 px-1 py-0 rounded-[2px] text-[9px] font-mono-tabular bg-[#E59A38]/15 text-[#E59A38] border border-[#E59A38]/40">
                          FRC
                        </span>
                      )}
                      {s.isHearingImpaired && (
                        <span className="ml-1 px-1 py-0 rounded-[2px] text-[9px] font-mono-tabular bg-[#262626] text-[#A3A3A3] border border-[#383838]">
                          SDH
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="h-11 px-3 flex items-center justify-between border-t border-[#383838] bg-[#262626] shrink-0">
          <span className="text-[11px] text-[#A3A3A3] font-mono-tabular">
            {selected.size} of {importable.length} tracks selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              className="h-7 px-3 rounded-[3px] text-[12px] bg-[#1E1E1E] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selected.size === 0}
              onClick={handleConfirm}
              className="h-7 px-3 flex items-center gap-1.5 rounded-[3px] text-[12px] font-medium bg-[#E59A38] hover:bg-[#EEAB51] text-[#181818] disabled:opacity-40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Import {selected.size} Track{selected.size === 1 ? "" : "s"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
