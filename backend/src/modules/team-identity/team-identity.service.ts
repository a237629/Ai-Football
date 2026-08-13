import { Injectable } from "@nestjs/common";
import type { Team, TeamAlias } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { TEAM_TRANSLATIONS } from "../translation/football_translation";
import { apiTeamIdFromLogo, normalizeTeamName } from "./team-name-normalizer";
import type { TeamIdentityMatch, TeamIdentityLevel } from "./team-identity.types";

const LEVEL_CONFIDENCE: Record<TeamIdentityLevel, number> = {
  EXACT_ID: 100,
  VERIFIED_ALIAS: 95,
  TRANSLATION_ALIAS: 90,
  NORMALIZED_ALIAS: 70,
  TIME_PAIR_CANDIDATE: 60,
  UNKNOWN: 0,
};

@Injectable()
export class TeamIdentityService {
  private readonly aliasCache = new Map<string, Promise<TeamAlias[]>>();
  constructor(private readonly prisma: PrismaService) {}

  clearCache() { this.aliasCache.clear(); }

  async verifiedTeamIds(name: string) {
    const aliases = (await this.aliasRows(normalizeTeamName(name))).filter((alias) => alias.verified);
    const identities = new Set(aliases.map((alias) => alias.apiTeamId));
    return identities.size === 1 ? [...new Set(aliases.map((alias) => alias.teamId))] : [];
  }

  async compare(officialName: string, apiTeam: Team): Promise<TeamIdentityMatch> {
    const officialNormalized = normalizeTeamName(officialName);
    const apiNormalized = normalizeTeamName(apiTeam.name);
    const apiTeamId = apiTeamIdFromLogo(apiTeam.logoUrl ?? apiTeam.logo);
    const identityKey = apiTeamId ? `api-football:${apiTeamId}` : `team:${apiTeam.id}`;
    if (officialName.normalize("NFKC").trim().toLocaleLowerCase("en-US") === apiTeam.name.normalize("NFKC").trim().toLocaleLowerCase("en-US")) {
      return this.result("EXACT_ID", identityKey, `球队名称与API Team #${apiTeamId ?? apiTeam.id}完全一致`);
    }

    const aliases = await this.aliasRows(officialNormalized);
    const forTeam = aliases.filter((alias) => alias.teamId === apiTeam.id || (apiTeamId && alias.apiTeamId === apiTeamId));
    const verifiedIdentities = new Set(aliases.filter((alias) => alias.verified).map((alias) => alias.apiTeamId));
    if (forTeam.some((alias) => alias.verified) && verifiedIdentities.size === 1) {
      const alias = forTeam.find((item) => item.verified)!;
      const level: TeamIdentityLevel = alias.source === "TRANSLATION" ? "TRANSLATION_ALIAS" : "VERIFIED_ALIAS";
      return this.result(level, identityKey, `${alias.source}已验证别名“${alias.alias}” -> API Team #${alias.apiTeamId}`, Math.max(LEVEL_CONFIDENCE[level], alias.confidence));
    }
    if (forTeam.length > 0) return this.result("TIME_PAIR_CANDIDATE", identityKey, `存在未验证候选别名“${forTeam[0].alias}”`, forTeam[0].confidence);

    const translation = await this.prisma.teamTranslation.findFirst({
      where: { OR: [{ apiName: officialName }, { zhName: officialName }, { nameEn: officialName }, { nameZh: officialName }] },
    });
    if (translation) {
      const names = [translation.apiName, translation.zhName, translation.nameEn, translation.nameZh].filter(Boolean).map((name) => normalizeTeamName(name!));
      if ((apiTeamId && translation.teamId === apiTeamId) || names.includes(apiNormalized)) return this.result("TRANSLATION_ALIAS", identityKey, "TeamTranslation映射命中");
    }

    const generic = await this.prisma.footballTranslation.findFirst({ where: { type: "team", OR: [{ originalName: officialName }, { zhName: officialName }] } });
    if (generic && [generic.originalName, generic.zhName].map(normalizeTeamName).includes(apiNormalized)) return this.result("TRANSLATION_ALIAS", identityKey, "FootballTranslation映射命中");

    const dictionaryMatches = Object.entries(TEAM_TRANSLATIONS).filter(([english, chinese]) =>
      (normalizeTeamName(chinese) === officialNormalized && normalizeTeamName(english) === apiNormalized)
      || (normalizeTeamName(english) === officialNormalized && normalizeTeamName(chinese) === apiNormalized));
    if (dictionaryMatches.length === 1) return this.result("TRANSLATION_ALIAS", identityKey, `内置维护翻译命中 ${dictionaryMatches[0][0]} = ${dictionaryMatches[0][1]}`);

    if (officialNormalized && officialNormalized === apiNormalized) return this.result("NORMALIZED_ALIAS", identityKey, "仅标准化名称一致，不足以自动绑定");
    return this.result("UNKNOWN", null, `未找到“${officialName}”对应 API Team #${apiTeamId ?? apiTeam.id} 的已确认identity`);
  }

  private result(level: TeamIdentityLevel, identityKey: string | null, evidence: string, confidence = LEVEL_CONFIDENCE[level]): TeamIdentityMatch {
    return { matched: level !== "UNKNOWN", eligibleForAutoMatch: ["EXACT_ID", "VERIFIED_ALIAS", "TRANSLATION_ALIAS"].includes(level), level, confidence, identityKey, evidence };
  }

  private aliasRows(normalizedAlias: string) {
    let rows = this.aliasCache.get(normalizedAlias);
    if (!rows) {
      rows = this.prisma.teamAlias.findMany({ where: { normalizedAlias }, orderBy: [{ verified: "desc" }, { confidence: "desc" }] });
      this.aliasCache.set(normalizedAlias, rows);
    }
    return rows;
  }
}
