import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * Shared language preference for the combined app.
 * Pan's V3 game keeps its language in `ucl_east_fp_state_v1.lang` (localStorage) and accepts
 * `?lang=`. The hub reads and writes that same field, so switching language in the game,
 * the guide, the map or the community carries over everywhere.
 */
export type Lang = "en-GB" | "zh-CN";
const V3_STATE_KEY = "ucl_east_fp_state_v1";
const HUB_KEY = "ucl_east_hub_lang_v1"; // used only before the game has saved any state
const isLang = (v: unknown): v is Lang => v === "en-GB" || v === "zh-CN";

function readV3State(): Record<string, unknown> | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(V3_STATE_KEY) ?? "null");
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function detectLang(): Lang {
  if (typeof window === "undefined") return "en-GB";
  const q = new URLSearchParams(window.location.search).get("lang");
  if (isLang(q)) return q;
  const v3 = readV3State();
  if (isLang(v3?.["lang"])) return v3["lang"] as Lang;
  try {
    const hub = window.localStorage.getItem(HUB_KEY);
    if (isLang(hub)) return hub;
  } catch {
    // storage unavailable
  }
  return "en-GB";
}

export function persistLang(l: Lang) {
  try {
    window.localStorage.setItem(HUB_KEY, l);
    const v3 = readV3State();
    if (v3) window.localStorage.setItem(V3_STATE_KEY, JSON.stringify({ ...v3, lang: l }));
  } catch {
    // ignore
  }
}

type Ctx = { lang: Lang; setLang: (l: Lang) => void; zh: boolean };
const C = createContext<Ctx>({ lang: "en-GB", setLang: () => {}, zh: false });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => detectLang());
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = (l: Lang) => {
    setLangState(l);
    persistLang(l);
  };
  return <C.Provider value={{ lang, setLang, zh: lang === "zh-CN" }}>{children}</C.Provider>;
}

export const useLang = () => useContext(C);

/** Pick the string for the active language. */
export const tx = (zh: boolean, en: string, zhText: string) => (zh ? zhText : en);
