export const ERROR_MESSAGES = {
  PHONE_EMPTY: "请输入手机号码",
  PHONE_INVALID: "请输入正确的中国大陆手机号码",
  CODE_EMPTY: "请输入短信验证码",
  CODE_INVALID: "验证码错误，请重新输入",
  PASSWORD_EMPTY: "请输入密码",
  PASSWORD_TOO_SHORT: "密码长度不能少于6位",
  PASSWORD_MISMATCH: "两次输入的密码不一致",
  LOGIN_FAILED: "手机号或密码错误",
  REGISTER_FAILED: "注册失败，请稍后再试",
  CODE_SEND_FAILED: "验证码发送失败，请稍后再试",
  NETWORK_ERROR: "网络异常，请稍后再试",
} as const;

export const ACTION_MESSAGES = {
  GET_CODE: "获取验证码",
  SENDING_CODE: "发送中...",
  RETRY_CODE: (seconds: number) => `${seconds}s后重新获取`,
  LOGIN: "进入策略中心",
  LOGGING_IN: "登录中...",
  REGISTER: "注册并进入策略中心",
  REGISTERING: "注册中...",
} as const;

export const STATUS_MESSAGES = {
  MOCK_CODE_FILLED: "验证码已发送，请查看手机短信",
} as const;

export const PHONE_PATTERN = /^1[3-9]\d{9}$/;
export const CODE_PATTERN = /^\d{6}$/;

const SERVER_MESSAGE_MAP: Record<string, string> = {
  "Please enter a valid mainland China phone number": ERROR_MESSAGES.PHONE_INVALID,
  "Verification code must contain 6 digits": ERROR_MESSAGES.CODE_INVALID,
  "Verification code is missing or expired": ERROR_MESSAGES.CODE_INVALID,
  "Invalid verification code": ERROR_MESSAGES.CODE_INVALID,
  "Password must contain at least 8 characters": ERROR_MESSAGES.PASSWORD_TOO_SHORT,
  "Invalid phone number or password": ERROR_MESSAGES.LOGIN_FAILED,
  "User does not exist or account is unavailable": ERROR_MESSAGES.LOGIN_FAILED,
  "Account is unavailable": ERROR_MESSAGES.LOGIN_FAILED,
};

type ApiError = { response?: { data?: { message?: string | string[] } }; request?: unknown };

export function getAuthErrorMessage(error: unknown, fallback: string): string {
  const apiError = error as ApiError;
  if (!apiError.response && apiError.request) return ERROR_MESSAGES.NETWORK_ERROR;
  const raw = apiError.response?.data?.message;
  const message = Array.isArray(raw) ? raw[0] : raw;
  return (message && SERVER_MESSAGE_MAP[message]) || fallback;
}
