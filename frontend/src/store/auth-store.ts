import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AuthUser = {
  id: number;
  phone: string;
  nickname: string | null;
  username: string;
  avatar: string | null;
  gender: "UNKNOWN" | "MALE" | "FEMALE";
  role: string;
  status: string;
  phoneVerified: boolean;
  createdAt: string;
  updatedAt: string;
};

type AuthState = {
  token: string | null;
  userInfo: AuthUser | null;
  isAuthenticated: boolean;
  setAuth: (token: string, userInfo: AuthUser) => void;
  updateUser: (userInfo: AuthUser) => void;
  logout: () => void;
};

function setAuthCookie(token: string) {
  document.cookie = `football-lab-token=${encodeURIComponent(token)}; Path=/; Max-Age=604800; SameSite=Lax`;
}

function clearAuthCookie() {
  document.cookie = "football-lab-token=; Path=/; Max-Age=0; SameSite=Lax";
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      userInfo: null,
      isAuthenticated: false,
      setAuth: (token, userInfo) => {
        window.localStorage.setItem("football-lab-token", token);
        setAuthCookie(token);
        set({ token, userInfo, isAuthenticated: true });
      },
      updateUser: (userInfo) => set({ userInfo }),
      logout: () => {
        window.localStorage.removeItem("football-lab-token");
        clearAuthCookie();
        set({ token: null, userInfo: null, isAuthenticated: false });
      },
    }),
    { name: "football-lab-auth" },
  ),
);
