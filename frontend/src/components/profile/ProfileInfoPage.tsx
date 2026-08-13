"use client";

import { ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { Camera, LoaderCircle, Pencil, UserRound, X } from "lucide-react";
import { AppSelect } from "@/components/ui/AppSelect";
import { authApi, type ProfileSummary } from "@/services/auth";
import { useAuthStore } from "@/store/auth-store";

type Gender = "UNKNOWN" | "MALE" | "FEMALE";
const genderLabel: Record<Gender, string> = { UNKNOWN: "未设置", MALE: "男", FEMALE: "女" };
const genderOptions = Object.entries(genderLabel).map(([value, label]) => ({ value, label }));
const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export function ProfileInfoPage() {
  const [data, setData] = useState<ProfileSummary | null>(null);
  const [open, setOpen] = useState(false);
  const [visible, setVisible] = useState(false);
  const [username, setUsername] = useState("");
  const [gender, setGender] = useState<Gender>("UNKNOWN");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pendingAvatar, setPendingAvatar] = useState<string | null>(null);
  const [nameState, setNameState] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const updateUser = useAuthStore((state) => state.updateUser);

  const releasePreview = useCallback(() => {
    setPreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return null;
    });
    setPendingAvatar(null);
  }, []);

  const applySummary = useCallback((value: ProfileSummary) => {
    setData(value);
    setUsername(value.user.username);
    setGender(value.user.gender);
    updateUser(value.user);
  }, [updateUser]);

  const load = useCallback(async () => applySummary(await authApi.summary()), [applySummary]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    setPreviewUrl((current) => { if (current) URL.revokeObjectURL(current); return null; });
  }, []);

  const show = () => {
    if (!data) return;
    releasePreview();
    setUsername(data.user.username);
    setGender(data.user.gender);
    setMessage("");
    setOpen(true);
    requestAnimationFrame(() => setVisible(true));
  };
  const close = () => {
    setVisible(false);
    releasePreview();
    closeTimer.current = window.setTimeout(() => setOpen(false), 220);
  };

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!allowedImageTypes.has(file.type)) { setMessage("图片格式不支持"); return; }
    if (file.size > 5 * 1024 * 1024) { setMessage("图片不能超过 5MB"); return; }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setMessage("");
    const reader = new FileReader();
    reader.onload = () => setPendingAvatar(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => { URL.revokeObjectURL(objectUrl); setPreviewUrl(null); setPendingAvatar(null); setMessage("头像上传失败，请稍后重试"); };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    const value = username.trim();
    if (!open) return;
    if (value === data?.user.username) { setNameState("当前用户名"); return; }
    if (value.length < 2 || value.length > 20) { setNameState(value ? "用户名需要 2-20 个字符" : "用户名不能为空"); return; }
    const timer = window.setTimeout(() => {
      authApi.checkUsername(value).then((result) => setNameState(result.message)).catch(() => setNameState("暂时无法校验用户名"));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [username, open, data?.user.username]);

  const save = async () => {
    const value = username.trim();
    if (value.length < 2 || value.length > 20 || nameState === "用户名已被使用") return;
    setSaving(true);
    setMessage("");
    try {
      const user = await authApi.updateProfile({ username: value, gender, ...(pendingAvatar ? { avatar: pendingAvatar } : {}) });
      updateUser(user);
      const summary = await authApi.summary();
      applySummary(summary);
      setMessage("资料已保存");
      setVisible(false);
      releasePreview();
      closeTimer.current = window.setTimeout(() => setOpen(false), 220);
    } catch { setMessage("头像上传失败，请稍后重试"); }
    finally { setSaving(false); }
  };

  if (!data) return <div className="grid min-h-[50vh] place-items-center"><LoaderCircle className="h-6 w-6 animate-spin text-cyan-300"/></div>;
  const shownAvatar = previewUrl ?? data.user.avatar;
  return <main className="space-y-6">
    <header className="flex items-end justify-between gap-3"><div><h1 className="text-2xl font-semibold text-white">个人资料</h1><p className="mt-1 text-xs text-slate-500">查看账户资料与 AI 使用情况</p></div><button onClick={show} className="inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-medium text-slate-950"><Pencil className="h-4 w-4"/>修改资料</button></header>
    <section className="flex flex-col gap-6 rounded-2xl border border-white/[0.06] bg-white/[0.018] p-6 md:flex-row md:items-center"><Avatar src={data.user.avatar} label="当前头像" size="large"/><div className="grid flex-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{[["用户名",data.user.username],["性别",genderLabel[data.user.gender]],["会员等级",data.membership.label],["注册时间",new Date(data.user.createdAt).toLocaleDateString("zh-CN")],["AI 使用次数",data.stats.recentViewedCount],["收藏 / 关注",`${data.stats.favoriteCount} / ${data.stats.followCount}`]].map(([key,value])=><div key={String(key)}><p className="text-xs text-slate-500">{key}</p><p className="mt-1 text-base text-white">{value}</p></div>)}</div></section>
    <section className="grid grid-cols-3 gap-3">{[["深度分析",data.stats.aiViews],["AI 精选",data.stats.pickViews],["历史复盘",data.stats.reviewViews]].map(([key,value])=><div key={String(key)} className="rounded-2xl border border-white/[0.06] p-4 text-center"><p className="font-mono text-2xl text-cyan-100">{value}</p><p className="mt-1 text-xs text-slate-500">{key}</p></div>)}</section>
    {!open && message && <p className="text-xs text-emerald-300">{message}</p>}
    {open && <div className={`fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 transition-opacity duration-[220ms] ${visible ? "opacity-100" : "opacity-0"}`} onMouseDown={(event)=>{if(event.target===event.currentTarget)close()}}><div className={`w-full max-w-lg rounded-2xl border border-white/[0.09] bg-[#091524] p-5 shadow-2xl transition duration-[220ms] ${visible ? "scale-100 opacity-100" : "scale-95 opacity-0"}`}><div className="flex items-center justify-between"><h2 className="text-lg font-semibold text-white">修改资料</h2><button onClick={close} aria-label="关闭"><X className="h-5 w-5 text-slate-400"/></button></div>
      <div className="mt-5 grid grid-cols-2 gap-4"><Avatar src={data.user.avatar} label="当前头像"/><Avatar src={shownAvatar} label={previewUrl ? "待保存头像" : "待保存头像（未更改）"}/></div>
      <label className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white/[0.06] px-4 py-2.5 text-sm text-slate-200"><Camera className="h-4 w-4"/>选择图片<input type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" onChange={choose} className="hidden"/></label><p className="mt-2 text-[10px] text-slate-500">支持 JPG、JPEG、PNG、WEBP，最大 5MB；选择后立即预览。</p>
      <label className="mt-5 block text-xs text-slate-400">用户名<input value={username} maxLength={20} onChange={(event)=>setUsername(event.target.value)} className="mt-2 w-full rounded-xl border border-white/[0.08] bg-black/20 px-3 py-2.5 text-sm text-white"/><span className={`mt-1 block text-[10px] ${nameState==="用户名可以使用"?"text-emerald-300":"text-slate-500"}`}>{nameState}</span></label>
      <div className="mt-4"><p className="mb-2 text-xs text-slate-400">性别</p><AppSelect ariaLabel="选择性别" value={gender} onValueChange={(value)=>setGender(value as Gender)} options={genderOptions}/></div>
      {message && <p className="mt-3 text-xs text-red-300">{message}</p>}<div className="mt-6 flex justify-end gap-2"><button onClick={close} disabled={saving} className="rounded-xl bg-white/[0.05] px-4 py-2.5 text-sm text-slate-300">取消</button><button onClick={()=>void save()} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-medium text-slate-950 disabled:opacity-60">{saving&&<LoaderCircle className="h-4 w-4 animate-spin"/>}确认保存</button></div>
    </div></div>}
  </main>;
}

function Avatar({ src, label, size = "normal" }: { src: string | null; label: string; size?: "normal" | "large" }) {
  return <div><div className={`grid place-items-center overflow-hidden rounded-2xl bg-cyan-400/10 ${size === "large" ? "h-28 w-28 rounded-3xl" : "h-20 w-20"}`}>{src ? <img src={src} alt={label} className="h-full w-full object-cover"/> : <UserRound className="h-8 w-8 text-cyan-200"/>}</div><p className="mt-2 text-[10px] text-slate-500">{label}</p></div>;
}
