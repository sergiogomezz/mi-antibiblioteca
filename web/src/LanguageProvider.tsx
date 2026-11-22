import { Dropdown } from "./Dropdown";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { readLocale, translate, type Locale, type MessageValues } from "./i18n";
const LanguageContext = createContext({ locale: "es" as Locale, setLocale: (_locale: Locale) => {} });

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState<Locale>(readLocale);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = locale === "es" ? "Mi antibiblioteca" : "My antilibrary";
    try { localStorage.setItem("antibiblioteca.locale", locale); } catch { /* Keep the session preference. */ }
  }, [locale]);
  return <LanguageContext.Provider value={{ locale, setLocale }}>{children}</LanguageContext.Provider>;
}
export function useI18n() {
  const context = useContext(LanguageContext);
  return { ...context, t: (message: string, values?: MessageValues) => translate(context.locale, message, values) };
}
export function LanguagePicker() {
  const { locale, setLocale, t } = useI18n();
  return <Dropdown className="locale-dropdown" aria-label={t("Interface language")} value={locale}
    onChange={(event) => setLocale(event.target.value as Locale)}
    triggerContent={<><span aria-hidden="true" className="language-flag">{locale === "es" ? "🇪🇸" : "🇬🇧"}</span><span>{locale.toUpperCase()}</span></>}
    options={(["es", "en"] as const).map((value) => ({ value,
      label: value === "es" ? "Español" : "English",
      icon: <span aria-hidden="true" className="language-flag">{value === "es" ? "🇪🇸" : "🇬🇧"}</span>,
    }))} />;
}
