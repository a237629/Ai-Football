import Link from "next/link";
import { BrandMark } from "@/components/brand/BrandMark";
export default function NotFound(){return <main className="grid min-h-screen place-items-center bg-[#050b14] p-6 text-white"><div className="text-center"><BrandMark size={64} className="mx-auto rounded-2xl"/><h1 className="mt-5 text-2xl font-semibold">KickLens · 404</h1><p className="mt-2 text-sm text-slate-500">页面不存在或已移动。</p><Link href="/dashboard" className="mt-6 inline-block rounded-xl bg-cyan-300 px-5 py-3 text-sm text-slate-950">返回工作台</Link></div></main>}
