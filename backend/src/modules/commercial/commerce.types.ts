import type { Prisma } from "@prisma/client";

export const ORDER_STATES = ["CREATED", "PENDING_PAYMENT", "WAITING_MANUAL_CONFIRMATION", "PAID", "CANCELLED", "EXPIRED", "REFUND_PENDING", "REFUNDED", "FAILED"] as const;
export type OrderState = typeof ORDER_STATES[number];
export type DbClient = Prisma.TransactionClient;

export const ORDER_TRANSITIONS: Record<OrderState, readonly OrderState[]> = {
  CREATED: ["PENDING_PAYMENT"],
  PENDING_PAYMENT: ["WAITING_MANUAL_CONFIRMATION", "PAID", "CANCELLED", "EXPIRED", "FAILED"],
  WAITING_MANUAL_CONFIRMATION: ["PENDING_PAYMENT", "PAID", "CANCELLED", "EXPIRED"],
  PAID: ["REFUND_PENDING"],
  CANCELLED: [], EXPIRED: [], REFUND_PENDING: ["REFUNDED", "FAILED"], REFUNDED: [], FAILED: [],
};

export function addBillingPeriod(base: Date, billingPeriod: string) {
  const result = new Date(base);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  if (billingPeriod === "YEAR") result.setUTCFullYear(result.getUTCFullYear() + 1);
  else result.setUTCMonth(result.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}
