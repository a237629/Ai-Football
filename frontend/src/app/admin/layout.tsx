import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";

export default async function Layout({children}:{children:React.ReactNode}){const token=(await cookies()).get("football-lab-token")?.value;if(!token)redirect("/login?from=/admin");const base=process.env.NEXT_PUBLIC_API_URL??"http://localhost:3001";const response=await fetch(`${base}/api/admin/session`,{headers:{Authorization:`Bearer ${token}`},cache:"no-store"}).catch(()=>null);if(!response||response.status===401)redirect("/login?from=/admin");if(response.status===403)redirect("/403");if(!response.ok)throw new Error(`ADMIN_SESSION_UNAVAILABLE_${response.status}`);const admin=await response.json();return <AdminShell admin={admin}>{children}</AdminShell>}
