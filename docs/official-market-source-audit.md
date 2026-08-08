# 官方竞彩/北京单场数据源审计

> 审计时间：2026-08-08（Asia/Shanghai）。本文只记录官方页面及其公开加载请求，未使用验证码绕过、登录绕过或第三方代理数据。

## 竞彩足球

- 官方页面：`https://www.sporttery.cn/jc/zqszsc/index.html`
- 页面公开脚本：`https://static.sporttery.cn/res_1_0/jcw/default/jc/szsc/jc_szsc_gz.js`
- 脚本实际请求：`GET https://webapi.sporttery.cn/gateway/uniform/football/getMatchListV1.qry?clientCode=3001`
- 日期参数：无独立请求参数；响应按 `businessDate` 分组，Provider 只取指定业务日。
- Cookie：不需要。
- Referer：直接请求在审计时可用；Provider 显式携带官方赛程页 Referer。
- Token：不需要。
- 分页：未发现；单次响应返回 `matchInfoList`。
- 日期切换：响应中通过 `matchDateList` 和 `matchInfoList[].businessDate` 表达。

响应根结构：

```text
success / errorCode
value.lastUpdateTime
value.matchDateList[]
value.leagueList[]
value.matchInfoList[]
  businessDate
  subMatchList[]
    matchNumStr, leagueAllName
    homeTeamAllName, awayTeamAllName
    matchDate, matchTime, sellStatus
    poolList[].poolCode / poolStatus
```

2026-08-08 抽样：`周六001`、`日本职业联赛`、`大阪樱花 vs 冈山绿雉`、`18:00`。实测响应共 52 场，其中 `businessDate=2026-08-08` 为 25 场，官方更新时间 `2026-08-08 11:00:03`。

## 北京单场

- 官方页面：`https://www.bjlot.com.cn/ssm/index.shtml`
- 页面公开脚本：`https://www.bjlot.com.cn/js/ssmIndex.js`
- 脚本实际请求：`GET https://www.bjlot.com.cn/data/200ParlayGetGame.xml?dt=<browser-date>`
- `dt`：脚本用于防止浏览器缓存，不是业务日参数；Provider 不依赖它。
- Cookie：不需要。
- Referer：直接请求在审计时可用；Provider 显式携带官方单场首页 Referer。
- Token：不需要。
- 分页：未发现；XML 包含当期数据。
- 日期切换：源站响应按 `matchTime` 分组；系统依据官方 `endTime` 按北京时间 10:00 至次日 10:00 过滤。

响应根结构：

```text
info.gameinfos.thisDraw.no
info.matches.matchInfo[].matchelem.item[]
info.matchesp.matchInfo[].matchelem.item[]
  no, matchupUniqueNo
  host/hostFull, guest/guestFull
  leagueName, endTime
  matchandstate, matchstopstate
  handicap, spitem
```

2026-08-08 抽样：期号 `26083`，`26083-0053-B100174`，`J2联赛`，`八户云罗里 vs 富山胜利`，官方停售时间 `17:25`。实测 XML 合计 290 条，北京时间 `2026-08-08 10:00` 至 `2026-08-09 10:00` 窗口内去重前 129 条。

## 稳定性结论

两个数据源在审计时均返回 HTTP 200，无登录、Cookie 或 Token 依赖。同步层保留原始响应 SHA-256 去重快照；任一源异常时不清空已有官方关联，返回 `SOURCE_STALE` 或 `SOURCE_ERROR`。
