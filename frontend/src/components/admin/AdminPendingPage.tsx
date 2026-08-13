/* eslint-disable react-hooks/purity -- waiting duration is intentionally calculated at render time */
"use client";

import { useEffect, useState } from "react";
import { adminError, getAdminOrders, type AdminOrder, type Pagination } from "@/services/admin-console";
import { cancelManualOrder, confirmManualPayment, markPaymentNotFound } from "@/services/manual-payment";
import { http } from "@/services/http";
import { AdminPage, Card, ConfirmDialog, orderLabels, Pager } from "./AdminUi";

type Action = { type: "confirm" | "review" | "issue" | "cancel"; row: AdminOrder } | null;
const issueOptions = [["POSSIBLE_PAYMENT_CONFLICT", "可能存在同金额付款冲突"], ["DUPLICATE_PAYMENT", "疑似重复付款"], ["AMOUNT_MISMATCH", "金额不一致"], ["PAYMENT_NOT_FOUND", "暂未查询到付款"], ["OTHER", "其他"]];

export function AdminPendingPage() {
  const [rows, setRows] = useState<AdminOrder[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, pageSize: 20, total: 0, totalPages: 1 });
  const [action, setAction] = useState<Action>(null);
  const [issue, setIssue] = useState(issueOptions[0][0]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = (page = pagination.page) => getAdminOrders({ status: "WAITING_MANUAL_CONFIRMATION", page, pageSize: 20 }).then((result) => { setRows(result.data); setPagination(result.pagination); }).catch((error) => setMessage(adminError(error)));
  useEffect(() => { void load(1); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async () => {
    if (!action) return;
    setBusy(true);
    try {
      if (action.type === "confirm") await confirmManualPayment(action.row.orderNo);
      if (action.type === "review") await markPaymentNotFound(action.row.orderNo);
      if (action.type === "cancel") await cancelManualOrder(action.row.orderNo, "PAYMENT_NOT_FOUND");
      if (action.type === "issue") await http.post(`/api/admin/manual-payment/${encodeURIComponent(action.row.orderNo)}/issues`, { type: issue });
      setMessage(action.type === "confirm" ? `付款已确认，${action.row.plan.replace("PRO_PLUS", "PRO+")} 会员已成功开通。` : "操作已记录。");
      setAction(null);
      await load();
    } catch (error) { setMessage(adminError(error)); } finally { setBusy(false); }
  };

  return <AdminPage title="待确认付款" description="仅显示 WAITING_MANUAL_CONFIRMATION；确认前请在支付宝商家账单中人工核对。">
    {message && <Card className="text-cyan-100"><span data-testid="admin-pending-message">{message}</span></Card>}
    <Card className="overflow-hidden p-0">
      <div className="overflow-x-auto"><table className="w-full min-w-[1200px] text-left text-sm"><thead className="bg-white/[.03] text-xs text-slate-500"><tr>{["用户", "套餐", "金额", "创建时间", "提交时间", "等待时长", "Review", "Issue", "状态", "操作"].map((value) => <th key={value} className="px-4 py-3 font-normal">{value}</th>)}</tr></thead><tbody>{rows.map((row) => <tr key={row.orderNo} className="border-t border-white/[.06]"><td className="px-4 py-4"><p className="text-white">{row.user.nickname || row.user.username}</p><p className="text-[10px] text-slate-600">{row.user.phone}</p></td><td className="px-4 text-cyan-200">{row.plan.replace("PRO_PLUS", "PRO+")}</td><td className="px-4 font-mono">¥{row.price.toFixed(2)}</td><td className="px-4 text-slate-500">{new Date(row.createdAt).toLocaleString("zh-CN")}</td><td className="px-4 text-slate-400">{row.submittedAt ? new Date(row.submittedAt).toLocaleString("zh-CN") : "—"}</td><td className="px-4 text-amber-200">{row.submittedAt ? `${Math.max(0, Math.floor((Date.now() - new Date(row.submittedAt).getTime()) / 60000))} 分钟` : "—"}</td><td className="px-4">{row.reviewCount}</td><td className="px-4 text-xs text-amber-200">{row.issue ?? "—"}</td><td className="px-4">{orderLabels[row.status]}</td><td className="px-4"><div className="flex gap-2"><button data-testid="confirm-payment" onClick={() => setAction({ type: "confirm", row })} className="rounded-lg bg-emerald-300 px-2.5 py-1.5 text-xs text-slate-950">确认到账</button><button onClick={() => setAction({ type: "review", row })} className="rounded-lg bg-white/[.06] px-2.5 py-1.5 text-xs">暂未查到</button><button onClick={() => setAction({ type: "issue", row })} className="rounded-lg bg-amber-300/10 px-2.5 py-1.5 text-xs text-amber-200">标记问题</button><button onClick={() => setAction({ type: "cancel", row })} className="rounded-lg bg-red-300/10 px-2.5 py-1.5 text-xs text-red-200">取消</button></div></td></tr>)}</tbody></table></div>
      {!rows.length && <p className="p-10 text-center text-sm text-slate-500">暂无待确认付款</p>}
      <div className="border-t border-white/[.06] p-4"><Pager page={pagination.page} totalPages={pagination.totalPages} onPage={(page) => void load(page)} /></div>
    </Card>
    {action && <ConfirmDialog title={action.type === "confirm" ? "确认到账" : action.type === "cancel" ? "确认取消订单" : action.type === "issue" ? "标记付款问题" : "记录暂未查到"} detail={<>{action.type === "confirm" && <p>确认已经在支付宝商家账单中查询到该笔付款？</p>}<p className="mt-2">用户：{action.row.user.nickname || action.row.user.username}<br />套餐：{action.row.plan.replace("PRO_PLUS", "PRO+")}<br />金额：¥{action.row.price.toFixed(2)}</p>{action.type === "issue" && <select value={issue} onChange={(event) => setIssue(event.target.value)} className="mt-3 w-full rounded-lg border border-white/[.1] bg-slate-950 p-2 text-white">{issueOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>}</>} confirmLabel={action.type === "confirm" ? "确认到账" : action.type === "cancel" ? "取消订单" : "确认记录"} danger={action.type === "cancel"} onCancel={() => setAction(null)} onConfirm={() => void run()} busy={busy} />}
  </AdminPage>;
}
