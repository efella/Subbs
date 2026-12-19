import { ChevronDown, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ISO639_LANGUAGES, findLanguageLabel } from "../lib/iso639";

interface LanguageSelectProps {
  value: string | null | undefined;
  onChange: (code: string) => void;
}

export function LanguageSelect({ value, onChange }: LanguageSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const normalized = (value ?? "und").trim().toLowerCase() || "und";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ISO639_LANGUAGES;
    return ISO639_LANGUAGES.filter(
      (l) =>
        l.code.includes(q) ||
        l.name.toLowerCase().includes(q) ||
        (l.native?.toLowerCase().includes(q) ?? false)
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 0);
    const onDocClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleSelect = (code: string) => {
    onChange(code);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full h-6 px-1.5 flex items-center justify-between gap-1 rounded-[3px] bg-[#262626] hover:bg-[#2E2E2E] border border-[#383838] text-[11px] cursor-pointer"
        title={findLanguageLabel(normalized)}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono-tabular text-[#E59A38] uppercase text-[10px]">
            {normalized}
          </span>
          <span className="text-[#D4D4D4] truncate">
            {findLanguageLabel(normalized)}
          </span>
        </span>
        <ChevronDown className="w-3 h-3 text-[#737373] shrink-0" />
      </button>

      {open && (
        <div className="absolute left-0 top-7 z-40 w-52 bg-[#1E1E1E] border border-[#383838] rounded-[4px] shadow-xl overflow-hidden">
          <div className="p-1.5 border-b border-[#383838] flex items-center gap-1.5 bg-[#262626]">
            <Search className="w-3 h-3 text-[#737373] shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && filtered.length > 0) {
                  handleSelect(filtered[0].code);
                }
              }}
              placeholder="Search ISO 639-2..."
              className="w-full bg-transparent text-[11px] text-[#E6E6E6] placeholder-[#737373] outline-none"
            />
          </div>
          <div className="max-h-52 overflow-y-auto py-0.5">
            {filtered.length === 0 ? (
              <div className="px-2.5 py-2 text-[11px] text-[#737373]">
                No match
              </div>
            ) : (
              filtered.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleSelect(lang.code)}
                  className={`w-full px-2 py-1 flex items-center justify-between text-[11px] text-left hover:bg-[#2E2E2E] cursor-pointer ${
                    lang.code === normalized
                      ? "bg-[#E59A38]/15 text-[#E6E6E6]"
                      : "text-[#D4D4D4]"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-tabular uppercase text-[10px] text-[#E59A38] w-7 shrink-0">
                      {lang.code}
                    </span>
                    <span className="truncate">{lang.name}</span>
                  </span>
                  {lang.native && (
                    <span className="text-[10px] text-[#737373] ml-1 truncate">
                      {lang.native}
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
