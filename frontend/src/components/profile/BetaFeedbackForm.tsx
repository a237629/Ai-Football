"use client";
import {FormEvent,useState} from "react";
import {http} from "@/services/http";

export function BetaFeedbackForm(){
 const[category,setCategory]=useState("OTHER"),[message,setMessage]=useState(""),[state,setState]=useState("");
 const submit=async(e:FormEvent)=>{e.preventDefault();setState("提交中…");try{await http.post("/api/beta/feedback",{category,message,page:"/profile"});setMessage("");setState("感谢反馈，我们已收到。");}catch{setState("提交失败，请稍后重试。");}};
 return <section className="rounded-2xl border border-white/[0.06] bg-white/[0.018] p-5"><h2 className="text-sm font-medium text-white">Beta 反馈</h2><p className="mt-1 text-xs text-slate-500">反馈不会上传 LocalStorage、Token 或其他浏览器秘密信息。</p><form onSubmit={submit} className="mt-4 grid gap-3"><select value={category} onChange={e=>setCategory(e.target.value)} className="rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-sm text-slate-200">{["BUG","DATA","UX","PAYMENT","FEATURE","OTHER"].map(x=><option key={x}>{x}</option>)}</select><textarea required minLength={3} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="请描述遇到的问题或建议" className="min-h-24 rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-sm text-slate-200"/><div className="flex items-center justify-between"><span className="text-xs text-slate-500">{state}</span><button className="rounded-xl bg-cyan-300 px-4 py-2 text-xs font-medium text-slate-950">提交反馈</button></div></form></section>;
}
