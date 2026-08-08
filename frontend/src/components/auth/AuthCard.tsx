"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LoginForm } from "@/components/auth/LoginForm";
import { RegisterForm } from "@/components/auth/RegisterForm";

export function AuthCard() {
  const [view, setView] = useState<"login" | "register">("login");
  return (
    <motion.div initial={{ opacity: 0.72, y: 24, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.7 }} className="relative min-w-0 w-full max-w-[335px] overflow-hidden rounded-2xl border border-blue-300/[0.12] bg-[#0a1322]/80 p-5 shadow-[0_28px_100px_-42px_rgba(37,99,235,0.5)] backdrop-blur-2xl sm:max-w-[460px] sm:p-9">
      <div className="mb-7"><div className="mb-3 flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-blue-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />SYSTEM ONLINE</div><h1 className="text-2xl font-semibold text-white sm:text-3xl">{view === "login" ? "欢迎回到策略中心" : "创建实验室账号"}</h1><p className="mt-2 text-sm leading-6 text-slate-400">{view === "login" ? "使用中国大陆手机号安全登录。" : "注册后开始管理你的足球策略研究。"}</p></div>
      <AnimatePresence mode="wait" initial={false}>{view === "login" ? <LoginForm key="login" onRegister={() => setView("register")} /> : <RegisterForm key="register" onLogin={() => setView("login")} />}</AnimatePresence>
    </motion.div>
  );
}
