"use client";
import { BrandMark } from "@/components/brand/BrandMark";
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <main className="grid min-h-screen place-items-center bg-[#050b14] p-6 text-white"><div className="text-center"><BrandMark size={64} className="mx-auto rounded-2xl"/><h1 className="mt-5 text-2xl font-semibold">KickLens</h1><p className="mt-2 text-sm text-slate-500">页面暂时无法加载。</p><button onClick={reset} className="mt-6 rounded-xl bg-cyan-300 px-5 py-3 text-sm text-slate-950">重试</button></div></main> }
