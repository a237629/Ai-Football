import { Injectable } from "@nestjs/common";
import { getChinaLotteryBusinessWindow, getJingCaiDayRange, getJingCaiDayRangeForDate, toBeijingDisplay } from "../../common/time/jingcai-day";

@Injectable()
export class MatchTimeService {
  getRange(date?: string) { return date ? getJingCaiDayRangeForDate(date) : getJingCaiDayRange(); }
  matchTimeFilter(date?: string) {
    const range = this.getRange(date);
    return { matchTimeUTC: { gte: range.startUTC, lt: range.endUTC } };
  }
  nextDate(date: string) {
    const value = new Date(`${date}T00:00:00.000Z`); value.setUTCDate(value.getUTCDate() + 1);
    return value.toISOString().slice(0, 10);
  }
  getChinaLotteryBusinessWindow(businessDate: string) { return getChinaLotteryBusinessWindow(businessDate); }
  toBeijing(value: Date) { return toBeijingDisplay(value); }
  serialize(date?: string) { const range = this.getRange(date); return { jingCaiDate: range.jingCaiDate, startUTC: range.startUTC.toISOString(), endUTC: range.endUTC.toISOString(), startBeijing: range.startBeijing, endBeijing: range.endBeijing }; }
}
