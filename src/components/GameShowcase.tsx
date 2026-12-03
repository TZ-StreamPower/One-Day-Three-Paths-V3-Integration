import { ArrowRight, Clock, Gamepad2 } from "lucide-react";
import { CAT_STYLE } from "@/components/Browse";
import type { Cat } from "@/data/demo";
import { useLang, tx } from "@/integration/lang";
import { MODE_CARDS, PRACTICE_FOR_CAT, playUrl, type PlayTarget } from "@/integration/play";

const ORDER = ["all", "buildings", "food", "study", "support"] as const;

/**
 * V3 Final Integration: the Sensory Map's game card now opens Pan's V3 first-person game
 * at the chapter that matches the selected category (full page, no iframe).
 * Replaces the earlier "Same Day, Three Paths" iframe showcase.
 */
export function GameShowcase({ cat = "all" }: { cat?: Cat | "all" }) {
  const { lang, zh } = useLang();
  const card = MODE_CARDS[PRACTICE_FOR_CAT[cat]];
  const title = zh ? card.title.zh : card.title.en;
  const { I, tile } = CAT_STYLE[cat];
  return (
    <section aria-labelledby="game-h" className="retro overflow-hidden rounded-2xl bg-card">
      <div className="relative aspect-[16/10] border-b-[2.5px] border-primary bg-map">
        {ORDER.map((c) => { const a = MODE_CARDS[PRACTICE_FOR_CAT[c]].art; return (
          <img key={c} src={a} alt="" loading={c === cat ? "eager" : "lazy"} aria-hidden={c !== cat}
            className={`absolute inset-0 size-full object-cover transition-opacity duration-[var(--dur-fade)] ${c === cat ? "opacity-100" : "opacity-0"}`} />); })}
        <span className={`sticker absolute left-3 top-3 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-primary ${cat === "all" ? "bg-accent-yellow" : tile}`}>
          <I className="size-3.5" aria-hidden="true" />{tx(zh, "Practise in V3", "在 V3 中练习")}
        </span>
      </div>
      <div className="space-y-3 bg-accent-lavender p-4">
        <div key={cat} className="fade-in min-h-[4.5rem]">
          <h2 id="game-h" className="text-2xl font-extrabold leading-tight text-primary">{title}</h2>
          <p className="text-muted-foreground">{tx(zh, "A first-person day at UCL East. Pause or switch to Calm at any time.", "UCL East 的第一人称体验。随时可以暂停或切换到平静模式。")}</p>
        </div>
        <div className="flex items-center gap-3 text-xs font-bold text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Gamepad2 className="size-3.5" aria-hidden="true" />{tx(zh, "First-person game", "第一人称游戏")}</span>
          <span className="inline-flex items-center gap-1"><Clock className="size-3.5" aria-hidden="true" />{card.minutes} min</span>
        </div>
        <PlayLink target={card} label={`${tx(zh, "Play", "开始")}: ${title}`} lang={lang} />
      </div>
    </section>
  );
}

function PlayLink({ target, label, lang }: { target: PlayTarget; label: string; lang: "en-GB" | "zh-CN" }) {
  return (
    <a href={playUrl(lang, target)} aria-label={label}
      className="retro inline-flex min-h-12 w-full items-center justify-between rounded-xl bg-teal px-4 text-lg font-bold text-primary-foreground hover:bg-[var(--teal-dark)]">
      {label.split(":")[0]} <ArrowRight className="size-5" aria-hidden="true" />
    </a>
  );
}

/** Compact "practise this place/route in the game" link, used on place and route pages. */
export function PracticeInGame({ target, what }: { target: PlayTarget | undefined; what: string }) {
  const { lang, zh } = useLang();
  if (!target) return null;
  return (
    <a href={playUrl(lang, target)} className="retro flex items-center gap-3 rounded-2xl bg-practice p-3">
      <span className="sticker grid size-12 shrink-0 place-items-center bg-card text-primary"><Gamepad2 className="size-5" aria-hidden="true" /></span>
      <span className="flex-1">
        <span className="block font-extrabold text-primary">{tx(zh, "Practise this in the game", "在游戏中练习")}</span>
        <span className="block text-sm text-muted-foreground">{tx(zh, `Opens the V3 scene for ${what}`, `打开与「${what}」对应的 V3 场景`)}</span>
      </span>
      <ArrowRight className="size-4 text-primary" aria-hidden="true" />
    </a>
  );
}
