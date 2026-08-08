"use client";
import { SavedMatches } from "@/components/match/SavedMatches";
import { getFollows } from "@/services/engagement";
export default function FollowsPage() { return <SavedMatches title="我的关注" description="跟踪已关注赛事的状态和盘口变化" loader={getFollows}/>; }
