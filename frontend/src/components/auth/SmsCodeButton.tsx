"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ACTION_MESSAGES, ERROR_MESSAGES, getAuthErrorMessage } from "@/constants/messages";
import { authApi } from "@/services/auth";

type Props = { phone: string; purpose: "LOGIN" | "REGISTER"; onCodeSent: (code: string) => void; onError: (message: string) => void };

export function SmsCodeButton({ phone, purpose, onCodeSent, onError }: Props) {
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1_000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  async function sendCode() {
    setLoading(true);
    onError("");
    try {
      const data = await authApi.sendCode(phone, purpose);
      onCodeSent(data.code);
      setCountdown(60);
    } catch (error) {
      onError(getAuthErrorMessage(error, ERROR_MESSAGES.CODE_SEND_FAILED));
    } finally {
      setLoading(false);
    }
  }

  return <Button type="button" variant="ghost" disabled={phone.length !== 11 || countdown > 0 || loading} onClick={sendCode} className="h-9 shrink-0 px-2.5 text-xs text-blue-300 hover:bg-blue-400/10 hover:text-blue-200">{loading ? ACTION_MESSAGES.SENDING_CODE : countdown > 0 ? ACTION_MESSAGES.RETRY_CODE(countdown) : ACTION_MESSAGES.GET_CODE}</Button>;
}
