const CHINA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type JingCaiDayRange = {
  startUTC: Date;
  endUTC: Date;
  jingCaiDate: string;
  startBeijing: string;
  endBeijing: string;
};

export type ChinaLotteryBusinessWindow = {
  businessDate: string;
  startBeijing: string;
  endBeijing: string;
  startUtc: Date;
  endUtc: Date;
  requestedDates: [string, string];
};

function parts(value: Date) {
  const beijing = new Date(value.getTime() + CHINA_OFFSET_MS);
  return { year: beijing.getUTCFullYear(), month: beijing.getUTCMonth(), day: beijing.getUTCDate(), hour: beijing.getUTCHours() };
}

function formatDate(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** 根据当前时刻取得正在进行的中国竞彩日，全程只使用 UTC 运算。 */
export function getJingCaiDayRange(nowUTC = new Date()): JingCaiDayRange {
  const local = parts(nowUTC);
  const localDateUTC = new Date(Date.UTC(local.year, local.month, local.day));
  if (local.hour < 10) localDateUTC.setUTCDate(localDateUTC.getUTCDate() - 1);
  return getJingCaiDayRangeForDate(formatDate(localDateUTC.getUTCFullYear(), localDateUTC.getUTCMonth(), localDateUTC.getUTCDate()));
}

/** date 是北京时间竞彩日标签，例如 2026-08-07，窗口为 [10:00, 次日10:00)。 */
export function getJingCaiDayRangeForDate(date: string): JingCaiDayRange {
  const window = getChinaLotteryBusinessWindow(date);
  return {
    startUTC: window.startUtc,
    endUTC: window.endUtc,
    jingCaiDate: window.businessDate,
    startBeijing: window.startBeijing,
    endBeijing: window.endBeijing,
  };
}

/**
 * 中国彩票业务日固定使用 Asia/Shanghai 的 [当日10:00, 次日10:00) 窗口。
 * 这里显式通过 UTC 构造 Instant，不依赖 Node 进程或服务器的本地时区。
 */
export function getChinaLotteryBusinessWindow(date: string): ChinaLotteryBusinessWindow {
  const matched = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!matched) throw new Error("竞彩日期格式必须为 YYYY-MM-DD");
  const year = Number(matched[1]); const month = Number(matched[2]) - 1; const day = Number(matched[3]);
  const parsedDate = new Date(Date.UTC(year, month, day));
  if (parsedDate.getUTCFullYear() !== year || parsedDate.getUTCMonth() !== month || parsedDate.getUTCDate() !== day) throw new Error("竞彩日期无效");
  const beijingStartAsUTC = Date.UTC(year, month, day, 10, 0, 0, 0);
  const startUtc = new Date(beijingStartAsUTC - CHINA_OFFSET_MS);
  const endUtc = new Date(startUtc.getTime() + DAY_MS);
  const next = new Date(Date.UTC(year, month, day) + DAY_MS);
  const nextDate = formatDate(next.getUTCFullYear(), next.getUTCMonth(), next.getUTCDate());
  return {
    businessDate: date,
    startBeijing: `${date} 10:00:00`,
    endBeijing: `${nextDate} 10:00:00`,
    startUtc,
    endUtc,
    requestedDates: [date, nextDate],
  };
}

export function toBeijingDisplay(valueUTC: Date) {
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(valueUTC);
}
