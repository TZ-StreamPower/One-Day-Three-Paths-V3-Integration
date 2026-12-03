/**
 * Hardware-Accelerated Canvas2D Sprite-Frame Renderer & Unique Character Deck (WP5: src/entities/parts.js).
 *
 * Registers 31 clean hand-drawn 4-frame sprite sheets (124 PNG frames) from
 * `./assets/sprites/people/frames/` (indexed by `manifest.json` v5) into a pre-decoded bitmap cache:
 *  - 7 distinct everyday side-walk characters + 3 matchday claret/sky-blue side fans
 *  - 7 distinct back-walk commuters (`char_back_woman*`, `student_back_walk*`)
 *  - 7 everyday front-walk commuters + 6 matchday claret/sky-blue front fans (`fan_front_*`)
 *  - Dedicated stair-climbing (`stairDir: 'up'`) and stair-descending (`stairDir: 'down'`) gait motion
 *  - Grounded contact shadow + directional dynamic cast shadow (身影效果)
 *  - Canvas2D clip() upper-body framing for seated, counter-work, and lecture-back poses
 *  - Steward wooden sign overlay displaying non-flickering STOP / GO text
 */

import { getAnchorMotionProfile } from './activities.js';

export const INK = '#2E2433';

/**
 * Per-scene lighting & atmospheric depth table covering all 29 active scenes.
 * Aligns character cast shadows, glossy floor shoe reflections, and distant haze
 * to the 2D hand-painted background architecture.
 */
export const SCENE_LIGHTING = {
  station: {
    lightDirX: 0.45,
    shadowTiltDeg: 10,
    shadowLen: 0.19,
    shadowColor: 'rgba(38, 36, 56, 0.16)',
    glossyFloor: true,
    reflectionAlpha: 0.1,
    hazeColor: 'rgb(214, 226, 246)',
    hazeMaxAlpha: 0.18,
    hFarRef: 58,
    hNearRef: 340,
  },
  'station-stairs': {
    lightDirX: 0.35,
    shadowTiltDeg: 6,
    shadowLen: 0.16,
    shadowColor: 'rgba(38, 36, 58, 0.17)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(218, 228, 244)',
    hazeMaxAlpha: 0.17,
    hFarRef: 72,
    hNearRef: 295,
  },
  'station-subway-entry': {
    lightDirX: 0.3,
    shadowTiltDeg: 8,
    shadowLen: 0.18,
    shadowColor: 'rgba(40, 36, 58, 0.16)',
    glossyFloor: true,
    reflectionAlpha: 0.095,
    hazeColor: 'rgb(220, 228, 246)',
    hazeMaxAlpha: 0.18,
    hFarRef: 68,
    hNearRef: 330,
  },
  'station-subway-corridor': {
    lightDirX: 0.25,
    shadowTiltDeg: 8,
    shadowLen: 0.18,
    shadowColor: 'rgba(40, 36, 56, 0.16)',
    glossyFloor: true,
    reflectionAlpha: 0.1,
    hazeColor: 'rgb(224, 232, 246)',
    hazeMaxAlpha: 0.19,
    hFarRef: 66,
    hNearRef: 330,
  },
  'station-ticket-hall': {
    lightDirX: 0.55,
    shadowTiltDeg: 11,
    shadowLen: 0.2,
    shadowColor: 'rgba(36, 38, 56, 0.15)',
    glossyFloor: true,
    reflectionAlpha: 0.105,
    hazeColor: 'rgb(216, 230, 248)',
    hazeMaxAlpha: 0.18,
    hFarRef: 64,
    hNearRef: 335,
  },
  'construction-dog': {
    lightDirX: 0.9,
    shadowTiltDeg: 28,
    shadowLen: 0.29,
    shadowColor: 'rgba(56, 36, 44, 0.17)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 224, 178)',
    hazeMaxAlpha: 0.2,
    hFarRef: 58,
    hNearRef: 420,
  },
  aquatics: {
    lightDirX: -0.75,
    shadowTiltDeg: -19,
    shadowLen: 0.23,
    shadowColor: 'rgba(42, 38, 56, 0.15)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(220, 236, 252)',
    hazeMaxAlpha: 0.18,
    hFarRef: 55,
    hNearRef: 440,
  },
  'visit-3189': {
    lightDirX: 0.72,
    shadowTiltDeg: 20,
    shadowLen: 0.23,
    shadowColor: 'rgba(46, 40, 54, 0.15)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(228, 240, 252)',
    hazeMaxAlpha: 0.17,
    hFarRef: 62,
    hNearRef: 410,
  },
  'visit-3191': {
    lightDirX: 0.7,
    shadowTiltDeg: 18,
    shadowLen: 0.22,
    shadowColor: 'rgba(46, 40, 54, 0.15)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(228, 240, 252)',
    hazeMaxAlpha: 0.17,
    hFarRef: 64,
    hNearRef: 400,
  },
  'visit-3192': {
    lightDirX: 0.85,
    shadowTiltDeg: 30,
    shadowLen: 0.3,
    shadowColor: 'rgba(58, 38, 42, 0.17)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 222, 174)',
    hazeMaxAlpha: 0.21,
    hFarRef: 56,
    hNearRef: 410,
  },
  'visit-3193': {
    lightDirX: 0.8,
    shadowTiltDeg: 26,
    shadowLen: 0.27,
    shadowColor: 'rgba(56, 38, 44, 0.16)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 226, 180)',
    hazeMaxAlpha: 0.19,
    hFarRef: 62,
    hNearRef: 390,
  },
  'visit-3194': {
    lightDirX: 0.78,
    shadowTiltDeg: 25,
    shadowLen: 0.26,
    shadowColor: 'rgba(54, 38, 46, 0.16)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(252, 228, 188)',
    hazeMaxAlpha: 0.19,
    hFarRef: 62,
    hNearRef: 390,
  },
  'visit-3195': {
    lightDirX: 0.45,
    shadowTiltDeg: 12,
    shadowLen: 0.19,
    shadowColor: 'rgba(54, 40, 44, 0.14)',
    glossyFloor: true,
    reflectionAlpha: 0.095,
    hazeColor: 'rgb(255, 238, 208)',
    hazeMaxAlpha: 0.17,
    hFarRef: 78,
    hNearRef: 350,
  },
  'visit-atrium-lobby': {
    lightDirX: 0.48,
    shadowTiltDeg: 13,
    shadowLen: 0.2,
    shadowColor: 'rgba(52, 40, 46, 0.14)',
    glossyFloor: true,
    reflectionAlpha: 0.095,
    hazeColor: 'rgb(255, 240, 212)',
    hazeMaxAlpha: 0.17,
    hFarRef: 80,
    hNearRef: 360,
  },
  'visit-3196': {
    lightDirX: -0.35,
    shadowTiltDeg: -10,
    shadowLen: 0.18,
    shadowColor: 'rgba(50, 38, 48, 0.15)',
    glossyFloor: true,
    reflectionAlpha: 0.09,
    hazeColor: 'rgb(255, 236, 206)',
    hazeMaxAlpha: 0.16,
    hFarRef: 90,
    hNearRef: 360,
  },
  'visit-3199': {
    lightDirX: 0.4,
    shadowTiltDeg: 11,
    shadowLen: 0.19,
    shadowColor: 'rgba(54, 38, 42, 0.14)',
    glossyFloor: true,
    reflectionAlpha: 0.088,
    hazeColor: 'rgb(255, 232, 198)',
    hazeMaxAlpha: 0.16,
    hFarRef: 95,
    hNearRef: 350,
  },
  'visit-3200': {
    lightDirX: 0.35,
    shadowTiltDeg: 10,
    shadowLen: 0.18,
    shadowColor: 'rgba(54, 38, 42, 0.14)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 234, 202)',
    hazeMaxAlpha: 0.15,
    hFarRef: 90,
    hNearRef: 340,
  },
  'visit-3201': {
    lightDirX: 0.55,
    shadowTiltDeg: 14,
    shadowLen: 0.2,
    shadowColor: 'rgba(50, 38, 44, 0.14)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 240, 214)',
    hazeMaxAlpha: 0.16,
    hFarRef: 78,
    hNearRef: 360,
  },
  'visit-3202': {
    lightDirX: 0.5,
    shadowTiltDeg: 13,
    shadowLen: 0.19,
    shadowColor: 'rgba(50, 38, 46, 0.14)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 240, 216)',
    hazeMaxAlpha: 0.16,
    hFarRef: 80,
    hNearRef: 360,
  },
  'visit-3203': {
    lightDirX: 0.3,
    shadowTiltDeg: 9,
    shadowLen: 0.18,
    shadowColor: 'rgba(48, 38, 48, 0.15)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 236, 208)',
    hazeMaxAlpha: 0.17,
    hFarRef: 75,
    hNearRef: 360,
  },
  'visit-3204': {
    lightDirX: 0.45,
    shadowTiltDeg: 12,
    shadowLen: 0.19,
    shadowColor: 'rgba(50, 38, 44, 0.14)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 240, 216)',
    hazeMaxAlpha: 0.16,
    hFarRef: 80,
    hNearRef: 360,
  },
  'visit-3205': {
    lightDirX: 0.48,
    shadowTiltDeg: 12,
    shadowLen: 0.19,
    shadowColor: 'rgba(52, 40, 44, 0.14)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 240, 216)',
    hazeMaxAlpha: 0.16,
    hFarRef: 82,
    hNearRef: 360,
  },
  'visit-3208': {
    lightDirX: -0.4,
    shadowTiltDeg: -11,
    shadowLen: 0.18,
    shadowColor: 'rgba(50, 38, 46, 0.14)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 238, 214)',
    hazeMaxAlpha: 0.15,
    hFarRef: 85,
    hNearRef: 350,
  },
  'visit-3210': {
    lightDirX: 0.25,
    shadowTiltDeg: 8,
    shadowLen: 0.17,
    shadowColor: 'rgba(48, 36, 48, 0.15)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(252, 236, 214)',
    hazeMaxAlpha: 0.14,
    hFarRef: 90,
    hNearRef: 320,
  },
  'visit-3188': {
    lightDirX: 0.35,
    shadowTiltDeg: 10,
    shadowLen: 0.18,
    shadowColor: 'rgba(50, 38, 46, 0.14)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 240, 218)',
    hazeMaxAlpha: 0.14,
    hFarRef: 90,
    hNearRef: 340,
  },
  'visit-3206': {
    lightDirX: -0.35,
    shadowTiltDeg: -9,
    shadowLen: 0.17,
    shadowColor: 'rgba(48, 38, 48, 0.15)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 238, 214)',
    hazeMaxAlpha: 0.14,
    hFarRef: 95,
    hNearRef: 320,
  },
  'visit-3207': {
    lightDirX: 0.4,
    shadowTiltDeg: 11,
    shadowLen: 0.18,
    shadowColor: 'rgba(46, 40, 52, 0.15)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(240, 242, 248)',
    hazeMaxAlpha: 0.16,
    hFarRef: 90,
    hNearRef: 330,
  },
  'aquatics-matchday': {
    lightDirX: -0.82,
    shadowTiltDeg: -24,
    shadowLen: 0.26,
    shadowColor: 'rgba(56, 36, 48, 0.16)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(255, 214, 178)',
    hazeMaxAlpha: 0.2,
    hFarRef: 55,
    hNearRef: 440,
  },
  westfield: {
    lightDirX: 0.65,
    shadowTiltDeg: 20,
    shadowLen: 0.24,
    shadowColor: 'rgba(54, 38, 50, 0.16)',
    glossyFloor: false,
    reflectionAlpha: 0,
    hazeColor: 'rgb(252, 218, 186)',
    hazeMaxAlpha: 0.18,
    hFarRef: 82,
    hNearRef: 380,
  },
};

const DEFAULT_SCENE_LIGHTING = {
  lightDirX: 0.55,
  shadowTiltDeg: 12,
  shadowLen: 0.2,
  shadowColor: 'rgba(46, 36, 51, 0.15)',
  glossyFloor: false,
  reflectionAlpha: 0,
  hazeColor: 'rgb(255, 236, 210)',
  hazeMaxAlpha: 0.16,
  hFarRef: 65,
  hNearRef: 380,
};

export function getSceneLighting(sceneId) {
  if (!sceneId) return DEFAULT_SCENE_LIGHTING;
  if (SCENE_LIGHTING[sceneId]) return SCENE_LIGHTING[sceneId];
  const stripped = String(sceneId).replace(/^\d+[a-z]?_/, '');
  return SCENE_LIGHTING[stripped] || DEFAULT_SCENE_LIGHTING;
}

export const SPRITE_SHEETS = {
  student_blue_side: { width: 177, height: 340, aspect: 0.5206 },
  student_terracotta_side: { width: 172, height: 340, aspect: 0.5059 },
  student_sage_side: { width: 180, height: 340, aspect: 0.5294 },
  char_blonde_side: { width: 195, height: 340, aspect: 0.5735 },
  char_denim_side: { width: 188, height: 340, aspect: 0.5529 },
  char_lilac_side: { width: 189, height: 340, aspect: 0.5559 },
  char_beanie_side: { width: 180, height: 340, aspect: 0.5294 },
  student_back_walk: { width: 121, height: 340, aspect: 0.3559 },
  student_back_walk_claret: { width: 121, height: 340, aspect: 0.3559 },
  student_back_walk_teal: { width: 121, height: 340, aspect: 0.3559 },
  char_back_woman: { width: 121, height: 340, aspect: 0.3559 },
  char_back_woman_sage: { width: 121, height: 340, aspect: 0.3559 },
  char_back_woman_navy: { width: 121, height: 340, aspect: 0.3559 },
  char_back_woman_mustard: { width: 121, height: 340, aspect: 0.3559 },
  student_front_walk: { width: 128, height: 340, aspect: 0.3765 },
  student_front_walk_lilac: { width: 128, height: 340, aspect: 0.3765 },
  student_front_walk_mustard: { width: 128, height: 340, aspect: 0.3765 },
  char_front_glasses: { width: 152, height: 340, aspect: 0.4471 },
  char_front_glasses_navy: { width: 152, height: 340, aspect: 0.4471 },
  char_front_glasses_sage: { width: 152, height: 340, aspect: 0.4471 },
  char_front_glasses_claret: { width: 152, height: 340, aspect: 0.4471 },
  fan_front_home_m: { width: 152, height: 340, aspect: 0.4471 },
  fan_front_scarf_m: { width: 152, height: 340, aspect: 0.4471 },
  fan_front_away_m: { width: 152, height: 340, aspect: 0.4471 },
  fan_front_home_f: { width: 128, height: 340, aspect: 0.3765 },
  fan_front_scarf_f: { width: 128, height: 340, aspect: 0.3765 },
  fan_front_away_f: { width: 128, height: 340, aspect: 0.3765 },
  fan_side_home_m: { width: 177, height: 340, aspect: 0.5206 },
  fan_side_home_f: { width: 195, height: 340, aspect: 0.5735 },
  fan_side_away_beanie: { width: 180, height: 340, aspect: 0.5294 },
  dog_walk: { width: 306, height: 220, aspect: 1.3909 },
  staff_cafe: { width: 158, height: 340, aspect: 0.4647 },
  steward_hivis: { width: 191, height: 340, aspect: 0.5618 },
};

/**
 * 7 completely distinct side-walk personas paired with 7 distinct back sheets and 7 distinct front sheets.
 * Note: `student_front_walk_teal` is excluded due to green hand/collar recolor artifact; the 5 spotless
 * front sheets lead the deck (`char_front_glasses*` + `student_front_walk`), with `_mustard` & `_lilac`
 * available only for large crowds (> 5 simultaneous front commuters).
 */
export const CHARACTER_PERSONAS = [
  {
    id: 'blue-hoodie',
    sideSheet: 'student_blue_side',
    backSheet: 'student_back_walk',
    frontSheet: 'char_front_glasses_navy',
  },
  {
    id: 'terracotta-headphones',
    sideSheet: 'student_terracotta_side',
    backSheet: 'char_back_woman',
    frontSheet: 'student_front_walk',
  },
  {
    id: 'sage-hijab',
    sideSheet: 'student_sage_side',
    backSheet: 'char_back_woman_sage',
    frontSheet: 'char_front_glasses_sage',
  },
  {
    id: 'blonde-mustard',
    sideSheet: 'char_blonde_side',
    backSheet: 'char_back_woman_mustard',
    frontSheet: 'char_front_glasses',
  },
  {
    id: 'denim-headphones',
    sideSheet: 'char_denim_side',
    backSheet: 'student_back_walk_teal',
    frontSheet: 'char_front_glasses_claret',
  },
  {
    id: 'lilac-glasses',
    sideSheet: 'char_lilac_side',
    backSheet: 'char_back_woman_navy',
    frontSheet: 'student_front_walk_mustard',
  },
  {
    id: 'beanie-burgundy',
    sideSheet: 'char_beanie_side',
    backSheet: 'student_back_walk_claret',
    frontSheet: 'student_front_walk_lilac',
  },
];

export const FRONT_PERSONAS = [
  'char_front_glasses',
  'student_front_walk',
  'char_front_glasses_navy',
  'char_front_glasses_sage',
  'char_front_glasses_claret',
  'student_front_walk_mustard',
  'student_front_walk_lilac',
];

export const BACK_PERSONAS = [
  'char_back_woman',
  'student_back_walk',
  'char_back_woman_sage',
  'student_back_walk_claret',
  'char_back_woman_navy',
  'student_back_walk_teal',
  'char_back_woman_mustard',
];

export const MATCHDAY_FRONT_FANS = [
  'fan_front_home_m',
  'fan_front_scarf_m',
  'fan_front_away_m',
  'fan_front_home_f',
  'fan_front_scarf_f',
  'fan_front_away_f',
];

export const MATCHDAY_SIDE_FANS = [
  'fan_side_home_m',
  'fan_side_home_f',
  'fan_side_away_beanie',
];

export const MATCHDAY_PERSONAS = [
  {
    id: 'fan-home-m',
    sideSheet: 'fan_side_home_m',
    backSheet: 'student_back_walk_claret',
    frontSheet: 'fan_front_home_m',
  },
  {
    id: 'fan-scarf-m',
    sideSheet: 'fan_side_away_beanie',
    backSheet: 'student_back_walk_claret',
    frontSheet: 'fan_front_scarf_m',
  },
  {
    id: 'fan-away-m',
    sideSheet: 'fan_side_home_m',
    backSheet: 'student_back_walk',
    frontSheet: 'fan_front_away_m',
  },
  {
    id: 'fan-home-f',
    sideSheet: 'fan_side_home_f',
    backSheet: 'char_back_woman_navy',
    frontSheet: 'fan_front_home_f',
  },
  {
    id: 'fan-scarf-f',
    sideSheet: 'fan_side_home_f',
    backSheet: 'char_back_woman',
    frontSheet: 'fan_front_scarf_f',
  },
  {
    id: 'fan-away-f',
    sideSheet: 'fan_side_away_beanie',
    backSheet: 'char_back_woman_navy',
    frontSheet: 'fan_front_away_f',
  },
];

/** @type {Map<string, { img: HTMLImageElement, bitmap: ImageBitmap|null, ready: boolean }>} */
const frameCache = new Map();
let preloadPromise = null;

export function frameUrl(sheetName, frameIdx) {
  const safeIdx = ((frameIdx % 4) + 4) % 4;
  return `./assets/sprites/people/frames/${sheetName}_${safeIdx}.webp`;
}

/**
 * Preload and decode all registered PNG sprite frames into memory/ImageBitmap cache.
 */
export function preloadSpriteFrames(onReadyCallback = null) {
  if (typeof Image === 'undefined') return Promise.resolve();
  if (preloadPromise) {
    if (typeof onReadyCallback === 'function') {
      preloadPromise.then(onReadyCallback).catch(() => {});
    }
    return preloadPromise;
  }

  const tasks = [];
  for (const sheetName of Object.keys(SPRITE_SHEETS)) {
    for (let f = 0; f < 4; f++) {
      const url = frameUrl(sheetName, f);
      if (frameCache.has(url)) continue;

      const img = new Image();
      img.decoding = 'async';
      const entry = { img, bitmap: null, ready: false };
      frameCache.set(url, entry);

      const p = new Promise((resolve) => {
        let settled = false;
        const finishDecode = async () => {
          if (settled) return;
          settled = true;
          try {
            if (typeof img.decode === 'function') {
              await img.decode();
            }
            if (typeof createImageBitmap === 'function') {
              entry.bitmap = await createImageBitmap(img);
            }
          } catch {
            // Fallback to decoded HTMLImageElement
          }
          entry.ready = true;
          resolve();
        };

        img.onload = finishDecode;
        img.onerror = () => {
          if (!settled) {
            settled = true;
            resolve();
          }
        };
        img.src = url;
        if (img.complete && img.naturalWidth > 0) {
          finishDecode();
        }
      });

      tasks.push(p);
    }
  }

  preloadPromise = Promise.all(tasks).then(() => {
    if (typeof onReadyCallback === 'function') onReadyCallback();
  });
  return preloadPromise;
}

export function getCachedDrawable(url) {
  const entry = frameCache.get(url);
  if (!entry) return null;
  if (entry.bitmap) return entry.bitmap;
  if (entry.ready && entry.img.complete && entry.img.naturalWidth > 0) return entry.img;
  if (entry.img.complete && entry.img.naturalWidth > 0) return entry.img;
  return null;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Create a shuffled without-replacement character deck for a scene so
 * side, front, and back commuters all cycle cleanly without same-screen clones.
 */
export function createCharacterDeck(seed, matchdayMode = false) {
  const rng = mulberry32(seed || 7);
  const shuffle = (arr) => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  };

  if (matchdayMode) {
    // Matchday scenes (aquatics-matchday & westfield): deal all claret/sky-blue fans
    // shuffled without replacement, mixing in 1-2 everyday commuters after the first wave
    const fanWave1 = shuffle(MATCHDAY_PERSONAS);
    const fanWave2 = shuffle(MATCHDAY_PERSONAS);
    if (fanWave2[0].id === fanWave1[fanWave1.length - 1].id && fanWave2.length > 1) {
      const swap = fanWave2[0];
      fanWave2[0] = fanWave2[1];
      fanWave2[1] = swap;
    }
    const everydayMix = shuffle(CHARACTER_PERSONAS).filter(
      (p) => p.id === 'denim-headphones' || p.id === 'blue-hoodie'
    );
    const sidePool = shuffle(MATCHDAY_SIDE_FANS);
    const matchDeck = [
      ...fanWave1,
      everydayMix[0] || CHARACTER_PERSONAS[0],
      ...fanWave2.slice(0, 5),
      everydayMix[1] || CHARACTER_PERSONAS[1],
      fanWave2[5],
    ];
    let cursor = 0;
    return {
      next() {
        const idx = cursor++;
        const base = matchDeck[idx % matchDeck.length];
        return {
          ...base,
          sideSheet:
            base.id.startsWith('fan-')
              ? sidePool[idx % sidePool.length]
              : base.sideSheet,
        };
      },
    };
  }

  const deck = shuffle(CHARACTER_PERSONAS);
  // Separate shuffled front/back decks so even pure-front or pure-back streams (stairs) never clone
  const frontTop5 = shuffle(FRONT_PERSONAS.slice(0, 5));
  const frontRest = shuffle(FRONT_PERSONAS.slice(5));
  const frontDeck = [...frontTop5, ...frontRest];
  const backDeck = shuffle(BACK_PERSONAS);

  let cursor = 0;
  return {
    next() {
      const idx = cursor++;
      const base = deck[idx % deck.length];
      return {
        ...base,
        frontSheet: frontDeck[idx % frontDeck.length],
        backSheet: backDeck[idx % backDeck.length],
      };
    },
  };
}

/**
 * Deterministically assign sprite sheets & subtle scale variation for a character.
 */
export function buildAppearance(seed, options = {}) {
  const rng = mulberry32(seed || 1);
  const isHiVis = Boolean(options.hiVis);
  const isStaff = Boolean(options.staff);
  const isMatchday = Boolean(options.matchday);

  const persona =
    options.persona ||
    CHARACTER_PERSONAS[Math.floor(rng() * CHARACTER_PERSONAS.length)];

  const sideSheet = isHiVis
    ? 'steward_hivis'
    : isStaff
    ? 'staff_cafe'
    : persona.sideSheet;

  const backSheet = isHiVis
    ? 'steward_hivis'
    : isStaff
    ? 'staff_cafe'
    : options.backSheetOverride || persona.backSheet;

  const frontSheet = isHiVis
    ? 'steward_hivis'
    : isStaff
    ? 'staff_cafe'
    : options.frontSheetOverride || persona.frontSheet;

  return {
    seed,
    personaId: isHiVis ? 'steward-hivis' : isStaff ? 'staff-cafe' : persona.id,
    widthScale: 0.96 + rng() * 0.08,
    sideSheet,
    backSheet,
    frontSheet,
    allowFrontSheet: options.allowFrontSheet !== false,
    isHiVis,
    isStaff,
    isMatchday,
    idleOffset: rng() * 4,
  };
}

export function selectSheetForState(app, entity) {
  const pose = entity.pose || 'stand';
  const facing = entity.facing || 'front';

  if (app.isHiVis) return 'steward_hivis';
  if (app.isStaff && pose !== 'walk') return 'staff_cafe';
  if (pose === 'lecture-sit') return app.backSheet;
  if (pose === 'counter-work') return app.isStaff ? 'staff_cafe' : app.frontSheet;

  if (facing === 'back') return app.backSheet;
  if (
    facing === 'front' &&
    (entity.kind === 'walker' || app.isMatchday) &&
    entity.activity !== 'dog-walk' &&
    app.allowFrontSheet !== false
  ) {
    return app.frontSheet;
  }
  return app.sideSheet;
}

export function selectFrameForState(entity, app, sheetName) {
  const pose = entity.pose || 'stand';
  const stride = entity.walkStride || 0;
  const isCalm = Boolean(entity.isCalm);

  if (entity.activity === 'steward-stop-go') {
    return 1;
  }

  if (pose === 'walk' && stride > 0.06) {
    const norm = (((entity.walkPhase || 0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return Math.floor((norm / (Math.PI * 2)) * 4) % 4;
  }

  if (isCalm) {
    return 1;
  }

  if (sheetName === 'steward_hivis') {
    const seq = [0, 2, 3, 0];
    const idx = Math.floor(((entity.idlePhase || 0) * 0.55) % seq.length);
    return seq[idx];
  }

  if (sheetName === 'staff_cafe') {
    const idx = Math.floor(((entity.idlePhase || 0) * 0.45 + (app.idleOffset || 0)) % 4);
    return idx;
  }

  const profile = getAnchorMotionProfile(pose, entity.activity);
  if (profile.frameSeq && profile.frameSeq.length > 1) {
    const idx = Math.floor(((entity.idlePhase || 0) * 0.42 + (app.idleOffset || 0)) % profile.frameSeq.length);
    return profile.frameSeq[idx];
  }

  return 1;
}

/**
 * Describe current render frame & coordinates for diagnostics/QA.
 */
export function describeEntityRender(entity) {
  const app = entity.appearance || buildAppearance(entity.id || 1);
  const sheetName = selectSheetForState(app, entity);
  const frameIdx = selectFrameForState(entity, app, sheetName);
  return {
    id: entity.id,
    personaId: app.personaId,
    x: Number((entity.x || 0).toFixed(2)),
    y: Number((entity.y || 0).toFixed(2)),
    height: Number((entity.height || 180).toFixed(2)),
    pose: entity.pose || 'stand',
    facing: entity.facing || 'front',
    stairDir: entity.stairDir || null,
    activity: entity.activity || 'walk',
    sheetName,
    frameIdx,
    href: frameUrl(sheetName, frameIdx),
    signState: entity.signState || null,
  };
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

const HAZE_SCRATCH_MAX_W = 220;
const HAZE_SCRATCH_MAX_H = 360;
let hazeScratchCanvas = null;
let hazeScratchCtx = null;

function getTintedSpriteSource(drawable, wNorm, renderH, depthT, lighting) {
  if (
    typeof document === 'undefined' ||
    !drawable ||
    depthT <= 0.14 ||
    !lighting?.hazeMaxAlpha
  ) {
    return { source: drawable, sx: 0, sy: 0, sw: 0, sh: 0, isScratch: false };
  }

  if (!hazeScratchCanvas) {
    hazeScratchCanvas = document.createElement('canvas');
    hazeScratchCanvas.width = HAZE_SCRATCH_MAX_W;
    hazeScratchCanvas.height = HAZE_SCRATCH_MAX_H;
    hazeScratchCtx = hazeScratchCanvas.getContext('2d');
  }
  if (!hazeScratchCtx) {
    return { source: drawable, sx: 0, sy: 0, sw: 0, sh: 0, isScratch: false };
  }

  const pw = Math.max(16, Math.min(HAZE_SCRATCH_MAX_W, Math.round(renderH * wNorm * 1.15)));
  const ph = Math.max(24, Math.min(HAZE_SCRATCH_MAX_H, Math.round(renderH * 1.15)));

  hazeScratchCtx.save();
  hazeScratchCtx.globalCompositeOperation = 'source-over';
  hazeScratchCtx.globalAlpha = 1;
  hazeScratchCtx.clearRect(0, 0, pw, ph);
  hazeScratchCtx.drawImage(drawable, 0, 0, pw, ph);
  hazeScratchCtx.globalCompositeOperation = 'source-atop';
  hazeScratchCtx.fillStyle = lighting.hazeColor || 'rgb(245, 232, 212)';
  hazeScratchCtx.globalAlpha = Math.min(0.24, depthT * lighting.hazeMaxAlpha);
  hazeScratchCtx.fillRect(0, 0, pw, ph);
  hazeScratchCtx.restore();

  return { source: hazeScratchCanvas, sx: 0, sy: 0, sw: pw, sh: ph, isScratch: true };
}

/**
 * Render one entity directly to a 1024x1536 Canvas2D context.
 */
export function drawEntity(ctx, entity, sceneLighting = null, isCalmOverride = null) {
  if (!ctx || !entity) return;
  const h = entity.height || 180;
  const x = entity.x || 0;
  const y = entity.y || 0;
  const opacity = entity.opacity ?? 1;
  if (opacity <= 0.01) return;

  const lighting = sceneLighting || DEFAULT_SCENE_LIGHTING;
  const isCalm = isCalmOverride !== null ? Boolean(isCalmOverride) : Boolean(entity.isCalm);

  const hFar = lighting.hFarRef ?? 65;
  const hNear = lighting.hNearRef ?? 380;
  const depthCutoff = hNear * 0.68;
  const depthT = Math.max(0, Math.min(1, (depthCutoff - h) / Math.max(80, depthCutoff - hFar)));

  const app = entity.appearance || buildAppearance(entity.id || 1);
  const pose = entity.pose || 'stand';
  const facing = entity.facing || 'front';
  const stride = entity.walkStride || 0;
  const walkPhase = entity.walkPhase || 0;
  const idlePhase = entity.idlePhase || 0;
  const stairDir = entity.stairDir || null;

  const sheetName = selectSheetForState(app, entity);
  const frameIdx = selectFrameForState(entity, app, sheetName);
  const sheetInfo = SPRITE_SHEETS[sheetName] || SPRITE_SHEETS.student_blue_side;
  const wNorm = sheetInfo.aspect;
  const url = frameUrl(sheetName, frameIdx);
  const drawable = getCachedDrawable(url);

  const usesSideMirror =
    facing === 'left' &&
    !sheetName.includes('_front_') &&
    !sheetName.includes('_back_');
  const flipX = usesSideMirror ? -1 : 1;

  let bounceY = 0;
  let swayX = 0;
  let leanDeg = 0;
  let scaleX = 1;
  let scaleY = 1;
  let skewX = 0;

  if (pose === 'walk' && stride > 0.05) {
    if (stairDir === 'up') {
      bounceY = -Math.pow(Math.abs(Math.sin(walkPhase)), 0.72) * 0.048 * stride;
      swayX = Math.sin(walkPhase) * 0.012 * stride;
      leanDeg = 3.2 * stride;
      scaleY = 1 - Math.abs(Math.sin(walkPhase)) * 0.018 * stride;
    } else if (stairDir === 'down') {
      bounceY = (Math.abs(Math.sin(walkPhase)) * 0.032 - 0.014) * stride;
      swayX = Math.sin(walkPhase) * 0.01 * stride;
      leanDeg = -2.2 * stride;
    } else {
      bounceY = -Math.abs(Math.sin(walkPhase)) * 0.024 * stride;
      leanDeg = 1.6 * stride + Math.sin(walkPhase) * 0.9 * stride;
    }
  } else if (!isCalm) {
    const profile = getAnchorMotionProfile(pose, entity.activity);
    const t = idlePhase + (app.idleOffset || 0);
    const breath = Math.sin(t * profile.bobFreq * Math.PI);
    const glancePhase = ((t / profile.glanceInterval) % 1 + 1) % 1;
    const glanceWave = Math.sin(glancePhase * Math.PI * 2);
    const glancePulse = Math.pow(Math.max(0, glanceWave), 4);

    scaleY = 1 + breath * 0.014;
    if (profile.style === 'study') {
      // Rhythmic typing/writing micro-bob + conversational glance toward neighbor
      bounceY = -Math.abs(Math.sin(t * 2.1)) * 0.008;
      leanDeg = 1.4 + Math.sin(t * 0.75) * profile.leanAmpDeg;
      scaleX = 1 - glancePulse * 0.065;
      swayX = Math.sin(t * 0.55) * profile.swayAmp;
    } else if (profile.style === 'lecture') {
      // Subtle note-taking nod + occasional side head/shoulder glance (matching §6)
      bounceY = -Math.max(0, Math.sin(t * 1.35)) * 0.006;
      leanDeg = 1.1 + Math.sin(t * 0.85) * 1.5 + glancePulse * 2.1;
      scaleX = 1 - glancePulse * 0.08;
      swayX = Math.sin(t * 0.5) * profile.swayAmp;
    } else if (profile.style === 'cafe-social') {
      // Gentle conversational lean/nod toward tablemates
      bounceY = -Math.max(0, Math.sin(t * 1.1)) * 0.008;
      leanDeg = Math.sin(t * 0.78) * profile.leanAmpDeg;
      scaleX = 1 - 0.045 * (0.5 + 0.5 * Math.sin(t * 0.5));
      swayX = Math.sin(t * 0.65) * profile.swayAmp;
    } else if (profile.style === 'serving') {
      // Expressive staff/lecturer gesturing cadence
      bounceY = -Math.abs(Math.sin(t * 1.35)) * 0.01;
      leanDeg = Math.sin(t * 0.92) * profile.leanAmpDeg;
      scaleX = 1 - glancePulse * 0.055;
      swayX = Math.sin(t * 0.78) * profile.swayAmp;
    } else {
      // Standing / queue / chat / waiting: feet stay planted (swayX=0), organic weight shift & nod
      const dirSign = (entity.id % 2 === 0 ? 1 : -1);
      skewX = Math.sin(t * 0.52) * profile.skewAmp * dirSign;
      leanDeg = Math.sin(t * 0.88) * profile.leanAmpDeg;
      if (profile.style === 'stand-wait') {
        leanDeg += glancePulse * 2.8; // Periodic gentle phone-check / look down
      }
      if (profile.style === 'stand-chat') {
        scaleX = 1 - glancePulse * 0.045;
      }
    }
  }

  ctx.save();
  ctx.globalAlpha = opacity * (1 - depthT * 0.07);
  ctx.translate(x, y);
  ctx.scale(h, h);

  // 1. Per-scene directional cast shadow + grounded contact shadow
  if (pose === 'stand' || pose === 'walk') {
    const dirX = lighting.lightDirX ?? 0.55;
    const shadowShiftX = dirX * (0.12 + Math.sin(walkPhase) * 0.02 * stride);
    const shadowStretch = stairDir
      ? (lighting.shadowLen || 0.18) * 0.85 + 0.02 * stride
      : (lighting.shadowLen || 0.21) + 0.04 * stride;
    const tiltDeg = lighting.shadowTiltDeg ?? 12;

    ctx.save();
    ctx.rotate((tiltDeg * Math.PI) / 180);
    ctx.fillStyle = lighting.shadowColor || 'rgba(46, 36, 51, 0.15)';
    ctx.beginPath();
    ctx.ellipse(shadowShiftX, 0.015, shadowStretch, 0.052, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const contactRx = (0.14 + Math.abs(Math.sin(walkPhase)) * 0.02 * stride) * (app.widthScale || 1);
    ctx.fillStyle = 'rgba(46, 36, 51, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 0.004, contactRx, 0.042, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 1b. Glossy indoor floor shoe reflections (clipped cleanly to lower 28% of sprite)
  if (
    lighting.glossyFloor &&
    lighting.reflectionAlpha > 0 &&
    drawable &&
    (pose === 'stand' || pose === 'walk')
  ) {
    const dw = drawable.naturalWidth || drawable.width || 0;
    const dh = drawable.naturalHeight || drawable.height || 0;
    if (dw > 0 && dh > 0) {
      const sy = Math.floor(dh * 0.72);
      const sh = Math.max(1, dh - sy);
      const liftY = -bounceY * 0.55;
      ctx.save();
      ctx.scale(flipX, 1);
      ctx.beginPath();
      ctx.rect(-wNorm * 0.65, -0.005, wNorm * 1.3, 0.27);
      ctx.clip();
      ctx.translate(swayX * flipX, liftY);
      ctx.scale(scaleX, -0.82);
      ctx.globalAlpha = opacity * lighting.reflectionAlpha;
      ctx.drawImage(drawable, 0, sy, dw, sh, -wNorm * 0.5, -0.28, wNorm, 0.28);
      ctx.restore();
    }
  }

  // 2. Flip + foot-planted skew + waist/center skeletal lean + upper-body clip
  ctx.save();
  if (flipX === -1) ctx.scale(-1, 1);

  if (entity.activity === 'dog-walk') {
    const dogAspect = SPRITE_SHEETS.dog_walk.aspect;
    const dogH = 0.41;
    const dogW = dogH * dogAspect;
    const dogFrame =
      stride > 0.05
        ? Math.floor((((walkPhase + 0.8) % (Math.PI * 2)) / (Math.PI * 2)) * 4) % 4
        : 0;
    const dogDrawable = getCachedDrawable(frameUrl('dog_walk', dogFrame));
    const dogBounce = -Math.abs(Math.sin(walkPhase + 0.7)) * 0.015 * stride;

    ctx.save();
    ctx.translate(0.26, 0.02 + dogBounce);

    ctx.fillStyle = 'rgba(46, 36, 51, 0.18)';
    ctx.beginPath();
    ctx.ellipse(0.03, 0.008, 0.24, 0.038, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.013;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.14, -0.46);
    ctx.quadraticCurveTo(-0.02, -0.32, 0.09, -0.31);
    ctx.stroke();

    if (dogDrawable) {
      ctx.drawImage(dogDrawable, -dogW * 0.5, -dogH, dogW, dogH);
    }
    ctx.restore();
  }

  // Foot-planted skew around ground y=0 so weight shifts never slide feet on the floor
  if (skewX !== 0) {
    ctx.transform(1, 0, skewX, 1, 0, 0);
  }
  ctx.translate(swayX * flipX, bounceY);
  ctx.translate(0, -0.45);
  ctx.rotate((leanDeg * Math.PI) / 180);
  ctx.scale(scaleX, scaleY);
  ctx.translate(0, 0.45);

  let imageOffsetY = 0;
  if (pose === 'lecture-sit') {
    ctx.beginPath();
    ctx.rect(-0.6, -1.02, 1.2, 0.56);
    ctx.clip();
    imageOffsetY = 0.16;
  } else if (pose === 'counter-work') {
    ctx.beginPath();
    ctx.rect(-0.6, -1.02, 1.2, 0.68);
    ctx.clip();
    imageOffsetY = 0.22;
  } else if (pose === 'seated') {
    ctx.beginPath();
    ctx.rect(-0.6, -1.02, 1.2, 0.72);
    ctx.clip();
    imageOffsetY = 0.18;
  }

  if (drawable) {
    const tinted = getTintedSpriteSource(drawable, wNorm, h, depthT, lighting);
    if (tinted.isScratch) {
      ctx.drawImage(
        tinted.source,
        tinted.sx,
        tinted.sy,
        tinted.sw,
        tinted.sh,
        -wNorm * 0.5,
        -1.0 + imageOffsetY,
        wNorm,
        1.0
      );
    } else {
      ctx.drawImage(drawable, -wNorm * 0.5, -1.0 + imageOffsetY, wNorm, 1.0);
    }
  }
  ctx.restore();

  // 3. Unflipped Scene 24 steward STOP / GO sign text plaque
  if (entity.activity === 'steward-stop-go') {
    const signState = entity.signState === 'GO' ? 'GO' : 'STOP';
    const signX = flipX * 0.153 + swayX;
    const signY = -0.899 + bounceY;

    ctx.save();
    ctx.translate(signX, signY);
    drawRoundedRectPath(ctx, -0.088, -0.072, 0.176, 0.144, 0.022);
    ctx.fillStyle = signState === 'GO' ? '#2F8F8A' : '#C9463D';
    ctx.fill();
    ctx.lineWidth = 0.011;
    ctx.strokeStyle = INK;
    ctx.stroke();

    ctx.scale(0.01, 0.01);
    ctx.fillStyle = '#FFF8EC';
    ctx.font = '800 7.2px "Avenir Next", "SF Pro Rounded", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(signState, 0, 0.5);
    ctx.restore();
  }

  ctx.restore();
}
