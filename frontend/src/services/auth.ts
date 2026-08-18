import { http } from "@/services/http";
import type { AuthUser } from "@/store/auth-store";

export type AuthResponse = { token: string; user: AuthUser };
export type RegisterPayload = { phone: string; code: string; password: string; nickname?: string };
export type PasswordLoginPayload = { phone: string; password: string };
export type SmsLoginPayload = { phone: string; code: string };
export type ProfileSummary = { user: AuthUser; stats: { favoriteCount: number; followCount: number; recentViewedCount: number; aiViews:number;pickViews:number;reviewViews:number }; membership: { status: string; label: string }; recentMatches: unknown[] };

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
  async sendCode(phone: string, _purpose: "LOGIN" | "REGISTER") {
    const { data } = await http.post<{ success: boolean; cooldownSeconds: number; expiresIn: number }>("/api/auth/sms/send", { phone });
    return data;
  },
  async summary() {
    const { data } = await http.get<ProfileSummary>("/auth/me/summary");
    return data;
  },
  async updateProfile(payload:{username?:string;avatar?:string;gender?:"UNKNOWN"|"MALE"|"FEMALE"}) { return (await http.patch<AuthUser>("/auth/me/profile",payload)).data; },
  async checkUsername(username:string) { return (await http.get<{available:boolean;message:string}>("/api/users/check-username",{params:{username}})).data; },
  async changePassword(payload:{currentPassword:string;newPassword:string}) { return (await http.post<{success:boolean;message:string}>("/auth/me/change-password",payload)).data; },
  async devices() { return (await http.get<{data:Array<{id:string;name:string;status:string;lastActiveAt:string}>}>("/auth/me/devices")).data; },
  async deactivate() { return (await http.delete<{success:boolean;message:string}>("/auth/me/account")).data; },
};
