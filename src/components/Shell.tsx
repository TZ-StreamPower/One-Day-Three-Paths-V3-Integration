import { Link, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, type ReactNode } from "react";
import { BookOpen, Gamepad2, Map as MapIcon, MessageCircle, Bookmark, X, Settings, WifiOff, House } from "lucide-react";
import { useStore } from "@/lib/store";
import { useLang, tx } from "@/integration/lang";
import { playUrl } from "@/integration/play";

export function Heading({ children, display }: { children: ReactNode; display?: boolean }) {
  const r = useRef<HTMLHeadingElement>(null);
  useEffect(() => { r.current?.focus(); }, []);
  return <h1 ref={r} tabIndex={-1} className={`text-[1.6rem] leading-tight font-extrabold text-primary outline-none ${display ? "font-display" : ""}`}>{children}</h1>;
}

/** The section a path belongs to, for highlighting the bottom bar. */
export type Section = "home" | "guide" | "play" | "map" | "community" | null;
export function sectionFor(path: string): Section {
  if (path === "/") return "home";
  if (path.startsWith("/guide")) return "guide";
  if (/^\/(map|navigate|place|route|reflect|practice)(\/|$)/.test(path)) return "map";
  if (path.startsWith("/community")) return "community";
  return null;
}

/** Language switch, shown as V3's own "中文 / EN" pill. */
export function LangToggle() {
  const { lang, setLang } = useLang();
  return (
    <button type="button" onClick={() => setLang(lang === "en-GB" ? "zh-CN" : "en-GB")} className="retro inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl bg-background px-3 text-sm font-bold text-primary"
      aria-label={lang === "en-GB" ? "切换到中文" : "Switch to English"} lang={lang === "en-GB" ? "zh-CN" : "en-GB"}>
      {lang === "en-GB" ? "中文" : "EN"}
    </button>
  );
}

export function Shell({ back, title, tabs, practice, children, footer }: {
  back?: ReactNode; title?: string; tabs?: boolean; practice?: boolean; children: ReactNode; footer?: ReactNode;
}) {
  const { offline } = useStore();
  const { zh } = useLang();
  return (
    <div className={`mx-auto flex min-h-screen max-w-[430px] flex-col ${practice ? "bg-practice" : "bg-background"} min-[434px]:border-x-[2.5px] min-[434px]:border-primary`}>
      <header className="pt-safe sticky top-0 z-20 flex min-h-14 items-center gap-2 border-b-[2.5px] border-primary bg-accent-lavender px-4">
        {back ?? (
          <Link to="/" className="-ml-1 inline-flex min-h-11 items-center gap-2 font-extrabold text-primary" aria-label={tx(zh, "UCL East home", "UCL East 首页")}>
            <span className="sticker grid size-8 place-items-center bg-accent-yellow"><House className="size-4" aria-hidden="true" /></span>
            UCL East
          </Link>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {tabs && <Link to="/saved" aria-label={tx(zh, "Saved", "已收藏")} className="grid size-11 place-items-center rounded-full text-primary hover:bg-accent data-[status=active]:bg-background"><Bookmark className="size-5" /></Link>}
          {tabs && <Link to="/settings" aria-label={tx(zh, "Preferences", "偏好设置")} className="grid size-11 place-items-center rounded-full text-primary hover:bg-accent data-[status=active]:bg-background"><Settings className="size-5" /></Link>}
          <LangToggle />
        </div>
      </header>
      {offline && <p role="status" className="mx-5 mt-3 flex items-center gap-2 rounded-lg bg-accent p-2 text-sm font-bold text-primary"><WifiOff className="size-4" />Offline (simulated) · only saved items are available</p>}
      <main className="flex flex-1 flex-col gap-4 px-5 py-5">{children}</main>
      {footer && <div className="sticky bottom-0 bg-background/95 px-5 py-3">{footer}</div>}
      {tabs && <Tabs />}
    </div>
  );
}

/** The four entry points of V3 Final Integration. Play leaves the SPA for the game document. */
export function Tabs() {
  const { mapView: m } = useStore();
  const { lang, zh } = useLang();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const active = sectionFor(path);
  const cls = "group flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-bold text-muted-foreground data-[on=true]:text-primary";
  const pillCls = "grid h-8 w-14 place-items-center rounded-full border-2 border-transparent group-data-[on=true]:border-primary group-data-[on=true]:bg-accent-lavender group-data-[on=true]:shadow-[0_2px_0_var(--ink)]";
  return (
    <nav aria-label={tx(zh, "Main", "主导航")} className="pb-safe sticky bottom-0 z-20 grid grid-cols-4 border-t-[2.5px] border-primary bg-background px-2">
      <Link to="/guide" data-on={active === "guide"} aria-current={active === "guide" ? "page" : undefined} className={cls}>
        <span className={pillCls}><BookOpen className="size-5" /></span>{tx(zh, "Guide", "指南")}
      </Link>
      <a href={playUrl(lang)} data-on="false" className={cls}>
        <span className={pillCls}><Gamepad2 className="size-5" /></span>{tx(zh, "Play", "体验")}
      </a>
      <Link to="/map" data-on={active === "map"} aria-current={active === "map" ? "page" : undefined} className={cls}>
        <span className={pillCls}><MapIcon className="size-5" /></span>{tx(zh, "Sensory Map", "感官地图")}
      </Link>
      <Link to="/community" data-on={active === "community"} aria-current={active === "community" ? "page" : undefined} className={cls}>
        <span className={pillCls}><MessageCircle className="size-5" /></span>{tx(zh, "Community", "社区")}
      </Link>
    </nav>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null); const cb = useRef(onClose); cb.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null; closeRef.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") cb.current(); };
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); prev?.focus?.(); };
  }, []);
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-foreground/30" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="sheet-t" onClick={(e) => e.stopPropagation()} className="max-h-[85vh] w-full max-w-[430px] space-y-3 overflow-y-auto rounded-t-2xl border-x-[2.5px] border-t-[2.5px] border-primary bg-background p-5">
        <div className="mx-auto h-1 w-10 rounded-full bg-border" aria-hidden="true" />
        <div className="flex items-center justify-between gap-2">
          <h2 id="sheet-t" className="text-lg font-bold text-primary">{title}</h2>
          <button ref={closeRef} aria-label="Close" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-accent"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const backCls = "-ml-2 inline-flex min-h-11 items-center gap-1 px-2 font-bold text-primary";
export const primaryBtn = "inline-flex min-h-12 w-full items-center justify-between retro rounded-xl bg-teal px-4 font-bold text-primary-foreground hover:bg-[var(--teal-dark)] disabled:opacity-40";
export const secondaryBtn = "inline-flex min-h-11 w-full items-center justify-between retro rounded-xl bg-card px-4 font-bold text-primary hover:bg-accent";
export const textLink = "inline-flex min-h-11 items-center gap-1 font-bold text-primary underline-offset-4 hover:underline";
export const pill = "inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-border bg-card px-3 text-sm font-bold text-primary hover:bg-accent aria-pressed:border-primary aria-pressed:bg-accent-lavender";
