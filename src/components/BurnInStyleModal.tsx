import { Bold, Italic, Palette, RotateCcw, X } from "lucide-react";
import { useState } from "react";
import { DEFAULT_BURN_IN_STYLE, type BurnInStyle } from "../types/ipc";

interface BurnInStyleModalProps {
  initialStyle?: BurnInStyle | null;
  trackLabel?: string;
  onApply: (style: BurnInStyle) => void;
  onCancel: () => void;
}

const FONT_CHOICES = [
  "Arial",
  "Segoe UI",
  "Tahoma",
  "Verdana",
  "Trebuchet MS",
  "Calibri",
  "Georgia",
  "Consolas",
  "Impact",
];

const TEXT_SWATCHES = ["#FFFFFF", "#FFE066", "#79C0FF", "#56D364"];

const PRESETS: Array<{ label: string; style: BurnInStyle }> = [
  {
    label: "Classic White",
    style: { ...DEFAULT_BURN_IN_STYLE },
  },
  {
    label: "Cinema Yellow",
    style: {
      fontName: "Segoe UI",
      fontSize: 26,
      primaryColor: "#FFE066",
      outlineColor: "#000000",
      outlineWidth: 2,
      shadowDepth: 1,
      opaqueBox: false,
      boxOpacity: 75,
      bold: true,
      italic: false,
      alignment: 2,
      marginV: 28,
    },
  },
  {
    label: "Netflix Box",
    style: {
      fontName: "Segoe UI",
      fontSize: 24,
      primaryColor: "#FFFFFF",
      outlineColor: "#000000",
      outlineWidth: 4,
      shadowDepth: 0,
      opaqueBox: true,
      boxOpacity: 75,
      bold: false,
      italic: false,
      alignment: 2,
      marginV: 26,
    },
  },
  {
    label: "Large",
    style: {
      fontName: "Verdana",
      fontSize: 32,
      primaryColor: "#FFFFFF",
      outlineColor: "#000000",
      outlineWidth: 5,
      shadowDepth: 0,
      opaqueBox: true,
      boxOpacity: 80,
      bold: true,
      italic: false,
      alignment: 2,
      marginV: 30,
    },
  },
];

function hexToRgba(hex: string, opacityPct: number): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return `rgba(0,0,0,${opacityPct / 100})`;
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r},${g},${b},${Math.min(100, Math.max(0, opacityPct)) / 100})`;
}

export function BurnInStyleModal({
  initialStyle,
  trackLabel,
  onApply,
  onCancel,
}: BurnInStyleModalProps) {
  const [style, setStyle] = useState<BurnInStyle>({
    ...DEFAULT_BURN_IN_STYLE,
    ...(initialStyle ?? {}),
  });

  const patch = (p: Partial<BurnInStyle>) =>
    setStyle((prev) => ({ ...prev, ...p }));

  const posClass =
    style.alignment === 8
      ? "items-start"
      : style.alignment === 5
        ? "items-center"
        : "items-end";

  const marginPx = Math.round(style.marginV * 0.45);
  const previewFontPx = Math.max(10, Math.round(style.fontSize * 0.68));
  const outlinePx = Math.max(0, style.outlineWidth * 0.65);
  const shadowPx = Math.max(0, style.shadowDepth * 0.9);

  const textShadow = style.opaqueBox
    ? "none"
    : [
        outlinePx > 0
          ? `-${outlinePx}px -${outlinePx}px 0 ${style.outlineColor}, ${outlinePx}px -${outlinePx}px 0 ${style.outlineColor}, -${outlinePx}px ${outlinePx}px 0 ${style.outlineColor}, ${outlinePx}px ${outlinePx}px 0 ${style.outlineColor}, 0 -${outlinePx}px 0 ${style.outlineColor}, 0 ${outlinePx}px 0 ${style.outlineColor}, -${outlinePx}px 0 0 ${style.outlineColor}, ${outlinePx}px 0 0 ${style.outlineColor}`
          : "",
        shadowPx > 0
          ? `${shadowPx}px ${shadowPx}px 2px rgba(0,0,0,0.85)`
          : "",
      ]
        .filter(Boolean)
        .join(", ") || "none";

  const labelCls =
    "block text-[10px] font-semibold uppercase tracking-wider text-[#A3A3A3] mb-1";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="w-full max-w-xl bg-[#1E1E1E] border border-[#383838] rounded-[4px] shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="h-10 px-3 flex items-center justify-between border-b border-[#383838] bg-[#262626] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Palette className="w-4 h-4 text-[#E59A38] shrink-0" />
            <span className="text-[12px] font-semibold text-[#E6E6E6]">
              Burn-In Subtitle Style
            </span>
            {trackLabel && (
              <span className="text-[11px] text-[#A3A3A3] truncate font-mono-tabular">
                — {trackLabel}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="w-6 h-6 flex items-center justify-center rounded-[3px] text-[#A3A3A3] hover:text-[#E6E6E6] hover:bg-[#2E2E2E] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-3.5 flex flex-col gap-3.5">
          {/* Live 16:9 Preview */}
          <div
            className={`w-full aspect-video max-h-44 rounded-[3px] border border-[#383838] flex justify-center ${posClass} px-4 overflow-hidden select-none`}
            style={{
              background:
                "radial-gradient(ellipse at 50% 35%, #3a3d42 0%, #1f2124 62%, #111214 100%)",
              paddingTop: style.alignment === 8 ? `${marginPx}px` : undefined,
              paddingBottom: style.alignment === 2 ? `${marginPx}px` : undefined,
            }}
          >
            <span
              className="text-center leading-snug max-w-[92%]"
              style={{
                fontFamily: `"${style.fontName}", Arial, sans-serif`,
                fontSize: `${previewFontPx}px`,
                color: style.primaryColor,
                fontWeight: style.bold ? 700 : 400,
                fontStyle: style.italic ? "italic" : "normal",
                textShadow,
                backgroundColor: style.opaqueBox
                  ? hexToRgba(style.outlineColor, style.boxOpacity)
                  : "transparent",
                padding: style.opaqueBox
                  ? `${Math.max(2, Math.round(style.outlineWidth * 0.9))}px ${Math.max(6, Math.round(style.outlineWidth * 1.8))}px`
                  : undefined,
                borderRadius: style.opaqueBox ? "2px" : undefined,
              }}
            >
              The quick brown fox jumps over the lazy dog.
              <br />
              Subtitle style preview — 01:23
            </span>
          </div>

          {/* Presets */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#737373] mr-1">
              Presets:
            </span>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setStyle({ ...p.style })}
                className="h-6 px-2 rounded-[3px] text-[11px] bg-[#262626] hover:bg-[#2E2E2E] text-[#D4D4D4] border border-[#383838] hover:border-[#E59A38]/50 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Font Family + Size + B/I */}
          <div className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
            <div>
              <label className={labelCls}>Font Family</label>
              <div className="flex gap-1">
                <select
                  value={
                    FONT_CHOICES.includes(style.fontName) ? style.fontName : ""
                  }
                  onChange={(e) => {
                    if (e.target.value) patch({ fontName: e.target.value });
                  }}
                  className="w-28 h-7 px-1.5 rounded-[3px] bg-[#262626] border border-[#383838] text-[11px] text-[#E6E6E6] outline-none"
                >
                  {FONT_CHOICES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                  <option value="">Custom</option>
                </select>
                <input
                  type="text"
                  value={style.fontName}
                  onChange={(e) => patch({ fontName: e.target.value })}
                  placeholder="Windows font name"
                  className="flex-1 min-w-0 h-7 px-2 rounded-[3px] bg-[#262626] border border-[#383838] focus:border-[#E59A38] text-[11px] text-[#E6E6E6] outline-none"
                />
              </div>
            </div>

            <div>
              <label className={labelCls}>
                Font Size{" "}
                <span className="font-mono-tabular text-[#E59A38] ml-1">
                  {style.fontSize}
                </span>
              </label>
              <input
                type="range"
                min={14}
                max={54}
                value={style.fontSize}
                onChange={(e) => patch({ fontSize: Number(e.target.value) })}
                className="w-full accent-[#E59A38] cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => patch({ bold: !style.bold })}
                className={`w-7 h-7 flex items-center justify-center rounded-[3px] border cursor-pointer ${
                  style.bold
                    ? "bg-[#E59A38]/20 text-[#E59A38] border-[#E59A38]/60"
                    : "bg-[#262626] text-[#A3A3A3] border-[#383838] hover:text-[#E6E6E6]"
                }`}
                title="Bold"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => patch({ italic: !style.italic })}
                className={`w-7 h-7 flex items-center justify-center rounded-[3px] border cursor-pointer ${
                  style.italic
                    ? "bg-[#E59A38]/20 text-[#E59A38] border-[#E59A38]/60"
                    : "bg-[#262626] text-[#A3A3A3] border-[#383838] hover:text-[#E6E6E6]"
                }`}
                title="Italic"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Text Color */}
          <div>
            <label className={labelCls}>Text Color</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={style.primaryColor}
                onChange={(e) =>
                  patch({ primaryColor: e.target.value.toUpperCase() })
                }
                className="w-8 h-7 rounded-[3px] bg-[#262626] border border-[#383838] cursor-pointer p-0.5"
              />
              <span className="font-mono-tabular text-[11px] text-[#D4D4D4] w-16">
                {style.primaryColor}
              </span>
              <div className="flex items-center gap-1.5">
                {TEXT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => patch({ primaryColor: hex })}
                    title={hex}
                    className={`w-5 h-5 rounded-[2px] border cursor-pointer ${
                      style.primaryColor.toUpperCase() === hex
                        ? "border-[#E59A38] ring-1 ring-[#E59A38]"
                        : "border-[#525252]"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Outline vs Opaque Box */}
          <div className="bg-[#181818] border border-[#383838] rounded-[3px] p-2.5 flex flex-col gap-2.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => patch({ opaqueBox: false })}
                className={`h-6 px-2.5 rounded-[3px] text-[11px] border cursor-pointer ${
                  !style.opaqueBox
                    ? "bg-[#E59A38]/20 text-[#E59A38] border-[#E59A38]/60"
                    : "bg-[#262626] text-[#A3A3A3] border-[#383838]"
                }`}
              >
                Outline + Shadow
              </button>
              <button
                type="button"
                onClick={() =>
                  patch({
                    opaqueBox: true,
                    outlineWidth: Math.max(3, style.outlineWidth),
                  })
                }
                className={`h-6 px-2.5 rounded-[3px] text-[11px] border cursor-pointer ${
                  style.opaqueBox
                    ? "bg-[#E59A38]/20 text-[#E59A38] border-[#E59A38]/60"
                    : "bg-[#262626] text-[#A3A3A3] border-[#383838]"
                }`}
              >
                Opaque Box
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 items-end">
              <div>
                <label className={labelCls}>
                  {style.opaqueBox ? "Box Color" : "Outline Color"}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={style.outlineColor}
                    onChange={(e) =>
                      patch({ outlineColor: e.target.value.toUpperCase() })
                    }
                    className="w-8 h-6 rounded-[3px] bg-[#262626] border border-[#383838] cursor-pointer p-0.5"
                  />
                  <span className="font-mono-tabular text-[10px] text-[#A3A3A3]">
                    {style.outlineColor}
                  </span>
                </div>
              </div>

              <div>
                <label className={labelCls}>
                  {style.opaqueBox ? "Box Padding" : "Outline Width"}{" "}
                  <span className="font-mono-tabular text-[#E59A38] ml-1">
                    {style.outlineWidth}
                  </span>
                </label>
                <input
                  type="range"
                  min={style.opaqueBox ? 2 : 0}
                  max={style.opaqueBox ? 8 : 6}
                  value={style.outlineWidth}
                  onChange={(e) =>
                    patch({ outlineWidth: Number(e.target.value) })
                  }
                  className="w-full accent-[#E59A38] cursor-pointer"
                />
              </div>

              {style.opaqueBox ? (
                <div>
                  <label className={labelCls}>
                    Box Opacity{" "}
                    <span className="font-mono-tabular text-[#E59A38] ml-1">
                      {style.boxOpacity}%
                    </span>
                  </label>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    step={5}
                    value={style.boxOpacity}
                    onChange={(e) =>
                      patch({ boxOpacity: Number(e.target.value) })
                    }
                    className="w-full accent-[#E59A38] cursor-pointer"
                  />
                </div>
              ) : (
                <div>
                  <label className={labelCls}>
                    Shadow{" "}
                    <span className="font-mono-tabular text-[#E59A38] ml-1">
                      {style.shadowDepth}
                    </span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    value={style.shadowDepth}
                    onChange={(e) =>
                      patch({ shadowDepth: Number(e.target.value) })
                    }
                    className="w-full accent-[#E59A38] cursor-pointer"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Position + Margin */}
          <div className="grid grid-cols-[auto_1fr] gap-4 items-end">
            <div>
              <label className={labelCls}>Position</label>
              <div className="flex items-center gap-1">
                {[
                  { label: "Bottom", val: 2 },
                  { label: "Center", val: 5 },
                  { label: "Top", val: 8 },
                ].map((pos) => (
                  <button
                    key={pos.val}
                    type="button"
                    onClick={() => patch({ alignment: pos.val })}
                    className={`h-6 px-2.5 rounded-[3px] text-[11px] border cursor-pointer ${
                      style.alignment === pos.val
                        ? "bg-[#E59A38]/20 text-[#E59A38] border-[#E59A38]/60"
                        : "bg-[#262626] text-[#A3A3A3] border-[#383838]"
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={labelCls}>
                Vertical Margin{" "}
                <span className="font-mono-tabular text-[#E59A38] ml-1">
                  {style.marginV}px
                </span>
              </label>
              <input
                type="range"
                min={8}
                max={100}
                value={style.marginV}
                onChange={(e) => patch({ marginV: Number(e.target.value) })}
                className="w-full accent-[#E59A38] cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="h-11 px-3 flex items-center justify-between border-t border-[#383838] bg-[#262626] shrink-0">
          <button
            type="button"
            onClick={() => setStyle({ ...DEFAULT_BURN_IN_STYLE })}
            className="h-7 px-2.5 flex items-center gap-1.5 rounded-[3px] text-[11px] bg-[#1E1E1E] hover:bg-[#2E2E2E] text-[#A3A3A3] hover:text-[#E6E6E6] border border-[#383838] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Default
          </button>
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
              onClick={() => onApply(style)}
              className="h-7 px-3 rounded-[3px] text-[12px] font-semibold bg-[#E59A38] hover:bg-[#EEAB51] text-[#181818] cursor-pointer"
            >
              Apply Style
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
