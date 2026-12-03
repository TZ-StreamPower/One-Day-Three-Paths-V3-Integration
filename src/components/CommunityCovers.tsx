import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { useLang, tx } from "@/integration/lang";
import { playUrl, sceneArt } from "@/integration/play";

/** Neo-brutalist covers for the Community, built from V3 scene artwork. */
const wrap = "group relative block w-[15.5rem] shrink-0 snap-start overflow-hidden rounded-none border-[3px] border-primary shadow-[6px_6px_0_var(--ink)] transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-[3px_3px_0_var(--ink)]";
const art = "aspect-[4/3] w-full border-b-[3px] border-primary object-cover grayscale-[15%] contrast-110";
const tag = "absolute left-0 top-0 border-b-[3px] border-r-[3px] border-primary px-2 py-1 text-xs font-black uppercase tracking-wider text-primary";
const title = "block text-xl font-black uppercase leading-[1.05] text-primary";

export function CommunityCovers() {
  const { lang, zh } = useLang();
  return (
    <ul aria-label={tx(zh, "Community covers", "社区封面")} className="-mx-5 flex snap-x gap-4 overflow-x-auto px-5 pb-3 pt-1">
      <li>
        <Link to="/community/new" search={{ from: "feed" }} className={wrap}>
          <img src={sceneArt("01_station.webp")} alt="" className={art} />
          <span className={`${tag} bg-marker`}>{tx(zh, "Ask first", "先问问")}</span>
          <span className="block bg-marker p-3"><span className={title}>{tx(zh, "Unsure about the way?", "不确定路线？")}</span>
            <span className="mt-1 flex items-center gap-1 text-sm font-extrabold">{tx(zh, "Ask the community", "向社区提问")}<ArrowUpRight className="size-4" aria-hidden="true" /></span></span>
        </Link>
      </li>
      <li>
        <Link to="/reflect" search={{ from: "stratford", to: "marshgate", mode: "calm" }} className={wrap}>
          <img src={sceneArt("12_visit-3199.webp")} alt="" className={art} />
          <span className={`${tag} bg-accent-lime`}>{tx(zh, "Share", "分享")}</span>
          <span className="block bg-accent-lime p-3"><span className={title}>{tx(zh, "How did it feel?", "感觉如何？")}</span>
            <span className="mt-1 flex items-center gap-1 text-sm font-extrabold">{tx(zh, "Share an experience", "分享你的经历")}<ArrowUpRight className="size-4" aria-hidden="true" /></span></span>
        </Link>
      </li>
      <li>
        <a href={playUrl(lang, { mode: "matchday" })} className={wrap}>
          <img src={sceneArt("24_westfield.webp")} alt="" className={art} />
          <span className={`${tag} bg-accent-lavender`}>{tx(zh, "Practise", "练习")}</span>
          <span className="block bg-accent-lavender p-3"><span className={title}>{tx(zh, "Matchday crowds", "比赛日人潮")}</span>
            <span className="mt-1 flex items-center gap-1 text-sm font-extrabold">{tx(zh, "Try it in the game", "在游戏中试试")}<ArrowUpRight className="size-4" aria-hidden="true" /></span></span>
        </a>
      </li>
    </ul>
  );
}
