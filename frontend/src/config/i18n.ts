export const defaultLocale = "zh-CN" as const;
export const supportedLocales = ["zh-CN", "en-US"] as const;
export type SupportedLocale = (typeof supportedLocales)[number];

export const localeNames: Record<SupportedLocale, string> = {
  "zh-CN": "简体中文",
  "en-US": "English",
};
