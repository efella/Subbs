import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Film,
  GripVertical,
  Info,
  Palette,
  Subtitles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  baseName,
  formatBitrate,
  formatChannels,
  isMp4IncompatibleAudio,
} from "../lib/format";
import type {
  AudioAction,
  BinaryStatus,
  ContainerFormat,
  MediaInfo,
  MuxPlanPreview,
  SubtitleMode,
  TrackPlanSummary,
  TrackSpec,
  TrackType,
} from "../types/ipc";
import { BurnInStyleModal } from "./BurnInStyleModal";
import { LanguageSelect } from "./LanguageSelect";
import { ScrubbyDelayInput } from "./ScrubbyDelayInput";

interface TracksTabProps {
  mediaInfo: MediaInfo | null;
  tracks: TrackSpec[];
  outputContainer: ContainerFormat;
  planPreview: MuxPlanPreview | null;
  binaryStatus: BinaryStatus | null;
  onOpen: () => void;
  onUpdateTrack: (id: string, patch: Partial<TrackSpec>) => void;
  onReorderTracks: (fromIndex: number, toIndex: number) => void;
  onRemoveTrack: (id: string) => void;
  onSwitchToMkv: () => void;
  onExcludeIncompatible: (ids: string[]) => void;
}

function trackTypeMeta(type: TrackType) {
  switch (type) {
    case "video":
      return {
        label: "VID",
        Icon: Film,
        cls: "bg-[#388BFD]/15 text-[#79C0FF] border-[#388BFD]/30",
      };
    case "audio":
      return {
        label: "AUD",
        Icon: Volume2,
        cls: "bg-[#3FB950]/15 text-[#56D364] border-[#3FB950]/30",
      };
    case "subtitle":
      return {
        label: "SUB",
        Icon: Subtitles,
        cls: "bg-[#E59A38]/15 text-[#E59A38] border-[#E59A38]/30",
      };
    default:
      return {
        label: "DAT",
        Icon: Film,
        cls: "bg-[#737373]/15 text-[#A3A3A3] border-[#737373]/30",
      };
  }
}

function planBadgeStyle(plan?: TrackPlanSummary) {
  if (!plan || plan.badge === "excluded") {
    return {
      text: "Excluded",
      cls: "text-[#737373] bg-[#262626] border-[#383838]",
    };
  }
  switch (plan.badge) {
    case "copy":
      return {
        text: plan.detail,
        cls: "text-[#3FB950] bg-[#3FB950]/10 border-[#3FB950]/30",
      };
    case "convert":
      return {
        text: plan.detail,
        cls: "text-[#E59A38] bg-[#E59A38]/10 border-[#E59A38]/35",
      };
    case "incompatible":
      return {
        text: plan.detail,
        cls: "text-[#F85149] bg-[#F85149]/12 border-[#F85149]/45",
      };
  }
}

function audioActionValue(action?: AudioAction | null): string {
  if (!action || action.kind === "copy") return "copy";
  if (action.kind === "convertAac") return "convertAac";
  return "passthruPlusAacFallback";
}

function makeAudioAction(val: string): AudioAction {
  if (val === "convertAac") return { kind: "convertAac", bitrateKbps: 192 };
  if (val === "passthruPlusAacFallback") {
    return { kind: "passthruPlusAacFallback", bitrateKbps: 192 };
  }
  return { kind: "copy" };
}

export function TracksTab({
  mediaInfo,
  tracks,
  outputContainer,
  planPreview,
  binaryStatus,
  onOpen,
  onUpdateTrack,
  onReorderTracks,
  onRemoveTrack,
  onSwitchToMkv,
  onExcludeIncompatible,
}: TracksTabProps) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null);
  const [stylingTrackId, setStylingTrackId] = useState<string | null>(null);
  const stylingTrack = useMemo(
    () => tracks.find((t) => t.id === stylingTrackId) ?? null,
    [tracks, stylingTrackId]
  );

  const planByTrackId = useMemo(() => {
    const map = new Map<string, TrackPlanSummary>();
    for (const p of planPreview?.trackPlans ?? []) {
      map.set(p.trackId, p);
    }
    return map;
  }, [planPreview]);

  const blockingIssues = useMemo(
    () => (planPreview?.issues ?? []).filter((i) => i.severity === "error"),
    [planPreview]
  );

  const infoIssues = useMemo(
    () =>
      (planPreview?.issues ?? []).filter(
        (i) => i.severity === "info" || i.severity === "warning"
      ),
    [planPreview]
  );

  const incompatibleTrackIds = useMemo(
    () =>
      (planPreview?.trackPlans ?? [])
        .filter((p) => p.badge === "incompatible")
        .map((p) => p.trackId),
    [planPreview]
  );

  const isMp4Family = outputContainer === "mp4" || outputContainer === "m4v";

  if (!mediaInfo) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-[#181818]">
        <button
          type="button"
          onClick={onOpen}
          className="w-full max-w-lg py-14 px-8 flex flex-col items-center gap-3 rounded-[4px] border border-dashed border-[#383838] hover:border-[#E59A38]/70 bg-[#1E1E1E]/60 hover:bg-[#1E1E1E] transition-colors cursor-pointer group"
        >
          <div className="w-10 h-10 rounded-[4px] bg-[#262626] border border-[#383838] group-hover:border-[#E59A38]/50 flex items-center justify-center">
            <Upload className="w-5 h-5 text-[#E59A38]" />
          </div>
          <div className="text-center">
            <div className="text-[13px] font-medium text-[#E6E6E6]">
              Drop a video file here or click to open
            </div>
            <div className="text-[11px] text-[#A3A3A3] mt-1 font-mono-tabular">
              .mp4 · .m4v · .mkv · .mov · .webm
            </div>
          </div>
          <div className="mt-1 text-[11px] text-[#737373]">
            {binaryStatus?.ready
              ? binaryStatus.message
              : binaryStatus?.message ?? "Checking ffmpeg/ffprobe..."}
          </div>
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#181818]">
      {blockingIssues.length > 0 && (
        <div className="px-3 py-2 flex items-center justify-between gap-3 bg-[#F85149]/10 border-b border-[#F85149]/40 shrink-0">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-[#F85149] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="text-[12px] font-medium text-[#F85149]">
                {blockingIssues.length} container compatibility{" "}
                {blockingIssues.length === 1 ? "error" : "errors"} for .
                {outputContainer}
              </div>
              <div className="text-[11px] text-[#E6E6E6]/90 truncate">
                {blockingIssues[0].message}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isMp4Family && (
              <button
                type="button"
                onClick={onSwitchToMkv}
                className="h-6 px-2.5 rounded-[3px] text-[11px] font-medium bg-[#262626] hover:bg-[#2E2E2E] text-[#E6E6E6] border border-[#383838] cursor-pointer"
              >
                Switch to .mkv
              </button>
            )}
            {incompatibleTrackIds.length > 0 && (
              <button
                type="button"
                onClick={() => onExcludeIncompatible(incompatibleTrackIds)}
                className="h-6 px-2.5 rounded-[3px] text-[11px] font-medium bg-[#F85149]/20 hover:bg-[#F85149]/30 text-[#F85149] border border-[#F85149]/50 cursor-pointer"
              >
                Exclude Incompatible
              </button>
            )}
          </div>
        </div>
      )}

      {blockingIssues.length === 0 && infoIssues.length > 0 && (
        <div className="px-3 py-1.5 flex items-center justify-between gap-3 bg-[#1E1E1E] border-b border-[#E59A38]/30 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-3.5 h-3.5 text-[#E59A38] shrink-0" />
            <span className="text-[11px] text-[#D4D4D4] truncate">
              {infoIssues[0].message}
            </span>
          </div>
          {isMp4Family && (
            <button
              type="button"
              onClick={onSwitchToMkv}
              className="h-6 px-2.5 rounded-[3px] text-[11px] font-medium bg-[#262626] hover:bg-[#2E2E2E] text-[#E59A38] border border-[#E59A38]/40 shrink-0 cursor-pointer"
            >
              Switch to .mkv
            </button>
          )}
        </div>
      )}

      <div className="flex-1 overflow-auto min-h-0">
        <table className="w-full border-collapse text-left table-fixed">
          <thead className="sticky top-0 z-20 bg-[#262626] border-b border-[#383838]">
            <tr className="h-7 text-[10px] font-semibold uppercase tracking-wider text-[#A3A3A3]">
              <th className="w-12 px-2">Use</th>
              <th className="w-12 px-1.5">Src</th>
              <th className="w-16 px-1.5">Type</th>
              <th className="w-[300px] px-2">Codec / Action</th>
              <th className="px-2">Track Name</th>
              <th className="w-36 px-1.5">Language</th>
              <th className="w-28 px-1.5 text-center">Flags</th>
              <th className="w-20 px-1.5 text-right">Delay</th>
              <th className="w-16 px-1.5 text-right">Order</th>
            </tr>
          </thead>
          <tbody>
            {tracks.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="py-10 text-center text-[12px] text-[#737373]"
                >
                  No tracks in project. Click Add Tracks to import video, audio, or
                  subtitles.
                </td>
              </tr>
            ) : (
              tracks.map((track, idx) => {
                const typeMeta = trackTypeMeta(track.trackType);
                const plan = planByTrackId.get(track.id);
                const badge = planBadgeStyle(plan);
                const ch = formatChannels(track.channels, track.channelLayout);
                const br = formatBitrate(track.bitRate);
                const showAudioAction =
                  track.enabled &&
                  track.trackType === "audio" &&
                  (isMp4Family ||
                    isMp4IncompatibleAudio(track.codecName) ||
                    (track.audioAction && track.audioAction.kind !== "copy"));
                const isBurnInSub =
                  track.trackType === "subtitle" &&
                  track.subtitleMode === "burnIn";

                const rowBg = !track.enabled
                  ? "bg-[#181818] opacity-55"
                  : idx % 2 === 0
                    ? "bg-[#181818]"
                    : "bg-[#1B1B1B]";

                const dropRing =
                  dropTargetIndex === idx && dragIndex !== null && dragIndex !== idx
                    ? "border-t-2 border-t-[#E59A38]"
                    : "";

                return (
                  <tr
                    key={track.id}
                    draggable
                    onDragStart={(e) => {
                      setDragIndex(idx);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(idx));
                    }}
                    onDragOver={(e) => {
                      if (dragIndex === null) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      setDropTargetIndex(idx);
                    }}
                    onDragLeave={() => {
                      if (dropTargetIndex === idx) setDropTargetIndex(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragIndex !== null && dragIndex !== idx) {
                        onReorderTracks(dragIndex, idx);
                      }
                      setDragIndex(null);
                      setDropTargetIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDropTargetIndex(null);
                    }}
                    className={`h-10 border-b border-[#383838]/70 hover:bg-[#2E2E2E]/60 transition-colors ${rowBg} ${dropRing}`}
                  >
                    {/* Drag Handle + Checkbox */}
                    <td className="px-1.5">
                      <div className="flex items-center gap-1">
                        <GripVertical className="w-3.5 h-3.5 text-[#525252] hover:text-[#A3A3A3] cursor-grab shrink-0" />
                        <input
                          type="checkbox"
                          checked={track.enabled}
                          onChange={(e) =>
                            onUpdateTrack(track.id, {
                              enabled: e.target.checked,
                            })
                          }
                          className="accent-[#E59A38] w-3.5 h-3.5 cursor-pointer"
                        />
                      </div>
                    </td>

                    {/* Source */}
                    <td className="px-1.5">
                      <span
                        title={track.sourcePath}
                        className={`inline-block px-1 py-0.5 rounded-[2px] text-[9px] font-mono-tabular border ${
                          track.isOriginal
                            ? "text-[#A3A3A3] bg-[#262626] border-[#383838]"
                            : "text-[#E59A38] bg-[#E59A38]/10 border-[#E59A38]/35"
                        }`}
                      >
                        {track.isOriginal ? "ORIG" : "IMP"}
                      </span>
                    </td>

                    {/* Type */}
                    <td className="px-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] border text-[10px] font-mono-tabular font-medium ${typeMeta.cls}`}
                      >
                        <typeMeta.Icon className="w-3 h-3" />
                        {typeMeta.label}
                      </span>
                    </td>

                    {/* Codec / Specs / Status Badge / Audio Action */}
                    <td className="px-2">
                      <div className="flex flex-col gap-0.5 min-w-0 py-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono-tabular text-[11px] font-medium text-[#E6E6E6] uppercase">
                            {track.codecName}
                          </span>
                          {track.trackType === "video" &&
                            track.width &&
                            track.height && (
                              <span className="font-mono-tabular text-[10px] text-[#A3A3A3]">
                                {track.width}×{track.height}
                                {track.fps ? ` @${track.fps}` : ""}
                              </span>
                            )}
                          {track.trackType === "audio" && ch && (
                            <span className="font-mono-tabular text-[10px] text-[#A3A3A3]">
                              {ch}
                            </span>
                          )}
                          {br && (
                            <span className="font-mono-tabular text-[10px] text-[#737373]">
                              {br}
                            </span>
                          )}
                          <span
                            className={`px-1 py-0 rounded-[2px] border text-[9px] font-mono-tabular leading-4 truncate max-w-[145px] ${badge.cls}`}
                            title={badge.text}
                          >
                            {badge.text}
                          </span>
                        </div>

                        {showAudioAction && (
                          <select
                            value={audioActionValue(track.audioAction)}
                            onChange={(e) =>
                              onUpdateTrack(track.id, {
                                audioAction: makeAudioAction(e.target.value),
                              })
                            }
                            className="h-5 w-48 px-1 rounded-[2px] bg-[#262626] border border-[#383838] text-[10px] text-[#D4D4D4] outline-none focus:border-[#E59A38] cursor-pointer"
                          >
                            <option value="copy">Copy (lossless)</option>
                            <option value="convertAac">Convert to AAC 192k</option>
                            <option value="passthruPlusAacFallback">
                              Passthru + AAC fallback
                            </option>
                          </select>
                        )}

                        {track.enabled && track.trackType === "subtitle" && (
                          <div className="flex items-center gap-1">
                            <select
                              value={track.subtitleMode ?? "soft"}
                              onChange={(e) =>
                                onUpdateTrack(track.id, {
                                  subtitleMode: e.target.value as SubtitleMode,
                                })
                              }
                              className={`h-5 w-44 px-1 rounded-[2px] bg-[#262626] border text-[10px] outline-none focus:border-[#E59A38] cursor-pointer ${
                                isBurnInSub
                                  ? "border-[#E59A38]/60 text-[#E59A38]"
                                  : "border-[#383838] text-[#D4D4D4]"
                              }`}
                              title="Soft/CC Menu embeds a toggleable track losslessly. Burn-In paints subtitles permanently into video pixels (re-encodes H.264)."
                            >
                              <option value="soft">
                                CC Menu / Soft (Lossless)
                              </option>
                              <option value="burnIn">
                                Burn-In / Hardcode (Re-encode)
                              </option>
                            </select>
                            {isBurnInSub && (
                              <button
                                type="button"
                                onClick={() => setStylingTrackId(track.id)}
                                title="Customize burned-in font, size, color, box, and position"
                                className={`h-5 px-1.5 flex items-center gap-1 rounded-[2px] border text-[10px] cursor-pointer shrink-0 ${
                                  track.burnInStyle
                                    ? "bg-[#E59A38]/15 border-[#E59A38]/60 text-[#E59A38]"
                                    : "bg-[#262626] border-[#383838] text-[#D4D4D4] hover:border-[#E59A38]/50"
                                }`}
                              >
                                <Palette className="w-3 h-3" />
                                <span>
                                  {track.burnInStyle
                                    ? `${track.burnInStyle.fontSize}px`
                                    : "Style"}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {!track.isOriginal && (
                          <span
                            className="text-[10px] text-[#737373] truncate font-mono-tabular"
                            title={track.sourcePath}
                          >
                            {baseName(track.sourcePath)}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Track Name */}
                    <td
                      className={`px-2 ${isBurnInSub ? "opacity-45" : ""}`}
                      title={
                        isBurnInSub
                          ? "Burned permanently into video frames"
                          : undefined
                      }
                    >
                      <input
                        type="text"
                        value={track.title ?? ""}
                        onChange={(e) =>
                          onUpdateTrack(track.id, {
                            title: e.target.value || null,
                          })
                        }
                        placeholder="Untitled track"
                        className="w-full h-6 px-1.5 rounded-[3px] bg-[#262626] border border-[#383838] focus:border-[#E59A38] text-[11px] text-[#E6E6E6] placeholder-[#525252] outline-none"
                      />
                    </td>

                    {/* Language */}
                    <td
                      className={`px-1.5 ${isBurnInSub ? "opacity-45" : ""}`}
                      title={
                        isBurnInSub
                          ? "Burned permanently into video frames"
                          : undefined
                      }
                    >
                      <LanguageSelect
                        value={track.language}
                        onChange={(code) =>
                          onUpdateTrack(track.id, { language: code })
                        }
                      />
                    </td>

                    {/* Flags */}
                    <td
                      className={`px-1.5 ${isBurnInSub ? "opacity-45" : ""}`}
                      title={
                        isBurnInSub
                          ? "Burned permanently into video frames"
                          : undefined
                      }
                    >
                      <div className="flex items-center justify-center gap-1">
                        <FlagToggle
                          label="DEF"
                          title="Default track"
                          active={track.isDefault}
                          onClick={() =>
                            onUpdateTrack(track.id, {
                              isDefault: !track.isDefault,
                            })
                          }
                        />
                        <FlagToggle
                          label="FRC"
                          title="Forced track"
                          active={track.isForced}
                          onClick={() =>
                            onUpdateTrack(track.id, {
                              isForced: !track.isForced,
                            })
                          }
                        />
                        <FlagToggle
                          label="SDH"
                          title="SDH / Hearing Impaired"
                          active={track.isHearingImpaired}
                          onClick={() =>
                            onUpdateTrack(track.id, {
                              isHearingImpaired: !track.isHearingImpaired,
                            })
                          }
                        />
                      </div>
                    </td>

                    {/* Scrubby Delay */}
                    <td className="px-1.5">
                      <ScrubbyDelayInput
                        value={track.delayMs}
                        onChange={(ms) =>
                          onUpdateTrack(track.id, { delayMs: ms })
                        }
                      />
                    </td>

                    {/* Reorder + Remove */}
                    <td className="px-1.5">
                      <div className="flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorderTracks(idx, idx - 1)}
                          className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#A3A3A3] hover:text-[#E6E6E6] hover:bg-[#383838] disabled:opacity-25 cursor-pointer"
                          title="Move up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === tracks.length - 1}
                          onClick={() => onReorderTracks(idx, idx + 1)}
                          className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#A3A3A3] hover:text-[#E6E6E6] hover:bg-[#383838] disabled:opacity-25 cursor-pointer"
                          title="Move down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        {!track.isOriginal && (
                          <button
                            type="button"
                            onClick={() => onRemoveTrack(track.id)}
                            className="w-5 h-5 flex items-center justify-center rounded-[2px] text-[#A3A3A3] hover:text-[#F85149] hover:bg-[#F85149]/15 cursor-pointer"
                            title="Remove imported track"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {stylingTrack && (
        <BurnInStyleModal
          initialStyle={stylingTrack.burnInStyle}
          trackLabel={stylingTrack.title ?? baseName(stylingTrack.sourcePath)}
          onApply={(style) => {
            onUpdateTrack(stylingTrack.id, { burnInStyle: style });
            setStylingTrackId(null);
          }}
          onCancel={() => setStylingTrackId(null)}
        />
      )}
    </div>
  );
}

function FlagToggle({
  label,
  title,
  active,
  onClick,
}: {
  label: string;
  title: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`h-5 px-1 rounded-[2px] text-[9px] font-mono-tabular font-semibold border transition-colors cursor-pointer ${
        active
          ? "bg-[#E59A38]/20 text-[#E59A38] border-[#E59A38]/60"
          : "bg-[#262626] text-[#737373] border-[#383838] hover:text-[#D4D4D4]"
      }`}
    >
      {label}
    </button>
  );
}
