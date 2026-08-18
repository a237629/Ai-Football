"use client";
import { SavedMatches } from "@/components/match/SavedMatches";
import { getFollows } from "@/services/engagement";
export default function FollowsPage() { return <SavedMatches title="我的关注" description="持续关注比赛状态，并按进行中、即将开始、已结束分类" loader={getFollows} mode="follow"/>; }
