import { Injectable } from "@nestjs/common";

type Side = "home" | "away";
type TeamLike = { name?: string | null; aliases?: Array<{ alias: string; language: string; verified: boolean }> };
type MatchLike = { homeTeamNameZh?: string | null; awayTeamNameZh?: string | null; homeTeam?: TeamLike; awayTeam?: TeamLike };
type EntryLike = { homeTeamName?: string | null; awayTeamName?: string | null } | null | undefined;
const EXACT_ZH: Record<string, string> = { "Cardiff City": "卡迪夫城", Wrexham: "雷克瑟姆" };

@Injectable()
export class LocalizedTeamNameService {
  resolve(match: MatchLike, entry: EntryLike, side: Side) {
    const official = side === "home" ? entry?.homeTeamName : entry?.awayTeamName;
    if (this.isChinese(official)) return { name: official!.trim(), source: "OFFICIAL_MARKET_ENTRY" };
    const canonical = side === "home" ? match.homeTeamNameZh : match.awayTeamNameZh;
    if (this.isChinese(canonical)) return { name: canonical!.trim(), source: "CANONICAL_ZH" };
    const team = side === "home" ? match.homeTeam : match.awayTeam;
    const alias = team?.aliases?.find(row => row.verified && /^zh(?:-|$)/i.test(row.language) && this.isChinese(row.alias));
    if (alias) return { name: alias.alias.trim(), source: "VERIFIED_ZH_ALIAS" };
    const translated = team?.name ? EXACT_ZH[team.name] : undefined;
    if (translated) return { name: translated, source: "EXACT_TRANSLATION" };
    return { name: (team?.name || official || canonical || "未知球队").trim(), source: "PROVIDER_FALLBACK" };
  }
  leg(match: MatchLike, entry: EntryLike) { const home = this.resolve(match, entry, "home"), away = this.resolve(match, entry, "away"); return { homeTeamNameZh: home.name, awayTeamNameZh: away.name, displayMatchName: `${home.name} vs ${away.name}`, identitySource: { home: home.source, away: away.source } }; }
  isChinese(value?: string | null) { return !!value && /[\u3400-\u9fff]/.test(value); }
}
