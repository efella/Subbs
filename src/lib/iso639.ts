export interface IsoLanguage {
  code: string;
  name: string;
  native?: string;
}

export const ISO639_LANGUAGES: IsoLanguage[] = [
  { code: "eng", name: "English" },
  { code: "tur", name: "Turkish", native: "Türkçe" },
  { code: "jpn", name: "Japanese", native: "日本語" },
  { code: "deu", name: "German", native: "Deutsch" },
  { code: "fra", name: "French", native: "Français" },
  { code: "spa", name: "Spanish", native: "Español" },
  { code: "ita", name: "Italian", native: "Italiano" },
  { code: "por", name: "Portuguese", native: "Português" },
  { code: "rus", name: "Russian", native: "Русский" },
  { code: "ara", name: "Arabic", native: "العربية" },
  { code: "kor", name: "Korean", native: "한국어" },
  { code: "zho", name: "Chinese", native: "中文" },
  { code: "nld", name: "Dutch", native: "Nederlands" },
  { code: "pol", name: "Polish", native: "Polski" },
  { code: "swe", name: "Swedish", native: "Svenska" },
  { code: "nor", name: "Norwegian", native: "Norsk" },
  { code: "dan", name: "Danish", native: "Dansk" },
  { code: "fin", name: "Finnish", native: "Suomi" },
  { code: "ukr", name: "Ukrainian", native: "Українська" },
  { code: "ces", name: "Czech", native: "Čeština" },
  { code: "hun", name: "Hungarian", native: "Magyar" },
  { code: "ron", name: "Romanian", native: "Română" },
  { code: "bul", name: "Bulgarian", native: "Български" },
  { code: "ell", name: "Greek", native: "Ελληνικά" },
  { code: "heb", name: "Hebrew", native: "עברית" },
  { code: "hin", name: "Hindi", native: "हिन्दी" },
  { code: "fas", name: "Persian", native: "فارسی" },
  { code: "vie", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "tha", name: "Thai", native: "ไทย" },
  { code: "ind", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "und", name: "Undetermined" },
];

export function findLanguageLabel(code?: string | null): string {
  const norm = (code ?? "und").trim().toLowerCase();
  const match = ISO639_LANGUAGES.find((l) => l.code === norm);
  return match ? match.name : norm.toUpperCase();
}

const TOKEN_MAP: Record<string, string> = {
  tr: "tur",
  tur: "tur",
  turkish: "tur",
  turkce: "tur",
  turk: "tur",
  en: "eng",
  eng: "eng",
  english: "eng",
  ja: "jpn",
  jp: "jpn",
  jpn: "jpn",
  japanese: "jpn",
  de: "deu",
  deu: "deu",
  ger: "deu",
  german: "deu",
  fr: "fra",
  fra: "fra",
  fre: "fra",
  french: "fra",
  es: "spa",
  spa: "spa",
  spanish: "spa",
  it: "ita",
  ita: "ita",
  italian: "ita",
  pt: "por",
  por: "por",
  portuguese: "por",
  ru: "rus",
  rus: "rus",
  russian: "rus",
  ar: "ara",
  ara: "ara",
  arabic: "ara",
  ko: "kor",
  kor: "kor",
  korean: "kor",
  zh: "zho",
  zho: "zho",
  chi: "zho",
  chinese: "zho",
  nl: "nld",
  nld: "nld",
  dut: "nld",
  dutch: "nld",
  pl: "pol",
  pol: "pol",
  polish: "pol",
  sv: "swe",
  swe: "swe",
  swedish: "swe",
  uk: "ukr",
  ukr: "ukr",
  ukrainian: "ukr",
};

export function inferLanguageFromFilename(name: string): string | undefined {
  const lower = name.toLowerCase();
  const stem = lower.replace(/\.[^.]+$/, "");
  const tokens = stem.split(/[^a-z0-9]+/).filter(Boolean);
  for (let i = tokens.length - 1; i >= 0; i--) {
    const mapped = TOKEN_MAP[tokens[i]];
    if (mapped) return mapped;
  }
  return undefined;
}
