/**
 * Yellow numbered circular sticker hotspot markers (src/ui/hotspots.js).
 * Coordinates live in the 1024x1536 art plane and map via stage.planeToStage()
 * with safe clamping so markers never clip off-screen on 390x844 or 360x780.
 * Strictly follows Dani's 2-tap rule: tap marker -> card opens -> tap Got it / backdrop -> back.
 */

import { get as getState, markHotspotVisited, subscribe } from '../core/state.js';
import { planeToStage, onResize } from '../stage.js';
import { showHotspotCard, showHomeActionCard, openWindowCard } from './cards.js';
import { t } from '../core/i18n.js';

let layerEl = null;
let activeScene = null;
let onHotspotCustomAction = null;
let onHomeAllVisited = null;
let promptedHomeReady = false;
let layoutRaf = null;

function ensureHotspotBeaconStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp7-hotspot-beacon-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp7-hotspot-beacon-styles';
  style.textContent = `
    .hotspot-btn {
      position: absolute;
    }
    .hotspot-halo {
      position: absolute;
      width: 48px;
      height: 48px;
      border-radius: 50%;
      border: 2px solid var(--ink, #2E2433);
      background: rgba(246, 206, 46, 0.24);
      pointer-events: none;
      animation: wp7HotspotHaloBreath 2.8s ease-in-out infinite;
    }
    /* Strictly <= 1.0 Hz (2.8s = 0.36 Hz) */
    @keyframes wp7HotspotHaloBreath {
      0%, 100% { transform: scale(0.86); opacity: 0.22; }
      50%      { transform: scale(1.12); opacity: 0.68; }
    }
    .hotspot-disc {
      position: relative;
      z-index: 1;
      transition: transform 0.18s cubic-bezier(0.34, 1.56, 0.64, 1), background-color 0.2s ease, box-shadow 0.15s ease;
    }
    .hotspot-btn:active .hotspot-disc {
      transform: translateY(2px) scale(0.92);
    }
    .hotspot-btn.is-visited .hotspot-halo,
    body.calm-mode .hotspot-halo,
    body.a11y-minimal-ui .hotspot-halo,
    body.a11y-low-stim .hotspot-halo {
      animation: none !important;
      opacity: 0 !important;
    }
    body.a11y-minimal-ui .hotspot-disc,
    body.a11y-low-stim .hotspot-disc {
      animation: none !important;
    }
    @media (prefers-reduced-motion: reduce) {
      .hotspot-halo {
        animation: none !important;
        opacity: 0 !important;
      }
    }
  `;
  document.head.appendChild(style);
}

export function setHotspotHandlers({ onAction, onHomeReady } = {}) {
  onHotspotCustomAction = onAction || null;
  onHomeAllVisited = onHomeReady || null;
}

export function setHotspotsForScene(scene) {
  activeScene = scene;
  if (scene?.id === 'home') promptedHomeReady = false;
  renderHotspots();
  // Re-measure once after panel & subbar paint so dynamic clamping is exact
  cancelAnimationFrame(layoutRaf);
  layoutRaf = requestAnimationFrame(() => renderHotspots());
}

function computeSafePadding(isHome, sceneId, panelOpen) {
  const stageEl = document.getElementById('stage');
  const stageRect = stageEl?.getBoundingClientRect();
  if (!stageRect || stageRect.height < 100) {
    return {
      padLeft: 32,
      padRight: 32,
      padTop: 112,
      padBottom: isHome ? 128 : panelOpen ? 320 : 230,
    };
  }

  let padTop = 104;
  const subbarEl = document.getElementById('ui-subbar');
  const topbarEl = document.getElementById('ui-topbar');
  const topAnchor =
    subbarEl && subbarEl.getBoundingClientRect().height > 4 ? subbarEl : topbarEl;
  if (topAnchor) {
    const r = topAnchor.getBoundingClientRect();
    if (r.height > 0) {
      padTop = Math.max(100, Math.ceil(r.bottom - stageRect.top + 24));
    }
  }

  let padBottom = isHome ? 128 : panelOpen ? 300 : 210;
  if (isHome) {
    const hintEl = document.getElementById('ui-stage-hint');
    if (hintEl && !hintEl.hidden) {
      const hr = hintEl.getBoundingClientRect();
      if (hr.height > 0) {
        padBottom = Math.max(120, Math.ceil(stageRect.bottom - hr.top + 26));
      }
    }
  } else {
    const panelEl = document.getElementById('ui-panel');
    const panelBox = panelEl?.querySelector('.panel-shell') || panelEl;
    const somaticBar = document.getElementById('ui-somatic-bar');
    let lowestTop = stageRect.bottom;
    if (panelBox) {
      const pr = panelBox.getBoundingClientRect();
      if (pr.height > 0) lowestTop = Math.min(lowestTop, pr.top);
    }
    if (somaticBar && !somaticBar.hidden) {
      const sr = somaticBar.getBoundingClientRect();
      if (sr.height > 0) lowestTop = Math.min(lowestTop, sr.top);
    }
    if (lowestTop < stageRect.bottom) {
      padBottom = Math.max(110, Math.ceil(stageRect.bottom - lowestTop + 26));
    }
    // Keep markers clear of the illustrated cafeteria tray in scenes 13 & 14
    if (sceneId === 'visit-3200' || sceneId === 'visit-3201') {
      padBottom = Math.max(padBottom, 196);
    }
  }

  // Keep at least a 44px center band so markers stay clear of both top chrome and panel
  const maxPadBottom = Math.max(110, Math.floor(stageRect.height - padTop - 44));
  padBottom = Math.min(padBottom, maxPadBottom);

  return { padLeft: 32, padRight: 32, padTop, padBottom };
}

function separateOverlappingMarkers(positions, bounds) {
  const minDist = 58;
  for (let i = 1; i < positions.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = positions[j];
      const b = positions[i];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        const pushX = dx >= 0 ? minDist - Math.abs(dx) : -(minDist - Math.abs(dx));
        const tryX = Math.max(bounds.minX, Math.min(bounds.maxX, b.x + (Math.abs(dx) < 8 ? minDist : pushX)));
        if (Math.hypot(tryX - a.x, b.y - a.y) >= minDist - 2) {
          b.x = tryX;
        } else {
          // Try shifting up instead
          b.y = Math.max(bounds.minY, Math.min(bounds.maxY, b.y - minDist));
        }
      }
    }
  }
}

export function renderHotspots() {
  if (!layerEl) return;
  if (!activeScene || !Array.isArray(activeScene.hotspots) || activeScene.hotspots.length === 0) {
    layerEl.innerHTML = '';
    return;
  }

  const s = getState();
  const visitedList = s.visitedHotspots?.[activeScene.id] || [];
  const isHome = activeScene.id === 'home';
  const pads = computeSafePadding(isHome, activeScene.id, s.panelOpen);

  const stageEl = document.getElementById('stage');
  const stageW = stageEl?.clientWidth || 390;
  const stageH = stageEl?.clientHeight || 844;
  const bounds = {
    minX: pads.padLeft,
    maxX: Math.max(pads.padLeft, stageW - pads.padRight),
    minY: pads.padTop,
    maxY: Math.max(pads.padTop + 40, stageH - pads.padBottom),
  };

  const positions = activeScene.hotspots.map((hs) =>
    planeToStage(hs.x ?? 512, hs.y ?? 640, pads)
  );
  separateOverlappingMarkers(positions, bounds);

  layerEl.innerHTML = '';

  activeScene.hotspots.forEach((hs, idx) => {
    const num = hs.n ?? idx + 1;
    const isVisited = visitedList.includes(hs.id);
    const pos = positions[idx];

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `hotspot-btn${isVisited ? ' is-visited' : ''}`;
    btn.style.left = `${pos.x.toFixed(1)}px`;
    btn.style.top = `${pos.y.toFixed(1)}px`;
    btn.dataset.hotspotId = hs.id;
    btn.setAttribute('aria-label', `${num}. ${hs.label || ''}${isVisited ? ' (viewed)' : ''}`);
    btn.innerHTML = `<span class="hotspot-halo" aria-hidden="true"></span><span class="hotspot-disc" aria-hidden="true">${isVisited ? '✓' : num}</span>`;

    btn.addEventListener('click', () => {
      markHotspotVisited(activeScene.id, hs.id);
      renderHotspots();

      if (hs.action && typeof onHotspotCustomAction === 'function') {
        const handled = onHotspotCustomAction(hs, activeScene);
        if (handled) return;
      }

      if (hs.action && activeScene.id === 'home') {
        const handled = showHomeActionCard(hs.action, () => {
          checkHomeAllVisited();
        });
        if (handled) return;
      }

      showHotspotCard(hs);
    });

    layerEl.appendChild(btn);
  });
}

function checkHomeAllVisited() {
  if (!activeScene || activeScene.id !== 'home' || promptedHomeReady) return;
  const visited = getState().visitedHotspots?.home || [];
  const allIds = (activeScene.hotspots || []).map((h) => h.id);
  if (allIds.length > 0 && allIds.every((id) => visited.includes(id))) {
    promptedHomeReady = true;
    openWindowCard({
      title: t('panel.readyToGo'),
      bodyHtml: `
        <p style="margin:0 0 14px; font-weight:600;">${t('panel.readyToGo')}</p>
        <div class="cta-stack">
          <button type="button" class="btn btn-primary btn-block" data-home-go="1">${t('panel.readyLeave')}</button>
          <button type="button" class="btn btn-soft btn-block" data-close-card="1">${t('panel.readyStay')}</button>
        </div>
      `,
      onMount: (body, close) => {
        body.querySelector('[data-home-go]')?.addEventListener('click', () => {
          close();
          if (typeof onHomeAllVisited === 'function') onHomeAllVisited();
        });
      },
    });
  }
}

export function initHotspots() {
  ensureHotspotBeaconStyles();
  layerEl = document.getElementById('layer-hotspots');
  onResize(() => renderHotspots());
  subscribe(() => renderHotspots());
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(layoutRaf);
      layoutRaf = requestAnimationFrame(() => renderHotspots());
    });
    const panelEl = document.getElementById('ui-panel');
    const hintEl = document.getElementById('ui-stage-hint');
    const subbarEl = document.getElementById('ui-subbar');
    if (panelEl) ro.observe(panelEl);
    if (hintEl) ro.observe(hintEl);
    if (subbarEl) ro.observe(subbarEl);
  }
  return { setHotspotsForScene, renderHotspots, setHotspotHandlers };
}

export default { initHotspots, setHotspotsForScene, renderHotspots, setHotspotHandlers };
