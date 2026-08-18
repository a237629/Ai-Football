"use client";
import { SavedMatches } from "@/components/match/SavedMatches";
import { getFavorites } from "@/services/engagement";
export default function FavoritesPage() { return <SavedMatches title="我的收藏" description="保存以后仍可查看，已结束比赛继续保留" loader={getFavorites} mode="favorite"/>; }
