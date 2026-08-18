"use client";
/* eslint-disable @next/next/no-img-element -- payment QR must be served byte-for-byte without image optimization */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, LoaderCircle, Maximize2, RefreshCw, ShieldCheck } from "lucide-react";
import { getManualPayment, submitManualPayment, trackCommercialEvent, type ManualPaymentOrder } from "@/services/manual-payment";

const apiBase=process.env.NEXT_PUBLIC_API_URL??"http://localhost:3001";
export function AlipayManualPaymentPage({orderNo}:{orderNo:string}){
 const[order,setOrder]=useState<ManualPaymentOrder|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const load=useCallback(()=>getManualPayment(orderNo).then(setOrder).catch(()=>setError("支付订单不存在或无权访问。")),[orderNo]);
 useEffect(()=>{void load();void trackCommercialEvent("PAYMENT_PAGE_VIEW",undefined,orderNo)},[load,orderNo]);
 useEffect(()=>{if(order?.status!=="WAITING_MANUAL_CONFIRMATION")return;const timer=setInterval(()=>void load(),30000);return()=>clearInterval(timer)},[order?.status,load]);
 if(error)return <main className="mx-auto max-w-lg p-6"><div className="rounded-2xl border border-red-300/20 bg-red-400/5 p-6 text-red-100">{error}</div></main>;
 if(!order)return <main className="grid min-h-[60vh] place-items-center"><LoaderCircle className="h-7 w-7 animate-spin text-cyan-300"/></main>;
 const waiting=order.status==="WAITING_MANUAL_CONFIRMATION",paid=order.status==="PAID",src=order.qrCode?.imageUrl?`${apiBase}${order.qrCode.imageUrl}`:"";
 const submit=async()=>{setBusy(true);setError("");try{setOrder(await submitManualPayment(orderNo))}catch{setError("提交失败，请稍后重试。")}finally{setBusy(false)}};
 return <main className="mx-auto flex min-h-[calc(100vh-8rem)] max-w-xl items-center px-4 py-8"><section className="w-full rounded-3xl border border-cyan-300/15 bg-[#071321]/90 p-6 shadow-[0_30px_100px_-45px_rgba(34,211,238,.45)] sm:p-8">
  <div className="flex items-center gap-3 text-cyan-200"><ShieldCheck className="h-5 w-5"/><span className="text-xs tracking-[.18em]">ALIPAY MANUAL PAYMENT</span></div>
  <h1 className="mt-6 text-2xl font-semibold text-white">开通 {order.product.plan}</h1><p className="mt-2 font-mono text-3xl text-white">¥{order.price.toFixed(0)}<span className="ml-2 text-sm font-normal text-slate-500">/ 月</span></p>
  <div className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-white/[.035] p-3 text-xs text-slate-400"><span>订单号</span><span className="truncate text-right font-mono text-slate-200">{order.orderNo}</span><span>应付金额</span><span className="text-right text-white">¥{order.price.toFixed(2)}</span><span>订单状态</span><span className="text-right text-cyan-200">{order.status}</span>{order.expiresAt&&<><span>支付有效期</span><span className="text-right">{new Date(order.expiresAt).toLocaleString("zh-CN")}</span></>}</div>
  {paid?<><Status title="会员已开通" detail="支付已确认，会员权益已经生效。"/><Link href="/membership" className="mt-4 block rounded-xl bg-emerald-300 py-3 text-center font-medium text-slate-950">返回会员中心</Link></>:waiting?<><Status title="付款确认中" detail="我们正在核对支付宝到账信息，确认到账后会员权益将自动生效；请勿重复创建订单或重复付款。"/><button disabled={busy} onClick={()=>{setBusy(true);void load().finally(()=>setBusy(false))}} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/20 py-3 text-sm text-cyan-100"><RefreshCw className={`h-4 w-4 ${busy?"animate-spin":""}`}/>刷新确认状态</button></>:<>
   <div className="mt-7 rounded-2xl border border-white/[.08] bg-white p-4"><img data-testid="alipay-active-qr" src={src} alt={`${order.product.plan} 支付宝收款二维码`} className="mx-auto aspect-square w-full max-w-[280px] object-contain"/></div>
   <a href={src} target="_blank" rel="noreferrer" className="mt-3 flex items-center justify-center gap-2 text-xs text-cyan-200"><Maximize2 className="h-4 w-4"/>查看大图 / 长按保存二维码</a>
   <p className="mt-5 text-center text-sm leading-6 text-slate-300">请使用支付宝扫描上方二维码完成付款。</p>
   <button data-testid="manual-payment-submitted" disabled={busy} onClick={()=>void submit()} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 py-3.5 font-medium text-slate-950 disabled:opacity-50">{busy&&<LoaderCircle className="h-4 w-4 animate-spin"/>}我已付款</button>
  </>}
  {(order.confirmation??order.service)&&<p className="mt-5 rounded-xl bg-white/[.035] p-3 text-center text-xs leading-5 text-slate-400">{(order.confirmation??order.service)!.message}<br/>人工确认时段：{(order.confirmation??order.service)!.serviceHours}（{(order.confirmation??order.service)!.timezone}）</p>}
 </section></main>;
}
function Status({title,detail}:{title:string;detail:string}){return <div className="mt-8 rounded-2xl border border-emerald-300/15 bg-emerald-300/[.04] p-6 text-center"><CheckCircle2 className="mx-auto h-10 w-10 text-emerald-300"/><h2 className="mt-4 text-lg font-semibold text-white">{title}</h2><p className="mt-2 text-sm leading-6 text-slate-400">{detail}</p></div>}
