import {PrismaClient} from "@prisma/client";
import {config as loadEnv} from "dotenv";
import {resolve} from "node:path";
import {getJingCaiDayRange} from "../src/common/time/jingcai-day";

loadEnv({path:resolve(__dirname,"../.env"),quiet:true});
const prisma=new PrismaClient();
const unique=<T>(values:T[])=>[...new Set(values)];
async function main(){
 const businessDate=process.argv[2]??getJingCaiDayRange().jingCaiDate;
 const entries=await prisma.officialMarketEntry.findMany({where:{businessDate},include:{match:{include:{homeTeam:true,awayTeam:true}}},orderBy:{officialCode:"asc"}});
 const matchIds=unique(entries.flatMap(row=>row.matchId==null?[]:[row.matchId]));
 const matches=await prisma.match.findMany({where:{id:{in:matchIds}},include:{homeTeam:true,awayTeam:true}});
 const latestOdds=await prisma.oddsLatestV2.findMany({where:{snapshot:{OR:[{officialMarketEntryId:{in:entries.map(row=>row.id)}},{matchId:{in:matchIds}}]}},include:{snapshot:{include:{selections:true}}}});
 const oddsMatchIds=new Set(latestOdds.flatMap(row=>row.snapshot.matchId==null?[]:[row.snapshot.matchId]));
 const formRows=await prisma.historicalFormSnapshot.findMany({where:{businessDate,teamId:{in:unique(matches.flatMap(row=>[row.homeTeamId,row.awayTeamId]))}},select:{teamId:true}}),formTeams=new Set(formRows.map(row=>row.teamId));
 const v1=await prisma.matchAnalysisSnapshot.findMany({where:{matchId:{in:matchIds}},orderBy:{generatedAt:"desc"}}),latestV1=v1.filter((row,index)=>v1.findIndex(candidate=>candidate.matchId===row.matchId)===index);
 const details=await prisma.matchAnalysisDetailSnapshot.findMany({where:{businessDate},orderBy:{createdAt:"desc"}}),latestDetails=details.filter((row,index)=>details.findIndex(candidate=>candidate.aggregatedMatchId===row.aggregatedMatchId&&candidate.analysisVersion===row.analysisVersion)===index);
 const v2=latestDetails.filter(row=>row.analysisVersion==="analysis-v2"),v3=latestDetails.filter(row=>row.analysisVersion==="analysis-v3");
 const decisions=v3.map(row=>({matchId:row.aggregatedMatchId,level:row.analysisDataLevel,risk:row.riskLevel,decision:(row.scoreSnapshot as any)?.decision,opportunities:row.opportunitiesJson}));
 const formal=decisions.filter(row=>row.decision?.grade==="A"),observation=decisions.filter(row=>row.decision&&row.decision.grade!=="A");
 const report=await prisma.dailyAIReport.findUnique({where:{businessDate}}),combos=await prisma.comboPlan.findMany({where:{businessDate},include:{legs:true}}),challenge=await prisma.aIChallenge.findFirst({where:{challengeType:"PUBLIC",status:"ACTIVE"},include:{dailyPlans:{where:{businessDate},include:{comboPlan:{include:{legs:true}}}}}});
 const logoRows=entries.flatMap(entry=>[{slot:"home",entryId:entry.id,name:entry.homeTeamName,league:entry.leagueName,matchId:entry.matchId,team:entry.match?.homeTeam,matchLogo:entry.match?.homeTeamLogo},{slot:"away",entryId:entry.id,name:entry.awayTeamName,league:entry.leagueName,matchId:entry.matchId,team:entry.match?.awayTeam,matchLogo:entry.match?.awayTeamLogo}]);
 const realLogo=(row:any)=>Boolean(row.matchLogo||row.team?.logoUrl||row.team?.logo);
 const missing=logoRows.filter(row=>!realLogo(row)).map(row=>({teamName:row.name,officialEntryId:row.entryId,canonicalTeamId:row.team?.id??null,providerTeamIds:[],league:row.league,currentPath:{matchLogo:row.matchLogo??null,teamLogoUrl:row.team?.logoUrl??null,teamLogo:row.team?.logo??null}}));
 console.log(JSON.stringify({businessDate,funnel:{officialEntries:entries.length,officialMatches:unique(entries.map(row=>row.aggregateId?.toString()??`${row.kickoffTime.toISOString()}-${row.homeTeamName}-${row.awayTeamName}`)).length,aggregatedMatches:await prisma.officialMatchAggregate.count({where:{businessDate}}),canonicalMatches:matchIds.length,oddsAvailable:oddsMatchIds.size,historicalFormAvailable:matches.filter(row=>formTeams.has(row.homeTeamId)&&formTeams.has(row.awayTeamId)).length,analysisV1:latestV1.length,analysisV2:v2.length,analysisV3:v3.length,decisionRows:decisions.length,dailyAnalysisCandidates:decisions.length,formalCandidates:formal.length,observationCandidates:observation.length,dailyCandidatePool:v2.length},analysisLevels:Object.fromEntries(["BASIC","PARTIAL","FULL"].map(level=>[level,v2.filter(row=>row.analysisDataLevel===level).length])),sampleDecisions:decisions.slice(0,5),dailyReport:report?{summary:report.summary,topMatches:report.topMatches,riskSummary:report.riskSummary}:null,combos:combos.map(row=>({id:row.id.toString(),riskMode:row.riskMode,status:row.status,legs:row.legs.length,totalOdds:Number(row.totalOdds)})),challenge:challenge?{id:challenge.id.toString(),dayPlan:challenge.dailyPlans.map(row=>({id:row.id.toString(),status:row.status,stake:Number(row.virtualStake),comboId:row.comboPlanId?.toString()??null,legs:row.comboPlan?.legs.length??0}))}:null,logos:{visibleMatches:unique(entries.map(row=>row.aggregateId?.toString()??String(row.id))).length,teamSlots:logoRows.length,realLogoSlots:logoRows.filter(realLogo).length,fallbackSlots:missing.length,coverage:logoRows.length?logoRows.filter(realLogo).length/logoRows.length:1,missing}},null,2));
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>prisma.$disconnect());
