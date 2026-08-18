"use client";
import Link from "next/link";
import{useEffect,useState}from"react";
import{ArrowRight}from"lucide-react";
import{adminError,getAdminDashboard,type AdminDashboard}from"@/services/admin-console";
import{AdminPage,Card}from"./AdminUi";
export function AdminPaymentsHome(){
 const[data,setData]=useState<AdminDashboard|null>(null),[error,setError]=useState("");
 useEffect(()=>{getAdminDashboard().then(setData).catch(e=>setError(adminError(e)))},[]);
 return <AdminPage title="支付管理" description="支付宝固定金额收款码、人工到账确认与支付健康监控。">
  {error&&<Card className="text-red-200">{error}</Card>}
  {data&&<><section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[["待确认订单",data.pendingPayments],["> 2 小时",data.pending2h],["今日净收入",`¥${(data.todayNetAmount/100).toFixed(2)}`],["支付健康",data.paymentHealth]].map(([label,value])=><Card key={label as string}><p className="text-xs text-slate-500">{label}</p><p className="mt-3 font-mono text-2xl">{value}</p></Card>)}</section><Card><p className="text-sm text-slate-300">PRO QR：{data.qrStatus.PRO_MONTHLY}　·　PRO+ QR：{data.qrStatus.PRO_PLUS_MONTHLY}</p></Card></>}
  <section className="grid gap-3 md:grid-cols-4">{[["待确认付款","/admin/payments/pending"],["全部订单","/admin/payments/orders"],["收款码管理","/admin/payments/qrcodes"],["退款记录","/admin/payments/refunds"]].map(([label,href])=><Link key={href} href={href} className="flex items-center justify-between rounded-2xl border border-white/[.08] bg-white/[.025] p-5 text-sm hover:border-cyan-300/20">{label}<ArrowRight className="h-4 w-4 text-cyan-300"/></Link>)}</section>
 </AdminPage>;
}
