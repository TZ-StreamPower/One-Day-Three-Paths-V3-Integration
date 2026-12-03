/**
 * Hardware-Accelerated Canvas2D Entities Layer Controller (WP5: src/entities/index.js).
 * Exports init({ bus, state, i18n, scenes, modes, stage, hands, engine })
 * Renders illustrated sprite-frame pedestrians and scene-specific activities onto
 * a single 1024x1536 <canvas class="entities-canvas"> inside #layer-entities,
 * sorted by foot y ascending, capped at <= 14 entities, with preloaded/decoded bitmaps,
 * zero moving vehicles, Calm/reduced-motion stillness, and "off" clearing.
 */

import { on as defaultOn } from '../core/bus.js';
import stateApi from '../core/state.js';
import { PLANE_W, PLANE_H } from './walkmath.js';
import {
  SCENE_LIGHTING,
  getSceneLighting,
  preloadSpriteFrames,
  drawEntity,
  describeEntityRender,
} from './parts.js';
export { SCENE_LIGHTING, getSceneLighting };
import { createSimulation } from './sim.js';

let indexPromise = null;
const walkmapCache = new Map();

let ctxRef = null;
let containerEl = null;
let canvasEl = null;
let ctx2d = null;

let currentSceneId = null;
let currentSceneMeta = null;
let currentWalkmap = null;
let sim = null;
let testOverrides = null;

let rafId = null;
let lastFrameMs = 0;
let unsubs = [];
let leaves = [];

let lastRenderStats = {
  sceneId: null,
  isCalm: false,
  canvasReady: false,
  count: 0,
  renderMs: 0,
  entities: [],
};

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export async function getWalkmapIndex() {
  if (!indexPromise) {
    indexPromise = fetch('./walkmaps/index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .catch(() => null);
  }
  return indexPromise;
}

export async function loadWalkmap(sceneId) {
  if (!sceneId || sceneId === 'home') return null;
  if (walkmapCache.has(sceneId)) return walkmapCache.get(sceneId);

  const idx = await getWalkmapIndex();
  const file = idx?.byId?.[sceneId] || `${sceneId}.json`;
  const url = `./walkmaps/${file}`;

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    walkmapCache.set(sceneId, data);
    if (data?.id) walkmapCache.set(data.id, data);
    if (data?.sceneId) walkmapCache.set(data.sceneId, data);
    return data;
  } catch {
    return null;
  }
}

function ensureCanvas() {
  containerEl = document.getElementById('layer-entities');
  if (!containerEl) return null;
  containerEl.style.pointerEvents = 'none';

  if (!canvasEl || !containerEl.contains(canvasEl)) {
    containerEl.innerHTML = '';
    canvasEl = document.createElement('canvas');
    canvasEl.width = PLANE_W;
    canvasEl.height = PLANE_H;
    canvasEl.className = 'entities-canvas';
    canvasEl.setAttribute('aria-hidden', 'true');
    canvasEl.style.cssText =
      'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;';
    containerEl.appendChild(canvasEl);
    ctx2d = canvasEl.getContext('2d');
  }
  return ctx2d;
}

function stopLoop() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  lastFrameMs = 0;
}

export function clear() {
  stopLoop();
  sim = null;
  leaves = [];
  if (ctx2d) {
    ctx2d.clearRect(0, 0, PLANE_W, PLANE_H);
  }
  lastRenderStats = {
    sceneId: currentSceneId,
    isCalm: false,
    canvasReady: Boolean(ctx2d),
    count: 0,
    renderMs: 0,
    entities: [],
  };
}

function getEffectiveConfig() {
  const s = (ctxRef?.state?.get || stateApi.get)();
  const isCalm =
    testOverrides?.isCalm ??
    (s.settings?.preset === 'calm' || prefersReducedMotion());

  const densitySetting = s.settings?.effects?.density;
  const densityOn = densitySetting ? densitySetting.on !== false : true;
  const densityIntensity = densitySetting ? Number(densitySetting.intensity ?? 0.7) : 0.7;

  let densityLevel = testOverrides?.densityLevel || s.density || 'normal';
  if (!testOverrides?.densityLevel) {
    if (s.departure === 'early' && (currentSceneMeta?.chapter ?? 1) === 1 && densityLevel === 'normal') {
      densityLevel = 'quiet';
    }
    if (s.flags?.waitedCafe && (currentSceneId === 'visit-3199' || currentSceneId === 'visit-3201')) {
      densityLevel = 'quiet';
    }
    if (isCalm && densityLevel === 'busy') {
      densityLevel = 'normal';
    }
  }

  return {
    isCalm,
    densityOn,
    densityLevel,
    densityFactor: testOverrides?.densityLevel
      ? 1.0
      : densityOn
      ? Math.max(0.35, Math.min(1.25, densityIntensity / 0.7))
      : 0,
    paused: Boolean(s.paused),
  };
}

function setupAmbientLeaves() {
  // Handled cleanly by src/atmosphere.js beneath #layer-entities
  leaves = [];
}

function updateAndDrawLeaves() {
  // Handled by src/atmosphere.js
}

function renderFrame(dtForLeaves = 0) {
  const ctx = ensureCanvas();
  if (!ctx || !sim || !sim.enabled) return;

  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  ctx.clearRect(0, 0, PLANE_W, PLANE_H);

  updateAndDrawLeaves(ctx, dtForLeaves);

  const active = sim.getEntities();
  const sorted = [...active].sort((a, b) => a.y - b.y || a.id - b.id);
  const described = new Array(sorted.length);
  const lighting = getSceneLighting(currentSceneId);
  const calmMode = Boolean(sim.isCalm);

  for (let i = 0; i < sorted.length; i++) {
    const ent = sorted[i];
    drawEntity(ctx, ent, lighting, calmMode);
    described[i] = describeEntityRender(ent);
  }

  const elapsed = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
  lastRenderStats = {
    sceneId: currentSceneId,
    isCalm: Boolean(sim.isCalm),
    canvasReady: true,
    count: sorted.length,
    renderMs: Number(elapsed.toFixed(3)),
    entities: described,
  };
}

export function step(dt = 0.033) {
  if (!sim || !sim.enabled) return [];
  const entities = sim.step(dt);
  renderFrame(dt);
  return entities;
}

function tick(nowMs) {
  rafId = requestAnimationFrame(tick);
  const cfg = getEffectiveConfig();
  if (cfg.paused || !sim || !sim.enabled) {
    lastFrameMs = nowMs;
    return;
  }
  if (!lastFrameMs) lastFrameMs = nowMs;
  const dt = Math.min(0.04, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  step(dt);
}

function rebuildSimulation() {
  clear();
  if (!currentSceneId || currentSceneId === 'home' || !currentWalkmap) return;

  const cfg = getEffectiveConfig();
  if (
    currentSceneMeta?.entities === 'off' ||
    currentWalkmap.entities === 'off' ||
    !cfg.densityOn ||
    cfg.densityFactor <= 0
  ) {
    return;
  }

  ensureCanvas();
  sim = createSimulation(currentWalkmap, {
    sceneId: currentSceneId,
    sceneEntities: currentSceneMeta?.entities,
    densityLevel: cfg.densityLevel,
    densityFactor: cfg.densityFactor,
    isCalm: cfg.isCalm,
  });

  if (!sim.enabled) {
    clear();
    return;
  }

  setupAmbientLeaves(currentSceneId, cfg.isCalm);
  sim.step(0.016);
  renderFrame(0);

  lastFrameMs = 0;
  rafId = requestAnimationFrame(tick);
}

async function handleSceneEnter(detail) {
  const sid = detail?.sceneId || detail?.scene?.id || null;
  currentSceneId = sid;
  currentSceneMeta = detail?.scene || null;
  currentWalkmap = null;

  if (!sid || sid === 'home' || currentSceneMeta?.entities === 'off') {
    clear();
    return;
  }

  const wm = await loadWalkmap(sid);
  if (currentSceneId !== sid) return;
  currentWalkmap = wm;
  rebuildSimulation();
}

export function setTestConfig(overrides = null) {
  testOverrides = overrides;
  rebuildSimulation();
}

export function getEntities() {
  return sim ? [...sim.getEntities()] : [];
}

export function getSimulation() {
  return sim;
}

export function getRenderStats() {
  return {
    ...lastRenderStats,
    entities: lastRenderStats.entities.map((e) => ({ ...e })),
  };
}

const OUTDOOR_VISITOR_SCENES = new Set([
  'station',
  'station-stairs',
  'station-subway-entry',
  'station-subway-corridor',
  'station-ticket-hall',
  'construction-dog',
  'aquatics',
  'aquatics-matchday',
  'westfield',
]);

const MIXED_CAMPUS_APPROACH_SCENES = new Set([
  'visit-3189',
  'visit-3191',
  'visit-3192',
  'visit-3193',
  'visit-3194',
  'visit-3207',
]);

const FAMILY_SCENES = new Set([
  'westfield',
  'aquatics',
  'aquatics-matchday',
  'station',
  'station-ticket-hall',
]);

function mapEntityToVoiceRole(ent, sceneId, groupMemberRank = 0, groupSize = 1) {
  const act = String(ent.activity || '').toLowerCase();
  const anchorId = String(ent.anchorId || '').toLowerCase();
  const app = ent.appearance || {};

  if (act === 'steward-stop-go' || anchorId.includes('steward')) return 'steward';
  if (act === 'hi-vis-staff' || app.hiVis || anchorId.includes('worker')) return 'worker';
  if (act === 'lecturer' || act === 'ta-patrol' || anchorId.includes('lecturer')) return 'lecturer';
  if (
    act === 'staff-serve' ||
    act === 'staff-till' ||
    act === 'staff-desk' ||
    app.staff ||
    ent.pose === 'counter-work' ||
    anchorId.includes('staff')
  ) {
    return 'staff';
  }
  if (anchorId.includes('kid') || anchorId.includes('child') || act.includes('kid')) return 'kid';
  if (anchorId.includes('parent') || act.includes('parent')) return 'parent';
  if (act === 'dog-walk') return 'visitor';

  // Deterministic parent/kid pair in family-heavy scenes so kid & parent lines pan to visible pairs
  if (FAMILY_SCENES.has(sceneId) && ent.kind === 'walker' && groupSize >= 2 && (ent.groupId % 3 === 1)) {
    if (groupMemberRank === 0) return 'parent';
    if (groupMemberRank === 1) return 'kid';
  }

  if (OUTDOOR_VISITOR_SCENES.has(sceneId)) return 'visitor';
  if (MIXED_CAMPUS_APPROACH_SCENES.has(sceneId)) {
    return ent.id % 2 === 0 ? 'visitor' : 'student';
  }
  return 'student';
}

/**
 * Snapshot of active visible animated entities for v2.1 Ambient Voices spatialization.
 * Returns { sceneId, speakers: [{ id, role, x, y, normX, depth, moving }] }.
 */
export function getSpeakersSnapshot() {
  const sceneId = currentSceneId || null;
  if (!sim || !sim.enabled) {
    return { sceneId, speakers: [] };
  }
  const entities = sim.getEntities();
  const groupCounts = new Map();
  const groupSeen = new Map();
  for (const ent of entities) {
    if (ent.kind === 'walker' && ent.groupId != null) {
      groupCounts.set(ent.groupId, (groupCounts.get(ent.groupId) || 0) + 1);
    }
  }

  const speakers = entities.map((ent) => {
    const x = Number.isFinite(ent.x) ? ent.x : 512;
    const y = Number.isFinite(ent.y) ? ent.y : 1000;
    const normX = Math.max(-1, Math.min(1, (x / 1024) * 2 - 1));
    const depth = Math.max(0, Math.min(1, 1 - (y - 500) / 1000));
    const speedMag = Math.hypot(ent.vx || 0, ent.vy || 0);
    const moving = Boolean(
      ent.kind === 'walker' &&
        !sim.isCalm &&
        ((ent.walkStride ?? 1) > 0.05) &&
        (speedMag > 1 || (ent.speed || 0) > 0)
    );

    let rank = 0;
    let size = 1;
    if (ent.kind === 'walker' && ent.groupId != null) {
      rank = groupSeen.get(ent.groupId) || 0;
      groupSeen.set(ent.groupId, rank + 1);
      size = groupCounts.get(ent.groupId) || 1;
    }

    return {
      id: ent.id,
      role: mapEntityToVoiceRole(ent, sceneId, rank, size),
      x: Math.round(x),
      y: Math.round(y),
      normX: Number(normX.toFixed(3)),
      depth: Number(depth.toFixed(3)),
      moving,
    };
  });

  return { sceneId, speakers };
}

export async function init(context = {}) {
  ctxRef = context;
  for (const fn of unsubs) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
  unsubs = [];

  ensureCanvas();
  preloadSpriteFrames(() => {
    if (sim && sim.enabled) renderFrame(0);
  });
  await getWalkmapIndex();

  const subscribeBus = context?.bus?.on || defaultOn;
  const subscribeState = context?.state?.subscribe || stateApi.subscribe;

  unsubs.push(
    subscribeBus('scene:enter', (detail) => {
      handleSceneEnter(detail);
    })
  );
  unsubs.push(
    subscribeBus('scene:exit', () => {
      currentSceneId = null;
      currentWalkmap = null;
      clear();
    })
  );
  unsubs.push(
    subscribeBus('density:changed', () => {
      if (currentSceneId && currentWalkmap) rebuildSimulation();
    })
  );
  unsubs.push(
    subscribeBus('settings:changed', ({ path }) => {
      if (!path || path === 'preset' || path.startsWith('effects.density')) {
        if (currentSceneId && currentWalkmap) rebuildSimulation();
      }
    })
  );

  let prevPreset = (context?.state?.get || stateApi.get)().settings?.preset;
  let prevDensityOn = (context?.state?.get || stateApi.get)().settings?.effects?.density?.on;
  let prevDensityVal = (context?.state?.get || stateApi.get)().settings?.effects?.density?.intensity;
  unsubs.push(
    subscribeState((snap) => {
      const nextPreset = snap.settings?.preset;
      const nextOn = snap.settings?.effects?.density?.on;
      const nextVal = snap.settings?.effects?.density?.intensity;
      if (nextPreset !== prevPreset || nextOn !== prevDensityOn || nextVal !== prevDensityVal) {
        prevPreset = nextPreset;
        prevDensityOn = nextOn;
        prevDensityVal = nextVal;
        if (currentSceneId && currentWalkmap) rebuildSimulation();
      }
    })
  );

  const activeSnap = (context?.state?.get || stateApi.get)();
  if (activeSnap?.sceneId && activeSnap.sceneId !== 'home') {
    const activeScene = context?.engine?.getCurrentScene?.() || null;
    await handleSceneEnter({ sceneId: activeSnap.sceneId, scene: activeScene });
  }

  return {
    init,
    step,
    clear,
    loadWalkmap,
    getWalkmapIndex,
    getEntities,
    getSimulation,
    getRenderStats,
    getSpeakersSnapshot,
    setTestConfig,
  };
}

export default {
  init,
  step,
  clear,
  loadWalkmap,
  getWalkmapIndex,
  getEntities,
  getSimulation,
  getRenderStats,
  getSpeakersSnapshot,
  setTestConfig,
};
