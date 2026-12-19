import { useRef, useState } from "react";

interface ScrubbyDelayInputProps {
  value: number;
  onChange: (nextMs: number) => void;
}

export function ScrubbyDelayInput({ value, onChange }: ScrubbyDelayInputProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const [preview, setPreview] = useState<number | null>(null);
  const dragRef = useRef<{
    startX: number;
    startVal: number;
    moved: boolean;
    latestVal: number;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const displayed = preview ?? value;
  const formatted = `${displayed > 0 ? "+" : ""}${displayed}ms`;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editing || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startVal: value,
      moved: false,
      latestVal: value,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state) return;
    const dx = e.clientX - state.startX;
    if (!state.moved && Math.abs(dx) < 3) return;
    state.moved = true;
    const step = e.shiftKey ? 100 : 10;
    const delta = Math.round(dx / 4) * step;
    const next = state.startVal + delta;
    state.latestVal = next;
    setPreview(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture already released
    }
    dragRef.current = null;
    setPreview(null);
    if (state.moved) {
      if (state.latestVal !== value) {
        onChange(state.latestVal);
      }
    } else {
      setDraft(String(value));
      setEditing(true);
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
    }
  };

  const commitDraft = () => {
    setEditing(false);
    const parsed = parseInt(draft.trim(), 10);
    if (!Number.isNaN(parsed) && parsed !== value) {
      onChange(parsed);
    }
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitDraft}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitDraft();
          if (e.key === "Escape") setEditing(false);
        }}
        className="w-full h-6 px-1.5 rounded-[3px] bg-[#262626] border border-[#E59A38] text-[11px] text-right font-mono-tabular text-[#E6E6E6] outline-none"
      />
    );
  }

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      title="Drag horizontally to scrub (Shift: 100ms steps), click to type exact ms"
      className={`w-full h-6 px-1.5 flex items-center justify-end rounded-[3px] bg-[#262626] hover:bg-[#2E2E2E] border border-[#383838] text-[11px] font-mono-tabular cursor-ew-resize select-none ${
        displayed !== 0 ? "text-[#E59A38]" : "text-[#A3A3A3]"
      }`}
    >
      {formatted}
    </div>
  );
}
