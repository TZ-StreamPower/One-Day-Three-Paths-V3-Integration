import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen, Gamepad2, Map as MapIcon, MessageCircle, Clock } from "lucide-react";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import { pageHead } from "@/lib/head";
import { useLang, tx } from "@/integration/lang";
import { MODE_CARDS, playUrl, sceneArt, type PlayMode } from "@/integration/play";
import { WindowCard, Marker, DISCLAIMER, VERSION_LABEL } from "@/integration/ui";

export const Route = createFileRoute("/")({
  head: pageHead("UCL East · V3 Final Integration", "Guide, first-person game, Sensory Map and Community for UCL East in one place."),
  component: Hub,
});

const CHAPTERS: PlayMode[] = ["route", "cafe", "matchday", "lecture", "seminar", "app"];

function Hub() {
  const { lang, zh } = useLang();
  return (
    <Shell tabs>
      <WindowCard title={`UCL East · ${VERSION_LABEL}`} bodyClass="">
        <div className="relative aspect-[16/9] overflow-hidden border-b-[2.5px] border-primary bg-map">
          <img src={sceneArt("00_home_tea.webp")} alt="" className="size-full object-cover object-[50%_42%]" />
        </div>
        <div className="space-y-2 p-4">
          <h1 className="text-[1.7rem] leading-tight font-extrabold text-primary">{tx(zh, "Your guide to UCL East", "你的 UCL East 指南")}</h1>
          <p className="text-muted-foreground">{tx(zh, "A first-person experience for autistic students, and for everyone who studies and works with them.", "为自闭症学生，以及所有与他们共同学习和工作的人准备的第一人称体验。")}</p>
          <p className="text-sm font-semibold">{tx(zh, "Welcome to UCL East! We are very glad you are here. There are no wrong answers and no scores, and you can try again as many times as you like.", "欢迎来到 UCL East！很高兴你来到这里。没有错误答案，也不计分；你可以按自己的节奏反复尝试。")}</p>
        </div>
      </WindowCard>

      <nav aria-label={tx(zh, "Start here", "从这里开始")} className="space-y-3">
        <Entry n={1} to="/guide" icon={<BookOpen className="size-5" />} tone="bg-accent-yellow"
          title={tx(zh, "Guide", "指南")} desc={tx(zh, "Before you arrive, routes, quiet places, food and support.", "到校之前、路线、安静空间、餐饮与支持。")} />
        <Entry n={2} href={playUrl(lang)} icon={<Gamepad2 className="size-5" />} tone="bg-accent-lavender"
          title={tx(zh, "Play", "体验")} desc={tx(zh, "A first-person day at UCL East. Pause, mute or switch to Calm at any time.", "在 UCL East 的第一人称一天。随时可以暂停、静音或切换到平静模式。")} />
        <Entry n={3} to="/map" icon={<MapIcon className="size-5" />} tone="bg-accent-lime"
          title={tx(zh, "Sensory Map", "感官地图")} desc={tx(zh, "Find calmer places and routes, and rate how spaces feel.", "寻找更安静的地点和路线，并为空间的感受打分。")} />
        <Entry n={4} to="/community" icon={<MessageCircle className="size-5" />} tone="bg-accent-blue"
          title={tx(zh, "Community", "社区")} desc={tx(zh, "Questions, tips, experiences and route reviews.", "提问、小贴士、经历分享与路线评价。")} />
      </nav>

      <section aria-labelledby="chapters-h" className="space-y-2">
        <h2 id="chapters-h" className="font-extrabold text-primary">{tx(zh, "Short chapters", "短章节")}</h2>
        <ul className="-mx-5 flex snap-x gap-3 overflow-x-auto px-5 pb-2">
          {CHAPTERS.map((m) => { const c = MODE_CARDS[m]; return (
            <li key={m} className="w-40 shrink-0 snap-start">
              <a href={playUrl(lang, { mode: m })} className="retro block overflow-hidden rounded-2xl bg-card">
                <img src={c.art} alt="" loading="lazy" className="aspect-[4/3] w-full border-b-2 border-primary object-cover" />
                <span className="block p-2">
                  <span className="block text-sm font-extrabold leading-tight text-primary">{zh ? c.title.zh : c.title.en}</span>
                  <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-muted-foreground"><Clock className="size-3" aria-hidden="true" />{c.minutes} min</span>
                </span>
              </a>
            </li>); })}
        </ul>
      </section>

      <footer className="space-y-1 pb-2 text-center text-xs font-bold text-muted-foreground">
        <p>{zh ? DISCLAIMER.zh : DISCLAIMER.en}</p>
        <p>
          {VERSION_LABEL} · <Link to="/credits" className="underline underline-offset-2">{tx(zh, "Credits", "致谢与署名")}</Link>
        </p>
      </footer>
    </Shell>
  );
}

function Entry({ n, to, href, icon, tone, title, desc }: { n: number; to?: "/guide" | "/map" | "/community"; href?: string; icon: ReactNode; tone: string; title: string; desc: string }) {
  const body = (<>
    <Marker n={n} />
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2 text-lg font-extrabold text-primary"><span className={`sticker grid size-8 place-items-center ${tone}`}>{icon}</span>{title}</span>
      <span className="mt-1 block text-sm text-muted-foreground">{desc}</span>
    </span>
    <ArrowRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
  </>);
  const cls = "retro flex items-center gap-3 rounded-2xl bg-card p-3 hover:bg-accent";
  return to ? <Link to={to} className={cls}>{body}</Link> : <a href={href} className={cls}>{body}</a>;
}
