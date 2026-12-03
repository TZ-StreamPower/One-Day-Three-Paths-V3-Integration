import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, CircleHelp, Phone } from "lucide-react";
import { Shell, pill } from "@/components/Shell";
import { pageHead } from "@/lib/head";
import { useLang, tx } from "@/integration/lang";
import { playUrl } from "@/integration/play";
import { loadGuide, GUIDE_CATS, GUIDE_META, type GuideCat, type GuideData, type GuideNext } from "@/integration/guide";
import { WindowCard, DISCLAIMER } from "@/integration/ui";

export const Route = createFileRoute("/guide")({
  validateSearch: zodValidator(z.object({ cat: fallback(z.string(), "all").default("all") })),
  head: pageHead("Guide · UCL East", "Before you arrive, routes, quiet places, food, support and matchdays at UCL East."),
  component: Guide,
});

function Guide() {
  const { lang, zh } = useLang();
  const raw = Route.useSearch().cat;
  const cat: GuideCat | "all" = (GUIDE_CATS as string[]).includes(raw) ? (raw as GuideCat) : "all";
  const nav = useNavigate({ from: "/guide" });
  const [data, setData] = useState<GuideData | null>(null);
  const [err, setErr] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setErr(false);
    loadGuide(lang).then((d) => live && setData(d)).catch(() => live && setErr(true));
    return () => { live = false; };
  }, [lang, attempt]);

  const ui = data?.ui;
  const confirmed = ui?.common?.confirmed ?? tx(zh, "Confirmed", "已确认");
  const checking = ui?.common?.stillBeingChecked ?? tx(zh, "Still being checked", "仍在核实中");
  const shown = cat === "all" ? GUIDE_CATS : [cat];
  const res = ui?.ending?.resources;
  const tips = ui?.ending?.tenTips;

  return (
    <Shell tabs>
      <div>
        <h1 className="text-3xl font-extrabold text-primary">{tx(zh, "Guide", "指南")}</h1>
        <p className="text-muted-foreground">{tx(zh, "From the UCL East guide used in the V3 game. Items marked “still being checked” are not confirmed yet.", "内容来自 V3 游戏所用的 UCL East 指南。标记为「仍在核实中」的条目尚未确认。")}</p>
      </div>

      {res?.crisisText && (
        <div role="note" className="retro flex gap-3 rounded-2xl bg-[var(--orange-soft)] p-3">
          <Phone className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <p className="text-sm font-bold"><span className="block text-primary">{res.crisisTitle}</span>{res.crisisText}</p>
        </div>
      )}

      <div role="group" aria-label={tx(zh, "Topics", "主题")} className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1">
        <button aria-pressed={cat === "all"} onClick={() => nav({ search: { cat: "all" }, replace: true })} className={`${pill} shrink-0`}>{tx(zh, "All", "全部")}</button>
        {GUIDE_CATS.map((c) => (
          <button key={c} aria-pressed={cat === c} onClick={() => nav({ search: { cat: c }, replace: true })} className={`${pill} shrink-0`}>
            <span aria-hidden="true">{GUIDE_META[c].emoji}</span>{zh ? GUIDE_META[c].zh : GUIDE_META[c].en}
          </button>
        ))}
      </div>

      {err && (
        <div role="alert" className="retro space-y-2 rounded-2xl bg-accent p-3">
          <p className="font-bold text-primary">{tx(zh, "The guide didn't load.", "指南加载失败。")}</p>
          <button className={pill} onClick={() => setAttempt((n) => n + 1)}>{tx(zh, "Try again", "重试")}</button>
        </div>
      )}
      {!data && !err && <p role="status" className="text-muted-foreground">{tx(zh, "Loading the guide…", "正在加载指南…")}</p>}

      {data && shown.map((c) => {
        const items = data.facts.filter((f) => f.category === c);
        if (!items.length) return null;
        const meta = GUIDE_META[c];
        return (
          <WindowCard key={c} title={<><span aria-hidden="true">{meta.emoji} </span>{zh ? meta.zh : meta.en}</>} bodyClass="space-y-3 p-3">
            <ul className="space-y-2">
              {items.map((f) => (
                <li key={f.id} className="rounded-xl border-2 border-border bg-card p-3">
                  <p className="font-bold text-primary">{f.title}</p>
                  <p className="text-sm">{f.text}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-bold text-muted-foreground">
                    {f.status === "confirmed"
                      ? <span className="inline-flex items-center gap-1 rounded-full border-2 border-primary bg-accent-lime px-2 text-primary"><CheckCircle2 className="size-3" aria-hidden="true" />{confirmed}</span>
                      : <span className="inline-flex items-center gap-1 rounded-full border-2 border-primary bg-[var(--orange-soft)] px-2 text-primary"><CircleHelp className="size-3" aria-hidden="true" />{checking}</span>}
                    <span>{f.source}</span>
                  </p>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-2">
              {meta.next.map((n, i) => <NextLink key={i} n={n} />)}
            </div>
          </WindowCard>
        );
      })}

      {data && cat === "all" && (<>
        {!!tips?.items?.length && (
          <WindowCard title={<><span aria-hidden="true">💡 </span>{tips.title}</>} bodyClass="p-3">
            <ol className="space-y-2">
              {tips.items.map((t, i) => <li key={i} className="flex gap-2 rounded-xl border-2 border-border bg-card p-3 text-sm"><b className="text-primary">{i + 1}.</b><span>{t}</span></li>)}
            </ol>
          </WindowCard>
        )}
        {!!res?.wordsList?.length && (
          <WindowCard title={<><span aria-hidden="true">📖 </span>{res.wordsTitle}</>} bodyClass="p-3">
            <dl className="space-y-2">
              {res.wordsList.map((w) => <div key={w.word} className="rounded-xl border-2 border-border bg-card p-3"><dt className="font-bold text-primary">{w.word}</dt><dd className="text-sm">{w.meaning}</dd></div>)}
            </dl>
          </WindowCard>
        )}
      </>)}

      <p className="pb-2 text-center text-xs font-bold text-muted-foreground">{zh ? DISCLAIMER.zh : DISCLAIMER.en}</p>
    </Shell>
  );
}

function NextLink({ n }: { n: GuideNext }) {
  const { lang, zh } = useLang();
  const cls = "retro inline-flex min-h-11 w-full items-center justify-between rounded-xl bg-background px-3 text-sm font-bold text-primary hover:bg-accent";
  const inner = <>{zh ? n.label.zh : n.label.en}<ArrowRight className="size-4" aria-hidden="true" /></>;
  if (n.kind === "play") return <a href={playUrl(lang, n.target)} className={cls}>{inner}</a>;
  if (n.kind === "map") return <Link to="/explore" search={n.search} className={cls}>{inner}</Link>;
  if (n.kind === "navigate") return <Link to="/navigate" search={{ from: "stratford", to: "marshgate", mode: "calm" }} className={cls}>{inner}</Link>;
  return <Link to="/community" className={cls}>{inner}</Link>;
}
