"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, MessageSquareText, Smartphone } from "lucide-react";
import { SmsCodeButton } from "@/components/auth/SmsCodeButton";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACTION_MESSAGES, CODE_PATTERN, ERROR_MESSAGES, getAuthErrorMessage, PHONE_PATTERN, STATUS_MESSAGES } from "@/constants/messages";
import { authApi } from "@/services/auth";
import { useAuthStore } from "@/store/auth-store";

export function RegisterForm({ onLogin }: { onLogin: () => void }) {
  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [codeHint, setCodeHint] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!phone) return setError(ERROR_MESSAGES.PHONE_EMPTY);
    if (!PHONE_PATTERN.test(phone)) return setError(ERROR_MESSAGES.PHONE_INVALID);
    if (!code) return setError(ERROR_MESSAGES.CODE_EMPTY);
    if (!CODE_PATTERN.test(code)) return setError(ERROR_MESSAGES.CODE_INVALID);
    if (!password) return setError(ERROR_MESSAGES.PASSWORD_EMPTY);
    if (password.length < 6) return setError(ERROR_MESSAGES.PASSWORD_TOO_SHORT);
    if (password !== confirmPassword) return setError(ERROR_MESSAGES.PASSWORD_MISMATCH);
    setLoading(true);
    setError("");
    try {
      const data = await authApi.register({ phone, code, password });
      setAuth(data.token, data.user);
      router.push("/dashboard");
    } catch (requestError) {
      setError(getAuthErrorMessage(requestError, ERROR_MESSAGES.REGISTER_FAILED));
    } finally {
      setLoading(false);
    }
  }

  const fieldClass = "h-11 bg-slate-950/25 text-white";
  return (
    <motion.div initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }}>
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div className="space-y-2"><Label htmlFor="register-phone" className="text-slate-300">手机号</Label><div className="relative"><Smartphone className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><span className="absolute left-10 top-1/2 -translate-y-1/2 border-r border-white/10 pr-2 text-sm text-slate-400">+86</span><Input id="register-phone" inputMode="numeric" value={phone} onChange={(event) => setPhone(event.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="请输入手机号" className={`${fieldClass} pl-[76px]`} /></div><p className="text-xs text-slate-600">示例：138 1234 5678</p></div>
        <div className="space-y-2"><Label htmlFor="register-code" className="text-slate-300">短信验证码</Label><div className="relative"><MessageSquareText className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><Input id="register-code" inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="请输入6位验证码" className={`${fieldClass} pl-10 pr-28`} /><div className="absolute right-1.5 top-1/2 -translate-y-1/2"><SmsCodeButton phone={phone} purpose="REGISTER" onError={setError} onCodeSent={(value) => { setCode(value); setCodeHint(true); }} /></div></div>{codeHint && <p className="text-xs text-cyan-400/80">{STATUS_MESSAGES.MOCK_CODE_FILLED}</p>}</div>
        <div className="space-y-2"><Label htmlFor="register-password" className="text-slate-300">设置密码</Label><div className="relative"><LockKeyhole className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><Input id="register-password" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="至少8位字符" className={`${fieldClass} px-10`} /><button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div></div>
        <div className="space-y-2"><Label htmlFor="confirm-password" className="text-slate-300">确认密码</Label><div className="relative"><LockKeyhole className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" /><Input id="confirm-password" type={showPassword ? "text" : "password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="再次输入密码" className={`${fieldClass} pl-10`} /></div></div>
        <div className="flex items-start gap-2"><Checkbox id="agreement" checked={accepted} onCheckedChange={(checked) => setAccepted(checked === true)} className="mt-0.5" /><Label htmlFor="agreement" className="cursor-pointer text-xs font-normal leading-5 text-slate-500">我已阅读并同意 <span className="text-blue-300">《用户协议》</span> 和 <span className="text-blue-300">《隐私政策》</span></Label></div>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        <Button type="submit" disabled={!accepted || loading} className="h-11 w-full bg-gradient-to-r from-blue-500 to-cyan-400 font-semibold text-white">{loading ? ACTION_MESSAGES.REGISTERING : ACTION_MESSAGES.REGISTER}</Button>
      </form>
      <button type="button" onClick={onLogin} className="mx-auto mt-6 flex items-center gap-1.5 text-sm text-slate-500 hover:text-blue-300"><ArrowLeft className="h-4 w-4" />返回登录</button>
    </motion.div>
  );
}
