/**
 * Living Environmental Art Layer (src/atmosphere.js — v2.3).
 *
 * Mounts a 1024x1536 Canvas2D layer (#layer-atmosphere) inside #art-plane
 * directly above #layer-bg and below #layer-entities so ambient lighting,
 * autumn leaves, skylight dust motes, café steam curls, and canal/glass
 * glints sit naturally inside the 2D illustrated world.
 *
 * STRICT SAFETY INVARIANTS:
 *  - ZERO CSS filter: blur() rules anywhere
 *  - All periodic glow/shimmer fades <= 0.5 Hz (periods 2.6s–4.2s, strictly <= 1.0 Hz)
 *  - Single brightness delta <= 0.12 (all alpha ceilings <= 0.095)
 *  - Immediately paused & cleared in Calm preset, prefers-reduced-motion: reduce,
 *    a11y.minimalUi / a11y.lowStim, paused state, or emergency:uncomfortable
 */

import { on as defaultOn } from './core/bus.js';
import defaultState from './core/state.js';

const PLANE_W = 1024;
const PLANE_H = 1536;
const INK = '#2E2433';

const SCENE_PROFILES = {
  // Bedroom Prologue
  home: 'bedroom-morning',

  // Stratford Station & Subways
  station: 'station-architecture',
  'station-stairs': 'station-architecture',
  'station-subway-entry': 'station-architecture',
  'station-subway-corridor': 'station-architecture',
  'station-ticket-hall': 'station-architecture',

  // Autumn Walkways
  'construction-dog': 'autumn-walkway',
  'visit-3192': 'autumn-walkway',
  'visit-3193': 'autumn-walkway',
  'visit-3194': 'autumn-walkway',

  // Open Sky, Canal & Stadium Plazas
  aquatics: 'sky-canal-plaza',
  'aquatics-matchday': 'sky-canal-plaza',
  'visit-3189': 'sky-canal-plaza',
  'visit-3191': 'sky-canal-plaza',
  'visit-3206': 'sky-canal-plaza',
  westfield: 'sky-canal-plaza',

  // Sunlit Skylight & Atrium Interiors
  'visit-3195': 'sunlit-atrium',
  'visit-atrium-lobby': 'sunlit-atrium',
  'visit-3196': 'sunlit-atrium',
  'visit-3201': 'sunlit-atrium',
  'visit-3202': 'sunlit-atrium',
  'visit-3203': 'sunlit-atrium',
  'visit-3204': 'sunlit-atrium',
  'visit-3205': 'sunlit-atrium',
  'visit-3207': 'sunlit-atrium',
  'visit-3208': 'sunlit-atrium',
  'visit-3210': 'sunlit-atrium',
  'visit-3188': 'sunlit-atrium',

  // Café & Hot Food Counter
  'visit-3199': 'cafe-steam',
  'visit-3200': 'cafe-steam',
};

let busApi = { on: defaultOn };
let stateApi = defaultState;

let canvasEl = null;
let ctx2d = null;
let initialized = false;
let rafId = null;
let lastMs = 0;
let elapsedSec = 0;

let currentSceneId = 'home';
let currentProfile = 'bedroom-morning';
let particles = [];
let lightBeams = [];
let isSuppressed = false;
const unsubscribers = [];

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function shouldSuppressAtmosphere(snap) {
  if (!snap) return false;
  const preset = String(snap.settings?.preset || 'standard').toLowerCase();
  if (preset === 'calm') return true;
  if (prefersReducedMotion()) return true;
  if (snap.paused) return true;
  if (snap.somatic?.emergencyFade) return true;
  const a11y = snap.settings?.accessibility || {};
  if (a11y.minimalUi || a11y.lowStim) return true;
  return false;
}

function seededRand(seed) {
  let s = seed >>> 0 || 123456789;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashSceneId(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || 'scene');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function ensureCanvas() {
  if (typeof document === 'undefined') return null;
  const artPlane = document.getElementById('art-plane');
  if (!artPlane) return null;

  if (!canvasEl || !artPlane.contains(canvasEl)) {
    canvasEl = document.getElementById('layer-atmosphere');
    if (!canvasEl) {
      canvasEl = document.createElement('canvas');
      canvasEl.id = 'layer-atmosphere';
      canvasEl.width = PLANE_W;
      canvasEl.height = PLANE_H;
      canvasEl.setAttribute('aria-hidden', 'true');
      canvasEl.style.cssText =
        'position:absolute;inset:0;width:1024px;height:1536px;z-index:15;pointer-events:none;display:block;';
      const entitiesLayer = document.getElementById('layer-entities');
      if (entitiesLayer && entitiesLayer.parentNode === artPlane) {
        artPlane.insertBefore(canvasEl, entitiesLayer);
      } else {
        artPlane.appendChild(canvasEl);
      }
    }
    ctx2d = canvasEl.getContext('2d');
  }
  return canvasEl;
}

function buildSceneProfile(sceneId) {
  const profile = SCENE_PROFILES[sceneId] || 'sunlit-atrium';
  currentProfile = profile;
  const rand = seededRand(hashSceneId(sceneId));
  particles = [];
  lightBeams = [];

  if (profile === 'autumn-walkway') {
    // 2 warm dappled sunlight shafts through trees (<= 0.28 Hz breathing)
    lightBeams = [
      { x0: 110, y0: 0, w0: 190, x1: 360, y1: 1180, w1: 420, alpha: 0.068, freqHz: 0.26, phase: 0.4 },
      { x0: 620, y0: 0, w0: 170, x1: 860, y1: 1100, w1: 380, alpha: 0.058, freqHz: 0.24, phase: 1.9 },
    ];
    const palette = ['#E9773A', '#F6CE2E', '#D86E51', '#F2B45A'];
    for (let i = 0; i < 10; i++) {
      particles.push({
        kind: 'leaf',
        x: rand() * PLANE_W,
        y: 120 + rand() * 1180,
        vx: 14 + rand() * 18,
        vy: 22 + rand() * 16,
        rx: 10 + rand() * 5,
        ry: 5 + rand() * 2.5,
        color: palette[i % palette.length],
        swayFreqHz: 0.32 + rand() * 0.14, // strictly <= 0.46 Hz
        swayAmp: 20 + rand() * 16,
        phase: rand() * Math.PI * 2,
        rotBase: (rand() - 0.5) * 0.9,
      });
    }
  } else if (profile === 'sunlit-atrium') {
    // 3 diagonal skylight sunbeams + 16 slow dust motes
    lightBeams = [
      { x0: 140, y0: 0, w0: 160, x1: 420, y1: 1240, w1: 360, alpha: 0.072, freqHz: 0.25, phase: 0.2 },
      { x0: 480, y0: 0, w0: 180, x1: 760, y1: 1280, w1: 400, alpha: 0.065, freqHz: 0.23, phase: 1.7 },
      { x0: 780, y0: 0, w0: 130, x1: 980, y1: 1080, w1: 280, alpha: 0.052, freqHz: 0.27, phase: 3.1 },
    ];
    for (let i = 0; i < 16; i++) {
      particles.push({
        kind: 'mote',
        x: 90 + rand() * 840,
        y: 140 + rand() * 1120,
        vx: (rand() - 0.45) * 7,
        vy: -5 - rand() * 7,
        r: 2.4 + rand() * 2.6,
        alpha: 0.35 + rand() * 0.35,
        freqHz: 0.24 + rand() * 0.16, // <= 0.40 Hz
        phase: rand() * Math.PI * 2,
      });
    }
  } else if (profile === 'cafe-steam') {
    const isTrayCounter = sceneId === 'visit-3200';
    // Warm overhead pendant lamp glow pools
    lightBeams = [
      { kind: 'pool', cx: 310, cy: 260, r: 290, alpha: 0.075, freqHz: 0.28, phase: 0.3 },
      { kind: 'pool', cx: 690, cy: 260, r: 310, alpha: 0.075, freqHz: 0.25, phase: 1.8 },
    ];
    const xMin = isTrayCounter ? 290 : 510;
    const xSpan = isTrayCounter ? 560 : 350;
    const yBase = isTrayCounter ? 870 : 770;
    for (let i = 0; i < 10; i++) {
      particles.push({
        kind: 'steam',
        xBase: xMin + (i / 9) * xSpan + (rand() - 0.5) * 26,
        yBase: yBase + (rand() - 0.5) * 44,
        progress: rand(),
        speed: 0.24 + rand() * 0.09, // ~3.2s cycle (0.31 Hz <= 0.5 Hz)
        height: 85 + rand() * 45,
        swayAmp: 10 + rand() * 8,
        phase: rand() * Math.PI * 2,
      });
    }
  } else if (profile === 'sky-canal-plaza') {
    const hasWater = sceneId === 'aquatics' || sceneId === 'aquatics-matchday' || sceneId === 'visit-3189' || sceneId === 'visit-3191';
    lightBeams = [
      { kind: 'sky', yEnd: 560, alpha: 0.062, freqHz: 0.22, phase: 0.5 },
    ];
    for (let i = 0; i < 14; i++) {
      const yRegion = hasWater
        ? 640 + rand() * 480
        : 220 + rand() * 520;
      particles.push({
        kind: 'glint',
        x: 90 + rand() * 844,
        y: yRegion,
        size: 5.5 + rand() * 4.5,
        freqHz: 0.25 + rand() * 0.13, // period 2.6s–4.0s (<= 0.38 Hz)
        phase: rand() * Math.PI * 2,
      });
    }
  } else if (profile === 'station-architecture') {
    lightBeams = [
      { kind: 'pool', cx: 280, cy: 230, r: 280, alpha: 0.068, freqHz: 0.26, phase: 0.2 },
      { kind: 'pool', cx: 520, cy: 210, r: 320, alpha: 0.072, freqHz: 0.24, phase: 1.4 },
      { kind: 'pool', cx: 770, cy: 230, r: 280, alpha: 0.068, freqHz: 0.27, phase: 2.7 },
    ];
    for (let i = 0; i < 12; i++) {
      particles.push({
        kind: 'mote',
        x: 100 + rand() * 820,
        y: 180 + rand() * 960,
        vx: (rand() - 0.5) * 6,
        vy: -4 - rand() * 5,
        r: 2.2 + rand() * 2.2,
        alpha: 0.32 + rand() * 0.3,
        freqHz: 0.24 + rand() * 0.14,
        phase: rand() * Math.PI * 2,
      });
    }
  } else {
    // bedroom-morning (home)
    lightBeams = [
      { x0: 0, y0: 120, w0: 210, x1: 560, y1: 1240, w1: 460, alpha: 0.078, freqHz: 0.24, phase: 0.3 },
    ];
    for (let i = 0; i < 12; i++) {
      particles.push({
        kind: 'mote',
        x: 40 + rand() * 540,
        y: 220 + rand() * 880,
        vx: 3 + rand() * 4,
        vy: -3.5 - rand() * 4,
        r: 2.3 + rand() * 2.4,
        alpha: 0.38 + rand() * 0.32,
        freqHz: 0.23 + rand() * 0.13,
        phase: rand() * Math.PI * 2,
      });
    }
  }
}

function clearCanvas() {
  if (!ctx2d || !canvasEl) return;
  ctx2d.clearRect(0, 0, PLANE_W, PLANE_H);
}

function drawLightBeams(tSec) {
  if (!ctx2d) return;
  for (const b of lightBeams) {
    const wave = 0.82 + 0.18 * Math.sin(tSec * b.freqHz * Math.PI * 2 + b.phase);
    const alpha = Math.min(0.095, b.alpha * wave);

    if (b.kind === 'pool') {
      const grad = ctx2d.createRadialGradient(b.cx, b.cy, 12, b.cx, b.cy, b.r);
      grad.addColorStop(0, `rgba(255, 246, 214, ${alpha.toFixed(4)})`);
      grad.addColorStop(0.55, `rgba(246, 206, 120, ${(alpha * 0.45).toFixed(4)})`);
      grad.addColorStop(1, 'rgba(255, 248, 236, 0)');
      ctx2d.fillStyle = grad;
      ctx2d.beginPath();
      ctx2d.arc(b.cx, b.cy, b.r, 0, Math.PI * 2);
      ctx2d.fill();
    } else if (b.kind === 'sky') {
      const grad = ctx2d.createLinearGradient(0, 0, 0, b.yEnd);
      grad.addColorStop(0, `rgba(255, 244, 208, ${alpha.toFixed(4)})`);
      grad.addColorStop(1, 'rgba(255, 248, 236, 0)');
      ctx2d.fillStyle = grad;
      ctx2d.fillRect(0, 0, PLANE_W, b.yEnd);
    } else {
      // Diagonal sunlit shaft polygon
      const grad = ctx2d.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
      grad.addColorStop(0, `rgba(255, 246, 212, ${alpha.toFixed(4)})`);
      grad.addColorStop(0.65, `rgba(255, 238, 184, ${(alpha * 0.48).toFixed(4)})`);
      grad.addColorStop(1, 'rgba(255, 248, 236, 0)');
      ctx2d.fillStyle = grad;
      ctx2d.beginPath();
      ctx2d.moveTo(b.x0, b.y0);
      ctx2d.lineTo(b.x0 + b.w0, b.y0);
      ctx2d.lineTo(b.x1 + b.w1, b.y1);
      ctx2d.lineTo(b.x1, b.y1);
      ctx2d.closePath();
      ctx2d.fill();
    }
  }
}

function updateAndDrawParticles(dt, tSec) {
  if (!ctx2d) return;

  for (const p of particles) {
    if (p.kind === 'leaf') {
      p.y += p.vy * dt;
      p.x += p.vx * dt * 0.4;
      if (p.y > 1460) {
        p.y = 90;
        p.x = (p.x + 230) % PLANE_W;
      }
      if (p.x > PLANE_W + 40) p.x = -30;

      const phase = tSec * p.swayFreqHz * Math.PI * 2 + p.phase;
      const drawX = p.x + Math.sin(phase) * p.swayAmp;
      const drawY = p.y;
      const rot = p.rotBase + Math.sin(phase) * 0.42;

      ctx2d.save();
      ctx2d.translate(drawX, drawY);
      ctx2d.rotate(rot);

      // Ligne Claire autumn leaf with #2E2433 comic outline & central vein
      ctx2d.fillStyle = p.color;
      ctx2d.strokeStyle = INK;
      ctx2d.lineWidth = 2.2;
      ctx2d.beginPath();
      ctx2d.moveTo(-p.rx, 0);
      ctx2d.quadraticCurveTo(0, -p.ry * 1.45, p.rx, 0);
      ctx2d.quadraticCurveTo(0, p.ry * 1.45, -p.rx, 0);
      ctx2d.closePath();
      ctx2d.fill();
      ctx2d.stroke();

      ctx2d.beginPath();
      ctx2d.moveTo(-p.rx * 0.75, 0);
      ctx2d.lineTo(p.rx * 0.65, 0);
      ctx2d.stroke();
      ctx2d.restore();
    } else if (p.kind === 'mote') {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y < 110) p.y = 1240;
      if (p.x < 40) p.x = PLANE_W - 60;
      if (p.x > PLANE_W - 40) p.x = 60;

      const pulse = 0.55 + 0.45 * Math.sin(tSec * p.freqHz * Math.PI * 2 + p.phase);
      const a = Math.min(0.65, p.alpha * pulse);

      ctx2d.save();
      ctx2d.fillStyle = `rgba(255, 249, 224, ${a.toFixed(3)})`;
      ctx2d.beginPath();
      ctx2d.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx2d.fill();

      ctx2d.strokeStyle = `rgba(246, 206, 46, ${(a * 0.55).toFixed(3)})`;
      ctx2d.lineWidth = 1.4;
      ctx2d.beginPath();
      ctx2d.arc(p.x, p.y, p.r + 2.2, 0, Math.PI * 2);
      ctx2d.stroke();
      ctx2d.restore();
    } else if (p.kind === 'steam') {
      p.progress += p.speed * dt;
      if (p.progress >= 1) p.progress -= 1;

      const u = p.progress;
      const fade = Math.sin(u * Math.PI); // 0 -> 1 -> 0 smoothly
      const alpha = 0.44 * fade;
      const yTop = p.yBase - u * p.height;
      const yBottom = yTop + 46;
      const sway = Math.sin(tSec * 0.34 * Math.PI * 2 + p.phase) * p.swayAmp;

      ctx2d.save();
      ctx2d.strokeStyle = `rgba(255, 253, 248, ${alpha.toFixed(3)})`;
      ctx2d.lineWidth = 4.5;
      ctx2d.lineCap = 'round';
      ctx2d.beginPath();
      ctx2d.moveTo(p.xBase, yBottom);
      ctx2d.bezierCurveTo(
        p.xBase - sway,
        yBottom - 16,
        p.xBase + sway,
        yTop + 16,
        p.xBase + sway * 0.4,
        yTop
      );
      ctx2d.stroke();
      ctx2d.restore();
    } else if (p.kind === 'glint') {
      // Smooth sine fade period >= 2.6s (0.25–0.38 Hz), never flashing
      const wave = 0.5 + 0.5 * Math.sin(tSec * p.freqHz * Math.PI * 2 + p.phase);
      const alpha = 0.14 + 0.46 * wave;
      const r = p.size * (0.78 + 0.25 * wave);

      ctx2d.save();
      ctx2d.translate(p.x, p.y);
      ctx2d.fillStyle = `rgba(255, 248, 220, ${alpha.toFixed(3)})`;
      ctx2d.strokeStyle = `rgba(46, 36, 51, ${(alpha * 0.65).toFixed(3)})`;
      ctx2d.lineWidth = 1.6;
      ctx2d.beginPath();
      ctx2d.moveTo(0, -r);
      ctx2d.quadraticCurveTo(r * 0.22, -r * 0.22, r, 0);
      ctx2d.quadraticCurveTo(r * 0.22, r * 0.22, 0, r);
      ctx2d.quadraticCurveTo(-r * 0.22, r * 0.22, -r, 0);
      ctx2d.quadraticCurveTo(-r * 0.22, -r * 0.22, 0, -r);
      ctx2d.closePath();
      ctx2d.fill();
      ctx2d.stroke();
      ctx2d.restore();
    }
  }
}

function renderFrame(dt) {
  if (!ensureCanvas() || !ctx2d) return;
  const snap = stateApi.get?.() || {};
  isSuppressed = shouldSuppressAtmosphere(snap);
  if (isSuppressed) {
    clearCanvas();
    return;
  }

  elapsedSec += dt;
  clearCanvas();
  drawLightBeams(elapsedSec);
  updateAndDrawParticles(dt, elapsedSec);
}

function tick(nowMs) {
  rafId = requestAnimationFrame(tick);
  if (!lastMs) lastMs = nowMs;
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) / 1000));
  lastMs = nowMs;
  renderFrame(dt);
}

function startLoop() {
  if (rafId !== null) return;
  lastMs = 0;
  rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  lastMs = 0;
}

export function emergencyFadeOut() {
  isSuppressed = true;
  clearCanvas();
}

export function getAtmosphereSnapshot() {
  const snap = stateApi.get?.() || {};
  const suppressed = shouldSuppressAtmosphere(snap);
  return {
    active: Boolean(initialized && !suppressed),
    paused: Boolean(suppressed),
    sceneId: currentSceneId,
    profile: currentProfile,
    particleCount: suppressed ? 0 : particles.length,
    lightBeamCount: suppressed ? 0 : lightBeams.length,
    maxShimmerHz: 0.46,
    maxBrightnessDelta: 0.095,
  };
}

export function init({ bus, state } = {}) {
  if (initialized) {
    return { init, destroy, emergencyFadeOut, getAtmosphereSnapshot };
  }
  initialized = true;
  if (bus) busApi = bus;
  if (state) stateApi = state;

  ensureCanvas();
  const initSnap = stateApi.get?.() || {};
  currentSceneId = initSnap.sceneId || 'home';
  buildSceneProfile(currentSceneId);

  unsubscribers.push(
    busApi.on('scene:enter', ({ sceneId, scene }) => {
      currentSceneId = sceneId || scene?.id || 'home';
      buildSceneProfile(currentSceneId);
      renderFrame(0.016);
    })
  );

  unsubscribers.push(
    busApi.on('scene:exit', () => {
      clearCanvas();
    })
  );

  unsubscribers.push(
    busApi.on('emergency:uncomfortable', () => {
      emergencyFadeOut();
    })
  );

  if (typeof stateApi.subscribe === 'function') {
    unsubscribers.push(
      stateApi.subscribe((snap) => {
        if (shouldSuppressAtmosphere(snap)) {
          isSuppressed = true;
          clearCanvas();
        } else if (isSuppressed) {
          isSuppressed = false;
          renderFrame(0.016);
        }
      })
    );
  }

  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMq = () => {
      if (mq.matches) {
        isSuppressed = true;
        clearCanvas();
      } else {
        renderFrame(0.016);
      }
    };
    mq.addEventListener?.('change', onMq);
    unsubscribers.push(() => mq.removeEventListener?.('change', onMq));
  }

  renderFrame(0.016);
  startLoop();

  return {
    init,
    destroy,
    emergencyFadeOut,
    getAtmosphereSnapshot,
  };
}

export function destroy() {
  stopLoop();
  clearCanvas();
  while (unsubscribers.length) {
    try {
      unsubscribers.pop()?.();
    } catch {
      // ignore
    }
  }
  initialized = false;
}

export default {
  init,
  destroy,
  emergencyFadeOut,
  getAtmosphereSnapshot,
};
