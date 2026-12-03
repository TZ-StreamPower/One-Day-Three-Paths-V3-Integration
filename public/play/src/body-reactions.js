/**
 * First-Person Body Reaction Layer & Somatic Coping Bar (src/body-reactions.js).
 *
 * Implements v2 Master Spec §4.9:
 *  - Eyes: squinting eyelids with lash edges (0-35% std / 0-50% dramatic), automatic blinking,
 *    3 pre-rendered procedural SVG bloodshot capillary variants (#b3262d, 0->0.55 std / 0.80 dramatic,
 *    non-flashing +/-12% slow modulation >=2400ms), watery lower refraction sheen (zero CSS filter blur),
 *    ~3s soft glare afterimage blob, <=6 slow non-flashing floaters.
 *  - Head: left/right temple dark pressure bands + central pressure ring synced to heartbeat
 *    (clamped <= 1.0 Hz / >= 1000ms, +/-12% opacity), hollow brain-fog thought bubble with scrambled glyphs.
 *  - Ears: delicate left/right tinnitus side ripples at Load >= 6 (dramatic >= 5) or 1-2s after startle.
 *  - Body: narrow edge dark-red heartbeat vignette pulse (no fullscreen red flash, <= 1.0 Hz, <= +/-12%),
 *    tactile brush edge prickle ripple on fx:tactile-brush or crowded scenes.
 *  - Fatigue: drooping upper eyelid baseline (10-25%) + gentle vertical camera sink up to ~16px.
 *  - Body Feeling Captions (#ui-body-caption): max 1 pill at a time, ~4s fade, framed as
 *    "一种可能的身体感受 / One possible physical feeling" (zero medical/diagnostic terms).
 *  - Player Somatic Coping Bar (#ui-somatic-bar): coverEars, closeEyes (with tap-anywhere-to-open safety curtain),
 *    stepAside, drinkWater, focusListen (>= 44px touch targets, zero penalty, logs via state.logSomaticStrategy).
 *  - Emergency Fade (emergency:uncomfortable): clears & fades out all body effects within <= 200ms (180ms ease-out).
 */

import { on as defaultOn, emit as defaultEmit } from './core/bus.js';
import stateDefault, {
  get as defaultGetState,
  set as defaultSetState,
  subscribe as defaultSubscribe,
} from './core/state.js';
import { t as defaultT, getLang as defaultGetLang } from './core/i18n.js';

export const BODY_REACTIONS_CONFIG = Object.freeze({
  bloodshotColor: '#b3262d',
  bloodshotMaxStandard: 0.55,
  bloodshotMaxDramatic: 0.8,
  bloodshotPulseDelta: 0.12,
  bloodshotPulsePeriodMs: 2600,
  squintMaxStandard: 0.35,
  squintMaxDramatic: 0.5,
  sunglassesSquintMultiplier: 0.55,
  afterimageFadeMs: 3000,
  afterimageMaxOpacity: 0.14,
  floatersMaxCount: 6,
  templePulseMaxHz: 1.0,
  templePulseMinPeriodMs: 1000,
  templePulseDelta: 0.12,
  heartbeatMaxHz: 1.0,
  heartbeatMinPeriodMs: 1000,
  heartbeatMaxOpacity: 0.14,
  heartbeatPulseDelta: 0.12,
  fatigueDroopMin: 0.1,
  fatigueDroopMax: 0.25,
  fatigueMaxSinkPx: 16,
  stepAsideShiftPx: -18,
  captionDurationMs: 4000,
  captionCooldownMs: 6500,
  focusListenDurationMs: 4000,
  emergencyFadeMs: 180,
});

const FALLBACK_TEXT = {
  'zh-CN': {
    bodyCaptions: {
      prefix: '一种可能的身体感受',
      eyeSting: '眼睛很刺，想眯起来。',
      eyeRedDry: '眼睛发红、发涩。',
      headThrob: '太阳穴一跳一跳地疼。',
      headFog: '头里嗡嗡的，很难想事情。',
      earRing: '耳朵里一直有嗡嗡声。',
      earNoFilter: '所有声音一样大，分不出哪个是重要的。',
      bodyHeart: '心跳得很快。',
      bodyTremor: '手有点发抖。',
      bodyTense: '肩膀很紧。',
      fatigueHeavy: '你觉得很累，眼皮很重。',
      recoverEyes: '眼睛慢慢舒服了。',
      recoverEars: '耳朵里的嗡嗡声渐渐小了。',
      recoverHeart: '心跳慢下来了。',
    },
    somatic: {
      title: '身体应对动作',
      coverEars: '捂住耳朵',
      closeEyes: '闭上眼睛',
      openEyesHint: '轻点任意处睁开眼睛',
      stepAside: '退到一边',
      drinkWater: '喝水/吃零食',
      focusListen: '聚焦听',
      focusListening: '正在聚焦听…',
      rubEyes: '揉了揉眼睛',
    },
  },
  'en-GB': {
    bodyCaptions: {
      prefix: 'One possible physical feeling',
      eyeSting: 'The light stings your eyes — you want to squint.',
      eyeRedDry: 'Your eyes feel red and dry.',
      headThrob: 'Your temples throb with a steady ache.',
      headFog: 'Your head feels foggy, making it hard to think.',
      earRing: 'A high hum lingers in your ears.',
      earNoFilter: 'Every sound feels equally loud — it is hard to pick one out.',
      bodyHeart: 'Your heart is beating fast.',
      bodyTremor: 'Your hands are trembling slightly.',
      bodyTense: 'Your shoulders feel tight.',
      fatigueHeavy: 'You feel very tired, and your eyelids feel heavy.',
      recoverEyes: 'Your eyes are starting to feel more comfortable.',
      recoverEars: 'The ringing in your ears is fading.',
      recoverHeart: 'Your heartbeat is slowing down.',
    },
    somatic: {
      title: 'Body coping actions',
      coverEars: 'Cover ears',
      closeEyes: 'Close eyes',
      openEyesHint: 'Tap anywhere to open eyes',
      stepAside: 'Step aside',
      drinkWater: 'Water / snack',
      focusListen: 'Focus listen',
      focusListening: 'Focusing…',
      rubEyes: 'Rubbed eyes',
    },
  },
};

let busApi = { on: defaultOn, emit: defaultEmit };
let stateApi = {
  get: defaultGetState,
  set: defaultSetState,
  subscribe: defaultSubscribe,
  setSomatic: stateDefault.setSomatic,
  logSomaticStrategy: stateDefault.logSomaticStrategy,
};
let i18nApi = { t: defaultT, getLang: defaultGetLang };

let layerEl = null;
let captionSlotEl = null;
let somaticBarEl = null;
let rigEl = null;

// Sub-elements inside #layer-body-fx
let bloodshotEls = [];
let wateryBandEl = null;
let afterimageEl = null;
let floatersEl = null;
let headacheEl = null;
let brainFogEl = null;
let tinnitusEl = null;
let heartbeatEl = null;
let tactileLeftEl = null;
let tactileRightEl = null;
let rubDimEl = null;
let eyelidTopEl = null;
let eyelidBottomEl = null;
let blinkCurtainEl = null;
let closeEyesCurtainEl = null;
let closeEyesHintTextEl = null;

// Runtime state
let currentScene = null;
let bloodshotDataUrls = [];
let bloodshotCurrentOpacity = 0;
let bloodshotTargetOpacity = 0;
let squintTopRatio = 0;
let squintBottomRatio = 0;
let fatigueSinkPx = 0;
let stepAsidePx = 0;

let startleTinnitusUntil = 0;
let afterimageActiveUntil = 0;
let rubEyesActiveUntil = 0;
let emergencyFadeActive = false;

let blinkTimer = null;
let blinkResetTimer = null;
let afterimageTimer = null;
let tactileTimer = null;
let captionTimer = null;
let focusListenTimer = null;
let somaticTickTimer = null;
let lastCaptionAt = 0;
let lastCaptionKey = '';
let activeCaptionKey = '';
let prevLoadForRecovery = 1;
let initialized = false;
const unsubscribers = [];

function isDemoUrl() {
  try {
    return new URLSearchParams(window.location.search).get('demo') === '1';
  } catch {
    return false;
  }
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isMotionDisabled(snap = stateApi.get()) {
  return (
    snap?.settings?.preset === 'calm' ||
    prefersReducedMotion() ||
    emergencyFadeActive ||
    Boolean(snap?.somatic?.emergencyFade)
  );
}

function isDramaticPreset(snap = stateApi.get()) {
  const p = snap?.settings?.preset;
  return p === 'dramatic' || p === 'strong';
}

function tr(key) {
  const lang = i18nApi.getLang ? i18nApi.getLang() : 'en-GB';
  const val = i18nApi.t ? i18nApi.t(key) : key;
  if (val && val !== key) return val;
  const parts = key.split('.');
  const fbLang = FALLBACK_TEXT[lang] || FALLBACK_TEXT['en-GB'];
  let cur = fbLang;
  for (const p of parts) {
    cur = cur?.[p];
  }
  if (typeof cur === 'string') return cur;
  let curEn = FALLBACK_TEXT['en-GB'];
  for (const p of parts) {
    curEn = curEn?.[p];
  }
  return typeof curEn === 'string' ? curEn : key;
}

/**
 * Pre-renders 3 procedural SVG data-URL variants of red capillaries (#b3262d)
 * creeping inward from left, right, and top edges.
 */
function buildBloodshotDataUrls() {
  if (bloodshotDataUrls.length === 3) return bloodshotDataUrls;
  const c = BODY_REACTIONS_CONFIG.bloodshotColor;

  const variant0Svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 844" preserveAspectRatio="none">
    <g fill="none" stroke="${c}" stroke-linecap="round" stroke-linejoin="round">
      <!-- Left outer capillaries -->
      <path d="M-4 140 Q18 148 38 142 T66 152" stroke-width="1.6" opacity="0.75"/>
      <path d="M22 145 Q34 162 48 168" stroke-width="1.1" opacity="0.6"/>
      <path d="M-4 285 Q24 276 46 292 T74 286" stroke-width="1.7" opacity="0.78"/>
      <path d="M30 284 Q44 302 58 308" stroke-width="1.1" opacity="0.58"/>
      <path d="M-4 460 Q20 468 44 454 T70 462" stroke-width="1.5" opacity="0.72"/>
      <path d="M-4 630 Q22 618 48 634" stroke-width="1.5" opacity="0.7"/>
      <!-- Right outer capillaries -->
      <path d="M404 156 Q380 164 360 154 T332 166" stroke-width="1.6" opacity="0.75"/>
      <path d="M376 160 Q362 176 348 182" stroke-width="1.1" opacity="0.6"/>
      <path d="M404 310 Q376 300 352 316 T324 310" stroke-width="1.7" opacity="0.78"/>
      <path d="M368 308 Q354 326 340 332" stroke-width="1.1" opacity="0.58"/>
      <path d="M404 495 Q378 504 354 490 T328 498" stroke-width="1.5" opacity="0.72"/>
      <path d="M404 650 Q378 638 352 654" stroke-width="1.5" opacity="0.7"/>
      <!-- Top outer capillaries -->
      <path d="M92 -4 Q98 22 88 44 T102 68" stroke-width="1.4" opacity="0.7"/>
      <path d="M204 -4 Q196 24 210 46 T198 72" stroke-width="1.5" opacity="0.72"/>
      <path d="M312 -4 Q304 20 316 42 T302 64" stroke-width="1.4" opacity="0.7"/>
    </g>
  </svg>`;

  const variant1Svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 844" preserveAspectRatio="none">
    <g fill="none" stroke="${c}" stroke-linecap="round" stroke-linejoin="round">
      <!-- Deeper branching vessels from left -->
      <path d="M-4 95 Q28 112 56 104 T96 122" stroke-width="1.9" opacity="0.8"/>
      <path d="M42 108 Q64 128 84 138" stroke-width="1.2" opacity="0.65"/>
      <path d="M-4 215 Q32 226 62 212 T104 228" stroke-width="1.8" opacity="0.78"/>
      <path d="M48 218 Q70 202 90 206" stroke-width="1.15" opacity="0.62"/>
      <path d="M-4 372 Q34 360 66 378 T108 368" stroke-width="2.0" opacity="0.82"/>
      <path d="M54 374 Q74 394 94 398" stroke-width="1.2" opacity="0.65"/>
      <path d="M-4 548 Q30 560 64 544 T98 558" stroke-width="1.7" opacity="0.75"/>
      <!-- Deeper branching vessels from right -->
      <path d="M404 112 Q372 128 344 118 T304 136" stroke-width="1.9" opacity="0.8"/>
      <path d="M358 122 Q336 142 316 152" stroke-width="1.2" opacity="0.65"/>
      <path d="M404 238 Q368 248 338 234 T296 250" stroke-width="1.8" opacity="0.78"/>
      <path d="M352 240 Q330 224 310 228" stroke-width="1.15" opacity="0.62"/>
      <path d="M404 396 Q366 384 334 402 T292 392" stroke-width="2.0" opacity="0.82"/>
      <path d="M346 398 Q326 418 306 422" stroke-width="1.2" opacity="0.65"/>
      <path d="M404 570 Q370 582 336 566 T302 580" stroke-width="1.7" opacity="0.75"/>
      <!-- Deeper top vessels -->
      <path d="M54 -4 Q68 32 58 64 T76 96" stroke-width="1.7" opacity="0.76"/>
      <path d="M152 -4 Q162 30 148 62 T164 94" stroke-width="1.8" opacity="0.78"/>
      <path d="M256 -4 Q244 30 260 62 T246 96" stroke-width="1.8" opacity="0.78"/>
      <path d="M346 -4 Q332 32 342 64 T324 96" stroke-width="1.7" opacity="0.76"/>
    </g>
  </svg>`;

  const variant2Svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 844" preserveAspectRatio="none">
    <defs>
      <radialGradient id="bsRim" cx="50%" cy="52%" r="54%">
        <stop offset="66%" stop-color="${c}" stop-opacity="0"/>
        <stop offset="90%" stop-color="${c}" stop-opacity="0.18"/>
        <stop offset="100%" stop-color="${c}" stop-opacity="0.34"/>
      </radialGradient>
    </defs>
    <rect width="400" height="844" fill="url(#bsRim)"/>
    <g fill="none" stroke="${c}" stroke-linecap="round" stroke-linejoin="round">
      <!-- Dense overload capillary network left/right/top -->
      <path d="M-4 64 Q42 86 78 76 T126 102" stroke-width="2.1" opacity="0.85"/>
      <path d="M64 80 Q92 104 116 118" stroke-width="1.3" opacity="0.7"/>
      <path d="M-4 328 Q44 316 84 338 T132 326" stroke-width="2.2" opacity="0.86"/>
      <path d="M72 332 Q98 354 122 362" stroke-width="1.35" opacity="0.72"/>
      <path d="M68 330 Q94 308 118 304" stroke-width="1.2" opacity="0.66"/>
      <path d="M-4 498 Q40 514 82 496 T124 512" stroke-width="1.9" opacity="0.8"/>
      <path d="M404 72 Q358 94 322 84 T274 110" stroke-width="2.1" opacity="0.85"/>
      <path d="M336 88 Q308 112 284 126" stroke-width="1.3" opacity="0.7"/>
      <path d="M404 344 Q356 332 316 354 T268 342" stroke-width="2.2" opacity="0.86"/>
      <path d="M328 348 Q302 370 278 378" stroke-width="1.35" opacity="0.72"/>
      <path d="M332 346 Q306 324 282 320" stroke-width="1.2" opacity="0.66"/>
      <path d="M404 516 Q360 532 318 514 T276 530" stroke-width="1.9" opacity="0.8"/>
      <path d="M122 -4 Q134 38 118 78 T138 118" stroke-width="2.0" opacity="0.82"/>
      <path d="M278 -4 Q266 38 282 78 T262 118" stroke-width="2.0" opacity="0.82"/>
    </g>
  </svg>`;

  bloodshotDataUrls = [variant0Svg, variant1Svg, variant2Svg].map(
    (svg) => `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`
  );
  return bloodshotDataUrls;
}

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp9-body-fx-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp9-body-fx-styles';
  style.textContent = `
    #layer-body-fx {
      position: absolute;
      inset: 0;
      z-index: 55; /* Above #layer-fx (50), below #layer-hotspots (60) and #layer-ui (70) */
      overflow: hidden;
      pointer-events: none;
      transition: opacity 180ms ease-out;
    }

    #camera-rig {
      transition: translate 380ms cubic-bezier(0.22, 0.61, 0.36, 1);
    }

    .body-fx-sublayer {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }

    /* 1. Bloodshot veins (3 procedural SVG layers, slow non-flashing +/-12% pulse >= 2600ms) */
    .body-bloodshot-wrap {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 1.1s ease-out;
      pointer-events: none;
    }
    .body-bloodshot-wrap.is-recovering {
      transition: opacity 2.8s ease-out;
    }
    .body-bloodshot-wrap.is-pulsing {
      animation: wp9BloodshotPulse 2.6s ease-in-out infinite;
    }
    .body-bloodshot-layer {
      position: absolute;
      inset: 0;
      background-size: 100% 100%;
      background-repeat: no-repeat;
      opacity: 0;
      transition: opacity 1.1s ease-out;
    }

    /* 2. Watery / dry lower translucent refraction band (zero CSS filter blur) */
    .body-watery-band {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      height: 16%;
      opacity: 0;
      transition: opacity 0.7s ease;
      background:
        radial-gradient(120% 70% at 50% 100%, rgba(255, 250, 240, 0.42) 0%, rgba(196, 228, 238, 0.24) 45%, rgba(255, 250, 240, 0) 100%),
        linear-gradient(to top, rgba(255, 252, 245, 0.32) 0%, rgba(255, 252, 245, 0.1) 52%, rgba(255, 252, 245, 0) 100%);
      border-top: 1.5px solid rgba(255, 252, 245, 0.36);
    }

    /* 3. Bright-light soft afterimage blob (~3s fade-out, <= 0.14 opacity) */
    .body-afterimage-blob {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 3s ease-out;
      background:
        radial-gradient(circle at var(--afterimage-x, 52%) var(--afterimage-y, 34%),
          rgba(255, 244, 184, 0.85) 0%,
          rgba(130, 214, 210, 0.55) 26%,
          rgba(162, 138, 212, 0.25) 50%,
          rgba(46, 36, 51, 0) 72%);
    }

    /* 4. <= 6 Slow drifting non-flashing floaters */
    .body-floaters-layer {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 1.2s ease;
    }
    .body-floater-item {
      animation: wp9FloaterDrift 11s ease-in-out infinite;
    }
    .body-floater-item:nth-child(even) {
      animation-duration: 13.5s;
      animation-direction: reverse;
    }

    /* 5. Temple dark pressure bands + central pressure ring (<= 1.0 Hz, +/-12% opacity) */
    .body-headache-layer {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 0.85s ease;
    }
    .body-headache-layer.is-pulsing {
      animation: wp9TemplePulse 1.25s ease-in-out infinite;
      animation-duration: var(--temple-period, 1.25s);
    }

    /* 6. Brain fog hollow thought bubble near upper-center */
    .body-brain-fog {
      position: absolute;
      top: 112px;
      left: 50%;
      transform: translateX(-50%);
      width: min(270px, 78vw);
      opacity: 0;
      transition: opacity 0.65s ease;
      pointer-events: none;
    }
    .body-brain-fog.is-drifting {
      animation: wp9BrainFogFloat 3.6s ease-in-out infinite;
    }

    /* 7. Ears: delicate tinnitus side ripples */
    .body-tinnitus-layer {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 0.6s ease;
    }
    .body-tinnitus-layer.is-active {
      animation: wp9TinnitusWave 2.2s ease-in-out infinite;
    }

    /* 8. Body: narrow edge dark-red heartbeat vignette pulse (no fullscreen red flash) */
    .body-heartbeat-vignette {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 0.7s ease;
      background: radial-gradient(circle at 50% 50%,
        rgba(72, 22, 30, 0) 71%,
        rgba(128, 32, 42, 0.48) 91%,
        rgba(92, 20, 28, 0.75) 100%);
    }
    .body-heartbeat-vignette.is-pulsing {
      animation: wp9HeartbeatPulse 1.2s ease-in-out infinite;
      animation-duration: var(--heartbeat-period, 1.2s);
    }

    /* 9. Body: tactile brush short prickle ripple at left/right edge */
    .body-tactile-ripple {
      position: absolute;
      top: 24%;
      bottom: 22%;
      width: 56px;
      opacity: 0;
      transition: opacity 0.22s ease-out, transform 0.28s ease-out;
    }
    .body-tactile-ripple.side-left {
      left: 0;
      transform: translateX(-10px);
    }
    .body-tactile-ripple.side-right {
      right: 0;
      transform: translateX(10px) scaleX(-1);
    }
    .body-tactile-ripple.is-active.side-left {
      opacity: 0.85;
      transform: translateX(0px);
    }
    .body-tactile-ripple.is-active.side-right {
      opacity: 0.85;
      transform: translateX(0px) scaleX(-1);
    }

    /* 10. Eye-rub ~1s gentle dim (zero CSS filter blur) */
    .body-rub-dim {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 50% 45%, rgba(46, 36, 51, 0.26), rgba(46, 36, 51, 0.42));
      opacity: 0;
      transition: opacity 0.28s ease;
    }

    /* 11. Squinting upper & lower eyelids with lash edges */
    .body-eyelid-top,
    .body-eyelid-bottom {
      position: absolute;
      left: 0;
      right: 0;
      height: 55%;
      pointer-events: none;
      transition: transform 340ms cubic-bezier(0.22, 0.61, 0.36, 1);
      will-change: transform;
    }
    .body-eyelid-top {
      top: 0;
      transform: translateY(-100%);
    }
    .body-eyelid-bottom {
      bottom: 0;
      transform: translateY(100%);
    }

    /* 12. Automatic blink curtain */
    .body-blink-curtain {
      position: absolute;
      inset: 0;
      background: #1E1722;
      opacity: 0;
      transition: opacity 75ms ease-in-out;
      pointer-events: none;
    }
    .body-blink-curtain.is-heavy {
      transition: opacity 165ms ease-in-out;
    }

    /* 13. Close-eyes safety curtain (tap anywhere to open eyes — never traps user!) */
    .body-close-eyes-curtain {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 50% 45%, rgba(28, 22, 33, 0.94), rgba(18, 14, 22, 0.98));
      opacity: 0;
      pointer-events: none;
      transition: opacity 220ms ease-out;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      cursor: pointer;
    }
    .body-close-eyes-curtain.is-open-curtain {
      opacity: 1;
      pointer-events: auto;
    }
    .body-close-eyes-pill {
      background: #FFF8EC;
      color: #2E2433;
      border: 3px solid #2E2433;
      border-radius: 999px;
      padding: 12px 22px;
      font-size: 0.95rem;
      font-weight: 800;
      box-shadow: 0 4px 0 #2E2433;
      text-align: center;
      max-width: 320px;
      line-height: 1.35;
    }

    /* 14. Body feeling caption pill (#ui-body-caption) */
    #ui-body-caption {
      position: relative;
      z-index: 76;
      display: flex;
      justify-content: center;
      padding: 2px 14px;
      pointer-events: none;
      min-height: 0;
    }
    .body-caption-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: rgba(255, 248, 236, 0.96);
      color: #2E2433;
      border: 2.5px solid #2E2433;
      border-radius: 999px;
      padding: 5px 14px;
      font-size: 0.78rem;
      font-weight: 800;
      box-shadow: 0 2px 0 rgba(46, 36, 51, 0.35);
      max-width: 92%;
      text-align: center;
      opacity: 0;
      transform: translateY(-4px);
      transition: opacity 260ms ease, transform 260ms ease;
    }
    .body-caption-pill.is-visible {
      opacity: 1;
      transform: translateY(0);
    }
    .body-caption-tag {
      display: inline-block;
      background: #EDE8FA;
      color: #2E2433;
      border: 1.5px solid #2E2433;
      border-radius: 999px;
      padding: 1px 7px;
      font-size: 0.68rem;
      font-weight: 800;
      white-space: nowrap;
    }

    /* 15. Player Somatic Coping Bar (#ui-somatic-bar — single compact translucent strip above #ui-panel) */
    #ui-somatic-bar {
      position: relative;
      z-index: 78;
      margin-top: auto;
      display: flex;
      flex-wrap: nowrap;
      overflow-x: auto;
      scrollbar-width: none;
      align-items: center;
      gap: 5px;
      padding: 2px calc(10px + env(safe-area-inset-right, 0px)) 5px calc(10px + env(safe-area-inset-left, 0px));
      pointer-events: none;
    }
    #ui-somatic-bar::-webkit-scrollbar {
      display: none;
    }
    #ui-somatic-bar[hidden] {
      display: none !important;
    }
    #ui-somatic-bar:not([hidden]) ~ #ui-panel {
      margin-top: 0;
    }
    .somatic-btn {
      pointer-events: auto;
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-height: 44px;
      min-width: 44px;
      padding: 0 9px;
      background: rgba(255, 250, 242, 0.9);
      color: #2E2433;
      border: 1.8px solid rgba(46, 36, 51, 0.78);
      border-radius: 999px;
      box-shadow: 0 2px 6px rgba(46, 36, 51, 0.14);
      font-family: inherit;
      font-size: 0.74rem;
      font-weight: 800;
      white-space: nowrap;
      cursor: pointer;
      user-select: none;
      transition: transform 120ms ease, background-color 150ms ease;
    }
    .somatic-btn:active {
      transform: translateY(1px);
    }
    .somatic-btn.is-active {
      background: #F6CE2E;
      color: #2E2433;
      border-color: #2E2433;
    }
    .somatic-btn svg {
      width: 15px;
      height: 15px;
      flex-shrink: 0;
    }

    /* Keyframes — all infinite animations strictly >= 1000ms (<= 1.0 Hz) */
    @keyframes wp9BloodshotPulse {
      0%, 100% { transform: scale(1); opacity: var(--bs-base-opacity, 0); }
      50%      { transform: scale(1.006); opacity: calc(var(--bs-base-opacity, 0) * 0.88); }
    }

    @keyframes wp9TemplePulse {
      0%, 100% { opacity: var(--temple-base-opacity, 0); transform: scale(1); }
      50%      { opacity: calc(var(--temple-base-opacity, 0) * 0.88); transform: scale(0.992); }
    }

    @keyframes wp9HeartbeatPulse {
      0%, 100% { opacity: var(--hb-base-opacity, 0); }
      50%      { opacity: calc(var(--hb-base-opacity, 0) * 0.88); }
    }

    @keyframes wp9FloaterDrift {
      0%, 100% { transform: translate(0px, 0px); }
      33%      { transform: translate(8px, -11px); }
      66%      { transform: translate(-7px, 7px); }
    }

    @keyframes wp9BrainFogFloat {
      0%, 100% { transform: translateX(-50%) translateY(0px); }
      50%      { transform: translateX(-50%) translateY(-4px); }
    }

    @keyframes wp9TinnitusWave {
      0%, 100% { transform: scaleX(1); }
      50%      { transform: scaleX(1.06); }
    }

    @media (prefers-reduced-motion: reduce) {
      #camera-rig,
      .body-bloodshot-wrap,
      .body-floater-item,
      .body-headache-layer,
      .body-brain-fog,
      .body-tinnitus-layer,
      .body-heartbeat-vignette,
      .body-eyelid-top,
      .body-eyelid-bottom {
        animation: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function ensureDomMounts() {
  if (typeof document === 'undefined') return;
  const stage = document.getElementById('stage');
  const uiLayer = document.getElementById('layer-ui');
  rigEl = document.getElementById('camera-rig');

  layerEl = document.getElementById('layer-body-fx');
  if (!layerEl && stage) {
    layerEl = document.createElement('div');
    layerEl.id = 'layer-body-fx';
    layerEl.setAttribute('aria-hidden', 'true');
    const hotspots = document.getElementById('layer-hotspots');
    if (hotspots && hotspots.parentNode === stage) {
      stage.insertBefore(layerEl, hotspots);
    } else {
      stage.appendChild(layerEl);
    }
  }

  captionSlotEl = document.getElementById('ui-body-caption');
  if (!captionSlotEl && uiLayer) {
    captionSlotEl = document.createElement('div');
    captionSlotEl.id = 'ui-body-caption';
    captionSlotEl.setAttribute('role', 'status');
    captionSlotEl.setAttribute('aria-live', 'polite');
    const panel = document.getElementById('ui-panel');
    if (panel && panel.parentNode === uiLayer) {
      uiLayer.insertBefore(captionSlotEl, panel);
    } else {
      uiLayer.appendChild(captionSlotEl);
    }
  }

  somaticBarEl = document.getElementById('ui-somatic-bar');
  if (!somaticBarEl && uiLayer) {
    somaticBarEl = document.createElement('div');
    somaticBarEl.id = 'ui-somatic-bar';
    somaticBarEl.setAttribute('aria-label', 'Body coping actions');
    const panel = document.getElementById('ui-panel');
    if (panel && panel.parentNode === uiLayer) {
      uiLayer.insertBefore(somaticBarEl, panel);
    } else {
      uiLayer.appendChild(somaticBarEl);
    }
  }

  if (!layerEl) return;

  const urls = buildBloodshotDataUrls();
  layerEl.innerHTML = `
    <!-- 1. Bloodshot veins (3 procedural SVG layers) -->
    <div class="body-bloodshot-wrap" id="body-bloodshot-wrap">
      <div class="body-bloodshot-layer" data-bs-variant="0"></div>
      <div class="body-bloodshot-layer" data-bs-variant="1"></div>
      <div class="body-bloodshot-layer" data-bs-variant="2"></div>
    </div>

    <!-- 2. Watery / dry lower translucent refraction band -->
    <div class="body-watery-band" id="body-watery-band"></div>

    <!-- 3. Bright-light soft afterimage blob -->
    <div class="body-afterimage-blob" id="body-afterimage-blob"></div>

    <!-- 4. <= 6 Slow drifting floaters -->
    <svg class="body-floaters-layer" id="body-floaters-layer" viewBox="0 0 400 844" preserveAspectRatio="none" aria-hidden="true">
      <g class="body-floater-item" fill="none" stroke="rgba(46,36,51,0.22)" stroke-width="1.5">
        <circle cx="118" cy="240" r="4.5" fill="rgba(255,248,236,0.16)" />
        <circle cx="126" cy="248" r="2.2" />
      </g>
      <g class="body-floater-item" fill="none" stroke="rgba(46,36,51,0.2)" stroke-width="1.4">
        <circle cx="284" cy="210" r="5" fill="rgba(255,248,236,0.15)" />
      </g>
      <g class="body-floater-item" fill="none" stroke="rgba(46,36,51,0.18)" stroke-width="1.4">
        <circle cx="164" cy="348" r="3.8" />
        <path d="M156 342 Q164 336 172 344" />
      </g>
      <g class="body-floater-item" fill="none" stroke="rgba(46,36,51,0.18)" stroke-width="1.3">
        <circle cx="256" cy="390" r="4.2" fill="rgba(255,248,236,0.14)" />
      </g>
      <g class="body-floater-item" fill="none" stroke="rgba(46,36,51,0.16)" stroke-width="1.3">
        <circle cx="96" cy="430" r="3.5" />
      </g>
      <g class="body-floater-item" fill="none" stroke="rgba(46,36,51,0.16)" stroke-width="1.3">
        <circle cx="308" cy="316" r="3.6" />
      </g>
    </svg>

    <!-- 5. Head: Left & right temple dark pressure bands + central pressure ring -->
    <svg class="body-headache-layer" id="body-headache-layer" viewBox="0 0 400 844" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id="wp9TempleLeft" cx="0%" cy="38%" r="45%">
          <stop offset="0%" stop-color="#231829" stop-opacity="0.72" />
          <stop offset="55%" stop-color="#2E2433" stop-opacity="0.32" />
          <stop offset="100%" stop-color="#2E2433" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="wp9TempleRight" cx="100%" cy="38%" r="45%">
          <stop offset="0%" stop-color="#231829" stop-opacity="0.72" />
          <stop offset="55%" stop-color="#2E2433" stop-opacity="0.32" />
          <stop offset="100%" stop-color="#2E2433" stop-opacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="12" cy="320" rx="115" ry="240" fill="url(#wp9TempleLeft)" />
      <ellipse cx="388" cy="320" rx="115" ry="240" fill="url(#wp9TempleRight)" />
      <!-- Subtle central pressure ring -->
      <ellipse cx="200" cy="330" rx="156" ry="210" fill="none" stroke="rgba(46,36,51,0.22)" stroke-width="2.5" stroke-dasharray="10 8" />
      <path d="M22 250 Q48 320 22 390" fill="none" stroke="rgba(46,36,51,0.34)" stroke-width="3" stroke-linecap="round" />
      <path d="M378 250 Q352 320 378 390" fill="none" stroke="rgba(46,36,51,0.34)" stroke-width="3" stroke-linecap="round" />
    </svg>

    <!-- 6. Head: Brain fog floating hollow thought bubble with scrambled glyphs -->
    <div class="body-brain-fog" id="body-brain-fog" aria-hidden="true">
      <svg viewBox="0 0 260 74" width="100%" height="74">
        <path d="M28 54 C14 54 8 42 14 31 C10 18 24 10 38 14 C48 4 72 4 84 13 C102 6 130 6 146 14 C164 5 194 6 206 16 C224 12 244 22 240 36 C248 48 236 58 218 56 C204 64 176 64 162 57 C144 65 110 65 92 57 C74 64 42 62 28 54 Z"
              fill="rgba(255, 248, 236, 0.76)" stroke="#2E2433" stroke-width="2.6" stroke-dasharray="7 4" />
        <text x="128" y="39" text-anchor="middle" font-size="13" font-weight="800" fill="#2E2433" letter-spacing="3" opacity="0.72">
          … ⋯ ? … / wait ⋯ ? …
        </text>
      </svg>
    </div>

    <!-- 7. Ears: Delicate tinnitus side ripples -->
    <svg class="body-tinnitus-layer" id="body-tinnitus-layer" viewBox="0 0 400 844" preserveAspectRatio="none" aria-hidden="true">
      <g fill="none" stroke="rgba(255, 248, 236, 0.52)" stroke-width="1.8" stroke-linecap="round">
        <path d="M8 250 Q26 340 8 430" />
        <path d="M18 270 Q38 340 18 410" opacity="0.75" />
        <path d="M28 290 Q46 340 28 390" opacity="0.5" />
        <path d="M392 250 Q374 340 392 430" />
        <path d="M382 270 Q362 340 382 410" opacity="0.75" />
        <path d="M372 290 Q354 340 372 390" opacity="0.5" />
      </g>
    </svg>

    <!-- 8. Body: Subtle edge dark-red heartbeat vignette pulse -->
    <div class="body-heartbeat-vignette" id="body-heartbeat-vignette"></div>

    <!-- 9. Body: Tactile brush edge prickle ripples -->
    <svg class="body-tactile-ripple side-left" id="body-tactile-left" viewBox="0 0 56 420" preserveAspectRatio="none" aria-hidden="true">
      <path d="M4 20 L22 44 L8 70 L28 98 L10 128 L32 160 L12 192 L34 224 L10 256 L30 288 L8 320 L24 352 L6 388"
            fill="none" stroke="#F6CE2E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.82" />
      <path d="M14 34 L34 60 L18 88 L38 118 L20 150 L42 182 L20 214 L40 246 L18 278 L36 310 L16 344"
            fill="none" stroke="#FFF8EC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.7" />
    </svg>
    <svg class="body-tactile-ripple side-right" id="body-tactile-right" viewBox="0 0 56 420" preserveAspectRatio="none" aria-hidden="true">
      <path d="M4 20 L22 44 L8 70 L28 98 L10 128 L32 160 L12 192 L34 224 L10 256 L30 288 L8 320 L24 352 L6 388"
            fill="none" stroke="#F6CE2E" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity="0.82" />
      <path d="M14 34 L34 60 L18 88 L38 118 L20 150 L42 182 L20 214 L40 246 L18 278 L36 310 L16 344"
            fill="none" stroke="#FFF8EC" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.7" />
    </svg>

    <!-- 10. Eye-rub ~1s gentle dim -->
    <div class="body-rub-dim" id="body-rub-dim"></div>

    <!-- 11. Squinting upper & lower eyelids with lash edges -->
    <svg class="body-eyelid-top" id="body-eyelid-top" viewBox="0 0 400 260" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 0 L400 0 L400 215 Q200 258 0 215 Z" fill="#1E1722" opacity="0.92" />
      <path d="M0 215 Q200 258 400 215" fill="none" stroke="#2E2433" stroke-width="4" />
    </svg>
    <svg class="body-eyelid-bottom" id="body-eyelid-bottom" viewBox="0 0 400 260" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 260 L400 260 L400 45 Q200 2 0 45 Z" fill="#1E1722" opacity="0.9" />
      <path d="M0 45 Q200 2 400 45" fill="none" stroke="#2E2433" stroke-width="3.5" />
    </svg>

    <!-- 12. Automatic blink curtain -->
    <div class="body-blink-curtain" id="body-blink-curtain"></div>

    <!-- 13. Close-eyes safety curtain (single tap/click/key anywhere opens eyes!) -->
    <div class="body-close-eyes-curtain" id="body-close-eyes-curtain" role="button" tabindex="0" aria-label="${tr('somatic.openEyesHint')}">
      <div class="body-close-eyes-pill" id="body-close-eyes-pill">
        ${tr('somatic.openEyesHint')}
      </div>
    </div>
  `;

  bloodshotEls = [...layerEl.querySelectorAll('.body-bloodshot-layer')];
  bloodshotEls.forEach((el, idx) => {
    el.style.backgroundImage = urls[idx] || '';
  });

  wateryBandEl = layerEl.querySelector('#body-watery-band');
  afterimageEl = layerEl.querySelector('#body-afterimage-blob');
  floatersEl = layerEl.querySelector('#body-floaters-layer');
  headacheEl = layerEl.querySelector('#body-headache-layer');
  brainFogEl = layerEl.querySelector('#body-brain-fog');
  tinnitusEl = layerEl.querySelector('#body-tinnitus-layer');
  heartbeatEl = layerEl.querySelector('#body-heartbeat-vignette');
  tactileLeftEl = layerEl.querySelector('#body-tactile-left');
  tactileRightEl = layerEl.querySelector('#body-tactile-right');
  rubDimEl = layerEl.querySelector('#body-rub-dim');
  eyelidTopEl = layerEl.querySelector('#body-eyelid-top');
  eyelidBottomEl = layerEl.querySelector('#body-eyelid-bottom');
  blinkCurtainEl = layerEl.querySelector('#body-blink-curtain');
  closeEyesCurtainEl = layerEl.querySelector('#body-close-eyes-curtain');
  closeEyesHintTextEl = layerEl.querySelector('#body-close-eyes-pill');

  if (closeEyesCurtainEl) {
    const openOnInteract = (e) => {
      e.stopPropagation();
      setEyesClosed(false);
    };
    closeEyesCurtainEl.addEventListener('click', openOnInteract);
    closeEyesCurtainEl.addEventListener('pointerdown', openOnInteract);
    closeEyesCurtainEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        setEyesClosed(false);
      }
    });
  }
}

export function showBodyCaption(captionKey, { force = false } = {}) {
  const snap = stateApi.get();
  if (!captionSlotEl || emergencyFadeActive) return false;
  if (snap?.settings?.preset === 'calm') return false;
  if (snap?.settings?.bodyReactions?.captions === false) {
    captionSlotEl.innerHTML = '';
    return false;
  }

  const now = Date.now();
  if (!force) {
    if (now - lastCaptionAt < BODY_REACTIONS_CONFIG.captionCooldownMs) return false;
    if (captionKey === lastCaptionKey && now - lastCaptionAt < 14000) return false;
  }

  const text = tr(`bodyCaptions.${captionKey}`);
  if (!text || text === `bodyCaptions.${captionKey}`) return false;

  const prefix = tr('bodyCaptions.prefix');
  lastCaptionAt = now;
  lastCaptionKey = captionKey;
  activeCaptionKey = captionKey;

  captionSlotEl.innerHTML = `
    <div class="body-caption-pill is-visible" data-caption-key="${captionKey}">
      <span class="body-caption-tag">${prefix}</span>
      <span>${text}</span>
    </div>
  `;

  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => {
    const pill = captionSlotEl?.querySelector('.body-caption-pill');
    if (pill) pill.classList.remove('is-visible');
    setTimeout(() => {
      if (captionSlotEl && activeCaptionKey === captionKey) {
        captionSlotEl.innerHTML = '';
        activeCaptionKey = '';
      }
    }, 280);
  }, BODY_REACTIONS_CONFIG.captionDurationMs);

  return true;
}

export function clearBodyCaption() {
  clearTimeout(captionTimer);
  activeCaptionKey = '';
  if (captionSlotEl) captionSlotEl.innerHTML = '';
}

function performBlink({ heavy = false } = {}) {
  if (!blinkCurtainEl || emergencyFadeActive) return;
  const snap = stateApi.get();
  if (snap?.settings?.preset === 'calm' || snap?.settings?.bodyReactions?.eyes === false) return;
  if (snap?.somatic?.eyesClosed) return;

  blinkCurtainEl.classList.toggle('is-heavy', heavy);
  blinkCurtainEl.style.opacity = heavy ? '0.92' : '0.82';

  clearTimeout(blinkResetTimer);
  blinkResetTimer = setTimeout(
    () => {
      if (blinkCurtainEl) blinkCurtainEl.style.opacity = '0';
    },
    heavy ? 210 : 110
  );
}

function scheduleNextBlink() {
  clearTimeout(blinkTimer);
  if (!initialized) return;
  const snap = stateApi.get();
  const load = snap?.load ?? 1;
  const energy = snap?.energy ?? 0;
  const busy = load >= 4;
  const minMs = busy ? 2100 : 4000;
  const maxMs = busy ? 3200 : 5800;
  const delay = Math.round(minMs + Math.random() * (maxMs - minMs));

  blinkTimer = setTimeout(() => {
    if (currentScene && currentScene.id !== 'home' && !snap?.paused) {
      performBlink({ heavy: energy >= 1.8 });
    }
    scheduleNextBlink();
  }, delay);
}

export function triggerStartle(opts = {}) {
  const snap = stateApi.get();
  if (emergencyFadeActive || snap?.settings?.preset === 'calm') return;

  // Instant blink on startle
  if (snap?.settings?.bodyReactions?.eyes !== false) {
    performBlink({ heavy: false });
  }

  // 1.8s tinnitus ripple after startle
  if (snap?.settings?.bodyReactions?.ears !== false) {
    startleTinnitusUntil = Date.now() + 1850;
  }

  updateBodyVisuals();

  if (opts.caption !== false) {
    showBodyCaption('bodyHeart');
  }
}

export function triggerGlareAfterimage(opts = {}) {
  const snap = stateApi.get();
  if (emergencyFadeActive || snap?.settings?.preset === 'calm') return;
  if (snap?.settings?.bodyReactions?.eyes === false) return;
  if (!afterimageEl) return;

  const x = typeof opts.x === 'number' ? `${Math.round(opts.x * 100)}%` : '52%';
  const y = typeof opts.y === 'number' ? `${Math.round(opts.y * 100)}%` : '32%';
  const sgFactor = snap?.equipped?.sunglasses ? 0.55 : 1.0;
  const peakOpacity = Math.min(
    BODY_REACTIONS_CONFIG.afterimageMaxOpacity,
    (opts.intensity ?? 0.13) * sgFactor
  );

  afterimageEl.style.setProperty('--afterimage-x', x);
  afterimageEl.style.setProperty('--afterimage-y', y);
  afterimageEl.style.transition = 'opacity 140ms ease-out';
  afterimageEl.style.opacity = peakOpacity.toFixed(3);

  afterimageActiveUntil = Date.now() + BODY_REACTIONS_CONFIG.afterimageFadeMs;
  clearTimeout(afterimageTimer);
  afterimageTimer = setTimeout(() => {
    if (!afterimageEl) return;
    afterimageEl.style.transition = `opacity ${BODY_REACTIONS_CONFIG.afterimageFadeMs}ms ease-out`;
    afterimageEl.style.opacity = '0';
  }, 160);

  showBodyCaption('eyeSting');
}

export function triggerTactileBrush(side = 'left') {
  const snap = stateApi.get();
  if (emergencyFadeActive || snap?.settings?.preset === 'calm') return;
  if (snap?.settings?.bodyReactions?.body === false) return;

  const targetEl = side === 'right' ? tactileRightEl : tactileLeftEl;
  if (!targetEl) return;

  targetEl.classList.add('is-active');
  clearTimeout(tactileTimer);
  tactileTimer = setTimeout(() => {
    tactileLeftEl?.classList.remove('is-active');
    tactileRightEl?.classList.remove('is-active');
  }, 650);

  showBodyCaption('bodyTense');
}

function applyCameraRigOffset(snap = stateApi.get()) {
  if (!rigEl) rigEl = document.getElementById('camera-rig');
  if (!rigEl) return;

  if (isMotionDisabled(snap) || !currentScene || currentScene.id === 'home') {
    fatigueSinkPx = 0;
    stepAsidePx = 0;
    rigEl.style.translate = '0px 0px';
    return;
  }

  const fatigueOn = snap?.settings?.bodyReactions?.fatigue !== false;
  const energy = snap?.energy ?? 0;
  const energyNorm = Math.max(0, Math.min(1, (energy - 0.8) / 3.2));
  fatigueSinkPx = fatigueOn
    ? Math.round(energyNorm * BODY_REACTIONS_CONFIG.fatigueMaxSinkPx * 10) / 10
    : 0;

  stepAsidePx = snap?.somatic?.steppedAside ? BODY_REACTIONS_CONFIG.stepAsideShiftPx : 0;
  rigEl.style.translate = `${stepAsidePx}px ${fatigueSinkPx}px`;
}

function updateBodyVisuals({ recovering = false } = {}) {
  if (!layerEl) return;
  const snap = stateApi.get();
  const inPlayable = Boolean(currentScene) && currentScene.id !== 'home';
  const isCalm = snap?.settings?.preset === 'calm' || emergencyFadeActive || Boolean(snap?.somatic?.emergencyFade);
  const motionOff = isMotionDisabled(snap);
  const dramatic = isDramaticPreset(snap);
  const br = snap?.settings?.bodyReactions || {};

  const load = inPlayable && !isCalm ? (snap?.load ?? 1) : 0;
  const energy = inPlayable && !isCalm ? (snap?.energy ?? 0) : 0;
  const senses = currentScene?.senses || { S: 1, L: 1, C: 1, O: 0, T: 0, U: 0 };
  const S = senses.S ?? 1;
  const L = snap?.somatic?.eyesClosed ? 0 : (senses.L ?? 1);
  const C = senses.C ?? 1;
  const O = senses.O ?? 0;
  const T = senses.T ?? 0;
  const U = senses.U ?? 0;

  // -------------------------------------------------------------------------
  // 1. EYES: Squinting eyelids + fatigue droop + bloodshot + watery + floaters
  // -------------------------------------------------------------------------
  const eyesOn = !isCalm && inPlayable && br.eyes !== false;
  const fatigueOn = !isCalm && inPlayable && br.fatigue !== false;

  // Squinting (0 -> 0.35 standard, 0 -> 0.50 dramatic) when L >= 2 && load >= 3
  const maxSquint = dramatic
    ? BODY_REACTIONS_CONFIG.squintMaxDramatic
    : BODY_REACTIONS_CONFIG.squintMaxStandard;
  let squint = 0;
  if (eyesOn && L >= 2 && load >= 3) {
    const loadFactor = Math.max(0, Math.min(1, (load - 2.8) / 5.5));
    const lightFactor = L >= 3 ? 1.0 : 0.78;
    squint = maxSquint * loadFactor * lightFactor;
    if (snap?.equipped?.sunglasses) {
      squint *= BODY_REACTIONS_CONFIG.sunglassesSquintMultiplier;
    }
  }

  // Fatigue upper eyelid baseline droop (10-25% when energy is high)
  let fatigueDroop = 0;
  if (fatigueOn && energy >= 1.0) {
    const eNorm = Math.max(0, Math.min(1, (energy - 1.0) / 3.0));
    fatigueDroop =
      BODY_REACTIONS_CONFIG.fatigueDroopMin +
      eNorm * (BODY_REACTIONS_CONFIG.fatigueDroopMax - BODY_REACTIONS_CONFIG.fatigueDroopMin);
  }

  squintTopRatio = Math.min(0.55, Math.max(squint, fatigueDroop));
  squintBottomRatio = Math.min(0.45, squint * 0.78);

  if (eyelidTopEl) {
    const topHidePct = Math.round((1 - squintTopRatio) * 1000) / 10;
    eyelidTopEl.style.transform = `translateY(-${topHidePct}%)`;
  }
  if (eyelidBottomEl) {
    const botHidePct = Math.round((1 - squintBottomRatio) * 1000) / 10;
    eyelidBottomEl.style.transform = `translateY(${botHidePct}%)`;
  }

  // Bloodshot veins (0 -> 0.55 standard, 0 -> 0.80 dramatic)
  const bsWrap = layerEl.querySelector('#body-bloodshot-wrap');
  const maxBs = dramatic
    ? BODY_REACTIONS_CONFIG.bloodshotMaxDramatic
    : BODY_REACTIONS_CONFIG.bloodshotMaxStandard;
  if (eyesOn && (load >= 3.5 || energy >= 1.2)) {
    const strain =
      Math.max(0, (load - 3.2) / 6.2) * 0.65 +
      Math.max(0, (L - 1) / 2) * 0.2 +
      Math.max(0, Math.min(1, energy / 3.5)) * 0.25;
    bloodshotTargetOpacity = Math.min(maxBs, Math.max(0, strain * maxBs));
  } else {
    bloodshotTargetOpacity = 0;
  }

  const isRecoveringScene =
    recovering ||
    currentScene?.id === 'visit-3192' ||
    currentScene?.id === 'visit-3204' ||
    currentScene?.id === 'campus-entry';
  bloodshotCurrentOpacity = bloodshotTargetOpacity;

  if (bsWrap) {
    bsWrap.classList.toggle('is-recovering', isRecoveringScene);
    bsWrap.classList.toggle('is-pulsing', !motionOff && bloodshotCurrentOpacity > 0.08);
    bsWrap.style.setProperty('--bs-base-opacity', bloodshotCurrentOpacity.toFixed(3));
    bsWrap.style.opacity = bloodshotCurrentOpacity.toFixed(3);
  }
  if (bloodshotEls.length === 3) {
    bloodshotEls[0].style.opacity = bloodshotCurrentOpacity > 0.02 ? '1' : '0';
    bloodshotEls[1].style.opacity = bloodshotCurrentOpacity > 0.18 ? '0.92' : '0';
    bloodshotEls[2].style.opacity = bloodshotCurrentOpacity > 0.36 ? '0.88' : '0';
  }

  // Watery / dry lower refraction band
  if (wateryBandEl) {
    const wateryActive = eyesOn && ((L >= 2 && load >= 4) || O >= 2 || Date.now() < rubEyesActiveUntil);
    const wateryOpacity = wateryActive
      ? Math.min(0.75, 0.28 + Math.max(0, load - 3) * 0.07 + (O >= 2 ? 0.2 : 0))
      : 0;
    wateryBandEl.style.opacity = wateryOpacity.toFixed(3);
  }

  // Floaters (<= 6 slow drifting spots on high light + fatigue/load)
  if (floatersEl) {
    const floatersActive = eyesOn && L >= 2 && (energy >= 1.2 || load >= 5);
    const floatersOpacity = floatersActive ? Math.min(0.85, 0.35 + (load - 4) * 0.08) : 0;
    floatersEl.style.opacity = floatersOpacity.toFixed(3);
  }

  // Eye-rub ~1s dim
  if (rubDimEl) {
    rubDimEl.style.opacity = eyesOn && Date.now() < rubEyesActiveUntil ? '0.75' : '0';
  }

  // -------------------------------------------------------------------------
  // 2. HEAD: Temple pressure bands + central pressure ring + Brain fog bubble
  // -------------------------------------------------------------------------
  const headOn = !isCalm && inPlayable && br.head !== false;
  const templeThreshold = dramatic ? 4.0 : 5.0;
  let templeOpacity = 0;
  if (headOn && load >= templeThreshold && (S >= 2 || L >= 2 || load >= 6)) {
    const tNorm = Math.max(0, Math.min(1, (load - templeThreshold) / (9.5 - templeThreshold)));
    templeOpacity = (dramatic ? 0.76 : 0.54) * tNorm;
  }
  if (headacheEl) {
    // Heartbeat period clamped >= 1000ms (<= 1.0 Hz)
    const periodSec = Math.max(1.05, 1.55 - Math.max(0, load - 4) * 0.08);
    headacheEl.style.setProperty('--temple-period', `${periodSec.toFixed(2)}s`);
    headacheEl.style.setProperty('--temple-base-opacity', templeOpacity.toFixed(3));
    headacheEl.style.opacity = templeOpacity.toFixed(3);
    headacheEl.classList.toggle('is-pulsing', !motionOff && templeOpacity > 0.06);
  }

  // Brain fog hollow thought bubble (hidden when Clear Text is ON)
  const clearTextOn = Boolean(snap?.settings?.text?.clear);
  const fogThreshold = dramatic ? 6.0 : 7.0;
  const fogActive =
    headOn &&
    !clearTextOn &&
    !snap?.panelOpen &&
    (load >= fogThreshold || (U >= 3 && load >= 4.8) || currentScene?.id === 'visit-3206' || currentScene?.id === 'visit-3211');
  if (brainFogEl) {
    const fogOpacity = fogActive ? Math.min(0.88, 0.45 + Math.max(0, load - 5) * 0.09) : 0;
    brainFogEl.style.opacity = fogOpacity.toFixed(3);
    brainFogEl.classList.toggle('is-drifting', !motionOff && fogOpacity > 0.1);
  }

  // -------------------------------------------------------------------------
  // 3. EARS: Delicate tinnitus side ripples
  // -------------------------------------------------------------------------
  const earsOn = !isCalm && inPlayable && br.ears !== false;
  const tinnitusThreshold = dramatic ? 5.0 : 6.0;
  const startleTinnitus = Date.now() < startleTinnitusUntil;
  let tinnitusOpacity = 0;
  if (earsOn && (load >= tinnitusThreshold || startleTinnitus)) {
    const baseTin = startleTinnitus
      ? 0.72
      : Math.min(0.82, 0.32 + ((load - tinnitusThreshold) / 4) * 0.5);
    tinnitusOpacity = snap?.somatic?.coveringEars ? baseTin * 0.45 : baseTin;
  }
  if (tinnitusEl) {
    tinnitusEl.style.opacity = tinnitusOpacity.toFixed(3);
    tinnitusEl.classList.toggle('is-active', !motionOff && tinnitusOpacity > 0.08);
  }

  // -------------------------------------------------------------------------
  // 4. BODY: Heartbeat edge vignette pulse (<= 0.14 opacity, <= 1.0 Hz)
  // -------------------------------------------------------------------------
  const bodyOn = !isCalm && inPlayable && br.body !== false;
  let hbOpacity = 0;
  if (bodyOn && load >= 3.5) {
    const hbNorm = Math.max(0, Math.min(1, (load - 3.5) / 6.5));
    hbOpacity = BODY_REACTIONS_CONFIG.heartbeatMaxOpacity * hbNorm * (dramatic ? 1.0 : 0.78);
  }
  if (heartbeatEl) {
    const hbPeriodSec = Math.max(1.02, 1.5 - Math.max(0, load - 3.5) * 0.075);
    heartbeatEl.style.setProperty('--heartbeat-period', `${hbPeriodSec.toFixed(2)}s`);
    heartbeatEl.style.setProperty('--hb-base-opacity', hbOpacity.toFixed(3));
    heartbeatEl.style.opacity = hbOpacity.toFixed(3);
    heartbeatEl.classList.toggle('is-pulsing', !motionOff && hbOpacity > 0.02);
  }

  // Close-eyes curtain
  const eyesClosed = Boolean(snap?.somatic?.eyesClosed) && inPlayable && !emergencyFadeActive;
  if (closeEyesCurtainEl) {
    closeEyesCurtainEl.classList.toggle('is-open-curtain', eyesClosed);
    closeEyesCurtainEl.setAttribute('aria-label', tr('somatic.openEyesHint'));
    if (closeEyesHintTextEl) {
      closeEyesHintTextEl.textContent = tr('somatic.openEyesHint');
    }
  }

  // -------------------------------------------------------------------------
  // 5. FATIGUE & STEP-ASIDE camera offset
  // -------------------------------------------------------------------------
  applyCameraRigOffset(snap);

  // -------------------------------------------------------------------------
  // 6. Context-triggered body-feeling caption pill
  // -------------------------------------------------------------------------
  if (isCalm || br.captions === false) {
    clearBodyCaption();
  } else if (inPlayable) {
    if (isRecoveringScene && prevLoadForRecovery >= 4.5 && load < prevLoadForRecovery) {
      showBodyCaption('recoverEyes');
    } else if (load >= 7.5 && br.body !== false) {
      showBodyCaption('bodyTremor');
    } else if (fogActive && load >= 6.8) {
      showBodyCaption('headFog');
    } else if (templeOpacity >= 0.32) {
      showBodyCaption('headThrob');
    } else if (tinnitusOpacity >= 0.42) {
      showBodyCaption(S >= 3 ? 'earNoFilter' : 'earRing');
    } else if (bloodshotCurrentOpacity >= 0.28) {
      showBodyCaption('eyeRedDry');
    } else if (squint >= 0.16) {
      showBodyCaption('eyeSting');
    } else if (fatigueDroop >= 0.15) {
      showBodyCaption('fatigueHeavy');
    }
  }
  prevLoadForRecovery = load;

  // Update somatic bar visibility & active states
  renderSomaticBar(snap);
}

export function setCoveringEars(active) {
  const next = Boolean(active);
  const snap = stateApi.get();
  if (Boolean(snap?.somatic?.coveringEars) === next) return;

  if (typeof stateApi.setSomatic === 'function') {
    stateApi.setSomatic({ coveringEars: next, emergencyFade: false });
  } else {
    stateApi.set({ somatic: { ...(snap.somatic || {}), coveringEars: next, emergencyFade: false } });
  }

  if (next) {
    stateApi.logSomaticStrategy?.('coverEars', currentScene?.id || snap?.sceneId);
    const curLoad = stateApi.get().load ?? 4;
    stateApi.set({ load: Math.max(0.5, Math.round((curLoad - 0.8) * 10) / 10) });
  }

  busApi.emit('somatic:action', { action: 'coverEars', active: next });
  updateBodyVisuals();
}

export function setEyesClosed(active) {
  const next = Boolean(active);
  const snap = stateApi.get();
  if (Boolean(snap?.somatic?.eyesClosed) === next) return;

  if (typeof stateApi.setSomatic === 'function') {
    stateApi.setSomatic({ eyesClosed: next, emergencyFade: false });
  } else {
    stateApi.set({ somatic: { ...(snap.somatic || {}), eyesClosed: next, emergencyFade: false } });
  }

  if (next) {
    stateApi.logSomaticStrategy?.('closeEyes', currentScene?.id || snap?.sceneId);
    const curLoad = stateApi.get().load ?? 4;
    stateApi.set({ load: Math.max(0.5, Math.round((curLoad - 0.8) * 10) / 10) });
  } else {
    showBodyCaption('recoverEyes', { force: true });
  }

  busApi.emit('somatic:action', { action: 'closeEyes', active: next });
  updateBodyVisuals();
}

export function setSteppedAside(active) {
  const next = Boolean(active);
  const snap = stateApi.get();
  if (Boolean(snap?.somatic?.steppedAside) === next) return;

  if (typeof stateApi.setSomatic === 'function') {
    stateApi.setSomatic({ steppedAside: next, emergencyFade: false });
  } else {
    stateApi.set({ somatic: { ...(snap.somatic || {}), steppedAside: next, emergencyFade: false } });
  }

  if (next) {
    stateApi.logSomaticStrategy?.('stepAside', currentScene?.id || snap?.sceneId);
    const curLoad = stateApi.get().load ?? 4;
    stateApi.set({ load: Math.max(0.5, Math.round((curLoad - 0.7) * 10) / 10) });
  }

  busApi.emit('somatic:action', { action: 'stepAside', active: next });
  updateBodyVisuals();
}

function triggerDrinkWater() {
  const snap = stateApi.get();
  stateApi.logSomaticStrategy?.('drinkWater', currentScene?.id || snap?.sceneId);
  const nextEnergy = Math.max(0, Math.round(((snap?.energy ?? 0) - 1.2) * 100) / 100);
  const nextLoad = Math.max(0.5, Math.round(((snap?.load ?? 3) - 0.6) * 10) / 10);
  stateApi.set({ energy: nextEnergy, load: nextLoad });
  busApi.emit('somatic:action', { action: 'drinkWater', active: true });
  showBodyCaption('recoverHeart', { force: true });
  updateBodyVisuals({ recovering: true });
}

function triggerFocusListen() {
  const snap = stateApi.get();
  const currentlyFocusing = Boolean(snap?.somatic?.focusingListen);
  if (currentlyFocusing) return;

  stateApi.logSomaticStrategy?.('focusListen', currentScene?.id || snap?.sceneId);
  const nextEnergy = Math.round(((snap?.energy ?? 0) + 0.15) * 100) / 100;
  stateApi.set({ energy: nextEnergy });
  if (typeof stateApi.setSomatic === 'function') {
    stateApi.setSomatic({ focusingListen: true });
  }

  busApi.emit('somatic:action', { action: 'focusListen', active: true });
  busApi.emit('audio:focus-listen', { active: true });
  renderSomaticBar(stateApi.get());

  clearTimeout(focusListenTimer);
  focusListenTimer = setTimeout(() => {
    if (typeof stateApi.setSomatic === 'function') {
      stateApi.setSomatic({ focusingListen: false });
    }
    busApi.emit('somatic:action', { action: 'focusListen', active: false });
    busApi.emit('audio:focus-listen', { active: false });
    renderSomaticBar(stateApi.get());
  }, BODY_REACTIONS_CONFIG.focusListenDurationMs);
}

function stepSomaticGradualRelief() {
  const snap = stateApi.get();
  if (!currentScene || currentScene.id === 'home' || snap?.paused) return;
  const som = snap?.somatic || {};
  let delta = 0;
  if (som.coveringEars) delta -= 0.35;
  if (som.eyesClosed) delta -= 0.4;
  if (som.steppedAside) delta -= 0.25;
  if (delta < 0 && (snap?.load ?? 0) > 1.0) {
    const nextLoad = Math.max(0.8, Math.round(((snap.load ?? 3) + delta) * 10) / 10);
    if (nextLoad !== snap.load) {
      stateApi.set({ load: nextLoad });
    }
  }
}

function renderSomaticBar(snap = stateApi.get()) {
  if (!somaticBarEl) return;
  const inPlayable = Boolean(currentScene) && currentScene.id !== 'home';
  const som = snap?.somatic || {};
  const anyActive = Boolean(
    som.coveringEars || som.eyesClosed || som.steppedAside || som.focusingListen
  );
  const demoOn = isDemoUrl();
  const load = snap?.load ?? 1;
  const shouldShow = inPlayable && !emergencyFadeActive && (load >= 3 || demoOn || anyActive);

  if (!shouldShow) {
    somaticBarEl.hidden = true;
    return;
  }
  somaticBarEl.hidden = false;
  somaticBarEl.setAttribute('aria-label', tr('somatic.title'));

  const hasSnack = demoOn || (Array.isArray(snap?.items) && snap.items.includes('snack'));
  const S = currentScene?.senses?.S ?? 1;
  const showFocus = demoOn || load >= 4 || S >= 2;
  const isZh = (i18nApi?.getLang?.() || snap?.lang || 'en-GB') === 'zh-CN';
  const short = {
    coverEars: isZh ? '捂耳' : 'Ears',
    closeEyes: isZh ? '闭眼' : 'Eyes',
    stepAside: isZh ? '退边' : 'Step',
    drinkWater: isZh ? '喝水' : 'Sip',
    focusListen: som.focusingListen ? (isZh ? '聚集中' : 'Focus…') : (isZh ? '聚焦' : 'Focus'),
  };

  somaticBarEl.innerHTML = `
    <button type="button" class="somatic-btn ${som.coveringEars ? 'is-active' : ''}"
            data-somatic-btn="coverEars" aria-pressed="${Boolean(som.coveringEars)}"
            aria-label="${tr('somatic.coverEars')}" title="${tr('somatic.coverEars')}">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M4 11V9a6 6 0 0 1 12 0v2" />
        <rect x="2" y="10" width="3.5" height="6" rx="1.5" />
        <rect x="14.5" y="10" width="3.5" height="6" rx="1.5" />
      </svg>
      <span>${short.coverEars}</span>
    </button>

    <button type="button" class="somatic-btn ${som.eyesClosed ? 'is-active' : ''}"
            data-somatic-btn="closeEyes" aria-pressed="${Boolean(som.eyesClosed)}"
            aria-label="${tr('somatic.closeEyes')}" title="${tr('somatic.closeEyes')}">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M2.5 9.5C5 13 15 13 17.5 9.5" />
        <path d="M6 12l-1 2.5M10 12.8v2.7M14 12l1 2.5" />
      </svg>
      <span>${short.closeEyes}</span>
    </button>

    <button type="button" class="somatic-btn ${som.steppedAside ? 'is-active' : ''}"
            data-somatic-btn="stepAside" aria-pressed="${Boolean(som.steppedAside)}"
            aria-label="${tr('somatic.stepAside')}" title="${tr('somatic.stepAside')}">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M15 10H5M9 6l-4 4 4 4" />
      </svg>
      <span>${short.stepAside}</span>
    </button>

    ${
      hasSnack
        ? `<button type="button" class="somatic-btn" data-somatic-btn="drinkWater"
                   aria-label="${tr('somatic.drinkWater')}" title="${tr('somatic.drinkWater')}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 4h10l-1.2 12a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 4z" />
              <path d="M5.8 8.5h8.4" />
            </svg>
            <span>${short.drinkWater}</span>
          </button>`
        : ''
    }

    ${
      showFocus
        ? `<button type="button" class="somatic-btn ${som.focusingListen ? 'is-active' : ''}"
                  data-somatic-btn="focusListen" aria-pressed="${Boolean(som.focusingListen)}"
                  aria-label="${tr('somatic.focusListen')}" title="${tr('somatic.focusListen')}">
            <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="10" cy="10" r="6.5" />
              <circle cx="10" cy="10" r="2.5" />
            </svg>
            <span>${short.focusListen}</span>
          </button>`
        : ''
    }
  `;

  somaticBarEl.querySelectorAll('[data-somatic-btn]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.dataset.somaticBtn;
      const cur = stateApi.get()?.somatic || {};
      if (action === 'coverEars') setCoveringEars(!cur.coveringEars);
      else if (action === 'closeEyes') setEyesClosed(!cur.eyesClosed);
      else if (action === 'stepAside') setSteppedAside(!cur.steppedAside);
      else if (action === 'drinkWater') triggerDrinkWater();
      else if (action === 'focusListen') triggerFocusListen();
    });
  });
}

export function emergencyFadeOut() {
  emergencyFadeActive = true;
  clearTimeout(afterimageTimer);
  clearTimeout(tactileTimer);
  clearTimeout(focusListenTimer);
  clearBodyCaption();

  const snap = stateApi.get();
  if (typeof stateApi.setSomatic === 'function') {
    stateApi.setSomatic({
      coveringEars: false,
      eyesClosed: false,
      steppedAside: false,
      focusingListen: false,
      emergencyFade: true,
    });
  } else {
    stateApi.set({
      somatic: {
        ...(snap?.somatic || {}),
        coveringEars: false,
        eyesClosed: false,
        steppedAside: false,
        focusingListen: false,
        emergencyFade: true,
      },
    });
  }

  if (layerEl) {
    layerEl.style.transition = `opacity ${BODY_REACTIONS_CONFIG.emergencyFadeMs}ms ease-out`;
    layerEl.style.opacity = '0';
  }
  if (closeEyesCurtainEl) {
    closeEyesCurtainEl.classList.remove('is-open-curtain');
  }
  if (rigEl) {
    rigEl.style.transition = `translate ${BODY_REACTIONS_CONFIG.emergencyFadeMs}ms ease-out`;
    rigEl.style.translate = '0px 0px';
  }
  if (somaticBarEl) {
    somaticBarEl.hidden = true;
  }

  setTimeout(() => {
    emergencyFadeActive = false;
    if (layerEl) {
      layerEl.style.opacity = '1';
    }
    updateBodyVisuals();
  }, 240);
}

export function getBodySnapshot() {
  const snap = stateApi.get();
  return {
    sceneId: currentScene?.id || null,
    bloodshotOpacity: bloodshotCurrentOpacity,
    squintTopRatio,
    squintBottomRatio,
    fatigueSinkPx,
    stepAsidePx,
    afterimageActive: Date.now() < afterimageActiveUntil,
    tinnitusActive: Date.now() < startleTinnitusUntil || (snap?.load ?? 0) >= 6,
    somatic: { ...(snap?.somatic || {}) },
    activeCaptionKey,
  };
}

export function init({ bus, state, i18n } = {}) {
  if (bus) busApi = bus;
  if (state) stateApi = state;
  if (i18n) i18nApi = i18n;

  injectStyles();
  ensureDomMounts();

  if (initialized) {
    updateBodyVisuals();
    return getBodySnapshot();
  }
  initialized = true;

  unsubscribers.push(
    busApi.on('scene:enter', ({ scene, sceneId }) => {
      emergencyFadeActive = false;
      currentScene = scene || { id: sceneId, senses: { S: 1, L: 1, C: 1, O: 0, T: 0, U: 0 } };
      if (typeof stateApi.setSomatic === 'function') {
        stateApi.setSomatic({ emergencyFade: false });
      }
      updateBodyVisuals();

      // Trigger soft glare afterimage when entering bright glare scenes (L >= 2)
      const L = currentScene?.senses?.L ?? 1;
      const glareScenes = new Set([
        'station',
        '01a_station_rush',
        '01d_station_exit',
        'canal',
        'plaza',
        'atrium',
        'visit-3195',
        'visit-3196',
        'campus-entry',
      ]);
      if (L >= 2 && glareScenes.has(currentScene.id)) {
        triggerGlareAfterimage({ intensity: L >= 3 ? 0.14 : 0.11 });
      }
    })
  );

  unsubscribers.push(
    busApi.on('scene:exit', () => {
      currentScene = null;
      clearBodyCaption();
      updateBodyVisuals();
    })
  );

  unsubscribers.push(
    busApi.on('load:changed', () => {
      updateBodyVisuals();
    })
  );

  unsubscribers.push(
    busApi.on('overload:start', () => {
      updateBodyVisuals();
      showBodyCaption('headFog', { force: true });
    })
  );

  unsubscribers.push(
    busApi.on('overload:recover', () => {
      updateBodyVisuals({ recovering: true });
      showBodyCaption('recoverEars', { force: true });
    })
  );

  unsubscribers.push(
    busApi.on('fx:startle', (detail = {}) => {
      triggerStartle(detail);
    })
  );

  unsubscribers.push(
    busApi.on('fx:glare-flash', (detail = {}) => {
      triggerGlareAfterimage(detail);
    })
  );

  unsubscribers.push(
    busApi.on('fx:tactile-brush', ({ side = 'left' } = {}) => {
      triggerTactileBrush(side);
    })
  );

  unsubscribers.push(
    busApi.on('somatic:action', ({ action, active }) => {
      if (action === 'rubEyes' && active) {
        rubEyesActiveUntil = Date.now() + 1000;
        updateBodyVisuals();
      }
    })
  );

  unsubscribers.push(
    busApi.on('emergency:uncomfortable', () => {
      emergencyFadeOut();
    })
  );

  unsubscribers.push(
    busApi.on('settings:changed', () => {
      updateBodyVisuals();
    })
  );

  if (typeof stateApi.subscribe === 'function') {
    unsubscribers.push(
      stateApi.subscribe(() => {
        updateBodyVisuals();
      })
    );
  }

  // Global keyboard escape opens closed eyes immediately if curtain is active
  if (typeof window !== 'undefined') {
    const onKeyDown = (e) => {
      if (stateApi.get()?.somatic?.eyesClosed && (e.key === 'Escape' || e.key === ' ')) {
        setEyesClosed(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    unsubscribers.push(() => window.removeEventListener('keydown', onKeyDown));
  }

  scheduleNextBlink();
  clearInterval(somaticTickTimer);
  somaticTickTimer = setInterval(stepSomaticGradualRelief, 1000);

  updateBodyVisuals();
  return {
    init,
    destroy,
    triggerStartle,
    triggerGlareAfterimage,
    triggerTactileBrush,
    emergencyFadeOut,
    setEyesClosed,
    setCoveringEars,
    setSteppedAside,
    showBodyCaption,
    clearBodyCaption,
    getBodySnapshot,
  };
}

export function destroy() {
  clearTimeout(blinkTimer);
  clearTimeout(blinkResetTimer);
  clearTimeout(afterimageTimer);
  clearTimeout(tactileTimer);
  clearTimeout(captionTimer);
  clearTimeout(focusListenTimer);
  clearInterval(somaticTickTimer);
  while (unsubscribers.length) {
    const off = unsubscribers.pop();
    off?.();
  }
  initialized = false;
}

export default {
  BODY_REACTIONS_CONFIG,
  init,
  destroy,
  triggerStartle,
  triggerGlareAfterimage,
  triggerTactileBrush,
  emergencyFadeOut,
  setEyesClosed,
  setCoveringEars,
  setSteppedAside,
  showBodyCaption,
  clearBodyCaption,
  getBodySnapshot,
};
