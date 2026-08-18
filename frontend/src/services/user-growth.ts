import{http}from"@/services/http";import{hasLoginToken}from"@/services/engagement";
export type PopularMatch={matchId:number;league:string;home:string;away:string;displayCode:string;kickoffTimeBeijing:string;views:number;favorites:number;follows:number;popularityScore:number};
export const getPopularMatches=async()=>(await http.get<{data:PopularMatch[]}>("/api/popular-matches")).data.data;
export const recordUserEvent=async(eventType:"VIEW_MATCH"|"VIEW_AI_ANALYSIS"|"VIEW_AI_PICK"|"ADD_FAVORITE"|"FOLLOW_MATCH"|"VIEW_ODDS",targetId?:string|number)=>{if(!hasLoginToken())return;await http.post("/api/user/events",{eventType,targetId});};
export const getUserStatistics=async()=>hasLoginToken()?(await http.get<{views:number;favorites:number;aiViews:number;oddsViews:number;topMatches:Array<{matchId:number;events:number}>}>("/api/user/events/statistics")).data:null;
export const getObservationDashboard=async()=>(await http.get<{total:number;settled:number;winRate:number;driftStatus:string;recentCombos:Array<{comboId:string;businessDate:string;status:string}>}>("/api/historical/observation/dashboard?period=7d")).data;
