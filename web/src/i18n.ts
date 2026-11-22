import { spanishMessages } from "./messages.ts";
export type Locale = "es" | "en";
export type MessageValues = Record<string, string | number>;
const englishKeys = new Map(Object.entries(spanishMessages).map(([english, spanish]) => [spanish, english]));

export function translate(locale: Locale, message: string, values: MessageValues = {}) {
  const key = englishKeys.get(message) ?? message;
  const template = locale === "es" ? spanishMessages[key] ?? key : key;
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(values[name] ?? placeholder));
}
export function readLocale(): Locale {
  try { return localStorage.getItem("antibiblioteca.locale") === "en" ? "en" : "es"; }
  catch { return "es"; }
}
