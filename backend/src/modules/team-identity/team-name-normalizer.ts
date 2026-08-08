const REMOVABLE_SUFFIXES = new Set(["fc", "f.c", "f.c.", "cf", "c.f", "c.f.", "afc", "a.f.c", "a.f.c.", "sc", "s.c", "s.c.", "club"]);

export function normalizeTeamName(value: string) {
  const normalized = value.normalize("NFKC").toLocaleLowerCase("en-US")
    .replace(/[‐‑‒–—−]/g, "-")
    .replace(/[.'’]/g, " ")
    .replace(/[-_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = normalized.split(" ").filter(Boolean);
  while (tokens.length > 1 && REMOVABLE_SUFFIXES.has(tokens.at(-1)!)) tokens.pop();
  return tokens.join("").replace(/足球俱乐部|足球會|足球会|俱乐部/g, "");
}

export function detectTeamNameLanguage(value: string) {
  return /[\u3400-\u9fff]/.test(value) ? "ZH" : "EN";
}

export function apiTeamIdFromLogo(logo?: string | null) {
  return logo?.match(/\/teams\/(\d+)\.png(?:\?|$)/)?.[1] ?? null;
}
