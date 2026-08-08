# Team Identity + Official Match Matcher 2.0 验收报告

> 业务日：2026-08-08  
> 验收时间：2026-08-08（Asia/Shanghai）  
> 范围：Team Identity、League Identity、Official Match Matcher 2.0、匹配审计字段及154场复测。未修改 API-Football Provider、双自然日同步、业务窗口、官方竞彩/北单 Provider、赔率、前端、登录、收藏或关注模块。

## 1. 结论

Matcher 2.0 已完成并应用到数据库中的25场竞彩足球和129场北京单场：

| 市场 | MATCHED | AMBIGUOUS | UNMATCHED | 匹配率 |
|---|---:|---:|---:|---:|
| 竞彩足球 | 25 | 0 | 0 | 100.00% |
| 北京单场 | 125 | 0 | 4 | 96.90% |
| 合计 | **150** | **0** | **4** | **97.40%** |

自动匹配率高于原预计的85%～95%，但没有降低阈值或扩大时间窗：149场置信度95，1场置信度90，自动阈值仍为90。剩余4场均因北单停售时间与API开赛时间相差90～150分钟而拒绝自动绑定。

## 2. Team Identity 架构

新增轻量 `TeamAlias`，不重构原 Team 模型：

```text
TeamAlias
  teamId             内部Team主键
  apiTeamId          API-Football稳定team id
  alias              原始名称
  normalizedAlias    标准化检索键
  language           ZH / EN
  source             API_FOOTBALL / OFFICIAL_JINGCAI / OFFICIAL_BEIDAN / MANUAL / TRANSLATION
  verified           是否人工或数据确认
  confidence         identity置信度
```

identity优先级：

1. `EXACT_ID`
2. `VERIFIED_ALIAS`
3. `TRANSLATION_ALIAS`
4. `NORMALIZED_ALIAS`
5. `TIME_PAIR_CANDIDATE`
6. `UNKNOWN`

只有前三种可参与自动比赛绑定。标准化名称和纯时间配对不能单独触发自动匹配。

API teamId 从 API-Football 球队logo地址中的稳定ID提取，并写入TeamAlias。当前共527条别名记录。

名称标准化使用 Unicode NFKC、大小写、空格、连字符、句点处理，并仅在名称末尾处理 FC/F.C./CF/AFC/SC/Club 等后缀。标准化相同仍只归类为 `NORMALIZED_ALIAS`，不会因此直接确认球队身份。

## 3. League Identity 架构

League Identity 使用 API leagueId 作为候选侧最高优先级，避免仅凭 `Bundesliga`、`1. Division`、`Premiership`、`Championship` 等跨国家重名联赛误判。

已覆盖当前43种官方联赛名称，并覆盖任务要求的英格兰、西班牙、意大利、德国、法国、葡萄牙、荷兰、苏格兰、瑞士、挪威、瑞典、丹麦、芬兰、爱尔兰、比利时、波兰、巴西、阿根廷、美国、日本、韩国、澳大利亚及欧战主要联赛。

联赛不再是第一层拒绝条件。它只在“时间 + 主客队identity”产生多个直接候选时用于消歧；唯一球队对候选不会因联赛名称不同直接失败。

## 4. Matcher 2.0 规则

1. 查询官方开赛Instant ±30分钟的 API-Football Match。
2. 分别验证官方主队→API主队、官方客队→API客队。
3. 同时执行主客反向检查；反向成立时返回 `HOME_AWAY_REVERSED`，不自动绑定。
4. 只有两队identity均为 `EXACT_ID`、`VERIFIED_ALIAS` 或 `TRANSLATION_ALIAS` 才形成直接候选。
5. 多个直接候选时使用 League Identity 消歧；仍不唯一则 `AMBIGUOUS`。
6. 置信度必须不低于 `AUTO_MATCH_THRESHOLD=90`。
7. ±30分钟内未命中时，只读搜索±12小时的已确认球队对，用于输出 `TIME_MISMATCH`，不会扩大自动匹配窗口。

诊断原因支持：`TEAM_IDENTITY_MISSING`、`MULTIPLE_MATCH_CANDIDATES`、`HOME_AWAY_REVERSED`、`TIME_MISMATCH`、`LEAGUE_AMBIGUOUS`、`NO_CANDIDATE`。

## 5. Team Identity 覆盖率

| 指标 | 数量 |
|---|---:|
| 官方赛事 | 154 |
| ±10分钟任意API时间候选 | 154 |
| 官方唯一球队名称 | 270 |
| 已确认Team Identity | **270** |
| 未知Team Identity | **0** |
| TeamAlias记录 | 527 |

125场北单对阵经过逐场主客方向审阅后建立verified alias；竞彩中的中文变体，例如“大宫松鼠RB/RB大宫松鼠”“新潟天鹅/新泻天鹅”“朴次茅斯/朴茨茅斯”“阿纳西/阿讷西”等，作为独立人工确认别名加入相同API teamId。

## 6. 匹配审计字段

每条自动MATCHED的 `OfficialMarketEntry` 保存：

- `id`：officialMarketEntryId
- `matchId`
- `matchedFixtureId`
- `matchConfidence`
- `matchReason`
- `matchedAt`

150条MATCHED全部通过结构审计：fixtureId与DataSource一致、主客队verified identity方向一致、置信度≥90、reason和matchedAt非空。结构审计通过率150/150。

置信度分布：

| 置信度 | 数量 |
|---:|---:|
| 95 | 149 |
| 90 | 1 |

identity等级分布：149场为双方 `VERIFIED_ALIAS`；1场为一方 `VERIFIED_ALIAS`、一方 `EXACT_ID`。

## 7. 30场抽样核对

以下样本使用固定随机种子从MATCHED结果抽取，包含竞彩10场、北单20场。时间均为北京时间。

### 竞彩足球10场

| 编号 | 官方对阵 / 联赛 / 时间 | API fixture / 对阵 / 时间 | 置信度 | 原因 |
|---|---|---|---:|---|
| 周六025 | 博塔弗戈 vs 弗鲁米嫩塞 / 巴西甲 / 08-09 08:00 | 1492321 / Botafogo vs Fluminense / 08-09 08:00 | 95 | 双方VERIFIED_ALIAS，0分钟，BRAZIL_A |
| 周六007 | 女王公园巡游者 vs 米尔沃尔 / 英联杯 / 21:00 | 1567411 / QPR vs Millwall / 21:00 | 95 | 双方VERIFIED_ALIAS，0分钟，ENGLAND_CUP |
| 周六011 | 维京 vs 萨尔普斯堡 / 挪超 / 22:00 | 1494731 / Viking vs Sarpsborg 08 FF / 22:00 | 95 | 双方VERIFIED_ALIAS，0分钟，NORWAY_1 |
| 周六020 | 蒙彼利埃 vs 第戎 / 法乙 / 08-09 02:45 | 1552427 / Montpellier vs Dijon / 02:45 | 95 | 双方VERIFIED_ALIAS，0分钟，FRANCE_2 |
| 周六002 | 大宫松鼠RB vs 新潟天鹅 / J2 / 18:00 | 1606601 / Omiya Ardija vs Albirex Niigata / 18:00 | 95 | 双方VERIFIED_ALIAS，0分钟，J2 |
| 周六005 | 金泉尚武 vs 首尔FC / K1 / 19:00 | 1507025 / Gimcheon Sangmu FC vs FC Seoul / 19:00 | 95 | 双方VERIFIED_ALIAS，0分钟，K1 |
| 周六024 | 阿马多拉 vs 里斯本竞技 / 葡超 / 08-09 03:30 | 1575448 / Estrela vs Sporting CP / 03:30 | 95 | 双方VERIFIED_ALIAS，0分钟，PORTUGAL_1 |
| 周六014 | 米亚尔比 vs 埃尔夫斯堡 / 瑞典超 / 23:30 | 1494237 / Mjallby AIF vs IF Elfsborg / 23:30 | 95 | 双方VERIFIED_ALIAS，0分钟，SWEDEN_1 |
| 周六013 | 马里迪莫 vs 卡萨皮亚 / 葡超 / 22:30 | 1575451 / Maritimo vs Casa Pia / 22:30 | 95 | 双方VERIFIED_ALIAS，0分钟，PORTUGAL_1 |
| 周六022 | 阿尔克马尔 vs 海牙 / 荷甲 / 08-09 03:00 | 1552121 / AZ Alkmaar vs ADO Den Haag / 03:00 | 95 | 双方VERIFIED_ALIAS，0分钟，NETHERLANDS_1 |

### 北京单场20场

| 官方编号 | 官方对阵 / 联赛 | API fixture / 对阵 | 时间差 | 置信度 |
|---|---|---|---:|---:|
| 26083-0169-B55051 | 维拉诺瓦 vs 累西腓体育 / 巴西乙 | 1520809 / Vila Nova vs Sport Recife | 5分钟 | 95 |
| 26083-0101-B102752 | 格里姆斯比 vs 布莱克浦 / 英联杯 | 1567403 / Grimsby vs Blackpool | 5分钟 | 95 |
| 26083-0167-B51170 | 格雷米奥 vs 圣保罗 / 巴西甲 | 1492326 / Gremio vs Sao Paulo | 5分钟 | 95 |
| 26083-0069-A54064 | 金泉尚武 vs FC首尔 / K1 | 1507025 / Gimcheon Sangmu FC vs FC Seoul | 5分钟 | 95 |
| 26083-0141-B102763 | 科尔切斯特联 vs 南安普顿 / 英联杯 | 1567398 / Colchester vs Southampton | 5分钟 | 95 |
| 26083-0059-A100191 | 福冈黄蜂 vs 神户胜利船 / J1 | 1554000 / Avispa Fukuoka vs Vissel Kobe | 5分钟 | 95 |
| 26083-0173-B51173 | 雷莫 vs 米内罗竞技 / 巴西甲 | 1492328 / Remo vs Atletico-MG | 5分钟 | 95 |
| 26083-0105-B102753 | 普雷斯顿 vs 哈德斯菲尔德 / 英联杯 | 1567410 / Preston vs Huddersfield | 5分钟 | 95 |
| 26083-0162-B98534 | 罗德兹 vs 拉瓦勒 / 法乙 | 1552430 / Rodez vs Laval | 5分钟 | 95 |
| 26083-0104-B102762 | 诺维奇 vs 米尔顿凯恩斯 / 英联杯 | 1567408 / Norwich vs Milton Keynes Dons | 5分钟 | 95 |
| 26083-0175-B55042 | 博塔弗戈SP vs 米内罗美洲 / 巴西乙 | 1520802 / Botafogo SP vs America Mineiro | 5分钟 | 95 |
| 26083-0146-B104203 | 哈特贝格 vs 格拉茨风暴 / 奥甲 | 1561902 / TSV Hartberg vs Sturm Graz | 5分钟 | 95 |
| 26083-0163-B98535 | 索肖 vs 圣埃蒂安 / 法乙 | 1552431 / Sochaux vs Saint Etienne | 5分钟 | 95 |
| 26083-0068-A54062 | 富川1995 vs 光州FC / K1 | 1507023 / Bucheon FC 1995 vs Gwangju FC | 5分钟 | 95 |
| 26083-0164-B101593 | 韦斯特洛 vs 圣吉罗斯联合 / 比甲 | 1558585 / KVC Westerlo vs Union St. Gilloise | 5分钟 | 95 |
| 26083-0135-B105382 | 黑白布雷根茨 vs 卡普芬贝格 / 奥乙 | 1567870 / Schwarz-Weiß Bregenz vs SV Kapfenberg | 5分钟 | 95 |
| 26083-0166-B98837 | 阿尔克马尔 vs 海牙 / 荷甲 | 1552121 / AZ Alkmaar vs ADO Den Haag | 5分钟 | 95 |
| 26083-0126-B108464 | 特普利采 vs 比尔森胜利 / 捷克甲 | 1559983 / Teplice vs Plzen | 5分钟 | 95 |
| 26083-0093-B102766 | 布罗姆利 vs 雷丁 / 英联杯 | 1567392 / Bromley vs Reading | 5分钟 | 95 |
| 26083-0060-B100177 | RB大宫松鼠 vs 新泻天鹅 / J2 | 1606601 / Omiya Ardija vs Albirex Niigata | 5分钟 | 95 |

抽样中30/30主客方向、球队含义、联赛和时间均一致。

## 8. 未匹配列表

4场均已确认球队identity，但官方北单字段使用的停售时间与API开赛时间差异超过±30分钟。继续保留UNMATCHED比扩大自动时间窗更安全。

| 官方编号 | 官方联赛/对阵/时间（北京时间） | 最近API候选 | 差异 | 失败原因 | 需要处理 |
|---|---|---|---:|---|---|
| 26083-0177-B51171 | 巴西甲 / 科里蒂巴 vs 沙佩科恩斯 / 08-09 06:00 | 1492323 / Coritiba vs Chapecoense-sc / 07:30 | 90分钟 | TIME_MISMATCH | 人工确认官方停售与开赛时间 |
| 26083-0178-B51165 | 巴西甲 / 博塔弗戈 vs 弗鲁米嫩塞 / 08-09 06:00 | 1492321 / Botafogo vs Fluminense / 08:00 | 120分钟 | TIME_MISMATCH | 人工确认；竞彩同场已安全匹配 |
| 26083-0179-B110533 | 阿职联 / 科尔多瓦学院 vs 门多萨体操 / 08-09 06:00 | 1493056 / Instituto Cordoba vs Gimnasia M. / 08:30 | 150分钟 | TIME_MISMATCH | 人工确认官方停售与开赛时间 |
| 26083-0180-B110535 | 阿职联 / 阿根廷独立 vs 普拉腾斯 / 08-09 06:00 | 1493054 / Independiente vs Platense / 08:30 | 150分钟 | TIME_MISMATCH | 人工确认官方停售与开赛时间 |

这些案例不缺 TeamAlias 或 LeagueAlias；需要人工确认北单时间语义，不应通过增加别名或扩大时间容差解决。

## 9. Ambiguous列表

本批次 `AMBIGUOUS=0`。Matcher保留多候选防护：若两队identity形成多个候选且League Identity无法唯一消歧，将返回 `MULTIPLE_MATCH_CANDIDATES` 或 `LEAGUE_AMBIGUOUS`，不会自动选取。

## 10. 自动匹配准确率评估

- 自动匹配覆盖率：150/154，97.40%。
- 150条全量结构审计：150/150通过。
- 随机抽查：30/30主客方向、对阵语义、时间和联赛合理。
- 所有自动结果置信度≥90；没有 `NORMALIZED_ALIAS` 或 `TIME_PAIR_CANDIDATE` 单独触发自动绑定。
- 4个时间异常案例保持UNMATCHED。

因此当前批次具备较高可信度。结构审计和30场抽查不能替代长期人工抽样监控；后续新增别名仍应保持verified审核流程。

## 11. Migration情况

新增并已成功应用：

```text
20260808203000_team_identity_matcher_v2
```

迁移内容：新增 `team_alias` 表；为 `official_market_entry` 增加 `matchConfidence`、`matchedFixtureId`、`matchedAt`。未重构Team模型，也未修改其他业务表。

## 12. 修改文件

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20260808203000_team_identity_matcher_v2/migration.sql`
- `backend/src/modules/team-identity/team-identity.module.ts`
- `backend/src/modules/team-identity/team-identity.service.ts`
- `backend/src/modules/team-identity/team-identity.types.ts`
- `backend/src/modules/team-identity/team-name-normalizer.ts`
- `backend/src/modules/team-identity/league-identity.service.ts`
- `backend/src/modules/official-match/official-match-matcher.service.ts`
- `backend/src/modules/official-match/official-match.service.ts`
- `backend/src/modules/official-match/official-match.module.ts`
- `backend/scripts/generate-team-identity-candidates.ts`
- `backend/scripts/seed-verified-team-aliases.ts`
- `backend/scripts/verify-matcher-v2.ts`
- `docs/team-identity-matcher-v2-report.md`

`backend/src/modules/translation/football_translation.ts` 已检查为UTF-8且中文可正常读取，本轮无需修改编码或内容。

## 13. Build结果

执行根工作区生产构建：

```text
npm run build
```

结果：exit code 0。

- NestJS build：成功。
- Next.js build：成功，TypeScript通过，27个页面生成完成。

## 14. 停止点

Team Identity + Official Match Matcher 2.0 已完成。本轮未进入赔率、AI分析或实时比赛模块，等待下一步确认。
