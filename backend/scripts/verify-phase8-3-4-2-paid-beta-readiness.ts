import { NestFactory } from "@nestjs/core";
import { AppModule } from "../src/app.module";
import { PaidBetaReadinessService } from "../src/modules/commercial/paid-beta-readiness.service";
import { DailyAIReportService } from "../src/modules/phase7a/daily-ai-report.service";

const check=(value:unknown,message:string)=>{if(!value)throw new Error(`PHASE8_3_4_2_FAILED:${message}`)};
async function main(){
 const app=await NestFactory.createApplicationContext(AppModule,{logger:false});
 try{
  const readiness=app.get(PaidBetaReadinessService),reports=app.get(DailyAIReportService);
  const before=await readiness.snapshot();
  const report=await reports.today(before.businessDate);
  const after=await readiness.snapshot(before.businessDate);
  check(before.readiness==="READY","READINESS_NOT_READY");
  check(before.payment.mode==="ALIPAY_MANUAL","PAYMENT_MODE");
  check(before.payment.betaEnabled===false,"BETA_SWITCH_MUST_END_FALSE");
  check(before.payment.autoExecution===false,"AUTO_EXECUTION_MUST_END_FALSE");
  const expectedMatches=before.aiDaily.canonicalMatches;
  check(expectedMatches>0,"CANONICAL_MATCHES_MISSING");
  check(before.aiDaily.decisionReadyMatches===expectedMatches&&before.aiDaily.scannedMatches===expectedMatches,"SCANNED_NOT_CANONICAL");
  check(before.aiDaily.trace.every(row=>row.v2&&row.v3&&row.scannedIncluded&&!row.exclusionReason),"SCAN_TRACE_INCOMPLETE");
  check(Number((report as any).riskSummary?.scannedMatches)===expectedMatches,"DAILY_REPORT_SCANNED_NOT_CANONICAL");
  check(before.historical.health==="DEGRADED"&&before.historical.localReplayContinues,"HISTORICAL_HEALTH_SEMANTICS");
  check(before.logo.real>0&&before.logo.fallback>=0&&before.logo.wrongLogoCount===0,"LOGO_HEALTH");
  check(before.tierIntegrity.status==="HEALTHY"&&before.challenge.status==="HEALTHY","TIER_INVARIANT");
  check(JSON.stringify(before.payment.productionQrSnapshot)===JSON.stringify(after.payment.productionQrSnapshot),"PRODUCTION_QR_MUTATED");
  console.log(JSON.stringify({status:"PASS",businessDate:before.businessDate,readiness:before.readiness,advisories:before.advisories,metrics:before.aiDaily,historical:before.historical,logo:before.logo,tierIntegrity:before.tierIntegrity,challenge:before.challenge,productionQrBefore:before.payment.productionQrSnapshot,productionQrAfter:after.payment.productionQrSnapshot,cohorts:before.cohorts,safety:{paymentMode:before.payment.mode,paidBetaEnabled:before.payment.betaEnabled,autoExecution:before.payment.autoExecution,openApiAutoConfirmation:before.payment.openApiAutoConfirmation}},null,2));
 }finally{await app.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
