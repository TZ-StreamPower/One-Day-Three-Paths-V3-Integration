/**
 * Stage manager for the 1024x1536 portrait art plane.
 * - Keeps #layer-bg, #layer-entities, and #layer-walk-debug 1:1 aligned inside #art-plane
 * - Scales #art-plane with CSS cover to fill #stage cleanly on 390x844, 360x780, and desktop
 * - Projects 1024x1536 coordinates to #stage coordinates with safe clamping for hotspots
 * - Runs smooth 1.4s camera push-in + crossfade + footsteps audio:cue on scene change
 * - Strictly respects Calm mode and prefers-reduced-motion (<= 1 Hz bobbing disabled)
 */

import CONFIG from '../config.js';
import { emit } from './core/bus.js';
import { get as getState, subscribe } from './core/state.js';

const PLANE_W = CONFIG.artPlane.width;
const PLANE_H = CONFIG.artPlane.height;

let stageEl = null;
let rigEl = null;
let planeEl = null;
let imgPrev = null;
let imgCurr = null;
let homeAnimEl = null;
let lumBridgeEl = null;

let currentUrl = '';
let pushTimer = null;
let lumTimer = null;
let metrics = {
  stageW: 390,
  stageH: 844,
  scale: 0.55,
  offsetX: -86,
  offsetY: 0,
};

const resizeListeners = new Set();

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function isMotionAllowed() {
  const s = getState();
  if (s.settings?.preset === 'calm') return false;
  if (s.settings?.accessibility?.minimalUi || s.settings?.accessibility?.lowStim) return false;
  if (prefersReducedMotion()) return false;
  return true;
}

function ensureCinematicStageStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp7-stage-cinematic-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp7-stage-cinematic-styles';
  style.textContent = `
    #camera-rig.is-pushing {
      animation: wp7CinematicPushIn 1.1s cubic-bezier(0.22, 0.68, 0.28, 1) both !important;
    }
    @keyframes wp7CinematicPushIn {
      0%   { transform: scale(1.0); }
      48%  { transform: scale(1.055); }
      100% { transform: scale(1.0); }
    }
    #stage-lum-bridge {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: radial-gradient(circle at 50% 42%, rgba(255, 248, 236, 0.085) 0%, rgba(246, 206, 120, 0.045) 60%, rgba(255, 248, 236, 0) 100%);
      opacity: 0;
      transition: opacity 0.55s cubic-bezier(0.22, 0.61, 0.36, 1);
      z-index: 2;
    }
    #stage-lum-bridge.is-bridging {
      opacity: 1;
    }
    body.calm-mode #stage-lum-bridge,
    body.a11y-minimal-ui #stage-lum-bridge,
    body.a11y-low-stim #stage-lum-bridge {
      opacity: 0 !important;
      transition: none !important;
    }
    body.a11y-minimal-ui #camera-rig,
    body.a11y-low-stim #camera-rig {
      animation: none !important;
      transform: none !important;
    }
    @media (prefers-reduced-motion: reduce) {
      #stage-lum-bridge {
        opacity: 0 !important;
        transition: none !important;
      }
    }
  `;
  document.head.appendChild(style);
}

export function updateLayout() {
  if (!stageEl || !planeEl) return metrics;
  const rect = stageEl.getBoundingClientRect();
  const stageW = Math.max(1, rect.width);
  const stageH = Math.max(1, rect.height);
  const scale = Math.max(stageW / PLANE_W, stageH / PLANE_H);
  const renderedW = PLANE_W * scale;
  const renderedH = PLANE_H * scale;
  const offsetX = (stageW - renderedW) / 2;
  const offsetY = (stageH - renderedH) / 2;

  metrics = { stageW, stageH, scale, offsetX, offsetY };
  planeEl.style.setProperty('--plane-scale', String(scale));

  for (const fn of resizeListeners) {
    try {
      fn(metrics);
    } catch {
      // ignore
    }
  }
  return metrics;
}

export function onResize(fn) {
  resizeListeners.add(fn);
  return () => resizeListeners.delete(fn);
}

export function getArtPlaneMetrics() {
  return { ...metrics, planeW: PLANE_W, planeH: PLANE_H };
}

/**
 * Convert a 1024x1536 art-plane point into visible #stage pixel coordinates.
 * Applies gentle safe clamping so yellow numbered markers are never clipped off-screen
 * on narrow 360x780 or 390x844 viewports, nor buried under the topbar or bottom panel.
 */
export function planeToStage(x, y, options = {}) {
  const {
    padLeft = 34,
    padRight = 34,
    padTop = 104,
    padBottom = 230,
  } = options;

  const rawX = metrics.offsetX + x * metrics.scale;
  const rawY = metrics.offsetY + y * metrics.scale;

  const minX = padLeft;
  const maxX = Math.max(padLeft, metrics.stageW - padRight);
  const minY = padTop;
  const maxY = Math.max(padTop + 40, metrics.stageH - padBottom);

  const clampedX = Math.max(minX, Math.min(maxX, rawX));
  const clampedY = Math.max(minY, Math.min(maxY, rawY));

  return {
    x: clampedX,
    y: clampedY,
    rawX,
    rawY,
    clamped: Math.abs(clampedX - rawX) > 2 || Math.abs(clampedY - rawY) > 2,
  };
}

function renderHomeSteamOverlay(show) {
  if (!homeAnimEl) return;
  if (!show) {
    homeAnimEl.hidden = true;
    homeAnimEl.innerHTML = '';
    return;
  }
  homeAnimEl.hidden = false;
  // Subtle illustrated steam wisps rising above Dani's tea mug (<= 0.3 Hz, off in Calm)
  homeAnimEl.innerHTML = `
    <svg viewBox="0 0 1024 1536" width="1024" height="1536" aria-hidden="true">
      <g class="home-steam" fill="none" stroke="#FFFDF8" stroke-width="6" stroke-linecap="round" opacity="0.75">
        <path d="M442 1170 C432 1140, 456 1112, 444 1084" />
        <path d="M482 1165 C495 1134, 468 1106, 484 1076" />
      </g>
    </svg>
  `;
}

export function syncMotionClasses() {
  const s = getState();
  const isCalm = s.settings?.preset === 'calm' || prefersReducedMotion();
  document.body.classList.toggle('calm-mode', isCalm);
  document.body.classList.toggle('clear-text', Boolean(s.settings?.text?.clear));
  document.documentElement.style.setProperty('--text-scale', String(s.settings?.text?.scale || 1));

  if (rigEl) {
    if (isCalm) {
      rigEl.classList.remove('is-bobbing', 'is-pushing');
    } else if (!rigEl.classList.contains('is-pushing')) {
      rigEl.classList.add('is-bobbing');
    }
  }
}

export function transitionToSceneImage(url, scene, { animate = true } = {}) {
  if (!imgCurr || !imgPrev) return;
  const isHome = scene?.id === 'home';

  if (currentUrl && currentUrl !== url) {
    imgPrev.src = currentUrl;
    imgPrev.classList.add('is-active');
    imgCurr.classList.remove('is-active');
  }

  currentUrl = url;
  imgCurr.src = url;
  imgCurr.alt = scene?.title || '';

  const reveal = () => {
    requestAnimationFrame(() => {
      imgCurr.classList.add('is-active');
      imgPrev.classList.remove('is-active');
    });
  };

  if (imgCurr.complete) {
    reveal();
  } else {
    imgCurr.onload = reveal;
    imgCurr.onerror = reveal;
  }

  renderHomeSteamOverlay(isHome);

  if (animate && isMotionAllowed() && rigEl && !isHome) {
    clearTimeout(pushTimer);
    clearTimeout(lumTimer);
    rigEl.classList.remove('is-bobbing', 'is-pushing');
    void rigEl.offsetWidth; // trigger reflow for silky 1.1s depth push-in
    rigEl.classList.add('is-pushing');
    if (lumBridgeEl) {
      lumBridgeEl.classList.add('is-bridging');
      lumTimer = setTimeout(() => {
        lumBridgeEl?.classList.remove('is-bridging');
      }, 420);
    }
    emit('audio:cue', { id: 'footsteps', captionKey: 'footsteps' });
    pushTimer = setTimeout(() => {
      if (rigEl) {
        rigEl.classList.remove('is-pushing');
        if (isMotionAllowed()) rigEl.classList.add('is-bobbing');
      }
    }, 1120);
  } else {
    if (lumBridgeEl) lumBridgeEl.classList.remove('is-bridging');
    syncMotionClasses();
  }
}

export function getLayer(id) {
  return document.getElementById(id);
}

export function initStage() {
  ensureCinematicStageStyles();
  stageEl = document.getElementById('stage');
  rigEl = document.getElementById('camera-rig');
  planeEl = document.getElementById('art-plane');
  imgPrev = document.getElementById('bg-img-prev');
  imgCurr = document.getElementById('bg-img-curr');
  homeAnimEl = document.getElementById('bg-home-anim');
  const bgLayer = document.getElementById('layer-bg');
  if (bgLayer) {
    lumBridgeEl = document.getElementById('stage-lum-bridge');
    if (!lumBridgeEl) {
      lumBridgeEl = document.createElement('div');
      lumBridgeEl.id = 'stage-lum-bridge';
      lumBridgeEl.setAttribute('aria-hidden', 'true');
      bgLayer.appendChild(lumBridgeEl);
    }
  }

  updateLayout();
  syncMotionClasses();

  window.addEventListener('resize', updateLayout, { passive: true });
  if (typeof ResizeObserver !== 'undefined' && stageEl) {
    const ro = new ResizeObserver(updateLayout);
    ro.observe(stageEl);
  }

  subscribe(() => {
    syncMotionClasses();
  });

  return {
    updateLayout,
    onResize,
    getArtPlaneMetrics,
    planeToStage,
    transitionToSceneImage,
    getLayer,
  };
}

export default {
  initStage,
  updateLayout,
  onResize,
  getArtPlaneMetrics,
  planeToStage,
  transitionToSceneImage,
  syncMotionClasses,
  getLayer,
};
