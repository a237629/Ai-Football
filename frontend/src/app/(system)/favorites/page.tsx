"use client";
import { SavedMatches } from "@/components/match/SavedMatches";
import { getFavorites } from "@/services/engagement";
export default function FavoritesPage() { return <SavedMatches title="我的收藏" description="集中查看已收藏的比赛与分析入口" loader={getFavorites}/>; }
