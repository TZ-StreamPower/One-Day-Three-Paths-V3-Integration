import type { Lang } from "./lang";
import type { Cat } from "@/data/demo";

/**
 * Links into Pan's V3 game, which is served as its own static document at /play/.
 * These are real same-origin page navigations (no iframe), so the game keeps its full
 * screen, audio unlock, pause and settings behaviour exactly as in the V3 build.
 * Supported V3 parameters: ?play=<mode> ?scene=<sceneId> ?lang=<en-GB|zh-CN> (see public/play/src/modes.js).
 */
export type PlayMode = "full" | "route" | "cafe" | "matchday" | "lecture" | "seminar" | "app";
export const PLAY_MODES: PlayMode[] = ["full", "route", "cafe", "matchday", "lecture", "seminar", "app"];
export const V3_PARAMS = ["play", "scene", "demo", "preset", "seed", "debug", "modules"] as const;

export type PlayTarget = { mode?: PlayMode; scene?: string };

export function playUrl(lang: Lang, t: PlayTarget = {}): string {
  const q = new URLSearchParams();
  q.set("lang", lang);
  if (t.mode && t.mode !== "full") q.set("play", t.mode);
  if (t.scene) q.set("scene", t.scene);
  return `/play/?${q.toString()}`;
}

/** V3 scene artwork (served from the game's own asset folder). */
export const sceneArt = (file: string) => `/play/assets/scenes/${file}`;

export type Practice = PlayTarget & { title: { en: string; zh: string }; minutes: string; art: string };

/** Mode cards, using V3's own mode names and scene artwork. */
export const MODE_CARDS: Record<PlayMode, Practice> = {
  full: { mode: "full", title: { en: "Full first day", zh: "完整的第一天" }, minutes: "20–25", art: sceneArt("00_home_tea.webp") },
  route: { mode: "route", title: { en: "Station → Campus", zh: "车站 → 校园" }, minutes: "≤5", art: sceneArt("01_station.webp") },
  cafe: { mode: "cafe", title: { en: "Café counter", zh: "咖啡馆柜台" }, minutes: "≤4", art: sceneArt("12_visit-3199.webp") },
  matchday: { mode: "matchday", title: { en: "Matchday crowds", zh: "比赛日人潮" }, minutes: "≤5", art: sceneArt("24_westfield.webp") },
  lecture: { mode: "lecture", title: { en: "Leaving a lecture", zh: "离开讲座" }, minutes: "≤3", art: sceneArt("20_visit-3210.webp") },
  seminar: { mode: "seminar", title: { en: "Joining a seminar", zh: "参加研讨课" }, minutes: "≤3", art: sceneArt("21_visit-3188.webp") },
  app: { mode: "app", title: { en: "App not working", zh: "应用无法使用" }, minutes: "≤3", art: sceneArt("18_visit-3205.webp") },
};

/** Map category → the V3 chapter that practises it (replaces the old "Same Day, Three Paths" showcase). */
export const PRACTICE_FOR_CAT: Record<Cat | "all", PlayMode> = {
  all: "full",
  buildings: "route",
  food: "cafe",
  study: "lecture",
  support: "app",
};

/** Places and routes on the Sensory Map that have a matching V3 scene or chapter. */
export const PRACTICE_FOR_PLACE: Record<string, PlayTarget> = {
  marshgate: { scene: "visit-3195" },
  "marshgate-cafe": { mode: "cafe" },
  "marshgate-study": { mode: "app" },
  "student-support": { scene: "visit-atrium-lobby" },
};
export const PRACTICE_FOR_ROUTE: Record<string, PlayTarget> = {
  "stratford-marshgate": { mode: "route" },
};
