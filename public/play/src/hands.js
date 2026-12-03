/**
 * First-person illustrated SVG hands & props (src/hands.js).
 * Visual style: thick dark purple-brown outlines (#2E2433), warm flat cel-shading,
 * orange-red hoodie sleeves matching Dani's bedroom storyboard (00a_home_tea.png).
 *
 * Renders inside #layer-hands:
 *  - Equipped headphones rim (left & right cushioned cups)
 *  - Equipped sunglasses frame + warm neutral glare-reducing tint
 *  - Cafeteria tray held by both hands (scenes 13 visit-3200 & 14 visit-3201)
 *  - Interactive smartphone (UCL Go Campus Map / Timetable / Loading Error in scene 18)
 *  - v2 (§4.9) First-person resting hands & somatic reactions:
 *      * Cover-ears pose (both hoodie-sleeved hands raised to left & right sides)
 *      * Auto eye-rub gesture (hand rises across lower-front when eye strain is high, >=15s cooldown)
 *      * Startle recoil (<=280ms inward pull on fx:startle / fx:tactile-brush)
 *      * Overload hand tremor (0-6px subtle tremor when load >= 7 / dramatic >= 6)
 *      * Breathing sway (gentle vertical rhythm synced to load; disabled in Calm / reduced-motion)
 *  - Automatically dims softly when panel or modal is open (panel:toggle)
 */

import { on, emit } from './core/bus.js';
import { get as getState, subscribe } from './core/state.js';
import { t, getLang } from './core/i18n.js';

export const SKIN_TONES = [
  { id: 0, name: 'Light warm', base: '#F7D5BA', shadow: '#E2B493' },
  { id: 1, name: 'Warm peach', base: '#E9B791', shadow: '#CF9770' },
  { id: 2, name: 'Golden tan', base: '#CE9266', shadow: '#AE7349' },
  { id: 3, name: 'Warm brown', base: '#9D623E', shadow: '#7D492A' },
  { id: 4, name: 'Deep brown', base: '#6D3F27', shadow: '#4F2B18' },
];

const HOODIE_BASE = '#E86643';
const HOODIE_CUFF = '#D55331';
const HOODIE_HI = '#F48766';
const INK = '#2E2433';

let layerEl = null;
let currentSceneId = null;
let currentSceneSenses = { S: 1, L: 1, C: 1, O: 0, T: 0, U: 0 };
let phoneView = null; // null | 'map' | 'timetable' | 'error'
let isDimmed = false;

// v2 §4.9 reaction states
let isCoveringEars = false;
let isRecoiling = false;
let isRubbingEyes = false;
let recoilTimer = null;
let rubEyesTimer = null;
let autoRubCheckTimer = null;
let lastEyeRubAt = 0;
let lastRenderedHtml = '';
let initialized = false;
const unsubscribers = [];

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isMotionDisabled(s = getState()) {
  return s?.settings?.preset === 'calm' || prefersReducedMotion() || Boolean(s?.somatic?.emergencyFade);
}

function isDramaticPreset(s = getState()) {
  const p = s?.settings?.preset;
  return p === 'dramatic' || p === 'strong';
}

function getSkin() {
  const idx = getState().settings?.skinTone ?? 1;
  return SKIN_TONES[idx] || SKIN_TONES[1];
}

function injectHandsReactionStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp9-hands-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp9-hands-styles';
  style.textContent = `
    #layer-hands {
      z-index: 52;
    }
    .hands-motion-group {
      transform-origin: 50% 100%;
      transition: transform 220ms cubic-bezier(0.22, 0.61, 0.36, 1), opacity 200ms ease-out;
      will-change: transform;
    }

    /* Gentle breathing sway: strictly >= 1800ms period (<= 0.55 Hz) */
    .hands-motion-group.is-breathing-calm {
      animation: wp9HandBreathCalm 3.4s ease-in-out infinite;
    }
    .hands-motion-group.is-breathing-busy {
      animation: wp9HandBreathBusy 2.4s ease-in-out infinite;
    }
    .hands-motion-group.is-breathing-fast {
      animation: wp9HandBreathFast 1.8s ease-in-out infinite;
    }

    /* Overload hand tremor: multi-point keyframe over 1.2s (>= 1000ms safety rule), 0-6px amplitude */
    .hands-tremor-group.is-trembling-std {
      animation: wp9HandTremorStd 1.2s ease-in-out infinite;
    }
    .hands-tremor-group.is-trembling-dramatic {
      animation: wp9HandTremorDramatic 1.1s ease-in-out infinite;
    }

    /* Startle recoil: one-shot <= 260ms inward pull */
    .hands-motion-group.is-recoiling {
      transform: translate(0px, 18px) scale(0.965) !important;
      transition: transform 110ms cubic-bezier(0.18, 0.88, 0.32, 1.15) !important;
    }

    /* Cover ears pose smooth entry */
    .hand-cover-ears {
      animation: wp9CoverEarsRise 260ms cubic-bezier(0.22, 0.61, 0.36, 1) both;
    }

    /* Auto eye-rub one-shot gesture (~950ms) */
    .hand-eye-rub {
      animation: wp9EyeRubSwipe 950ms cubic-bezier(0.25, 0.7, 0.35, 1) both;
    }

    @keyframes wp9HandBreathCalm {
      0%, 100% { transform: translateY(0px); }
      50%      { transform: translateY(-2.2px); }
    }

    @keyframes wp9HandBreathBusy {
      0%, 100% { transform: translateY(0px); }
      50%      { transform: translateY(-3.5px); }
    }

    @keyframes wp9HandBreathFast {
      0%, 100% { transform: translateY(0px); }
      50%      { transform: translateY(-4.8px); }
    }

    @keyframes wp9HandTremorStd {
      0%, 100% { transform: translate(0px, 0px) rotate(0deg); }
      20%      { transform: translate(-2.5px, 1.5px) rotate(-0.4deg); }
      40%      { transform: translate(2.2px, -1.2px) rotate(0.35deg); }
      60%      { transform: translate(-3.0px, -0.8px) rotate(-0.45deg); }
      80%      { transform: translate(2.6px, 1.4px) rotate(0.4deg); }
    }

    @keyframes wp9HandTremorDramatic {
      0%, 100% { transform: translate(0px, 0px) rotate(0deg); }
      16%      { transform: translate(-4.8px, 2.5px) rotate(-0.8deg); }
      33%      { transform: translate(4.5px, -2.2px) rotate(0.75deg); }
      50%      { transform: translate(-5.5px, -1.5px) rotate(-0.9deg); }
      66%      { transform: translate(5.2px, 2.4px) rotate(0.85deg); }
      83%      { transform: translate(-4.2px, 1.8px) rotate(-0.7deg); }
    }

    @keyframes wp9CoverEarsRise {
      0%   { transform: translateY(70px); opacity: 0.92; }
      100% { transform: translateY(0px); opacity: 1; }
    }

    @keyframes wp9EyeRubSwipe {
      0%   { transform: translate(40px, 220px) rotate(8deg); opacity: 0; }
      28%  { transform: translate(-8px, 0px) rotate(-3deg); opacity: 1; }
      55%  { transform: translate(14px, -6px) rotate(2deg); opacity: 1; }
      80%  { transform: translate(-4px, 4px) rotate(-1deg); opacity: 0.95; }
      100% { transform: translate(35px, 210px) rotate(6deg); opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
      .hands-motion-group,
      .hands-tremor-group,
      .hand-cover-ears,
      .hand-eye-rub {
        animation: none !important;
        transition: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

function renderHeadphonesSvg() {
  return `
    <g class="hand-headphones" opacity="0.55" aria-hidden="true">
      <!-- Slim, edge-hugging left cushioned earcup -->
      <path d="M-4 240 C12 244, 18 286, 18 352 C18 418, 12 460, -4 464 Z"
            fill="#3B4F5A" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round" />
      <path d="M-4 260 C7 264, 10 296, 10 352 C10 408, 7 440, -4 444 Z"
            fill="#567280" stroke="${INK}" stroke-width="2" />
      <rect x="-4" y="206" width="11" height="40" rx="5" fill="#2F8F8A" stroke="${INK}" stroke-width="2.5" />

      <!-- Slim, edge-hugging right cushioned earcup -->
      <path d="M404 240 C388 244, 382 286, 382 352 C382 418, 388 460, 404 464 Z"
            fill="#3B4F5A" stroke="${INK}" stroke-width="3.2" stroke-linejoin="round" />
      <path d="M404 260 C393 264, 390 296, 390 352 C390 408, 393 440, 404 444 Z"
            fill="#567280" stroke="${INK}" stroke-width="2" />
      <rect x="393" y="206" width="11" height="40" rx="5" fill="#2F8F8A" stroke="${INK}" stroke-width="2.5" />
    </g>
  `;
}

function renderSunglassesSvg() {
  return `
    <g class="hand-sunglasses" aria-hidden="true">
      <!-- Upper frame brow bar -->
      <path d="M-6 28 Q98 16, 182 32 Q200 36, 218 32 Q302 16, 406 28 L406 54 Q312 48, 224 62 Q200 46, 176 62 Q88 48, -6 54 Z"
            fill="#332838" stroke="${INK}" stroke-width="4" stroke-linejoin="round" />
      <!-- Subtle illustrated lens highlight rim -->
      <path d="M18 52 Q95 45, 166 58" stroke="#FFF8EC" stroke-width="3" stroke-linecap="round" opacity="0.45" fill="none" />
      <path d="M234 58 Q305 45, 382 52" stroke="#FFF8EC" stroke-width="3" stroke-linecap="round" opacity="0.45" fill="none" />
    </g>
  `;
}

const HAND_ASSETS = {
  coverEars: './assets/hands/cover-ears.webp',
  tense: './assets/hands/tense-hands.webp',
  eyeRub: './assets/hands/eye-rub.webp',
};

function preloadHandAssets() {
  if (typeof Image === 'undefined') return;
  for (const src of Object.values(HAND_ASSETS)) {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
  }
}

function renderRestingHandsSvg(_skin, { elevated = false, load = 1 } = {}) {
  // Illustrated 5-finger tense POV hands rise visibly above the bottom UI during busy/overload tremor & startle recoil
  if (!elevated && load < 5) return '';
  const y = elevated ? 152 : 210;
  return `
    <g class="hand-resting" aria-hidden="true">
      <image href="${HAND_ASSETS.tense}" x="-12" y="${y}" width="424" height="632" preserveAspectRatio="xMidYMax meet" />
    </g>
  `;
}

function renderCoverEarsSvg() {
  // Illustrated 5-finger POV raised hands reaching symmetrically to cover both ears
  return `
    <g class="hand-cover-ears" aria-hidden="true">
      <image href="${HAND_ASSETS.coverEars}" x="-16" y="218" width="432" height="644" preserveAspectRatio="xMidYMax meet" />
    </g>
  `;
}

function renderRubEyesSvg() {
  // Illustrated 5-finger POV right hand raised to shield / gently rub tired eyes
  return `
    <g class="hand-eye-rub" aria-hidden="true">
      <image href="${HAND_ASSETS.eyeRub}" x="-10" y="196" width="424" height="632" preserveAspectRatio="xMidYMax meet" />
    </g>
  `;
}

function renderTraySvg(skin) {
  return `
    <g class="hand-tray" aria-hidden="true">
      <!-- Illustrated warm cream cafeteria tray -->
      <path d="M36 668 L364 668 Q384 668, 388 688 L402 820 Q404 838, 384 842 L16 842 Q-4 838, -2 820 L12 688 Q16 668, 36 668 Z"
            fill="#EFE3CE" stroke="${INK}" stroke-width="5" stroke-linejoin="round" />
      <path d="M46 684 L354 684 Q368 684, 370 698 L382 812 Q382 824, 368 826 L32 826 Q18 824, 18 812 L30 698 Q32 684, 46 684 Z"
            fill="#FFF8EC" stroke="${INK}" stroke-width="3.5" />

      <!-- Bowl of pasta -->
      <ellipse cx="170" cy="754" rx="76" ry="44" fill="#E6D9C3" stroke="${INK}" stroke-width="4" />
      <ellipse cx="170" cy="746" rx="64" ry="34" fill="#F7CE68" stroke="${INK}" stroke-width="3.5" />
      <!-- Tomato sauce & basil accent -->
      <path d="M138 742 Q156 728, 178 738 Q196 730, 206 746 Q192 762, 166 758 Q144 762, 138 742 Z"
            fill="#E36544" stroke="${INK}" stroke-width="2.5" />
      <ellipse cx="164" cy="744" rx="10" ry="5" transform="rotate(-18 164 744)" fill="#6FA97B" stroke="${INK}" stroke-width="2" />
      <ellipse cx="182" cy="748" rx="9" ry="4.5" transform="rotate(20 182 748)" fill="#6FA97B" stroke="${INK}" stroke-width="2" />

      <!-- Water cup -->
      <path d="M276 694 L322 694 L315 768 Q299 774, 283 768 Z" fill="#BCE3EA" stroke="${INK}" stroke-width="3.8" stroke-linejoin="round" />
      <ellipse cx="299" cy="694" rx="23" ry="8" fill="#E4F6FA" stroke="${INK}" stroke-width="3.5" />

      <!-- Folded napkin & fork -->
      <path d="M250 784 L334 784 L340 816 L246 816 Z" fill="#D9D0F0" stroke="${INK}" stroke-width="3" stroke-linejoin="round" />
      <line x1="264" y1="798" x2="320" y2="798" stroke="${INK}" stroke-width="3.5" stroke-linecap="round" />

      <!-- Left hoodie sleeve & hand gripping tray edge -->
      <path d="M-24 880 L-8 776 Q8 764, 42 778 L34 880 Z" fill="${HOODIE_BASE}" stroke="${INK}" stroke-width="5" stroke-linejoin="round" />
      <path d="M-8 784 Q12 772, 40 784 L36 806 Q10 796, -10 806 Z" fill="${HOODIE_CUFF}" stroke="${INK}" stroke-width="3.5" />
      <path d="M6 772 C-4 736, 18 712, 42 720 C56 724, 62 742, 54 764 C48 780, 22 786, 6 772 Z"
            fill="${skin.base}" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" />
      <path d="M22 738 C32 734, 42 742, 40 756" fill="none" stroke="${skin.shadow}" stroke-width="3" stroke-linecap="round" />

      <!-- Right hoodie sleeve & hand gripping tray edge -->
      <path d="M424 880 L408 776 Q392 764, 358 778 L366 880 Z" fill="${HOODIE_BASE}" stroke="${INK}" stroke-width="5" stroke-linejoin="round" />
      <path d="M408 784 Q388 772, 360 784 L364 806 Q390 796, 410 806 Z" fill="${HOODIE_CUFF}" stroke="${INK}" stroke-width="3.5" />
      <path d="M394 772 C404 736, 382 712, 358 720 C344 724, 338 742, 346 764 C352 780, 378 786, 394 772 Z"
            fill="${skin.base}" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" />
      <path d="M378 738 C368 734, 358 742, 360 756" fill="none" stroke="${skin.shadow}" stroke-width="3" stroke-linecap="round" />
    </g>
  `;
}

function renderPhoneSvg(skin, mode) {
  const isZh = getLang() === 'zh-CN';
  const titleText =
    mode === 'timetable'
      ? isZh ? 'UCL Go · 课表' : 'UCL Go · Timetable'
      : mode === 'error'
      ? isZh ? 'UCL Go · 无法加载' : 'UCL Go · Loading…'
      : isZh ? 'UCL Go · 校园地图' : 'UCL Go · Map';

  let screenInner = '';
  if (mode === 'timetable') {
    screenInner = `
      <rect x="206" y="476" width="150" height="58" rx="10" fill="#DDF2E7" stroke="${INK}" stroke-width="2.5" />
      <text x="216" y="497" font-size="11.5" font-weight="800" fill="${INK}">14:00 ${isZh ? '讲座' : 'Lecture'}</text>
      <text x="216" y="514" font-size="10" font-weight="700" fill="#3B4F5A">Marshgate · [${isZh ? '教室' : 'Room'}]</text>
      <text x="216" y="527" font-size="9.5" font-weight="600" fill="#594B63">[${isZh ? '楼层' : 'Floor'}] · ${isZh ? '示例占位' : 'Example'}</text>

      <rect x="206" y="544" width="150" height="52" rx="10" fill="#EDE8FA" stroke="${INK}" stroke-width="2.5" />
      <text x="216" y="565" font-size="11.5" font-weight="800" fill="${INK}">15:30 ${isZh ? '研讨课' : 'Seminar'}</text>
      <text x="216" y="582" font-size="10" font-weight="700" fill="#3B4F5A">Marshgate · [${isZh ? '教室' : 'Room'}]</text>

      <rect x="206" y="606" width="150" height="36" rx="10" fill="#FFF4DC" stroke="${INK}" stroke-width="2" />
      <text x="216" y="628" font-size="9.5" font-weight="700" fill="${INK}">${isZh ? '前台 24h: 020 8016 7900' : 'Reception: 020 8016 7900'}</text>
    `;
  } else if (mode === 'error') {
    screenInner = `
      <circle cx="281" cy="534" r="24" fill="none" stroke="#D9D0F0" stroke-width="6" />
      <path d="M281 510 A24 24 0 0 1 305 534" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round" />
      <text x="281" y="580" text-anchor="middle" font-size="12" font-weight="800" fill="${INK}">${isZh ? '页面加载失败' : 'Cannot load page'}</text>
      <text x="281" y="598" text-anchor="middle" font-size="10" font-weight="600" fill="#594B63">${isZh ? '请检查 Wi-Fi / eduroam' : 'Check Wi-Fi / eduroam'}</text>
      <rect x="216" y="612" width="130" height="28" rx="9" fill="#F6CE2E" stroke="${INK}" stroke-width="2" />
      <text x="281" y="630" text-anchor="middle" font-size="10.5" font-weight="800" fill="${INK}">One Desk IT · F2</text>
    `;
  } else {
    // Illustrated vector mini campus map
    screenInner = `
      <rect x="206" y="474" width="150" height="168" rx="10" fill="#E3F2E8" stroke="${INK}" stroke-width="2.2" />
      <!-- Canal strip -->
      <path d="M206 555 Q275 545, 356 575 L356 593 Q275 563, 206 573 Z" fill="#9ED4E3" stroke="${INK}" stroke-width="2" />
      <!-- Walking path -->
      <path d="M224 624 Q246 588, 274 562 T326 498" fill="none" stroke="#E9773A" stroke-width="4.5" stroke-dasharray="6 5" stroke-linecap="round" />
      <!-- Landmarks -->
      <circle cx="224" cy="624" r="6" fill="#F6CE2E" stroke="${INK}" stroke-width="2" />
      <text x="234" y="628" font-size="9.5" font-weight="800" fill="${INK}">Stratford</text>
      <circle cx="268" cy="542" r="5" fill="#D9D0F0" stroke="${INK}" stroke-width="2" />
      <text x="214" y="538" font-size="9" font-weight="700" fill="${INK}">Aquatics</text>
      <rect x="308" y="486" width="38" height="22" rx="5" fill="#2F8F8A" stroke="${INK}" stroke-width="2" />
      <text x="327" y="500" text-anchor="middle" font-size="8.5" font-weight="800" fill="#FFFDF8">UCL</text>
    `;
  }

  return `
    <g class="hand-phone" aria-hidden="true">
      <!-- Phone outer body -->
      <rect x="190" y="424" width="182" height="252" rx="24" fill="#3B3142" stroke="${INK}" stroke-width="5" />
      <!-- Phone screen -->
      <rect x="200" y="440" width="162" height="214" rx="15" fill="#FFF8EC" stroke="${INK}" stroke-width="3" />
      <!-- Screen top bar -->
      <path d="M200 455 Q200 440, 215 440 L347 440 Q362 440, 362 455 L362 468 L200 468 Z" fill="#D9D0F0" stroke="${INK}" stroke-width="2.5" />
      <text x="281" y="458" text-anchor="middle" font-size="10.5" font-weight="800" fill="${INK}">${titleText}</text>
      ${screenInner}

      <!-- Right hoodie sleeve & hand holding phone -->
      <path d="M322 860 L338 712 Q376 700, 414 720 L424 860 Z" fill="${HOODIE_BASE}" stroke="${INK}" stroke-width="5" stroke-linejoin="round" />
      <path d="M336 720 Q374 708, 412 726 L410 748 Q372 732, 334 742 Z" fill="${HOODIE_CUFF}" stroke="${INK}" stroke-width="3.5" />
      <path d="M334 714 C312 696, 306 672, 324 656 C338 644, 366 646, 378 666 C394 650, 404 670, 396 704 C390 726, 356 730, 334 714 Z"
            fill="${skin.base}" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round" />
      <!-- Thumb gripping right side of phone -->
      <path d="M358 584 C378 576, 394 592, 386 616 C380 632, 360 632, 352 618 C346 606, 348 590, 358 584 Z"
            fill="${skin.base}" stroke="${INK}" stroke-width="4.2" stroke-linejoin="round" />
      <!-- Fingers peeking left side -->
      <ellipse cx="188" cy="542" rx="13" ry="9" fill="${skin.base}" stroke="${INK}" stroke-width="3.8" />
      <ellipse cx="187" cy="566" rx="13" ry="9" fill="${skin.base}" stroke="${INK}" stroke-width="3.8" />
      <ellipse cx="189" cy="590" rx="12" ry="8.5" fill="${skin.base}" stroke="${INK}" stroke-width="3.8" />
    </g>
  `;
}

export function setPhoneOverlay(mode) {
  phoneView = mode || null;
  renderHands();
}

export function getPhoneOverlay() {
  return phoneView;
}

export function triggerHandRecoil() {
  const s = getState();
  if (isMotionDisabled(s) || s.settings?.bodyReactions?.body === false) return;
  isRecoiling = true;
  renderHands();
  clearTimeout(recoilTimer);
  recoilTimer = setTimeout(() => {
    isRecoiling = false;
    renderHands();
  }, 240);
}

export function triggerEyeRub({ fromAuto = false } = {}) {
  const s = getState();
  if (isMotionDisabled(s)) return false;
  if (s.settings?.bodyReactions?.eyes === false) return false;
  if (isCoveringEars || s.somatic?.eyesClosed) return false;

  const now = Date.now();
  if (fromAuto && now - lastEyeRubAt < 16000) return false;

  lastEyeRubAt = now;
  isRubbingEyes = true;
  renderHands();

  emit('somatic:action', { action: 'rubEyes', active: true, source: 'hands' });

  clearTimeout(rubEyesTimer);
  rubEyesTimer = setTimeout(() => {
    isRubbingEyes = false;
    renderHands();
    emit('somatic:action', { action: 'rubEyes', active: false, source: 'hands' });
  }, 960);

  return true;
}

function checkAutoEyeRub() {
  const s = getState();
  if (!currentSceneId || currentSceneId === 'home' || s.paused) return;
  if (isMotionDisabled(s) || isCoveringEars || isRubbingEyes || phoneView) return;
  if (s.settings?.bodyReactions?.eyes === false) return;

  const load = s.load ?? 1;
  const energy = s.energy ?? 0;
  const L = currentSceneSenses?.L ?? 1;
  const highEyeStrain = (load >= 6 && L >= 2) || (load >= 5 && energy >= 2.2) || (load >= 7.5);
  if (highEyeStrain && Date.now() - lastEyeRubAt >= 18000) {
    triggerEyeRub({ fromAuto: true });
  }
}

export function renderHands() {
  if (!layerEl) return;
  const s = getState();
  const skin = getSkin();
  const inPlayableScene = Boolean(currentSceneId) && currentSceneId !== 'home';
  const showTray = inPlayableScene && (currentSceneId === 'visit-3200' || currentSceneId === 'visit-3201');
  const showHeadphones = inPlayableScene && Boolean(s.equipped?.headphones);
  const showSunglasses = inPlayableScene && Boolean(s.equipped?.sunglasses);
  const showPhone = inPlayableScene && Boolean(phoneView);
  const coveringEars = inPlayableScene && (isCoveringEars || Boolean(s.somatic?.coveringEars));
  const rubbingEyes = inPlayableScene && isRubbingEyes && !coveringEars;

  const motionOff = isMotionDisabled(s);
  const bodyEnabled = s.settings?.bodyReactions?.body !== false;
  const dramatic = isDramaticPreset(s);
  const load = s.load ?? 1;
  const tremorThreshold = dramatic ? 6 : 7;
  const isTrembling = inPlayableScene && !motionOff && bodyEnabled && load >= tremorThreshold;

  let breathClass = '';
  if (inPlayableScene && !motionOff && bodyEnabled) {
    const smellPause = (currentSceneSenses?.O ?? 0) >= 2 && load >= 5;
    if (!smellPause) {
      breathClass =
        load >= 7 ? 'is-breathing-fast' : load >= 4 ? 'is-breathing-busy' : 'is-breathing-calm';
    }
  }

  const tremorClass = isTrembling
    ? dramatic
      ? 'is-trembling-dramatic'
      : 'is-trembling-std'
    : '';
  const recoilClass = isRecoiling && !motionOff ? 'is-recoiling' : '';

  layerEl.classList.toggle('is-dimmed', isDimmed && !showPhone && !coveringEars);

  let html = '';
  if (showSunglasses) {
    html += `<div class="hands-sunglasses-tint" aria-hidden="true"></div>`;
  }

  if (showSunglasses) {
    html += `
      <svg class="hands-svg" viewBox="0 0 400 120" preserveAspectRatio="none" style="height:120px; bottom:auto;" aria-hidden="true">
        ${renderSunglassesSvg()}
      </svg>
    `;
  }

  if (showHeadphones) {
    html += `
      <svg class="hands-svg" viewBox="0 0 400 844" preserveAspectRatio="none" aria-hidden="true">
        ${renderHeadphonesSvg()}
      </svg>
    `;
  }

  if (inPlayableScene) {
    const showResting = !showTray && !showPhone && !coveringEars;
    html += `
      <svg class="hands-svg" viewBox="0 0 400 844" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
        <g class="hands-motion-group ${breathClass} ${recoilClass}">
          <g class="hands-tremor-group ${tremorClass}">
            ${ coveringEars ? renderCoverEarsSvg() : '' }
            ${ !coveringEars && showTray && !showPhone ? renderTraySvg(skin) : '' }
            ${ !coveringEars && showPhone ? renderPhoneSvg(skin, phoneView) : '' }
            ${ showResting ? renderRestingHandsSvg(skin, { elevated: isTrembling || isRecoiling, load }) : '' }
            ${ rubbingEyes ? renderRubEyesSvg() : '' }
          </g>
        </g>
      </svg>
    `;
  }

  if (showPhone && !coveringEars) {
    html += `
      <div class="hand-interactive" style="position:absolute; right:16px; top:112px; display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end;">
        <button type="button" class="btn btn-sm ${phoneView === 'map' ? 'btn-warm' : ''}" data-phone-tab="map">${t('panel.phoneMap')}</button>
        <button type="button" class="btn btn-sm ${phoneView === 'timetable' ? 'btn-warm' : ''}" data-phone-tab="timetable">${t('panel.phoneTimetable')}</button>
        <button type="button" class="btn btn-sm btn-lilac" data-phone-close="1">${t('panel.closePhone')}</button>
      </div>
    `;
  }

  if (layerEl.innerHTML && html === lastRenderedHtml) return;
  lastRenderedHtml = html;
  layerEl.innerHTML = html;

  if (showPhone && !coveringEars) {
    layerEl.querySelectorAll('[data-phone-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setPhoneOverlay(btn.dataset.phoneTab);
      });
    });
    const closeBtn = layerEl.querySelector('[data-phone-close]');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => setPhoneOverlay(null));
    }
  }
}

export function initHands() {
  layerEl = document.getElementById('layer-hands');
  injectHandsReactionStyles();
  preloadHandAssets();

  if (initialized) {
    renderHands();
    return { renderHands, setPhoneOverlay, getPhoneOverlay, triggerHandRecoil, triggerEyeRub };
  }
  initialized = true;

  unsubscribers.push(
    on('scene:enter', ({ sceneId, scene }) => {
      currentSceneId = sceneId || null;
      currentSceneSenses = scene?.senses || { S: 1, L: 1, C: 1, O: 0, T: 0, U: 0 };
      phoneView = null;
      isRecoiling = false;
      isRubbingEyes = false;
      renderHands();
    })
  );

  unsubscribers.push(
    on('scene:exit', () => {
      currentSceneId = null;
      phoneView = null;
      isRecoiling = false;
      isRubbingEyes = false;
      renderHands();
    })
  );

  unsubscribers.push(
    on('panel:toggle', ({ open }) => {
      isDimmed = Boolean(open);
      if (layerEl) {
        layerEl.classList.toggle('is-dimmed', isDimmed && !phoneView && !isCoveringEars);
      }
    })
  );

  unsubscribers.push(
    on('fx:startle', () => {
      triggerHandRecoil();
    })
  );

  unsubscribers.push(
    on('fx:tactile-brush', () => {
      triggerHandRecoil();
    })
  );

  unsubscribers.push(
    on('somatic:action', ({ action, active, source }) => {
      if (action === 'coverEars') {
        isCoveringEars = Boolean(active);
        renderHands();
      } else if (action === 'rubEyes' && source !== 'hands' && active) {
        triggerEyeRub({ fromAuto: false });
      }
    })
  );

  unsubscribers.push(
    on('emergency:uncomfortable', () => {
      isCoveringEars = false;
      isRecoiling = false;
      isRubbingEyes = false;
      clearTimeout(recoilTimer);
      clearTimeout(rubEyesTimer);
      renderHands();
    })
  );

  unsubscribers.push(
    subscribe(() => {
      isCoveringEars = Boolean(getState().somatic?.coveringEars);
      renderHands();
    })
  );

  clearInterval(autoRubCheckTimer);
  autoRubCheckTimer = setInterval(checkAutoEyeRub, 4500);

  renderHands();
  return { renderHands, setPhoneOverlay, getPhoneOverlay, triggerHandRecoil, triggerEyeRub };
}

export const init = initHands;

export default {
  init,
  initHands,
  renderHands,
  setPhoneOverlay,
  getPhoneOverlay,
  triggerHandRecoil,
  triggerEyeRub,
  SKIN_TONES,
};
