"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Eye, EyeOff, LockKeyhole, MessageSquareText, Smartphone } from "lucide-react";
import { SmsCodeButton } from "@/components/auth/SmsCodeButton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACTION_MESSAGES, CODE_PATTERN, ERROR_MESSAGES, getAuthErrorMessage, PHONE_PATTERN, STATUS_MESSAGES } from "@/constants/messages";
import { cn } from "@/lib/utils";
import { authApi } from "@/services/auth";
import { useAuthStore } from "@/store/auth-store";

type LoginMode = "code" | "password";

export function LoginForm({ onRegister }: { onRegister: () => void }) {
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [mode, setMode] = useState<LoginMode>("code");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [codeHint, setCodeHint] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!phone) return setError(ERROR_MESSAGES.PHONE_EMPTY);
    if (!PHONE_PATTERN.test(phone)) return setError(ERROR_MESSAGES.PHONE_INVALID);
    if (mode === "code" && !code) return setError(ERROR_MESSAGES.CODE_EMPTY);
    if (mode === "code" && !CODE_PATTERN.test(code)) return setError(ERROR_MESSAGES.CODE_INVALID);
    if (mode === "password" && !password) return setError(ERROR_MESSAGES.PASSWORD_EMPTY);
    if (mode === "password" && password.length < 6) return setError(ERROR_MESSAGES.PASSWORD_TOO_SHORT);
    setLoading(true);
    setError("");
    try {
      const data = mode === "code"
        ? await authApi.loginSms({ phone, code })
        : await authApi.loginPassword({ phone, password });
      setAuth(data.token, data.user);
      router.push("/dashboard");
    } catch (requestError) {
      setError(getAuthErrorMessage(requestError, ERROR_MESSAGES.LOGIN_FAILED));
    } finally {
      setLoading(false);
    }
  }

  return (
    <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }}>
      <div className="mb-6 grid grid-cols-2 rounded-lg border border-white/[0.07] bg-slate-950/30 p-1">
        {(["code", "password"] as LoginMode[]).map((item) => <button key={item} type="button" onClick={() => { setMode(item); setError(""); }} className={cn("relative rounded-md px-3 py-2 text-sm", mode === item ? "text-white" : "text-slate-500")}>{mode === item && <motion.span layoutId="login-mode" className="absolute inset-0 rounded-md border border-blue-300/15 bg-blue-500/15" />}<span className="relative">{item === "code" ? "验证码登录" : "密码登录"}</span></button>)}
      </div>
      <form className="space-y-5" onSubmit={handleSubmit} noValidate>
        <div className="space-y-2"><Label htmlFor="login-phone" className="text-slate-300">手机号</Label><div className="relative"><Smartphone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><span className="absolute left-10 top-1/2 -translate-y-1/2 border-r border-white/10 pr-2 text-sm text-slate-400">+86</span><Input id="login-phone" type="tel" inputMode="numeric" value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="请输入手机号" className="h-12 bg-slate-950/25 pl-[76px] text-white" /></div><p className="text-xs text-slate-600">示例：138 1234 5678</p></div>
        <AnimatePresence mode="wait" initial={false}>{mode === "code" ? <motion.div key="code" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="space-y-2"><Label htmlFor="login-code" className="text-slate-300">短信验证码</Label><div className="relative"><MessageSquareText className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><Input id="login-code" inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="请输入6位验证码" className="h-12 bg-slate-950/25 pl-10 pr-28 text-white" /><div className="absolute right-1.5 top-1/2 -translate-y-1/2"><SmsCodeButton phone={phone} purpose="LOGIN" onError={setError} onCodeSent={(value) => { setCode(value); setCodeHint(true); }} /></div></div>{codeHint && <p className="text-xs text-cyan-400/80">{STATUS_MESSAGES.MOCK_CODE_FILLED}</p>}</motion.div> : <motion.div key="password" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="space-y-2"><Label htmlFor="login-password" className="text-slate-300">密码</Label><div className="relative"><LockKeyhole className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><Input id="login-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="请输入登录密码" className="h-12 bg-slate-950/25 px-10 text-white" /><button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></motion.div>}</AnimatePresence>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <Button type="submit" disabled={loading} className="group h-12 w-full bg-gradient-to-r from-blue-500 to-cyan-400 font-semibold text-white">{loading ? ACTION_MESSAGES.LOGGING_IN : ACTION_MESSAGES.LOGIN}<ArrowRight className="h-4 w-4" /></Button>
      </form>
      <p className="mt-7 text-center text-sm text-slate-500">还没有账号？ <button type="button" onClick={onRegister} className="font-medium text-blue-300">立即注册</button></p>
    </motion.div>
  );
}
