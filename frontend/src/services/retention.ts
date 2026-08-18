import { http } from "@/services/http";

export type DailyAIReport = { businessDate:string;summary:string;topMatches:Array<{matchId:number;home:string;away:string;grade:string;score:number;summary:string}>;riskSummary:{grades:Record<string,number>;risks:Record<string,number>;totalMatches:number};createdAt:string;autoExecution:false };
export type UserQuota = { date:string;plan:"FREE"|"PRO"|"PRO_PLUS";unlimited:boolean;analysis:{used:number;limit:number|null;remaining:number|null};review:{used:number;limit:number|null;remaining:number|null} };
export type AIHistory = { count:number;data:Array<{id:string;aggregatedMatchId:number;action:"VIEW_ANALYSIS"|"VIEW_PICK"|"VIEW_REVIEW";createdAt:string;match:{league:string;home:string;away:string}|null}> };
export type UserTasks = { businessDate:string;data:Array<{taskType:string;status:string;reward:string}> };
export type Notifications = { unread:number;data:Array<{id:string;type:string;title:string;content:string;readStatus:string;createdAt:string}> };

export const getDailyAIReport=async()=>(await http.get<DailyAIReport>("/api/ai-report/today")).data;
export const getUserQuota=async()=>(await http.get<UserQuota>("/api/user/quota")).data;
export const getAIHistory=async()=>(await http.get<AIHistory>("/api/user/ai-history")).data;
export const getUserTasks=async()=>(await http.get<UserTasks>("/api/user/tasks")).data;
export const getNotifications=async()=>(await http.get<Notifications>("/api/notifications")).data;
export const recordAIHistory=async(aggregatedMatchId:number,action:"VIEW_ANALYSIS"|"VIEW_PICK"|"VIEW_REVIEW")=>(await http.post("/api/user/ai-history",{aggregatedMatchId,action})).data;
export const completeDailyTask=async(taskType:"VIEW_PICK"|"FAVORITE_MATCH"|"VIEW_ANALYSIS")=>(await http.post("/api/tasks/complete",{taskType})).data;
export const getAIReview=async(aggregatedMatchId:number)=>(await http.get(`/api/ai-reviews/${aggregatedMatchId}`)).data;
