import { http } from "@/services/http";

export type ManualPaymentOrder = { orderNo:string;product:{code:string;plan:string;displayName:string};amount:number;price:number;currency:string;qrCode:{imageUrl:string}|null;status:string;submittedAt:string|null;createdAt:string;service?:ServiceWindow;confirmation?:ServiceWindow };
export type ServiceWindow = { timezone:string;serviceHours:string;active:boolean;message:string };
export type AdminPaymentOrder = { orderNo:string;user:{name:string;avatar:string|null};product:string;amount:number;price:number;currency?:string;submittedAt:string|null;createdAt:string;paidAt?:string|null;status:string;reviewCount?:number;conflictStatus?:string|null };
export type PaymentQr = { id:number;provider:string;productCode:string;product:string;amount:number;price:number;currency:string;imageUrl:string;status:string;priority:number;updatedAt:string };

export async function getManualPayment(orderNo:string){const{data}=await http.get<ManualPaymentOrder>(`/api/manual-payment/${encodeURIComponent(orderNo)}`);return data;}
export async function submitManualPayment(orderNo:string){const{data}=await http.post<ManualPaymentOrder>(`/api/manual-payment/${encodeURIComponent(orderNo)}/submitted`,{});return data;}
export async function getWaitingPayments(){const{data}=await http.get<AdminPaymentOrder[]>("/api/admin/manual-payment/waiting");return data;}
export async function getAllManualOrders(){const{data}=await http.get<AdminPaymentOrder[]>("/api/admin/manual-payment/orders");return data;}
export async function confirmManualPayment(orderNo:string){const{data}=await http.post(`/api/admin/manual-payment/${encodeURIComponent(orderNo)}/confirm`,{});return data;}
export async function markPaymentNotFound(orderNo:string){const{data}=await http.post(`/api/admin/manual-payment/${encodeURIComponent(orderNo)}/not-found`,{});return data;}
export async function cancelManualOrder(orderNo:string,reason:string){const{data}=await http.post(`/api/admin/manual-payment/${encodeURIComponent(orderNo)}/cancel`,{reason});return data;}
export async function getPaymentQrs(){const{data}=await http.get<PaymentQr[]>("/api/admin/payment-qrcodes");return data;}
export async function uploadPaymentQr(file:File,productCode:string,status="STANDBY"){const form=new FormData();form.append("file",file);form.append("productCode",productCode);form.append("status",status);const{data}=await http.post<PaymentQr>("/api/admin/payment-qrcodes",form,{headers:{"Content-Type":"multipart/form-data"}});return data;}
export async function setPaymentQrStatus(id:number,status:string){const{data}=await http.patch<PaymentQr>(`/api/admin/payment-qrcodes/${id}/status`,{status});return data;}
