const REQUIRED_PRODUCTION_KEYS = [
  "DATABASE_URL",
  "JWT_SECRET",
  "FRONTEND_URLS",
  "PUBLIC_APP_URL",
  "ALIYUN_ACCESS_KEY_ID",
  "ALIYUN_ACCESS_KEY_SECRET",
  "ALIYUN_SMS_SIGN_NAME",
  "ALIYUN_SMS_TEMPLATE_CODE",
] as const;

export function productionEnvironmentStatus() {
  const missing = REQUIRED_PRODUCTION_KEYS.filter(key => !process.env[key]?.trim());
  const mismatches: string[] = [];
  const expected: Record<string,string> = {
    PAID_BETA_ENABLED: "true",
    PAID_BETA_MAX_USERS: "20",
    PAYMENT_MODE: "ALIPAY_MANUAL",
    AUTO_PAYMENT_CONFIRM: "false",
    AUTO_EXECUTION: "false",
    SMS_PROVIDER: "ALIYUN_PNVS",
  };
  for (const [key,value] of Object.entries(expected)) if ((process.env[key] ?? "").toLowerCase() !== value.toLowerCase()) mismatches.push(key);
  const unsafe: string[] = [];
  if ((process.env.JWT_SECRET ?? "").length < 32 || /replace|default|local-only/i.test(process.env.JWT_SECRET ?? "")) unsafe.push("JWT_SECRET");
  if (/localhost|127\.0\.0\.1|your_password/i.test(process.env.DATABASE_URL ?? "")) unsafe.push("DATABASE_URL");
  if (/localhost|127\.0\.0\.1/i.test(process.env.FRONTEND_URLS ?? "")) unsafe.push("FRONTEND_URLS");
  if (!/^https:\/\//i.test(process.env.PUBLIC_APP_URL ?? "")) unsafe.push("PUBLIC_APP_URL");
  return { configured: missing.length === 0 && mismatches.length === 0 && unsafe.length === 0, missing, mismatches, unsafe };
}

export function validateProductionEnvironment() {
  if (process.env.NODE_ENV !== "production") return;
  const status = productionEnvironmentStatus();
  if (!status.configured) throw new Error(`PRODUCTION_ENVIRONMENT_INVALID missing=${status.missing.join(",") || "none"} mismatches=${status.mismatches.join(",") || "none"} unsafe=${status.unsafe.join(",") || "none"}`);
}
