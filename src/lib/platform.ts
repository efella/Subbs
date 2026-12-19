export function isMacOs(): boolean {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad|ipod/i.test(
    navigator.platform || navigator.userAgent || ""
  );
}

export function shortcutLabel(key: string): string {
  return isMacOs() ? `⌘${key}` : `Ctrl+${key}`;
}
