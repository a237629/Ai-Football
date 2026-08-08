import { http } from "@/services/http";
import type { AuthUser } from "@/store/auth-store";

export type AuthResponse = { token: string; user: AuthUser };
export type RegisterPayload = { phone: string; code: string; password: string; nickname?: string };
export type PasswordLoginPayload = { phone: string; password: string };
export type SmsLoginPayload = { phone: string; code: string };

export const authApi = {
  async register(payload: RegisterPayload) {
    const { data } = await http.post<AuthResponse>("/auth/register", payload);
    return data;
  },
  async loginPassword(payload: PasswordLoginPayload) {
    const { data } = await http.post<AuthResponse>("/auth/login/password", payload);
    return data;
  },
  async loginSms(payload: SmsLoginPayload) {
    const { data } = await http.post<AuthResponse>("/auth/login/sms", payload);
    return data;
  },
  async sendCode(phone: string, purpose: "LOGIN" | "REGISTER") {
    const { data } = await http.post<{ code: string; expiresIn: number }>("/auth/send-code", { phone, purpose });
    return data;
  },
};
