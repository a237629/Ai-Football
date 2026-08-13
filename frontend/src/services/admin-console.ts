import axios from "axios";
import { http } from "@/services/http";
export type Pagination={page:number;pageSize:number;total:number;totalPages:number};
export type PageResult<T>={data:T[];pagination:Pagination};
export type AdminDashboard={totalUsers:number;todayUsers:number;freeUsers:number;proUsers:number;proPlusUsers:number;activeMembers:number;pendingPayments:number;todayConfirmedPayments:number;todayConfirmedAmount:number;monthlyConfirmedAmount:number;todayRefunds:number;qrStatus:Record<"PRO_MONTHLY"|"PRO_PLUS_MONTHLY","ACTIVE"|"NOT_CONFIGURED">};
export type AdminUser={id:number;username:string;nickname:string|null;phone:string;avatar:string|null;createdAt:string;membershipTier:string;membershipExpiresAt:string|null;status:string;role:string};
export type AdminMembership={id:string;user:{id:number;username:string;nickname:string|null;phone:string;avatar:string|null;membershipTier:string};plan:string;status:string;startsAt:string;currentPeriodEnd:string;sourcePaymentProvider:string;order:{orderNo:string;status:string}|null;refunded:boolean};
export type AdminOrder={orderNo:string;user:{id:number;username:string;nickname:string|null;phone:string;avatar:string|null};productCode:string;plan:string;amount:number;price:number;provider:string;status:string;createdAt:string;submittedAt:string|null;confirmedAt:string|null;refundedAt:string|null;reviewCount:number;lastReviewedAt:string|null;issue:string|null};
export type AdminRefund={id:string;user:{username:string;nickname:string|null;phone:string;avatar:string|null};orderNo:string;plan:string;amount:number;price:number;reason:string;notes:string|null;confirmedAt:string;admin:string;status:string};
export type AdminAudit={id:string;createdAt:string;admin:{id:number;username:string;nickname:string|null;phone:string};action:string;orderNo:string|null;userId:number|null;context:unknown;result:string;ip:string|null};
export type AdminQuery={page?:number;pageSize?:number;search?:string;plan?:string;status?:string;date?:string};
export async function getAdminDashboard(){return(await http.get<AdminDashboard>("/api/admin/dashboard")).data}
export async function getAdminUsers(params:AdminQuery){return(await http.get<PageResult<AdminUser>>("/api/admin/users",{params})).data}
export async function getAdminMemberships(params:AdminQuery){return(await http.get<PageResult<AdminMembership>>("/api/admin/memberships",{params})).data}
export async function getAdminOrders(params:AdminQuery){return(await http.get<PageResult<AdminOrder>>("/api/admin/orders",{params})).data}
export async function getAdminRefunds(params:AdminQuery){return(await http.get<PageResult<AdminRefund>>("/api/admin/refunds",{params})).data}
export async function getAdminAudit(params:AdminQuery){return(await http.get<PageResult<AdminAudit>>("/api/admin/audit",{params})).data}
export function adminError(error:unknown){if(axios.isAxiosError(error)){if(error.response?.status===401)return"登录已失效，请重新登录。";if(error.response?.status===403)return"当前账号没有管理员权限。";if(error.response?.status===404)return"资源不存在或已被移除。";if(error.response?.status===409)return"状态已被其他操作更新，请刷新后重试。";}return"操作失败，请稍后重试。"}
