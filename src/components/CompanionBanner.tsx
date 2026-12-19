import { Subtitles, X } from "lucide-react";
import type { CompanionSubtitle } from "../types/ipc";

interface CompanionBannerProps {
  companions: CompanionSubtitle[];
  onImport: () => void;
  onDismiss: () => void;
}

export function CompanionBanner({
  companions,
  onImport,
  onDismiss,
}: CompanionBannerProps) {
  if (companions.length === 0) return null;

  const previewNames = companions
    .slice(0, 3)
    .map((c) => (c.relativeDir ? `${c.relativeDir}/${c.fileName}` : c.fileName))
    .join(", ");
  const extra = companions.length > 3 ? ` +${companions.length - 3} more` : "";

  return (
    <div className="h-8 px-3 flex items-center justify-between gap-3 bg-[#E59A38]/10 border-b border-[#E59A38]/35 text-[12px] shrink-0">
      <div className="flex items-center gap-2 min-w-0">
        <Subtitles className="w-3.5 h-3.5 text-[#E59A38] shrink-0" />
        <span className="text-[#E6E6E6] font-medium shrink-0">
          {companions.length} companion{" "}
          {companions.length === 1 ? "subtitle" : "subtitles"} found
        </span>
        <span
          className="text-[#A3A3A3] truncate font-mono-tabular text-[11px]"
          title={companions.map((c) => c.path).join("\n")}
        >
          — {previewNames}
          {extra}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onImport}
          className="h-6 px-2.5 rounded-[3px] text-[11px] font-medium bg-[#E59A38]/20 hover:bg-[#E59A38]/30 text-[#E59A38] border border-[#E59A38]/50 transition-colors cursor-pointer"
        >
          Import
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="h-6 w-6 flex items-center justify-center rounded-[3px] text-[#A3A3A3] hover:text-[#E6E6E6] hover:bg-[#2E2E2E] cursor-pointer"
          title="Dismiss"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
