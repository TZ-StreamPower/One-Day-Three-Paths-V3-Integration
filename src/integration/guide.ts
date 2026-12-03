import type { Lang } from "./lang";
import type { PlayTarget } from "./play";

/** Guide content is read straight from Pan's V3 content files, so there is one source of truth. */
export type Fact = { id: string; category: string; title: string; text: string; source: string; status: "confirmed" | "to_verify" };
export type GuideUi = {
  common?: { confirmed?: string; stillBeingChecked?: string; everyAutisticPerson?: string };
  ending?: {
    tenTips?: { title?: string; items?: string[] };
    resources?: { wordsTitle?: string; crisisTitle?: string; crisisText?: string; wordsList?: { word: string; meaning: string }[] };
  };
};
export type GuideData = { facts: Fact[]; ui: GuideUi };

const cache = new Map<Lang, Promise<GuideData>>();
export function loadGuide(lang: Lang): Promise<GuideData> {
  let p = cache.get(lang);
  if (!p) {
    const get = <T,>(file: string) =>
      fetch(`/play/content/${lang}/${file}`).then((r) => {
        if (!r.ok) throw new Error(`${file} ${r.status}`);
        return r.json() as Promise<T>;
      });
    p = Promise.all([get<Fact[]>("facts.json"), get<GuideUi>("ui.json")]).then(([facts, ui]) => ({ facts, ui }));
    p.catch(() => cache.delete(lang));
    cache.set(lang, p);
  }
  return p;
}

export type GuideCat = "before" | "route" | "campus" | "quiet" | "dining" | "support" | "matchday" | "rules";
export const GUIDE_CATS: GuideCat[] = ["before", "route", "campus", "quiet", "dining", "support", "matchday", "rules"];

type Label = { en: string; zh: string };
export type GuideNext =
  | { kind: "map"; label: Label; search: { cat?: string; feel?: string } }
  | { kind: "navigate"; label: Label }
  | { kind: "play"; label: Label; target: PlayTarget }
  | { kind: "community"; label: Label };

/** Topic labels plus where each topic leads next in the combined app. */
export const GUIDE_META: Record<GuideCat, Label & { emoji: string; next: GuideNext[] }> = {
  before: { en: "Before you arrive", zh: "到校之前", emoji: "💻", next: [
    { kind: "play", label: { en: "Get ready in the bedroom scene", zh: "在卧室场景中做准备" }, target: { mode: "full" } }] },
  route: { en: "Getting there", zh: "交通与路线", emoji: "🚉", next: [
    { kind: "navigate", label: { en: "Plan a calm route on the map", zh: "在地图上规划安静路线" } },
    { kind: "play", label: { en: "Practise Station → Campus", zh: "练习：车站 → 校园" }, target: { mode: "route" } }] },
  campus: { en: "Buildings & campus", zh: "教学楼与校园", emoji: "🏛️", next: [
    { kind: "map", label: { en: "See buildings on the Sensory Map", zh: "在感官地图上查看教学楼" }, search: { cat: "buildings" } }] },
  quiet: { en: "Quiet places", zh: "安静空间", emoji: "🌿", next: [
    { kind: "map", label: { en: "Find quiet places on the map", zh: "在地图上寻找安静地点" }, search: { feel: "quiet" } }] },
  dining: { en: "Food & cafés", zh: "餐饮与咖啡馆", emoji: "☕", next: [
    { kind: "map", label: { en: "Food places on the map", zh: "地图上的餐饮地点" }, search: { cat: "food" } },
    { kind: "play", label: { en: "Practise the café counter", zh: "练习：咖啡馆柜台" }, target: { mode: "cafe" } }] },
  support: { en: "Support & contacts", zh: "支持与联系人", emoji: "🤝", next: [
    { kind: "map", label: { en: "Support places on the map", zh: "地图上的支持地点" }, search: { cat: "support" } },
    { kind: "community", label: { en: "Ask the community", zh: "向社区提问" } }] },
  matchday: { en: "Stadium & matchdays", zh: "体育场与比赛日", emoji: "🏟️", next: [
    { kind: "play", label: { en: "Practise matchday crowds", zh: "练习：比赛日人潮" }, target: { mode: "matchday" } }] },
  rules: { en: "Unwritten rules", zh: "不成文的规则", emoji: "📖", next: [
    { kind: "play", label: { en: "Practise leaving a lecture", zh: "练习：离开讲座" }, target: { mode: "lecture" } }] },
};
