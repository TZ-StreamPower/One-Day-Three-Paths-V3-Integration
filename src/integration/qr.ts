import { PLACES, ROUTES } from "@/data/demo";
import { GUIDE_CATS } from "./guide";
import { PLAY_MODES, playUrl, type PlayMode } from "./play";
import type { Lang } from "./lang";

/**
 * Contextual QR navigation.
 *
 * Printed QR codes point at a short, stable URL: /qr/<code>. The code names a place, a route,
 * a guide topic, a V3 chapter or a V3 scene, and resolves to the right module in this app.
 * Legacy V3 QR links (/?lang=en-GB&play=cafe, /?scene=station) keep working too: index.html
 * forwards them to /play/ before the app loads.
 */
export const V3_SCENES = [
  "home", "station", "station-stairs", "station-subway-entry", "station-subway-corridor", "station-ticket-hall",
  "construction-dog", "aquatics", "visit-3189", "visit-3191", "visit-3192", "visit-3193", "visit-3194", "visit-3195",
  "visit-atrium-lobby", "visit-3196", "visit-3199", "visit-3200", "visit-3201", "visit-3202", "visit-3203", "visit-3204",
  "visit-3205", "visit-3208", "visit-3210", "visit-3188", "visit-3206", "visit-3207", "aquatics-matchday", "westfield",
] as const;

export type QrTarget =
  | { kind: "spa"; to: "/" | "/guide" | "/map" | "/community" | "/navigate"; search?: Record<string, string> }
  | { kind: "place"; id: string }
  | { kind: "route"; id: string }
  | { kind: "game"; href: string }
  | { kind: "unknown" };

export function resolveQr(rawCode: string, lang: Lang): QrTarget {
  const code = decodeURIComponent(rawCode).trim().toLowerCase();
  if (code === "" || code === "home") return { kind: "spa", to: "/" };
  if (code === "guide") return { kind: "spa", to: "/guide" };
  if (code === "map" || code === "sensory-map") return { kind: "spa", to: "/map" };
  if (code === "navigate") return { kind: "spa", to: "/navigate" };
  if (code === "community" || code === "forum") return { kind: "spa", to: "/community" };
  if (code === "play" || code === "game") return { kind: "game", href: playUrl(lang) };
  if (PLACES.some((p) => p.id === code)) return { kind: "place", id: code };
  if (ROUTES.some((r) => r.id === code)) return { kind: "route", id: code };
  if ((GUIDE_CATS as string[]).includes(code)) return { kind: "spa", to: "/guide", search: { cat: code } };
  if ((PLAY_MODES as string[]).includes(code)) return { kind: "game", href: playUrl(lang, { mode: code as PlayMode }) };
  if ((V3_SCENES as readonly string[]).includes(code)) return { kind: "game", href: playUrl(lang, { scene: code }) };
  return { kind: "unknown" };
}
