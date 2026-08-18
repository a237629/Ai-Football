import {strict as assert} from "node:assert";
import {BetaOperationalHealthService,type OperationalSignals} from "../src/modules/commercial/beta-operational-health.service";
import {AdminGuard} from "../src/modules/commercial/admin.guard";

const service=new BetaOperationalHealthService();
const base:OperationalSignals={capacity:{current:2,max:20},sms:{recentSendFailures:0,recentSendTotal:0,consecutiveSendFailures:0},queue:{over30m:0,over60m:0},membership:{activationMismatch:0,sourceMismatch:0,expiredEntitled:0},http:{recentCount:0,recent5xx:0,critical5xx:0},config:{mismatches:[]},databaseUp:true,productionQrHealthy:true};
const run=(overrides:Partial<OperationalSignals>)=>service.evaluate({...base,...overrides});
assert.equal(run({}).level,"GREEN","zero metrics must stay GREEN and never produce NaN");
assert.equal(run({capacity:{current:16,max:20}}).level,"YELLOW");
assert.equal(run({capacity:{current:20,max:20}}).level,"YELLOW");
assert.equal(run({capacity:{current:21,max:20}}).level,"RED");
assert.equal(run({sms:{recentSendFailures:4,recentSendTotal:20,consecutiveSendFailures:0}}).level,"YELLOW");
assert.equal(run({sms:{recentSendFailures:5,recentSendTotal:5,consecutiveSendFailures:5}}).level,"RED");
assert.equal(run({queue:{over30m:1,over60m:0}}).level,"YELLOW");
assert.equal(run({queue:{over30m:1,over60m:1}}).level,"RED");
assert.equal(run({membership:{activationMismatch:1,sourceMismatch:0,expiredEntitled:0}}).level,"RED");
assert.equal(run({http:{recentCount:100,recent5xx:5,critical5xx:0}}).level,"YELLOW");
assert.equal(run({config:{mismatches:["AUTO_EXECUTION"]}}).level,"RED");
assert.equal(run({databaseUp:false}).level,"RED");
for(const membership of ["FREE","PRO","PRO_PLUS"]){let denied=false;try{new AdminGuard().canActivate({switchToHttp:()=>({getRequest:()=>({user:{role:"USER",membershipTier:membership}})})} as never);}catch{denied=true}assert.equal(denied,true,`${membership} normal-role admin access must be 403`);}
console.log("Phase 8.3.4.7 isolated operations canary: PASS (no database, SMS, order, cohort, membership, QR, or env mutations)");
