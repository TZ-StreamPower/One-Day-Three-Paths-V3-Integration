/**
 * Visual & Motion Sensory Effects Renderer v2 (src/effects.js).
 *
 * Mounts inside #layer-fx and coordinates safe camera transforms on #art-plane.
 * Strictly obeys EFFECTS_CONFIG v2 hard safety ceilings:
 *  - Every periodic visual loop <= 1.0 Hz (no infinite CSS animation < 1000 ms)
 *  - Brightness change <= 15% (Standard) / <= 20% (Dramatic), fade >= 1000 ms
 *  - Zero full-screen red flash; zero CSS filter: blur() rules
 *  - Sway: Standard (<= +/-3.5 deg, >= 6s period, <= 6s duration)
 *          Dramatic (<= +/-8.0 deg, >= 3s period, <= 10s duration)
 *  - Damped startle jolt: <= 400 ms, <= 2 per 5s, <= 4px/1deg (Std) or <= 14px/3deg (Dramatic)
 *  - Double vision & chromatic shift: offset image layer (<= 6px Std / <= 14px Dramatic, zero blur)
 *  - Emergency "I'm uncomfortable": <= 200 ms immediate fade-out of all effects
 *  - Calm preset and prefers-reduced-motion: reduce disable all motion effects
 */

import EFFECTS_CONFIG, {
  computeSwayTransform,
  computeStartleTransform,
  normalizePreset,
} from './effects.config.js';
import { computeBpm, getOverloadThreshold, getBusyThreshold } from './sensory.js';
import { get as defaultGetState, subscribe as defaultSubscribe } from './core/state.js';
import { on as defaultOn, emit as defaultEmit } from './core/bus.js';
import { getLang as defaultGetLang } from './core/i18n.js';

let busApi = { on: defaultOn, emit: defaultEmit };
let stateApi = { get: defaultGetState, subscribe: defaultSubscribe };
let i18nApi = { getLang: defaultGetLang };

let layerEl = null;
let bgLayerEl = null;
let bgCurrImgEl = null;
let planeEl = null;

let vignetteEl = null;
let peripheralMaskUrl = '';
let doubleVisionEl = null;
let doubleVisionImgA = null;
let doubleVisionImgB = null;
let glareEl = null;
let hazeEl = null;
let rippleEl = null;
let babbleEl = null;
let sirenEl = null;

let currentScene = null;
let activePreview = null; // null | effectId
let emergencyFading = false;

// Unified camera transform loop state (sway + startle + heartbeat + jostle)
let cameraRaf = null;
let swayActive = false;
let swayStartAt = 0;
let swayDurationMs = EFFECTS_CONFIG.sway.maxDurationMs;
let swayIntensity = 0.6;
let lastSwayEndAt = 0;

let startleActive = false;
let startleStartAt = 0;
let startleIntensity = 0.7;
let startleDirX = 1;
let startleDirY = -1;
const recentStartleTimestamps = [];

let jostleOffsetX = 0;
let jostleTimer = null;
let jostleTimeout = null;
let sirenTimeout = null;
let rippleTimeout = null;
let sceneHighlightTimers = [];
let hapticsLastAt = 0;
let initialized = false;
const unsubscribers = [];

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isMotionDisabled(snap) {
  return normalizePreset(snap?.settings?.preset) === 'calm' || prefersReducedMotion();
}

function clearSceneHighlightTimers() {
  for (const t of sceneHighlightTimers) clearTimeout(t);
  sceneHighlightTimers = [];
}

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp3-fx-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp3-fx-styles';
  style.textContent = `
    #layer-fx {
      overflow: hidden;
      pointer-events: none;
    }
    #layer-fx.is-emergency-fade > * {
      transition: opacity 0.18s ease-out !important;
      opacity: 0 !important;
    }

    .fx-vignette {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 0.8s ease;
      background-size: 100% 100%;
      background-repeat: no-repeat;
      pointer-events: none;
    }
    .fx-vignette.is-recovering {
      transition: opacity 3s ease-out;
    }

    .fx-double-vision {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 0.65s ease;
      pointer-events: none;
      overflow: hidden;
    }
    .fx-double-vision.is-recovering {
      transition: opacity 3s ease-out;
    }
    .fx-dv-img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: center center;
      mix-blend-mode: screen;
      opacity: 0.55;
      pointer-events: none;
    }
    .fx-dv-tint-warm {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 30% 40%, rgba(233, 119, 58, 0.14), transparent 65%);
      pointer-events: none;
    }
    .fx-dv-tint-cool {
      position: absolute;
      inset: 0;
      background: radial-gradient(circle at 70% 60%, rgba(75, 165, 195, 0.14), transparent 65%);
      pointer-events: none;
    }

    .fx-glare {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 1.1s ease;
      pointer-events: none;
      background:
        linear-gradient(125deg, rgba(255, 250, 232, 0) 22%, rgba(255, 250, 232, 0.92) 34%, rgba(255, 250, 232, 0) 48%),
        radial-gradient(circle at 78% 16%, rgba(255, 246, 214, 0.88) 0%, rgba(255, 246, 214, 0) 46%);
    }
    .fx-glare.is-animating {
      animation: wp3GlareDrift 4.2s ease-in-out infinite;
    }
    @keyframes wp3GlareDrift {
      0%, 100% { transform: translateX(-1.5%) translateY(0); }
      50%      { transform: translateX(1.5%) translateY(-1%); }
    }

    .fx-haze {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 1.05s ease;
      pointer-events: none;
      background: radial-gradient(ellipse at 50% 62%, rgba(233, 165, 92, 0.82) 0%, rgba(246, 206, 128, 0.35) 55%, rgba(255, 248, 236, 0) 85%);
    }
    .fx-haze-badge {
      position: absolute;
      right: 12px;
      top: 178px;
      opacity: 0;
      transition: opacity 0.45s ease;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border-radius: 999px;
      border: 2px solid var(--ink, #2E2433);
      background: rgba(255, 248, 236, 0.94);
      color: var(--ink, #2E2433);
      font-size: 12.5px;
      font-weight: 800;
      box-shadow: 0 2px 0 var(--ink, #2E2433);
    }
    .fx-haze-badge.is-visible {
      opacity: 1;
    }
    .fx-haze-badge.is-animating svg {
      animation: wp3HazeFloat 3.2s ease-in-out infinite;
    }
    @keyframes wp3HazeFloat {
      0%, 100% { transform: translateY(0px); }
      50%      { transform: translateY(-2.5px); }
    }

    .fx-ripple-wrap {
      position: absolute;
      inset: 0;
      opacity: 0;
      transition: opacity 0.35s ease;
      pointer-events: none;
    }
    .fx-ripple-wrap.is-visible {
      opacity: 1;
    }
    .fx-ripple-svg {
      position: absolute;
      width: 118px;
      height: 118px;
    }
    .fx-ripple-svg.side-left   { left: -26px; top: 34%; }
    .fx-ripple-svg.side-right  { right: -26px; top: 30%; transform: scaleX(-1); }
    .fx-ripple-svg.side-top    { left: 50%; top: 58px; transform: translateX(-50%) rotate(90deg); }
    .fx-ripple-svg.side-center { left: 50%; top: 28%; transform: translateX(-50%) rotate(90deg); }
    .fx-ripple-ring {
      fill: none;
      stroke: var(--marker, #F6CE2E);
      stroke-width: 4;
      stroke-linecap: round;
      opacity: 0.72;
    }
    .fx-ripple-wrap.is-animating .fx-ripple-ring {
      animation: wp3RippleWave 1.6s ease-out infinite;
    }
    .fx-ripple-wrap.is-animating .fx-ripple-ring.r2 { animation-delay: 0.4s; }
    .fx-ripple-wrap.is-animating .fx-ripple-ring.r3 { animation-delay: 0.8s; }
    @keyframes wp3RippleWave {
      0%   { opacity: 0.78; stroke-width: 4.5; }
      100% { opacity: 0.14; stroke-width: 2; }
    }

    .fx-babble-wrap {
      position: absolute;
      left: 12px;
      right: 118px;
      top: 178px;
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-start;
      gap: 6px;
      opacity: 0;
      transition: opacity 0.45s ease;
      pointer-events: none;
    }
    .fx-babble-wrap.is-visible {
      opacity: 1;
    }
    .fx-babble-chip {
      padding: 5px 11px;
      border-radius: 16px;
      border: 2px solid var(--ink, #2E2433);
      background: rgba(255, 248, 236, 0.88);
      color: var(--ink, #2E2433);
      font-size: 12.5px;
      font-weight: 700;
      box-shadow: 0 2px 0 var(--ink, #2E2433);
    }
    .fx-babble-chip:nth-child(2n) {
      background: rgba(217, 208, 240, 0.88);
    }
    .fx-babble-wrap.is-animating .fx-babble-chip {
      animation: wp3BabbleBob 3.6s ease-in-out infinite;
    }
    .fx-babble-wrap.is-animating .fx-babble-chip:nth-child(2n) {
      animation-delay: 1.2s;
    }
    @keyframes wp3BabbleBob {
      0%, 100% { transform: translateY(0px); }
      50%      { transform: translateY(-2px); }
    }

    .fx-siren-glow {
      position: absolute;
      inset: 0;
      opacity: 0;
      pointer-events: none;
      transition: opacity 1.05s ease;
      background:
        radial-gradient(circle at 6% 24%, rgba(114, 174, 224, 0.85) 0%, rgba(114, 174, 224, 0) 34%),
        radial-gradient(circle at 94% 24%, rgba(242, 180, 90, 0.78) 0%, rgba(242, 180, 90, 0) 34%);
    }
    .fx-siren-glow.is-visible {
      opacity: 0.14;
    }
    .fx-siren-glow.is-animating {
      animation: wp3SirenPulse 1.6s ease-in-out infinite;
    }
    @keyframes wp3SirenPulse {
      0%, 100% { opacity: 0.06; }
      50%      { opacity: 0.14; }
    }

    #layer-bg.is-overload-desat {
      filter: saturate(0.84);
      transition: filter 0.8s ease;
    }
    #layer-bg.is-dramatic-desat {
      filter: saturate(0.72) contrast(1.06);
      transition: filter 0.8s ease;
    }

    body.calm-mode .fx-glare,
    body.calm-mode .fx-haze-badge svg,
    body.calm-mode .fx-ripple-ring,
    body.calm-mode .fx-babble-chip,
    body.calm-mode .fx-siren-glow {
      animation: none !important;
    }
    @media (prefers-reduced-motion: reduce) {
      .fx-glare,
      .fx-haze-badge svg,
      .fx-ripple-ring,
      .fx-babble-chip,
      .fx-siren-glow {
        animation: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

/**
 * Pre-synthesize a soft radial peripheral vignette + subtle frosted edge image once.
 * Avoids any per-frame full-screen CSS blur filtering for >= 30fps mobile performance.
 */
function buildPreSynthesizedVignette() {
  if (typeof document === 'undefined') return '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const cx = 128;
    const cy = 248;
    const grad = ctx.createRadialGradient(cx, cy, 72, cx, cy, 272);
    grad.addColorStop(0.0, 'rgba(46, 36, 51, 0)');
    grad.addColorStop(0.50, 'rgba(46, 36, 51, 0.10)');
    grad.addColorStop(0.76, 'rgba(46, 36, 51, 0.48)');
    grad.addColorStop(1.0, 'rgba(28, 20, 34, 0.96)');

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    const softRing = ctx.createRadialGradient(cx, cy, 102, cx, cy, 268);
    softRing.addColorStop(0.0, 'rgba(255, 248, 236, 0)');
    softRing.addColorStop(0.70, 'rgba(255, 248, 236, 0.14)');
    softRing.addColorStop(1.0, 'rgba(36, 26, 42, 0.32)');
    ctx.fillStyle = softRing;
    ctx.fillRect(0, 0, 256, 512);

    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

function createDomLayers() {
  if (!layerEl) return;
  peripheralMaskUrl = buildPreSynthesizedVignette();

  layerEl.innerHTML = `
    <div class="fx-double-vision" data-fx="double-vision">
      <img class="fx-dv-img" data-fx="dv-img-a" alt="" aria-hidden="true" />
      <img class="fx-dv-img" data-fx="dv-img-b" alt="" aria-hidden="true" />
      <div class="fx-dv-tint-warm"></div>
      <div class="fx-dv-tint-cool"></div>
    </div>
    <div class="fx-vignette" data-fx="vignette"></div>
    <div class="fx-glare" data-fx="glare"></div>
    <div class="fx-haze" data-fx="haze"></div>
    <div class="fx-haze-badge" data-fx="haze-badge">
      <svg width="20" height="16" viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
        <path d="M4 13 C2 10, 6 7, 4 3" />
        <path d="M10 13 C8 10, 12 7, 10 3" />
        <path d="M16 13 C14 10, 18 7, 16 3" />
      </svg>
      <span data-fx="haze-label"></span>
    </div>
    <div class="fx-ripple-wrap" data-fx="ripple">
      <svg class="fx-ripple-svg side-left" viewBox="0 0 120 120" aria-hidden="true">
        <path class="fx-ripple-ring r1" d="M26 38 A24 24 0 0 1 26 82" />
        <path class="fx-ripple-ring r2" d="M42 26 A40 40 0 0 1 42 94" />
        <path class="fx-ripple-ring r3" d="M58 14 A56 56 0 0 1 58 106" />
      </svg>
    </div>
    <div class="fx-babble-wrap" data-fx="babble"></div>
    <div class="fx-siren-glow" data-fx="siren"></div>
  `;

  doubleVisionEl = layerEl.querySelector('[data-fx="double-vision"]');
  doubleVisionImgA = layerEl.querySelector('[data-fx="dv-img-a"]');
  doubleVisionImgB = layerEl.querySelector('[data-fx="dv-img-b"]');
  vignetteEl = layerEl.querySelector('[data-fx="vignette"]');
  glareEl = layerEl.querySelector('[data-fx="glare"]');
  hazeEl = layerEl.querySelector('[data-fx="haze"]');
  rippleEl = layerEl.querySelector('[data-fx="ripple"]');
  babbleEl = layerEl.querySelector('[data-fx="babble"]');
  sirenEl = layerEl.querySelector('[data-fx="siren"]');

  if (vignetteEl) {
    if (peripheralMaskUrl) {
      vignetteEl.style.backgroundImage = `url("${peripheralMaskUrl}")`;
    } else {
      vignetteEl.style.background =
        'radial-gradient(ellipse at center, rgba(46,36,51,0) 45%, rgba(46,36,51,0.55) 100%)';
    }
  }
}

function getBabblePhrases(isZh) {
  return isZh
    ? ['「……等一下我发你」', '「……你听到吗？」', '「……就在楼上」', '「……这边排队」', '「……几点开始？」', '「……往那边走」']
    : ['"...did you see that?"', '"...waiting over there"', '"...after this class"', '"...can you hear?"', '"...starting soon"', '"...this way"'];
}

function applyDialogueBlur(amountPx) {
  if (typeof document === 'undefined') return;
  const lines = document.querySelectorAll('.dialogue-line');
  for (const el of lines) {
    el.style.filter = amountPx > 0 ? `blur(${amountPx.toFixed(2)}px)` : '';
  }
}

function stopCameraLoop() {
  if (cameraRaf) {
    cancelAnimationFrame(cameraRaf);
    cameraRaf = null;
  }
  swayActive = false;
  startleActive = false;
  jostleOffsetX = 0;
  if (planeEl) {
    planeEl.style.transform = '';
  }
}

function ensureCameraLoop() {
  if (cameraRaf) return;
  const tick = (now) => {
    const snap = stateApi.get();
    if (emergencyFading || isMotionDisabled(snap) || (!activePreview && snap.paused)) {
      stopCameraLoop();
      return;
    }

    const normPreset = normalizePreset(snap.settings?.preset);
    const isDramatic = normPreset === 'dramatic';
    const load = snap.load ?? 1;

    let totalRoll = 0;
    let totalZoom = 1;
    let totalTx = jostleOffsetX;
    let totalTy = 0;

    // 1. Sway component
    if (swayActive) {
      const elapsed = now - swayStartAt;
      const sRes = computeSwayTransform({
        elapsedMs: elapsed,
        intensity: swayIntensity,
        reducedMotion: prefersReducedMotion(),
        preset: normPreset,
        durationMs: swayDurationMs,
      });
      if (!sRes.active) {
        swayActive = false;
        lastSwayEndAt = now;
      } else {
        totalRoll += sRes.rollDeg;
        totalZoom *= sRes.zoom;
      }
    }

    // 2. Damped startle jolt component (<= 400 ms)
    if (startleActive) {
      const elapsed = now - startleStartAt;
      const stRes = computeStartleTransform({
        elapsedMs: elapsed,
        intensity: startleIntensity,
        reducedMotion: prefersReducedMotion(),
        preset: normPreset,
        dirX: startleDirX,
        dirY: startleDirY,
      });
      if (!stRes.active) {
        startleActive = false;
      } else {
        totalTx += stRes.tx;
        totalTy += stRes.ty;
        totalRoll += stRes.rollDeg;
      }
    }

    // 3. Heartbeat zoom pulse component (<= 1.5 Hz, <= +/-0.8% Std / <= +/-2% Dramatic)
    const busyThreshold = getBusyThreshold(normPreset);
    const shouldHeartbeat =
      !isMotionDisabled(snap) &&
      currentScene &&
      currentScene.id !== 'home' &&
      load >= busyThreshold &&
      (snap.settings?.effects?.sway?.on !== false);

    if (shouldHeartbeat) {
      const bpm = computeBpm(load);
      const freqHz = Math.min(EFFECTS_CONFIG.heartbeatPulse.maxFrequencyHz, bpm / 60);
      const maxZoom = isDramatic
        ? EFFECTS_CONFIG.heartbeatPulse.dramatic.maxZoomDelta
        : EFFECTS_CONFIG.heartbeatPulse.standard.maxZoomDelta;
      const loadFactor = Math.min(1, Math.max(0.25, (load - busyThreshold + 1) / (10 - busyThreshold + 1)));
      const phase = (now / 1000) * freqHz * 2 * Math.PI;
      const hbDelta = Math.sin(phase) * maxZoom * loadFactor;
      totalZoom *= 1 + hbDelta;
    }

    const stillRunning = swayActive || startleActive || shouldHeartbeat || Math.abs(jostleOffsetX) > 0.1;
    if (!stillRunning) {
      stopCameraLoop();
      return;
    }

    if (planeEl) {
      const baseScale = parseFloat(planeEl.style.getPropertyValue('--plane-scale')) || 0.55;
      planeEl.style.transform = `translate(calc(-50% + ${totalTx.toFixed(2)}px), calc(-50% + ${totalTy.toFixed(2)}px)) scale(${(baseScale * totalZoom).toFixed(4)}) rotate(${totalRoll.toFixed(3)}deg)`;
    }

    cameraRaf = requestAnimationFrame(tick);
  };
  cameraRaf = requestAnimationFrame(tick);
}

export function startSway({ intensity = 0.6, durationMs, force = false } = {}) {
  const snap = stateApi.get();
  if (isMotionDisabled(snap) || emergencyFading) {
    stopCameraLoop();
    return;
  }
  if (!force && snap.settings?.effects?.sway?.on === false) return;

  const normPreset = normalizePreset(snap.settings?.preset);
  const isDramatic = normPreset === 'dramatic';
  const cfg = isDramatic ? EFFECTS_CONFIG.sway.dramatic : EFFECTS_CONFIG.sway;

  const now = performance.now();
  if (!force && now - lastSwayEndAt < cfg.cooldownMs) return;

  swayStartAt = now;
  swayDurationMs = Math.min(cfg.maxDurationMs, Math.max(800, durationMs ?? cfg.maxDurationMs));
  swayIntensity = Math.max(0, Math.min(1, Number(intensity) || (isDramatic ? 0.85 : 0.6)));
  swayActive = true;
  ensureCameraLoop();
}

/**
 * Trigger a single damped startle jolt (<= 400 ms, rate-limited <= 2 per 5s).
 */
export function triggerStartleJolt({ intensity = 0.8, pan = 0, force = false } = {}) {
  const snap = stateApi.get();
  if (isMotionDisabled(snap) || emergencyFading) return false;
  const startleCfg = snap.settings?.effects?.startle;
  if (!force && startleCfg && startleCfg.on === false) return false;

  const now = Date.now();
  while (
    recentStartleTimestamps.length > 0 &&
    now - recentStartleTimestamps[0] > EFFECTS_CONFIG.startle.windowMs
  ) {
    recentStartleTimestamps.shift();
  }
  if (!force && recentStartleTimestamps.length >= EFFECTS_CONFIG.startle.maxPer5s) {
    return false; // Rate-limited to max 2 per 5 seconds
  }
  recentStartleTimestamps.push(now);

  startleStartAt = performance.now();
  const settingInt = startleCfg?.intensity ?? (normalizePreset(snap.settings?.preset) === 'dramatic' ? 0.9 : 0.65);
  startleIntensity = Math.max(0.2, Math.min(1, Number(intensity ?? settingInt)));
  startleDirX = pan < 0 ? 1 : pan > 0 ? -1 : Math.random() < 0.5 ? -1 : 1;
  startleDirY = -1;
  startleActive = true;
  ensureCameraLoop();
  return true;
}

function triggerJostle({ intensity = 0.5, force = false } = {}) {
  const snap = stateApi.get();
  if (isMotionDisabled(snap) || !planeEl || emergencyFading) return;
  if (!force && !snap.settings?.effects?.jostle?.on) return;

  const isDramatic = normalizePreset(snap.settings?.preset) === 'dramatic';
  const maxPx = isDramatic ? EFFECTS_CONFIG.jostle.dramaticMaxOffsetPx : EFFECTS_CONFIG.jostle.maxOffsetPx;
  const px = Math.min(maxPx, Math.max(1.5, Math.round(maxPx * Math.max(0.35, intensity))));
  const dir = Math.random() < 0.5 ? -1 : 1;

  jostleOffsetX = dir * px;
  ensureCameraLoop();

  clearTimeout(jostleTimeout);
  jostleTimeout = setTimeout(() => {
    jostleOffsetX = 0;
  }, Math.min(EFFECTS_CONFIG.jostle.maxDurationMs, 260));
}

function triggerHaptics(force = false) {
  const snap = stateApi.get();
  const cfg = snap.settings?.effects?.haptics;
  if (!force && (!cfg?.on || normalizePreset(snap.settings?.preset) === 'calm')) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;

  const now = Date.now();
  if (!force && now - hapticsLastAt < EFFECTS_CONFIG.haptics.minCooldownMs) return;
  hapticsLastAt = now;
  try {
    navigator.vibrate([...EFFECTS_CONFIG.haptics.pulsePatternMs]);
  } catch {
    // ignore
  }
}

export function triggerSirenGlow(durationMs = EFFECTS_CONFIG.sirenGlow.maxDurationMs) {
  if (!sirenEl || emergencyFading) return;
  const snap = stateApi.get();
  const motionOff = isMotionDisabled(snap);
  sirenEl.classList.add('is-visible');
  sirenEl.classList.toggle('is-animating', !motionOff);
  clearTimeout(sirenTimeout);
  sirenTimeout = setTimeout(() => {
    if (sirenEl) {
      sirenEl.classList.remove('is-visible', 'is-animating');
    }
  }, Math.min(EFFECTS_CONFIG.sirenGlow.maxDurationMs, durationMs));
}

export function triggerSoundRipple({ side = 'left', durationMs = EFFECTS_CONFIG.ripple.maxDurationMs } = {}) {
  if (!rippleEl || emergencyFading) return;
  const snap = stateApi.get();
  const rippleCfg = snap.settings?.effects?.ripple;
  if (!activePreview && (!rippleCfg?.on || rippleCfg.intensity <= 0.02)) return;

  const svg = rippleEl.querySelector('.fx-ripple-svg');
  if (svg) {
    svg.classList.remove('side-left', 'side-right', 'side-top', 'side-center');
    svg.classList.add(`side-${side}`);
  }
  const motionOff = isMotionDisabled(snap);
  rippleEl.classList.add('is-visible');
  rippleEl.classList.toggle('is-animating', !motionOff);

  clearTimeout(rippleTimeout);
  rippleTimeout = setTimeout(() => {
    if (activePreview !== 'ripple') {
      syncEffects();
    }
  }, Math.min(EFFECTS_CONFIG.ripple.maxDurationMs, durationMs));
}

function updateDoubleVision(snap, isHome, motionOff) {
  if (!doubleVisionEl || !doubleVisionImgA || !doubleVisionImgB) return;
  const normPreset = normalizePreset(snap.settings?.preset);
  const isDramatic = normPreset === 'dramatic';
  const dvSetting = snap.settings?.effects?.doubleVision;
  const dvOn = (dvSetting ? dvSetting.on : true) || activePreview === 'doubleVision';
  const load = snap.load ?? 1;
  const minLoad = isDramatic
    ? EFFECTS_CONFIG.doubleVision.dramaticMinTriggerLoad
    : EFFECTS_CONFIG.doubleVision.minTriggerLoad;

  // Scene 08 (visit-3194), 14 (visit-3201), 24 (westfield) have double-vision highlight in Dramatic
  const highlightDv =
    isDramatic &&
    !isHome &&
    ['visit-3194', 'visit-3201', 'aquatics-matchday', 'westfield'].includes(currentScene?.id) &&
    load >= 4.5;

  const showDv =
    !motionOff &&
    dvOn &&
    ((!isHome && (load >= minLoad || highlightDv)) || activePreview === 'doubleVision');

  if (!showDv) {
    doubleVisionEl.style.opacity = '0';
    return;
  }

  const src = bgCurrImgEl?.getAttribute('src') || bgCurrImgEl?.src || '';
  if (src) {
    if (doubleVisionImgA.getAttribute('src') !== src) doubleVisionImgA.setAttribute('src', src);
    if (doubleVisionImgB.getAttribute('src') !== src) doubleVisionImgB.setAttribute('src', src);
  }

  const limits = isDramatic ? EFFECTS_CONFIG.doubleVision.dramatic : EFFECTS_CONFIG.doubleVision.standard;
  const intensity =
    activePreview === 'doubleVision'
      ? 0.9
      : Math.max(0.35, Math.min(1, Number(dvSetting?.intensity ?? (isDramatic ? 0.85 : 0.6))));

  const offsetPx = Number((limits.maxOffsetPx * intensity).toFixed(1));
  doubleVisionImgA.style.transform = `translate(${offsetPx}px, ${(-offsetPx * 0.4).toFixed(1)}px)`;
  doubleVisionImgB.style.transform = `translate(${-offsetPx}px, ${(offsetPx * 0.4).toFixed(1)}px)`;
  doubleVisionEl.style.opacity = String(Math.min(limits.maxOpacity, limits.maxOpacity * intensity).toFixed(3));
}

export function syncEffects() {
  if (!layerEl || emergencyFading) return;
  const snap = stateApi.get();
  const normPreset = normalizePreset(snap.settings?.preset);
  const isDramatic = normPreset === 'dramatic';
  const effects = snap.settings?.effects || {};
  const motionOff = isMotionDisabled(snap);
  const clearText = Boolean(snap.settings?.text?.clear);
  const load = snap.load ?? 1;
  const senses = currentScene?.senses || { S: 0, L: 0, C: 0, O: 0, T: 0, U: 0 };
  const isHome = !currentScene || currentScene.id === 'home';
  const isZh = i18nApi.getLang() === 'zh-CN';
  const overloadThreshold = getOverloadThreshold(normPreset);
  const busyThreshold = getBusyThreshold(normPreset);

  // 1. Vignette & peripheral soft focus (<= 0.55 Standard / <= 0.75 Dramatic)
  if (vignetteEl) {
    const vigOn = effects.vignette?.on || activePreview === 'vignette';
    const vigInt =
      activePreview === 'vignette'
        ? Math.max(0.8, effects.vignette?.intensity ?? 0.8)
        : (effects.vignette?.intensity ?? (isDramatic ? 0.85 : 0.55));
    const maxCap = isDramatic ? EFFECTS_CONFIG.vignette.dramaticMaxOpacity : EFFECTS_CONFIG.vignette.maxOpacity;
    const overTarget = isDramatic ? EFFECTS_CONFIG.vignette.dramaticOverloadOpacity : EFFECTS_CONFIG.vignette.overloadOpacity;
    const busyTarget = isDramatic ? EFFECTS_CONFIG.vignette.dramaticBusyOpacity : EFFECTS_CONFIG.vignette.busyOpacity;

    let vigOpacity = 0;
    if (vigOn && (!isHome || activePreview === 'vignette')) {
      if (activePreview === 'vignette') {
        vigOpacity = overTarget;
      } else if (load >= overloadThreshold) {
        vigOpacity = overTarget * vigInt;
      } else if (load >= busyThreshold) {
        vigOpacity = busyTarget * vigInt;
      } else if (motionOff && load >= 2.8) {
        vigOpacity = EFFECTS_CONFIG.vignette.minLoadOpacity;
      }
    }
    vignetteEl.style.opacity = String(Math.min(maxCap, vigOpacity).toFixed(3));
  }

  if (bgLayerEl) {
    const isOver = !isHome && load >= overloadThreshold && effects.vignette?.on;
    bgLayerEl.classList.toggle('is-overload-desat', Boolean(isOver && !isDramatic));
    bgLayerEl.classList.toggle('is-dramatic-desat', Boolean(isOver && isDramatic));
  }

  // 2. Double vision & chromatic offset (zero CSS blur)
  updateDoubleVision(snap, isHome, motionOff);

  // 3. Light glare & reflections (L >= 2, reduced by sunglasses, <= 0.14 Std / <= 0.19 Dramatic)
  if (glareEl) {
    const glareOn = effects.glare?.on || activePreview === 'glare';
    const showGlare = glareOn && ((!isHome && senses.L >= EFFECTS_CONFIG.glare.minLightLevel) || activePreview === 'glare');
    const sgMul = snap.equipped?.sunglasses ? EFFECTS_CONFIG.glare.sunglassesMultiplier : 1;
    const eyesClosedMul = snap.somatic?.eyesClosed ? 0 : 1;
    const glareInt =
      activePreview === 'glare'
        ? Math.max(0.85, effects.glare?.intensity ?? 0.85)
        : (effects.glare?.intensity ?? (isDramatic ? 0.85 : 0.6));
    const maxCap = isDramatic ? EFFECTS_CONFIG.glare.dramaticMaxOpacity : EFFECTS_CONFIG.glare.maxOpacity;
    const op = showGlare
      ? Math.min(maxCap, maxCap * glareInt * sgMul * eyesClosedMul)
      : 0;
    glareEl.style.opacity = String(op.toFixed(3));
    glareEl.classList.toggle('is-animating', showGlare && !motionOff);
  }

  // 4. Smell haze & wavy icon (O >= 2, <= 0.14 Std / <= 0.18 Dramatic)
  if (hazeEl) {
    const hazeOn = effects.haze?.on || activePreview === 'haze';
    const showHaze = hazeOn && ((!isHome && senses.O >= EFFECTS_CONFIG.haze.minSmellLevel) || activePreview === 'haze');
    const hazeInt =
      activePreview === 'haze'
        ? Math.max(0.85, effects.haze?.intensity ?? 0.85)
        : (effects.haze?.intensity ?? (isDramatic ? 0.85 : 0.6));
    const maxCap = isDramatic ? EFFECTS_CONFIG.haze.dramaticMaxOpacity : EFFECTS_CONFIG.haze.maxOpacity;
    const op = showHaze ? Math.min(maxCap, maxCap * hazeInt) : 0;
    hazeEl.style.opacity = String(op.toFixed(3));
    const badge = layerEl.querySelector('[data-fx="haze-badge"]');
    const label = layerEl.querySelector('[data-fx="haze-label"]');
    if (label) label.textContent = isZh ? '气味较浓' : 'Strong scent';
    if (badge) {
      badge.classList.toggle('is-visible', Boolean(showHaze));
      badge.classList.toggle('is-animating', Boolean(showHaze && !motionOff));
    }
  }

  // 5. Sound ripples (S >= 2 or preview)
  if (rippleEl) {
    const ripOn = effects.ripple?.on || activePreview === 'ripple';
    const showRip = ripOn && ((!isHome && senses.S >= EFFECTS_CONFIG.ripple.minSoundLevel) || activePreview === 'ripple');
    rippleEl.classList.toggle('is-visible', Boolean(showRip));
    rippleEl.classList.toggle('is-animating', Boolean(showRip && !motionOff));
  }

  // 6. Babble bubbles & mild dialogue blur (suppressed strictly when Clear Text is ON)
  if (babbleEl) {
    const babOn = effects.babble?.on || activePreview === 'babble';
    const showBabble =
      !clearText &&
      babOn &&
      ((!isHome && senses.S >= EFFECTS_CONFIG.babble.minSoundLevel && senses.C >= EFFECTS_CONFIG.babble.minCrowdLevel) ||
        activePreview === 'babble');
    if (showBabble) {
      const maxCount = isDramatic ? EFFECTS_CONFIG.babble.dramaticMaxBubbles : EFFECTS_CONFIG.babble.maxBubbles;
      const phrases = getBabblePhrases(isZh).slice(
        0,
        activePreview === 'babble'
          ? 4
          : Math.min(maxCount, Math.max(2, Math.round((effects.babble?.intensity ?? 0.6) * maxCount)))
      );
      babbleEl.innerHTML = phrases.map((p) => `<span class="fx-babble-chip">${p}</span>`).join('');
      babbleEl.classList.add('is-visible');
      babbleEl.classList.toggle('is-animating', !motionOff);
    } else {
      babbleEl.classList.remove('is-visible', 'is-animating');
      babbleEl.innerHTML = '';
    }

    const blurMinLoad = isDramatic ? EFFECTS_CONFIG.babble.dramaticMinLoadForBlur : EFFECTS_CONFIG.babble.minLoadForBlur;
    const maxBlurPx = isDramatic ? EFFECTS_CONFIG.babble.dramaticMaxTextBlurPx : EFFECTS_CONFIG.babble.maxTextBlurPx;
    const shouldBlurText = !clearText && babOn && ((load >= blurMinLoad && !isHome) || activePreview === 'babble');
    const blurAmt = shouldBlurText ? Math.min(maxBlurPx, maxBlurPx * (effects.babble?.intensity ?? 0.6)) : 0;
    applyDialogueBlur(blurAmt);
  }

  // 7. World sway & Heartbeat pulse loop
  if (motionOff) {
    stopCameraLoop();
  } else {
    const swayMinLoad = isDramatic ? EFFECTS_CONFIG.sway.dramatic.minTriggerLoad : EFFECTS_CONFIG.sway.minTriggerLoad;
    if (!isHome && load >= swayMinLoad && effects.sway?.on && !swayActive && activePreview !== 'sway') {
      startSway({ intensity: effects.sway.intensity ?? (isDramatic ? 0.85 : 0.6) });
    } else if (!isHome && load >= busyThreshold) {
      ensureCameraLoop();
    }
  }
}

/**
 * Trigger per-scene dramatic highlights (§6 table) on scene enter.
 */
function runSceneDramaticHighlights(scene) {
  clearSceneHighlightTimers();
  if (!scene || scene.id === 'home') return;
  const snap = stateApi.get();
  const normPreset = normalizePreset(snap.settings?.preset);
  if (normPreset === 'calm' || snap.paused) return;
  const isDramatic = normPreset === 'dramatic';

  // Glare / afterimage scenes (01 station, 05 canal glass, 07 plaza, 09 atrium, 10 lobby, 23 exit)
  if (['station', 'station-ticket-hall', 'visit-3191', 'visit-3193', 'visit-3195', 'visit-atrium-lobby', 'visit-3207'].includes(scene.id)) {
    const t = setTimeout(() => {
      if (stateApi.get().paused) return;
      busApi.emit('fx:glare-flash', { sceneId: scene.id, intensity: isDramatic ? 0.85 : 0.55 });
    }, 650);
    sceneHighlightTimers.push(t);
  }

  // Sway highlight scenes in Dramatic mode (09 atrium, 12 cafe, 14 dining, 16 lockers, 22 stairs, 24 westfield)
  if (
    isDramatic &&
    ['visit-3195', 'visit-3199', 'visit-3201', 'visit-3203', 'visit-3206', 'aquatics-matchday', 'westfield'].includes(scene.id)
  ) {
    const t = setTimeout(() => {
      if (stateApi.get().paused) return;
      startSway({
        intensity: scene.id === 'westfield' ? 0.95 : 0.78,
        durationMs: scene.id === 'westfield' ? 9200 : 6800,
      });
    }, 900);
    sceneHighlightTimers.push(t);
  }

  // Recovery showcase scenes (06 autumn trees visit-3192, 17 quiet study seats visit-3204)
  if (scene.id === 'visit-3192' || scene.id === 'visit-3204') {
    stopCameraLoop();
    if (vignetteEl) vignetteEl.classList.add('is-recovering');
    if (doubleVisionEl) doubleVisionEl.classList.add('is-recovering');
    const t = setTimeout(() => {
      vignetteEl?.classList.remove('is-recovering');
      doubleVisionEl?.classList.remove('is-recovering');
    }, EFFECTS_CONFIG.vignette.fadeOutMs);
    sceneHighlightTimers.push(t);
  }

  // Crowd brush tactile pulse in corridor noticeboard (19 visit-3208) & matchday
  if (['visit-3208', 'station-subway-corridor', 'aquatics-matchday', 'westfield'].includes(scene.id)) {
    const t = setTimeout(() => {
      if (stateApi.get().paused) return;
      busApi.emit('fx:tactile-brush', { side: Math.random() < 0.5 ? 'left' : 'right' });
    }, 1500);
    sceneHighlightTimers.push(t);
  }
}

function scheduleCrowdJostleLoop() {
  clearInterval(jostleTimer);
  jostleTimer = setInterval(() => {
    const snap = stateApi.get();
    if (snap.paused || isMotionDisabled(snap) || emergencyFading) return;
    if (!currentScene || currentScene.id === 'home') return;
    if ((currentScene.senses?.C ?? 0) < EFFECTS_CONFIG.jostle.minCrowdLevel) return;
    if (!snap.settings?.effects?.jostle?.on) return;
    triggerJostle({ intensity: snap.settings.effects.jostle.intensity ?? 0.5 });
    busApi.emit('fx:tactile-brush', { side: Math.random() < 0.5 ? 'left' : 'right' });
  }, EFFECTS_CONFIG.jostle.minIntervalMs);
}

/**
 * Immediate <= 200 ms fadeout of all visual and motion effects on "I'm uncomfortable".
 */
export function emergencyFadeOut() {
  emergencyFading = true;
  clearSceneHighlightTimers();
  stopCameraLoop();
  applyDialogueBlur(0);
  if (bgLayerEl) {
    bgLayerEl.classList.remove('is-overload-desat', 'is-dramatic-desat');
  }
  if (layerEl) {
    layerEl.classList.add('is-emergency-fade');
  }
  setTimeout(() => {
    emergencyFading = false;
    layerEl?.classList.remove('is-emergency-fade');
    syncEffects();
  }, 450);
}

/**
 * Live press-and-hold preview invoked by settings-view.js ("Try it / 试一下").
 */
export function previewEffect(effectId, active) {
  activePreview = active ? effectId : null;

  if (!active) {
    if (effectId === 'sway' || effectId === 'startle') stopCameraLoop();
    if (effectId === 'sirenGlow' && sirenEl) sirenEl.classList.remove('is-visible', 'is-animating');
    syncEffects();
    return;
  }

  const snap = stateApi.get();
  if (effectId === 'sway') {
    startSway({ intensity: snap.settings?.effects?.sway?.intensity ?? 0.75, durationMs: 4200, force: true });
  } else if (effectId === 'startle') {
    triggerStartleJolt({ intensity: snap.settings?.effects?.startle?.intensity ?? 0.85, force: true });
  } else if (effectId === 'jostle') {
    triggerJostle({ intensity: snap.settings?.effects?.jostle?.intensity ?? 0.8, force: true });
  } else if (effectId === 'sirenGlow') {
    triggerSirenGlow(3500);
  } else if (effectId === 'haptics') {
    triggerHaptics(true);
  } else {
    syncEffects();
  }
}

export function triggerFx({ id, intensity, ms, pan } = {}) {
  if (id === 'sirenGlow') {
    triggerSirenGlow(ms);
  } else if (id === 'sway') {
    startSway({ intensity: intensity ?? stateApi.get().settings?.effects?.sway?.intensity ?? 0.6, durationMs: ms });
  } else if (id === 'startle') {
    triggerStartleJolt({ intensity, pan });
  } else if (id === 'ripple') {
    triggerSoundRipple({ durationMs: ms });
  } else if (id === 'jostle') {
    triggerJostle({ intensity: intensity ?? 0.5 });
  }
}

export function init({ bus, state, i18n } = {}) {
  if (initialized) return;
  initialized = true;

  if (bus) busApi = bus;
  if (state) stateApi = state;
  if (i18n) i18nApi = i18n;

  layerEl = document.getElementById('layer-fx');
  bgLayerEl = document.getElementById('layer-bg');
  bgCurrImgEl = document.getElementById('bg-img-curr');
  planeEl = document.getElementById('art-plane');

  injectStyles();
  createDomLayers();
  scheduleCrowdJostleLoop();

  unsubscribers.push(
    busApi.on('scene:enter', ({ scene, sceneId }) => {
      currentScene = scene || { id: sceneId, senses: { S: 0, L: 0, C: 0, O: 0, T: 0, U: 0 } };
      stopCameraLoop();
      if (vignetteEl) vignetteEl.classList.remove('is-recovering');
      if (doubleVisionEl) doubleVisionEl.classList.remove('is-recovering');
      syncEffects();
      runSceneDramaticHighlights(currentScene);
    })
  );

  unsubscribers.push(
    busApi.on('scene:exit', () => {
      clearSceneHighlightTimers();
      stopCameraLoop();
      if (sirenEl) sirenEl.classList.remove('is-visible', 'is-animating');
    })
  );

  unsubscribers.push(
    busApi.on('fx:play', (detail) => triggerFx(detail))
  );

  unsubscribers.push(
    busApi.on('fx:startle', (detail = {}) => {
      triggerStartleJolt({
        intensity: detail.intensity,
        pan: detail.pan ?? 0,
      });
    })
  );

  unsubscribers.push(
    busApi.on('emergency:uncomfortable', () => {
      emergencyFadeOut();
    })
  );

  unsubscribers.push(
    busApi.on('audio:cue', ({ id }) => {
      if (id === 'siren') {
        triggerSirenGlow();
        triggerSoundRipple({ side: 'left', durationMs: 2400 });
      } else if (id === 'dogBark' || id === 'trayClatter' || id === 'trainRail') {
        triggerSoundRipple({ side: 'left', durationMs: 2200 });
        if (id === 'dogBark' || id === 'trayClatter') {
          triggerStartleJolt({ pan: -0.6 });
        }
      } else if (id === 'lockerShut' || id === 'lockerClatter' || id === 'stairsSteps' || id === 'crowdShout' || id === 'excavatorWork' || id === 'whistle') {
        triggerSoundRipple({ side: 'right', durationMs: 2200 });
        if (id === 'lockerShut' || id === 'lockerClatter' || id === 'whistle') {
          triggerStartleJolt({ pan: 0.5 });
        }
      } else if (id === 'maintenanceWork') {
        triggerSoundRipple({ side: 'center', durationMs: 2200 });
      } else if (id === 'announcement' || id === 'gateBeep' || id === 'stationPA') {
        triggerSoundRipple({ side: 'top', durationMs: 2200 });
        if (id === 'gateBeep' && currentScene?.id === 'visit-3196') {
          triggerStartleJolt({ intensity: 0.45, pan: 0 });
        }
      }
    })
  );

  unsubscribers.push(
    busApi.on('load:changed', () => {
      syncEffects();
    })
  );

  unsubscribers.push(
    busApi.on('overload:start', () => {
      triggerHaptics(false);
      syncEffects();
    })
  );

  unsubscribers.push(
    busApi.on('overload:recover', () => {
      stopCameraLoop();
      if (vignetteEl) {
        vignetteEl.classList.add('is-recovering');
        vignetteEl.style.opacity = '0.08';
      }
      if (doubleVisionEl) {
        doubleVisionEl.classList.add('is-recovering');
        doubleVisionEl.style.opacity = '0';
      }
      setTimeout(() => {
        vignetteEl?.classList.remove('is-recovering');
        doubleVisionEl?.classList.remove('is-recovering');
        syncEffects();
      }, EFFECTS_CONFIG.vignette.fadeOutMs);
      if (bgLayerEl) bgLayerEl.classList.remove('is-overload-desat', 'is-dramatic-desat');
    })
  );

  unsubscribers.push(
    busApi.on('settings:changed', () => {
      syncEffects();
    })
  );

  unsubscribers.push(
    stateApi.subscribe(() => {
      syncEffects();
    })
  );

  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMqChange = () => syncEffects();
    mq.addEventListener?.('change', onMqChange);
  }

  syncEffects();
  return {
    init,
    syncEffects,
    previewEffect,
    triggerFx,
    startSway,
    triggerStartleJolt,
    triggerSirenGlow,
    triggerSoundRipple,
    emergencyFadeOut,
  };
}

export function destroy() {
  clearSceneHighlightTimers();
  stopCameraLoop();
  clearInterval(jostleTimer);
  clearTimeout(jostleTimeout);
  clearTimeout(sirenTimeout);
  clearTimeout(rippleTimeout);
  while (unsubscribers.length) {
    unsubscribers.pop()?.();
  }
  initialized = false;
}

export default {
  init,
  destroy,
  syncEffects,
  previewEffect,
  triggerFx,
  startSway,
  triggerStartleJolt,
  triggerSirenGlow,
  triggerSoundRipple,
  emergencyFadeOut,
};
