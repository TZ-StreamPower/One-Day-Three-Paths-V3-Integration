import type { Post } from "@/data/demo";

/**
 * Bridge from Pan's V3 game to the Community forum.
 * V3's ending screen ("Leave a tip for the next student") saves tips with its local-only
 * community adapter (public/play/src/community/adapter.js) under this localStorage key.
 * The game and the forum share an origin, so the forum lists those tips alongside its posts.
 */
export const V3_TIPS_KEY = "ucl_east_fp_community_tips_v1";

type V3Tip = { id: string; sceneId?: string; sceneTitle?: string; helpful?: string; line?: string; lang?: string; createdAt?: string };

/** V3 scenes that correspond to a place or route on the Sensory Map. */
const SCENE_CONTEXT: Record<string, { placeId?: string; routeId?: string }> = {
  station: { routeId: "stratford-marshgate" },
  "station-stairs": { routeId: "stratford-marshgate" },
  "station-subway-entry": { routeId: "stratford-marshgate" },
  "station-subway-corridor": { routeId: "stratford-marshgate" },
  "station-ticket-hall": { routeId: "stratford-marshgate" },
  "construction-dog": { routeId: "stratford-marshgate" },
  aquatics: { routeId: "stratford-marshgate" },
  "visit-3189": { routeId: "stratford-marshgate" },
  "visit-3195": { placeId: "marshgate" },
  "visit-atrium-lobby": { placeId: "student-support" },
  "visit-3199": { placeId: "marshgate-cafe" },
  "visit-3200": { placeId: "marshgate-cafe" },
  "visit-3205": { placeId: "marshgate-study" },
};

export function readV3Tips(): Post[] {
  if (typeof window === "undefined") return [];
  let raw: unknown;
  try {
    raw = JSON.parse(window.localStorage.getItem(V3_TIPS_KEY) ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return (raw as V3Tip[])
    .filter((t) => t && typeof t.id === "string" && (t.line || t.helpful))
    .map((t) => {
      const title = [t.helpful, t.line].map((x) => (x ?? "").trim()).filter(Boolean).join(" — ");
      const ctx = (t.sceneId && SCENE_CONTEXT[t.sceneId]) || {};
      return { id: `v3-${t.id}`, kind: "Tip" as const, title, replies: [], author: "From Play (V3)", ...ctx };
    });
}

export const isV3Tip = (id: string) => id.startsWith("v3-");
