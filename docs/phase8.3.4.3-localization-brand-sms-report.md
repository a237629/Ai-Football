# Phase 8.3.4.3 Report

## Status

PASS — READY_FOR_REAL_SMS_AND_PAID_BETA

## Brand

brandName: KickLens  
brandNameUpper: KICKLENS  
subtitle: 足球数据研究平台  
oldBrandVisibleCount: 0  
brandConfig: `frontend/src/config/brand.ts`  
loginLogo: `/icon.svg`  
sidebarLogo: `/icon.svg`  
adminLogo: `/icon.svg`  
favicon: `/icon.svg` (HTTP 200)  
sameBrandAsset: YES

## Combo Localization

visibleComboLegs: 2  
officialChineseNameAvailable: 4 team-side names  
canonicalChineseNameAvailable: 0 used in current visible legs  
verifiedAliasAvailable: 0 used in current visible legs  
chineseDisplayed: 2/2 legs  
englishFallback: 0  
officialChineseAvailableButEnglishShown: 0

Current samples: `加的夫城 vs 雷克斯汉姆`, `巴西国际 vs 里莫`.

## Challenge

currentPlan: LOCKED / RESEARCH / virtual only  
plansChecked: 6 recorded days (4 with combo details; 2 no-action records)  
legsChecked: 8 actual combo legs plus 2 no-action records  
teamNameMissing: 0 actual combo legs  
displayMatchNameMissing: 0 actual combo legs  
chineseDisplay: PASS  
snapshotEnabled: YES (`displayMetadataVersion=zh-cn-v1`)  
historySnapshotBackfilled: YES; metadata only, with `snapshotBackfilledAt` and `snapshotBackfillSource`  
wrongTeamName: 0 observed

The backfill does not replace selection, odds, virtual stake, match identity, settlement, or PnL.

## Favicon

home: PASS  
login: PASS  
register: PASS (shared auth screen)  
matches: PASS  
analysis: PASS  
challenge: PASS  
membership: PASS  
admin: production build route present; authenticated browser session required for visual inspection  
favicon404: NO (`/icon.svg` HTTP 200)  
defaultNextIconVisible: NO

## SMS Runtime

provider: ALIYUN_PNVS  
mode: REAL  
credentialConfigured: YES  
signConfigured: YES  
templateConfigured: YES  
schemeName: DEFAULT

## SMS Fixed Config

countryCode: 86  
codeType: 1  
codeLength: 6  
validTime: 300  
interval: 60  
duplicatePolicy: 1  
returnVerifyCode: false  
templateUsesDynamicCode: YES (`##code##`)

## SMS API

sendApi: `POST /api/auth/sms/send`  
verifyApi: `POST /api/auth/sms/verify`  
sendServerAuthoritative: YES  
verifyServerAuthoritative: YES; requires provider `Code=OK` and `Model.VerifyResult=PASS` before user creation/JWT  
clientCanChangeSmsConfig: NO

## SMS Security

productionMockBlocked: YES  
debugCodeReturned: NO  
verificationCodeReturned: NO  
codeLogged: NO  
accessKeyFrontend: NO  
accessKeyTrackedInGit: NO (`backend/.env` is ignored and untracked)  
phoneLogMasked: YES (`133****9823` form)  
successfulCodeReplayBlocked: YES (one-way fingerprint consumed once)

## SMS Rate Limit

phoneInterval: 60 seconds  
hourLimit: 5 successful sends / phone  
dailyLimit: 10 successful sends / phone  
ipLimit: 20 successful sends / IP / hour  
wrongCodeCooldown: 5 failures in 5 minutes triggers a 300-second cooldown

## Aliyun Console Precondition

RAM: PASS  
AccessKey: PASS  
Sign: PASS  
Template: PASS  
consoleSend: PASS  
consoleReceive: PASS  
consoleVerify: PASS

## KickLens Real SMS Smoke

status: PASS  
testPhoneMasked: NOT PROVIDED TO AUTOMATION  
sendFromKickLensBackend: PASS  
smsReceived: PASS  
receivedCodeLength: 6  
expected: 6  
verifyFromKickLensBackend: PASS  
verifyResult: PASS  
loginSuccess: PASS  
sessionRefresh: NOT_RETESTED  
relogin: NOT_RETESTED

## Registration Smoke

status: MANUAL_SMOKE_REQUIRED / controlled second phone optional  
existingUserLogin: PENDING OPERATOR  
newUserRegistration: PENDING OPERATOR

## Admin SMS Health

provider: ALIYUN_PNVS  
mode: REAL  
lastSend: PASS (operator-confirmed application smoke)  
lastVerify: PASS (operator-confirmed application smoke)  
secretExposed: NO

## Regression

matches: PASS  
JC_BD: PASS  
odds: PASS  
details: PASS  
historical: PASS with existing degraded provider-budget advisory  
AI: PASS  
featured: PASS  
combo: PASS  
comboTier: PASS / unchanged  
challenge: PASS  
challengeTier: PASS / unchanged  
challengeNaN: PASS  
logo: PASS (69/72 real, 3 verified fallbacks, wrongLogoCount=0)  
membership: PASS  
payment: PASS (`test:phase8.3.3`, `test:phase8.3.4`, `test:phase8.3.4.2`)  
admin: PASS build and route; SMS health added  
betaGate: PASS

Build/test evidence: Prisma migration and generate PASS; backend production build PASS; frontend production build PASS; Phase 8.3.4.3 provider/localization guard PASS; Phase 8.3.3 PASS; Phase 8.3.4 PASS; Phase 8.3.4.2 PASS. Production HTTP smoke returned 200 for home, login, matches, analysis, featured, combos, challenges, membership, profile, favicon and manifest. No real SMS was sent by automation.

## Payment

mode: ALIPAY_MANUAL  
PRO_QR: ACTIVE (CNY 99 monthly)  
PRO_PLUS_QR: ACTIVE (CNY 199 monthly)  
productionQrProtected: YES

## Beta

PAID_BETA_ENABLED: false

## AUTO_EXECUTION

OFF

## Decision

- [x] 今日 Combo 已有官方中文名的赛事不再显示英文
- [x] `officialChineseAvailableButEnglishShown = 0`
- [x] 中文球队名称来自真实官方 / verified identity
- [x] Challenge 每一腿显示具体主客队，且 `displayMatchName` 不为空
- [x] Challenge Snapshot 保存球队名称，历史可复盘
- [x] Brand 统一为 KickLens，用户可见旧品牌数量为 0
- [x] Favicon 与 Login Brand Mark 同源，且不再 404
- [x] 阿里云真实 Sms Provider 已接入 Backend，Production 禁止 Mock
- [x] 动态 6 位验证码参数固定，API 不返回验证码/debugCode
- [x] AccessKey 仅后端使用，未跟踪到 Git
- [x] 手机号脱敏，验证码不写日志/明文数据库
- [x] Send/Verify 均由 Backend 调用，Verify 必须 `Code=OK + VerifyResult=PASS`
- [x] 验证失败不创建 User/Session，持久 Rate Limit 已启用
- [x] KickLens 页面真实手机号短信登录人工 Smoke
- [x] 支付、AI、Combo、Challenge 无回归
- [x] `PAID_BETA_ENABLED=false`; `AUTO_EXECUTION=false`

Decision: **READY_FOR_REAL_SMS_AND_PAID_BETA**. The operator-confirmed KickLens application smoke passed for backend send, real six-digit SMS receipt, backend verification, provider PASS, and successful login. Session refresh and relogin were not separately retested in this closure. Safety switches remain unchanged: `PAID_BETA_ENABLED=false`, `AUTO_EXECUTION=false`, `PAYMENT_MODE=ALIPAY_MANUAL`, and `AUTO_PAYMENT_CONFIRM=false`.
