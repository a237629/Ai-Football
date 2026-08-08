import { MatchDetailPage } from "@/components/match-detail/MatchDetailPage";
export default async function Page({params}:{params:Promise<{id:string}>}){const {id}=await params;return <MatchDetailPage id={id}/>}
