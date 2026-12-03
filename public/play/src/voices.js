/**
 * Ambient Voices (Overheard) Engine (src/voices.js — v2.1).
 *
 * Implements ADDENDUM_ambient_voices.md (§2.1–§2.10, §3):
 *  - Lazy-loads content/voices.json and assets/audio/voices/manifest.json
 *    with real-recording override priority and Web Audio -> Web Speech -> subtitle-only fallback.
 *  - Deterministic Mulberry32 PRNG seeded via ?seed= and Poisson-like scheduler
 *    with no-repeat-before-exhaustion per scene + global recency weight decay.
 *  - Entity-bound spatialization (StereoPannerNode + distance lowpass + continuous tracking
 *    via entities.getSpeakersSnapshot()) plus PA megaphone & single-ear phone EQ.
 *  - Granular spliced babble bed (120-300ms Hann-windowed grains from distinct scene lines
 *    at Load >= 4 / Dramatic >= 3; never in Calm preset).
 *  - Directional subtitle chips (#layer-voice-chips, max 3, bilingual/zh/off, Clear Text protection,
 *    Example badge, unwritten-rule note_zh).
 *  - Non-timed, non-penalizing Directed Speech mini-interaction (.voice-dir-card) including
 *    Scene 12's 7-step barista flow, deliberate-press "Practice" speech preview,
 *    "Sorry, could you say that again?" slow clear repeat, and "(Nod / gesture)".
 *  - Rolling 30-entry "What I Heard" log modal (openHeardLog()) with clear click-to-replay.
 *  - Emergency/Calm/Off fadeout <= 150ms.
 */

import { on as defaultOn, emit as defaultEmit } from './core/bus.js';
import { get as defaultGetState, subscribe as defaultSubscribe } from './core/state.js';
import { getLang as defaultGetLang } from './core/i18n.js';
import { openWindowCard } from './ui/cards.js';

const VOICES_JSON_URL = './content/voices.json';
const MANIFEST_JSON_URL = './assets/audio/voices/manifest.json';

const ROLE_LABELS = {
  staff: { en: 'Staff', zh: '工作人员' },
  student: { en: 'Student', zh: '同学' },
  visitor: { en: 'Passer-by', zh: '路人' },
  kid: { en: 'Child', zh: '孩子' },
  parent: { en: 'Parent', zh: '家长' },
  worker: { en: 'Worker', zh: '施工/维修' },
  lecturer: { en: 'Lecturer', zh: '老师' },
  steward: { en: 'Steward', zh: '引导员' },
  pa: { en: 'Announcement', zh: '广播' },
  friend: { en: 'Jo', zh: 'Jo' },
};

const HELPER_TIP = {
  en: 'What people around you can do: Give extra time · Speak a little slower and shorter · Repeat calmly · Accept pointing, notes, or a phone screen.',
  zh: '身边的人可以怎么做：给对方足够的时间 · 说得慢一点、短一点 · 可以重复一遍 · 接受手指、便条或手机屏幕。',
};

const REPEAT_FALLBACK = {
  en: 'No rush. Take your time — I can say that again slowly.',
  zh: '不着急，慢慢来——我可以再慢一点说一遍。',
};

let busApi = { on: defaultOn, emit: defaultEmit };
let stateApi = { get: defaultGetState, subscribe: defaultSubscribe };
let i18nApi = { getLang: defaultGetLang };
let engineApi = null;

let voicesDb = null;
let manifestDb = null;
let loadDataPromise = null;

const bufferCache = new Map(); // `${sceneId}/${lineId}` -> AudioBuffer
const rawBufferCache = new Map(); // `${sceneId}/${lineId}` -> ArrayBuffer (pre-unlock cache)
const loadingKeys = new Set();

// PRNG state
let initialSeedStr = '';
let prngState = 1;

// Playback & scheduling state
let currentSceneId = null;
let currentSceneData = null;
let schedulerTimer = null;
let panTrackTimer = null;
let granularTimer = null;
let pairFollowupTimer = null;
let focusDuckUntil = 0;
let emergencyMutedUntil = 0;
let granularBedActive = false;
let lastBinding = null;
let onUnlockGesture = null;

// Active Web Audio voice instances
const activeSources = new Set(); // { source, gainNode, panner, filter, speakerId, startedAt, line }
const activeGrains = new Set(); // { source, gainNode }

// Per-scene exhaustion & global recency tracking
const sceneUsedIds = new Map(); // sceneId -> Set<lineId>
const globalLastPlayed = new Map(); // `${sceneId}/${lineId}` -> timestamp
const lineCooldownUntil = new Map(); // `${sceneId}/${lineId}` -> timestamp

// Rolling 30-entry "What I Heard" log
const heardLog = [];
const MAX_HEARD_LOG = 30;

// Directed interaction & chips state
let chipsLayerEl = null;
let activeChips = []; // { uid, el, timer }
let dirBarEl = null;
let activeDirectedLine = null;
let directedBaristaStep = 0;

let initialized = false;
const unsubscribers = [];

// ---------------------------------------------------------------------------
// Deterministic Mulberry32 PRNG
// ---------------------------------------------------------------------------
function hashSeedString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 || 1;
}

function initPrng(seedParam) {
  let s = seedParam;
  if (!s && typeof window !== 'undefined') {
    try {
      s = new URLSearchParams(window.location.search).get('seed');
    } catch {
      // ignore
    }
  }
  if (!s) {
    s = String(Math.floor(Math.random() * 900000) + 100000);
  }
  initialSeedStr = String(s);
  prngState = hashSeedString(initialSeedStr);
}

function rand() {
  let t = (prngState += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randRange(min, max) {
  return min + rand() * (max - min);
}

// ---------------------------------------------------------------------------
// Helpers & Peer Adapters
// ---------------------------------------------------------------------------
function getLang() {
  return i18nApi.getLang ? i18nApi.getLang() : (stateApi.get()?.lang || 'en-GB');
}

function isZh() {
  return getLang() === 'zh-CN';
}

function isCalmPreset(snap = stateApi.get()) {
  return snap?.settings?.preset === 'calm';
}

function isDramaticPreset(snap = stateApi.get()) {
  const p = snap?.settings?.preset;
  return p === 'dramatic' || p === 'strong';
}

function getVoicesSettings(snap = stateApi.get()) {
  const settings = {
    on: true,
    density: 'standard',
    subtitleMode: isZh() ? 'bilingual' : 'en',
    showUnwrittenNotes: true,
    showHeardEntry: true,
    ...(snap?.settings?.voices || {}),
  };
  // The English interface keeps all voice UI English, even when an older saved
  // preference was bilingual or Chinese. The explicit Off choice still applies.
  if (!isZh() && settings.subtitleMode !== 'off') settings.subtitleMode = 'en';
  return settings;
}

function isVoicesAudible(snap = stateApi.get()) {
  const vs = getVoicesSettings(snap);
  if (!vs.on) return false;
  if (snap?.settings?.volume?.muted) return false;
  if ((snap?.settings?.volume?.voices ?? 0.75) <= 0.01) return false;
  if (snap?.somatic?.emergencyFade || Date.now() < emergencyMutedUntil) return false;
  return true;
}

function getAudioPlugin() {
  try {
    return (
      engineApi?.getPlugins?.()?.audio ||
      (typeof window !== 'undefined' ? window.__UCL_EAST_GAME__?.plugins?.audio : null)
    );
  } catch {
    return null;
  }
}

function getEntitiesPlugin() {
  try {
    return (
      engineApi?.getPlugins?.()?.entities ||
      (typeof window !== 'undefined' ? window.__UCL_EAST_GAME__?.plugins?.entities : null)
    );
  } catch {
    return null;
  }
}

function getVoicesBusAdapter() {
  const audioMod = getAudioPlugin();
  const busObj = audioMod?.getVoicesBus?.();
  if (!busObj) return null;
  const nodes = typeof busObj.getNodes === 'function' ? busObj.getNodes() : {};
  return {
    ensureReady: () => {
      if (typeof busObj.ensureReady === 'function') return busObj.ensureReady();
      return busObj.ctx || nodes.ctx || null;
    },
    getCtx: () => busObj.ctx || nodes.ctx || null,
    getInputNode: () => busObj.inputNode || nodes.inputNode || null,
    getReverbSend: () =>
      (typeof busObj.getReverbSend === 'function' ? busObj.getReverbSend() : null) ||
      busObj.reverbSend ||
      nodes.reverbSend ||
      null,
    getSceneAcoustics: (sid) =>
      typeof busObj.getSceneAcoustics === 'function'
        ? busObj.getSceneAcoustics(sid)
        : { type: 'outdoor', reverbWet: 0.14, lowpassNearHz: 13000, lowpassFarHz: 3200 },
    setGranularBedActive: (active) => {
      if (typeof busObj.setGranularBedActive === 'function') {
        busObj.setGranularBedActive(Boolean(active));
      }
    },
  };
}

function getSpeakersSnapshot() {
  const entMod = getEntitiesPlugin();
  if (entMod && typeof entMod.getSpeakersSnapshot === 'function') {
    return entMod.getSpeakersSnapshot() || { sceneId: currentSceneId, speakers: [] };
  }
  return { sceneId: currentSceneId, speakers: [] };
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRole(role) {
  const entry = ROLE_LABELS[role] || { en: role || 'Voice', zh: role || '人声' };
  return isZh() ? entry.zh : entry.en;
}

function formatTimeStr(ts = Date.now()) {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

// ---------------------------------------------------------------------------
// Styles & DOM Mounts
// ---------------------------------------------------------------------------
function injectFallbackStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp9-voices-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp9-voices-styles';
  style.textContent = `
    #layer-voice-chips {
      position: relative;
      z-index: 77;
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 5px;
      padding: 4px 12px;
      pointer-events: none;
      margin-top: auto;
    }
    #layer-voice-chips:empty {
      display: none;
    }
    .voice-chip {
      pointer-events: auto;
      max-width: min(320px, 86%);
      background: rgba(255, 248, 236, 0.94);
      color: #2E2433;
      border: 2px solid #2E2433;
      border-radius: 14px;
      padding: 6px 11px;
      box-shadow: 0 2px 0 #2E2433;
      font-size: 0.78rem;
      line-height: 1.3;
      transition: opacity 280ms ease, transform 280ms ease;
    }
    .voice-chip.pos-left   { align-self: flex-start; }
    .voice-chip.pos-center { align-self: center; }
    .voice-chip.pos-right  { align-self: flex-end; }
    .voice-chip.is-leaving { opacity: 0; transform: translateY(-4px); }
    .voice-chip.is-fragmented { border-style: dashed; opacity: 0.88; }
    .voice-chip-head {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
      margin-bottom: 2px;
    }
    .voice-chip-role {
      font-size: 0.68rem;
      font-weight: 800;
      background: #EDE8FA;
      border: 1.5px solid #2E2433;
      border-radius: 999px;
      padding: 0 6px;
    }
    .voice-chip-example {
      font-size: 0.65rem;
      font-weight: 800;
      background: #FFF0BE;
      border: 1.5px solid #2E2433;
      border-radius: 999px;
      padding: 0 6px;
    }
    .voice-chip-en { font-weight: 800; font-size: 0.78rem; }
    .voice-chip-zh { font-weight: 600; font-size: 0.73rem; opacity: 0.88; }
    .voice-chip-note {
      margin-top: 3px;
      font-size: 0.69rem;
      font-weight: 700;
      background: #E4F6FA;
      border: 1.5px solid #2E2433;
      border-radius: 8px;
      padding: 2px 6px;
    }
    .voice-chip-reply-btn {
      margin-top: 4px;
      min-height: 44px;
      padding: 6px 12px;
      background: #F6CE2E;
      color: #2E2433;
      border: 2px solid #2E2433;
      border-radius: 999px;
      font-family: inherit;
      font-size: 0.75rem;
      font-weight: 800;
      cursor: pointer;
    }

    #ui-voice-dir-bar,
    .voice-dir-bar {
      position: relative;
      pointer-events: auto;
      z-index: 79;
      padding: 4px 10px;
    }
    #ui-voice-dir-bar[hidden] {
      display: none !important;
    }
    .voice-dir-card {
      pointer-events: auto;
      background: #FFF8EC;
      color: #2E2433;
      border: 3px solid #2E2433;
      border-radius: 16px;
      box-shadow: 0 4px 0 #2E2433;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 44dvh;
      overflow-y: auto;
    }
    .voice-dir-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .voice-dir-close {
      min-width: 44px;
      min-height: 44px;
      border: 2px solid #2E2433;
      border-radius: 999px;
      background: #EDE8FA;
      color: #2E2433;
      font-weight: 800;
      font-size: 0.85rem;
      cursor: pointer;
    }
    .voice-dir-replies {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .voice-dir-reply-row {
      display: flex;
      align-items: stretch;
      gap: 6px;
    }
    .voice-dir-reply-btn {
      flex: 1;
      min-height: 44px;
      text-align: left;
      padding: 7px 11px;
      background: #FFFDF8;
      color: #2E2433;
      border: 2px solid #2E2433;
      border-radius: 12px;
      box-shadow: 0 2px 0 #2E2433;
      font-family: inherit;
      font-size: 0.8rem;
      font-weight: 800;
      cursor: pointer;
    }
    .voice-dir-reply-btn.is-repeat { background: #E4F6FA; }
    .voice-dir-reply-btn.is-gesture { background: #EDE8FA; }
    .voice-dir-practice-btn {
      min-width: 44px;
      min-height: 44px;
      padding: 6px 10px;
      background: #F6CE2E;
      color: #2E2433;
      border: 2px solid #2E2433;
      border-radius: 12px;
      box-shadow: 0 2px 0 #2E2433;
      font-family: inherit;
      font-size: 0.72rem;
      font-weight: 800;
      cursor: pointer;
      white-space: nowrap;
    }
    .voice-dir-tip {
      font-size: 0.72rem;
      font-weight: 700;
      background: #DDF2E7;
      border: 1.5px solid #2E2433;
      border-radius: 10px;
      padding: 6px 8px;
    }

    .heard-log-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 58dvh;
      overflow-y: auto;
      padding-bottom: 4px;
    }
    .heard-log-item {
      flex-shrink: 0;
      width: 100%;
      min-height: 44px;
      text-align: left;
      background: #FFFDF8;
      color: #2E2433;
      border: 2px solid #2E2433;
      border-radius: 12px;
      padding: 8px 10px;
      box-shadow: 0 2px 0 #2E2433;
      cursor: pointer;
      font-family: inherit;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .heard-log-item.is-selected {
      background: #FFF4DC;
      border-color: #2F8F8A;
    }
    .heard-log-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.7rem;
      font-weight: 800;
      opacity: 0.78;
    }
  `;
  document.head.appendChild(style);
}

function ensureDomMounts() {
  if (typeof document === 'undefined') return;
  const uiLayer = document.getElementById('layer-ui');
  if (!uiLayer) return;

  chipsLayerEl = document.getElementById('layer-voice-chips');
  if (!chipsLayerEl) {
    chipsLayerEl = document.createElement('div');
    chipsLayerEl.id = 'layer-voice-chips';
    chipsLayerEl.setAttribute('aria-live', 'polite');
    const somatic = document.getElementById('ui-somatic-bar');
    const panel = document.getElementById('ui-panel');
    if (somatic && somatic.parentNode === uiLayer) {
      uiLayer.insertBefore(chipsLayerEl, somatic);
    } else if (panel && panel.parentNode === uiLayer) {
      uiLayer.insertBefore(chipsLayerEl, panel);
    } else {
      uiLayer.appendChild(chipsLayerEl);
    }
  }

  dirBarEl = document.getElementById('ui-voice-dir-bar');
  if (!dirBarEl) {
    dirBarEl = document.createElement('div');
    dirBarEl.id = 'ui-voice-dir-bar';
    dirBarEl.className = 'voice-dir-bar';
    dirBarEl.hidden = true;
    const panel = document.getElementById('ui-panel');
    if (panel && panel.parentNode === uiLayer) {
      uiLayer.insertBefore(dirBarEl, panel);
    } else {
      uiLayer.appendChild(dirBarEl);
    }
  }
}

// ---------------------------------------------------------------------------
// Data & Lazy Audio Buffer Loading
// ---------------------------------------------------------------------------
async function loadDatabases() {
  if (voicesDb) return;
  if (loadDataPromise) return loadDataPromise;

  loadDataPromise = (async () => {
    try {
      const res = await fetch(VOICES_JSON_URL, { cache: 'no-cache' });
      if (res.ok) {
        voicesDb = await res.json();
      }
    } catch {
      voicesDb = null;
    }

    try {
      const mRes = await fetch(MANIFEST_JSON_URL, { cache: 'no-cache' });
      if (mRes.ok) {
        manifestDb = await mRes.json();
      }
    } catch {
      manifestDb = null;
    }
  })();

  return loadDataPromise;
}

function normalizeVoiceFileUrl(p) {
  if (!p || typeof p !== 'string') return null;
  if (p.startsWith('./') || p.startsWith('/')) return p;
  if (p.startsWith('assets/')) return `./${p}`;
  return `./assets/audio/voices/${p}`;
}

function getAudioFileUrlForLine(sceneId, lineId) {
  const key = `${sceneId}/${lineId}`;
  const entry = manifestDb?.lines?.[key];
  if (!entry) return null;
  // Real-recording override priority (§2.7 #6): customFile in manifest, else standard file path
  if (entry.customFile) return normalizeVoiceFileUrl(entry.customFile);
  if (entry.file) return normalizeVoiceFileUrl(entry.file);
  return `./assets/audio/voices/${sceneId}/${lineId}.m4a`;
}

async function fetchAndDecodeLine(sceneId, lineId) {
  const key = `${sceneId}/${lineId}`;
  if (bufferCache.has(key)) return bufferCache.get(key);
  if (loadingKeys.has(key)) return null;

  const url = getAudioFileUrlForLine(sceneId, lineId);
  if (!url) return null;

  loadingKeys.add(key);
  try {
    let arrayBuf = rawBufferCache.get(key);
    if (!arrayBuf) {
      const res = await fetch(url);
      if (!res.ok) return null;
      arrayBuf = await res.arrayBuffer();
      rawBufferCache.set(key, arrayBuf);
    }

    const busAdapter = getVoicesBusAdapter();
    const ctx = busAdapter?.ensureReady() || busAdapter?.getCtx();
    if (!ctx) return null;

    // Clone slice because decodeAudioData detaches the ArrayBuffer
    const copy = arrayBuf.slice(0);
    const decoded = await ctx.decodeAudioData(copy);
    bufferCache.set(key, decoded);
    rawBufferCache.delete(key);
    return decoded;
  } catch {
    return null;
  } finally {
    loadingKeys.delete(key);
  }
}

async function preloadSceneBuffers(sceneId) {
  if (!sceneId || !voicesDb) return;
  const sceneObj = voicesDb[sceneId];
  if (!sceneObj || !Array.isArray(sceneObj.lines)) return;

  // Decode up to 16 lines per scene eagerly in small batches so scene switches stay smooth
  const targets = sceneObj.lines.slice(0, 24);
  for (let i = 0; i < targets.length; i += 4) {
    if (currentSceneId !== sceneId && i >= 8) break;
    const batch = targets.slice(i, i + 4);
    await Promise.all(batch.map((line) => fetchAndDecodeLine(sceneId, line.id)));
  }
}

function preloadCurrentAndNext(sceneId) {
  if (!sceneId || !voicesDb) return;
  preloadSceneBuffers(sceneId);

  const allScenes = engineApi?.getModeScenes?.() || engineApi?.getAllScenes?.() || [];
  const idx = allScenes.findIndex((s) => s.id === sceneId);
  if (idx >= 0 && idx + 1 < allScenes.length) {
    const nextId = allScenes[idx + 1].id;
    if (nextId && voicesDb[nextId]) {
      setTimeout(() => {
        if (currentSceneId === sceneId) {
          preloadSceneBuffers(nextId);
        }
      }, 650);
    }
  }
}

// ---------------------------------------------------------------------------
// Load Band & Concurrency Calculations (§2.3)
// ---------------------------------------------------------------------------
function getLoadProfile(snap = stateApi.get()) {
  const load = snap?.load ?? 1;
  const calm = isCalmPreset(snap);
  const dramatic = isDramaticPreset(snap);
  const vs = getVoicesSettings(snap);
  const densityMult = vs.density === 'low' ? 0.65 : vs.density === 'high' ? 1.35 : 1.0;

  if (calm || load < (dramatic ? 3 : 4)) {
    return {
      band: 'calm',
      maxConcurrent: Math.max(1, Math.round(1 * densityMult)),
      intervalMinMs: Math.round(6000 / densityMult),
      intervalMaxMs: Math.round(12000 / densityMult),
      granular: false,
      fragment: false,
      directedDuckDb: -6,
    };
  }

  if (load < (dramatic ? 6 : 7)) {
    const baseMax = dramatic ? 4 : 3;
    return {
      band: 'busy',
      maxConcurrent: Math.max(1, Math.round(baseMax * densityMult)),
      intervalMinMs: Math.round(3000 / densityMult),
      intervalMaxMs: Math.round(6000 / densityMult),
      granular: true,
      granularLayers: dramatic ? 3 : 2,
      fragment: true,
      directedDuckDb: -6,
    };
  }

  const baseMax = dramatic ? 6 : 5;
  return {
    band: 'overload',
    maxConcurrent: Math.max(2, Math.round(baseMax * densityMult)),
    intervalMinMs: Math.round(1000 / densityMult),
    intervalMaxMs: Math.round(3000 / densityMult),
    granular: true,
    granularLayers: dramatic ? 6 : 4,
    fragment: true,
    directedDuckDb: 0, // §2.3: at overload >= 7, background duck for directed speech is 0 dB unless Focus Listen
  };
}

// ---------------------------------------------------------------------------
// Speaker Binding & Spatial Audio Graph (§2.2 & §2.8)
// ---------------------------------------------------------------------------
function resolveSpeakerBinding(line) {
  const { speakers } = getSpeakersSnapshot();
  const visible = Array.isArray(speakers) ? speakers : [];

  if (line.kind === 'pa' || line.source === 'pa') {
    return { kind: 'pa', speakerId: null, normX: 0, depth: 0.25 };
  }
  if (line.kind === 'ph' || line.source === 'phone') {
    return { kind: 'ph', speakerId: null, normX: 0.78, depth: 0.1 };
  }

  // Match visible entity speaker by role
  const roleMatches = visible.filter((sp) => sp.role === line.role);
  if (roleMatches.length > 0) {
    const picked = roleMatches[Math.floor(rand() * roleMatches.length)];
    return {
      kind: 'entity',
      speakerId: picked.id,
      normX: picked.normX,
      depth: picked.depth,
    };
  }

  // Fallback to any visible speaker for general visitor/student/crowd chatter
  if (visible.length > 0 && (line.role === 'student' || line.role === 'visitor' || line.role === 'kid' || line.role === 'parent')) {
    const picked = visible[Math.floor(rand() * visible.length)];
    return {
      kind: 'entity',
      speakerId: picked.id,
      normX: picked.normX,
      depth: picked.depth,
    };
  }

  // Offscreen fallback only when no matching visible speaker exists
  let offX = 0;
  if (typeof line.source === 'string' && line.source.startsWith('offscreen:')) {
    const dir = line.source.split(':')[1];
    offX = dir === 'L' ? -0.78 : dir === 'R' ? 0.78 : 0;
  } else {
    offX = rand() < 0.5 ? -0.72 : 0.72;
  }
  return { kind: 'offscreen', speakerId: null, normX: offX, depth: 0.55 };
}

function updateActiveSpeakerPositions() {
  if (activeSources.size === 0) return;
  const busAdapter = getVoicesBusAdapter();
  const ctx = busAdapter?.getCtx();
  if (!ctx) return;

  const { speakers } = getSpeakersSnapshot();
  if (!Array.isArray(speakers) || speakers.length === 0) return;

  const byId = new Map(speakers.map((s) => [s.id, s]));
  const acoustics = busAdapter.getSceneAcoustics(currentSceneId);
  const now = ctx.currentTime;

  for (const inst of activeSources) {
    if (!inst.speakerId) continue;
    const sp = byId.get(inst.speakerId);
    if (!sp) continue;
    const targetPan = Math.max(-0.9, Math.min(0.9, sp.normX));
    inst.panner.pan.setTargetAtTime(targetPan, now, 0.08);

    const nearHz = acoustics?.lowpassNearHz || 12500;
    const farHz = acoustics?.lowpassFarHz || 2800;
    const lpHz = nearHz - sp.depth * (nearHz - farHz);
    if (inst.filter && inst.filter.type === 'lowpass') {
      inst.filter.frequency.setTargetAtTime(Math.max(1800, lpHz), now, 0.1);
    }
  }
}

function applyGainCapForLoad(baseGain, isDirected, snap = stateApi.get()) {
  const focusOn = Boolean(snap?.somatic?.focusingListen) || Date.now() < focusDuckUntil;
  const profile = getLoadProfile(snap);

  // Note: snap.settings.volume.voices is already applied once on the audio.js voicesGain bus.
  // Avoid multiplying by volVoices a second time here so voices stay clearly audible.
  let mult = 1.0;
  if (focusOn) {
    mult *= isDirected ? 1.35 : 0.28; // +6 dB target / -12 dB others (capped safely below)
  } else if (!isDirected && activeDirectedLine) {
    // At overload >= 7, directedDuckDb is 0 dB (no auto-duck!); at calm/busy -6 dB
    mult *= profile.directedDuckDb === 0 ? 1.0 : 0.55;
  }

  // Keep per-voice playback clearly audible while remaining <= -20 dBFS RMS after master/limiter
  return Math.max(0.08, Math.min(1.12, baseGain * mult));
}

function playDecodedVoiceBuffer(buffer, line, binding, opts = {}) {
  const busAdapter = getVoicesBusAdapter();
  const ctx = busAdapter?.ensureReady() || busAdapter?.getCtx();
  const inputNode = busAdapter?.getInputNode();
  if (!ctx || !inputNode) return false;

  const snap = stateApi.get();
  if (!isVoicesAudible(snap) && !opts.forceAudible) return false;

  const now = ctx.currentTime;
  const source = ctx.createBufferSource();
  source.buffer = buffer;

  // Playback rate & detune (§2.7 #3: 0.92..1.08, ±150 cents, never chipmunk; slower on repeat)
  if (opts.clearReplay || line.kind === 'repeat') {
    source.playbackRate.value = opts.playbackRate || 0.88;
    source.detune.value = 0;
  } else {
    source.playbackRate.value = opts.playbackRate || randRange(0.95, 1.05);
    source.detune.value = randRange(-120, 120);
  }

  // Voice EQ filter (§2.8)
  const acoustics = busAdapter.getSceneAcoustics(currentSceneId);
  const filter = ctx.createBiquadFilter();
  let extraHighpass = null;

  if (binding.kind === 'pa') {
    // PA megaphone bandpass 450-3400 Hz
    extraHighpass = ctx.createBiquadFilter();
    extraHighpass.type = 'highpass';
    extraHighpass.frequency.value = 450;
    filter.type = 'lowpass';
    filter.frequency.value = 3400;
  } else if (binding.kind === 'ph') {
    // Phone narrowband 350-2600 Hz
    extraHighpass = ctx.createBiquadFilter();
    extraHighpass.type = 'highpass';
    extraHighpass.frequency.value = 350;
    filter.type = 'lowpass';
    filter.frequency.value = 2600;
  } else {
    filter.type = 'lowpass';
    const nearHz = acoustics?.lowpassNearHz || 12500;
    const farHz = acoustics?.lowpassFarHz || 2800;
    filter.frequency.value = opts.clearReplay
      ? 14000
      : Math.max(2000, nearHz - binding.depth * (nearHz - farHz));
  }

  const panner = ctx.createStereoPanner();
  panner.pan.value = opts.clearReplay ? 0 : Math.max(-0.9, Math.min(0.9, binding.normX));

  const gainNode = ctx.createGain();
  const depthScale = opts.clearReplay ? 1.0 : 1.0 - binding.depth * 0.28;
  const kindScale = binding.kind === 'ph' ? 0.65 : line.tags?.includes('whisper') ? 0.62 : line.tags?.includes('loud') ? 1.0 : 0.88;
  const targetGain = applyGainCapForLoad(0.92 * depthScale * kindScale, line.kind === 'dir' || opts.clearReplay, snap);

  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.linearRampToValueAtTime(targetGain, now + 0.045);

  if (extraHighpass) {
    source.connect(extraHighpass);
    extraHighpass.connect(filter);
  } else {
    source.connect(filter);
  }
  filter.connect(panner);
  panner.connect(gainNode);
  gainNode.connect(inputNode);

  const reverbSend = busAdapter.getReverbSend();
  if (reverbSend && !opts.clearReplay) {
    const wetScale = ctx.createGain();
    wetScale.gain.value = Math.min(0.45, acoustics?.reverbWet ?? 0.22);
    gainNode.connect(wetScale);
    wetScale.connect(reverbSend);
  }

  const instance = {
    source,
    gainNode,
    panner,
    filter,
    speakerId: binding.speakerId,
    bindingKind: binding.kind,
    startedAt: Date.now(),
    line,
  };
  activeSources.add(instance);

  source.onended = () => {
    activeSources.delete(instance);
    try {
      source.disconnect();
      gainNode.disconnect();
    } catch {
      // ignore
    }
  };

  source.start(now);
  return true;
}

function speakWithWebSpeechFallback(line, snap = stateApi.get()) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  if (!snap?.audioUnlocked) return false;
  if (!isVoicesAudible(snap)) return false;

  try {
    const utter = new SpeechSynthesisUtterance(line.en);
    utter.lang = 'en-GB';
    utter.rate = line.kind === 'repeat' ? 0.84 : 0.98;
    utter.volume = Math.min(0.85, (snap?.settings?.volume?.voices ?? 0.75) * 0.95);
    window.speechSynthesis.speak(utter);
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Granular Spliced Babble Bed (§2.4)
// ---------------------------------------------------------------------------
function createHannCurve(samples = 32) {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    curve[i] = Math.sin((Math.PI * i) / (samples - 1)) ** 2;
  }
  return curve;
}
const HANN_CURVE = createHannCurve(48);

function spawnGranularGrain() {
  const snap = stateApi.get();
  if (!currentSceneId || !isVoicesAudible(snap) || isCalmPreset(snap)) return false;
  const profile = getLoadProfile(snap);
  const busAdapter = getVoicesBusAdapter();
  const ctx = busAdapter?.ensureReady() || busAdapter?.getCtx();
  const inputNode = busAdapter?.getInputNode();
  if (!profile.granular || !ctx || !inputNode) {
    granularBedActive = false;
    busAdapter?.setGranularBedActive(false);
    return false;
  }

  // Gather decoded buffers belonging to current scene
  const sceneBuffers = [];
  for (const [k, buf] of bufferCache.entries()) {
    if (k.startsWith(`${currentSceneId}/`) && buf && buf.duration > 0.35) {
      sceneBuffers.push(buf);
    }
  }

  if (sceneBuffers.length < 2) {
    granularBedActive = false;
    busAdapter.setGranularBedActive(false);
    return false;
  }

  granularBedActive = true;
  busAdapter.setGranularBedActive(true);
  const maxGrains = Math.min(6, profile.granularLayers || 3);
  if (activeGrains.size >= maxGrains) return true;

  // Pick a random decoded line buffer and random 120-300ms slice (non-contiguous -> never a full sentence)
  const buf = sceneBuffers[Math.floor(rand() * sceneBuffers.length)];
  const grainDur = randRange(0.12, 0.28);
  const maxOffset = Math.max(0.05, buf.duration - grainDur - 0.04);
  const offset = randRange(0.02, maxOffset);

  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = randRange(0.93, 1.07);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = randRange(2200, 4800);

  const pan = ctx.createStereoPanner();
  pan.pan.value = randRange(-0.85, 0.85);

  const focusDuck = Boolean(snap?.somatic?.focusingListen) || Date.now() < focusDuckUntil ? 0.25 : 1.0;
  // vol.voices is already applied on audio.js voicesGain; keep grains clearly audible yet <= -22 dBFS combined
  const peak = Math.min(0.42, 0.34 * focusDuck);

  const gain = ctx.createGain();
  const scaledCurve = new Float32Array(HANN_CURVE.length);
  for (let i = 0; i < HANN_CURVE.length; i++) {
    scaledCurve[i] = Math.max(0.0001, HANN_CURVE[i] * peak);
  }
  gain.gain.setValueCurveAtTime(scaledCurve, now, grainDur);

  src.connect(lp);
  lp.connect(pan);
  pan.connect(gain);
  gain.connect(inputNode);

  const grainRec = { source: src, gainNode: gain };
  activeGrains.add(grainRec);
  src.onended = () => {
    activeGrains.delete(grainRec);
    try {
      src.disconnect();
      gain.disconnect();
    } catch {
      // ignore
    }
  };

  src.start(now, offset, grainDur);
  return true;
}

function tickGranularBed() {
  clearTimeout(granularTimer);
  if (!initialized || !currentSceneId) return;

  const snap = stateApi.get();
  const profile = getLoadProfile(snap);
  const busAdapter = getVoicesBusAdapter();

  if (!profile.granular || !isVoicesAudible(snap) || snap?.paused) {
    granularBedActive = false;
    busAdapter?.setGranularBedActive(false);
    granularTimer = setTimeout(tickGranularBed, 900);
    return;
  }

  const ok = spawnGranularGrain();
  const nextMs = ok ? Math.round(randRange(110, 260)) : 800;
  granularTimer = setTimeout(tickGranularBed, nextMs);
}

// ---------------------------------------------------------------------------
// Subtitle Chips & Fragmentation (§2.6)
// ---------------------------------------------------------------------------
function fragmentTextEn(text) {
  const words = String(text || '').trim().split(/\s+/);
  if (words.length <= 3) return `…${words[words.length - 1] || ''}…`;
  const keywords = words.filter((w) =>
    /(pound|pence|receipt|card|cash|please|sorry|train|gate|two|three|five|six|next|stop|go|\?)/i.test(w)
  );
  if (keywords.length >= 2) {
    return `…${keywords[0]}… …${keywords[keywords.length - 1]}`;
  }
  const mid = words[Math.floor(words.length / 2)];
  const tail = words[words.length - 1];
  return `…${mid}… …${tail}`;
}

function fragmentTextZh(text) {
  const s = String(text || '').trim();
  if (s.length <= 5) return `……${s}`;
  const mid = Math.floor(s.length * 0.45);
  return `……${s.slice(mid, Math.min(s.length, mid + 5))}……`;
}

function renderSubtitleChip(line, binding, profile) {
  if (!chipsLayerEl) return;
  const snap = stateApi.get();
  const vs = getVoicesSettings(snap);
  if (vs.subtitleMode === 'off') return;
  if (snap?.somatic?.emergencyFade) return;

  const clearText = Boolean(snap?.settings?.text?.clear);
  const shouldFragment = profile.fragment && line.kind !== 'dir' && line.kind !== 'repeat' && !clearText;

  const enStr = shouldFragment ? fragmentTextEn(line.en) : line.en;
  const zhStr = shouldFragment ? fragmentTextZh(line.zh) : line.zh;

  const posDir = binding.normX < -0.25 ? 'left' : binding.normX > 0.25 ? 'right' : 'center';
  const posClass = `pos-${posDir}`;

  const chip = document.createElement('div');
  chip.className = `voice-chip ${posClass}${shouldFragment ? ' is-fragmented' : ''}`;
  chip.dataset.lineId = line.id;
  chip.dataset.dir = posDir;
  chip.dataset.kind = line.kind || 'bg';

  const showEn = vs.subtitleMode === 'en' || vs.subtitleMode === 'bilingual';
  const showZh = vs.subtitleMode === 'zh' || vs.subtitleMode === 'bilingual';
  const showNote = isZh() && vs.showUnwrittenNotes !== false && Boolean(line.note_zh);
  const exLabel = isZh() ? '示例' : 'Example';
  const replyBtnLabel = isZh() ? '回应' : 'Reply';

  chip.innerHTML = `
    <div class="voice-chip-head">
      <span class="voice-chip-role">${esc(formatRole(line.role))}</span>
      ${line.example ? `<span class="voice-chip-example">${esc(exLabel)}</span>` : ''}
    </div>
    ${showEn ? `<div class="voice-chip-en">${esc(enStr)}</div>` : ''}
    ${showZh ? `<div class="voice-chip-zh">${esc(zhStr)}</div>` : ''}
    ${showNote ? `<div class="voice-chip-note">${esc(line.note_zh)}</div>` : ''}
    ${line.kind === 'dir' ? `<button type="button" class="voice-chip-reply-btn" data-chip-reply="1">${esc(replyBtnLabel)}</button>` : ''}
  `;

  if (line.kind === 'dir') {
    chip.querySelector('[data-chip-reply]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      openDirectedInteraction(line);
    });
  }

  // Enforce max 3 visible chips at once
  while (activeChips.length >= 3) {
    const oldest = activeChips.shift();
    clearTimeout(oldest.timer);
    oldest.el?.remove();
  }

  chipsLayerEl.appendChild(chip);

  const chipObj = { el: chip, timer: null };
  activeChips.push(chipObj);

  chipObj.timer = setTimeout(() => {
    chip.classList.add('is-leaving');
    setTimeout(() => {
      chip.remove();
      activeChips = activeChips.filter((c) => c !== chipObj);
    }, 300);
  }, 3400);
}

function clearChips() {
  for (const c of activeChips) {
    clearTimeout(c.timer);
    c.el?.remove();
  }
  activeChips = [];
  if (chipsLayerEl) chipsLayerEl.innerHTML = '';
}

// ---------------------------------------------------------------------------
// "What I Heard" Rolling 30-Line Log Modal (§2.6)
// ---------------------------------------------------------------------------
function recordHeardEntry(line, sceneId) {
  const t = Date.now();
  const entry = {
    uid: `${sceneId}:${line.id}:${t}`,
    id: line.id,
    sceneId,
    role: line.role,
    kind: line.kind,
    en: line.en,
    zh: line.zh,
    note_zh: line.note_zh || '',
    example: Boolean(line.example),
    voice: line.voice || '',
    t,
    timeStr: formatTimeStr(t),
  };

  heardLog.unshift(entry);
  if (heardLog.length > MAX_HEARD_LOG) {
    heardLog.length = MAX_HEARD_LOG;
  }

  busApi.emit('voices:heard', { entry });
  return entry;
}

export function getHeardLog() {
  return heardLog.map((e) => ({ ...e }));
}

export function openHeardLog() {
  const englishOnly = !isZh();
  const title = isZh() ? '听到的话（最近 30 条）' : 'What I Heard (last 30)';
  const emptyText = isZh()
    ? '当前还没有记录到环境人声。进入校园场景后，听到的话会出现在这里，点击即可清楚重播。'
    : 'No overheard voices recorded yet. Once you enter a scene, lines appear here so you can replay them clearly.';
  const hintText = isZh()
    ? '点击任意一条即可用慢速清晰语音重播，并查看完整中英字幕与规则注释。'
    : 'Tap any line to replay it slowly and clearly.';

  const listHtml =
    heardLog.length === 0
      ? `<p style="font-size:0.9rem; opacity:0.85;">${esc(emptyText)}</p>`
      : `<p style="font-size:0.8rem; opacity:0.82; margin:0 0 8px;">${esc(hintText)}</p>
         <div class="heard-log-list">
           ${heardLog
             .map(
               (item, idx) => `
               <button type="button" class="heard-log-item" data-heard-idx="${idx}">
                 <div class="heard-log-meta">
                   <span>${esc(item.timeStr)}</span>
                   <span class="voice-chip-role">${esc(formatRole(item.role))}</span>
                   ${item.example ? `<span class="voice-chip-example">${isZh() ? '示例' : 'Example'}</span>` : ''}
                   <span style="margin-left:auto;">🔊 ${isZh() ? '重播' : 'Replay'}</span>
                 </div>
                 <div style="font-weight:800; font-size:0.88rem;">${esc(item.en)}</div>
                 ${englishOnly ? '' : `<div style="font-weight:600; font-size:0.82rem; opacity:0.9;">${esc(item.zh)}</div>`}
                 ${
                   !englishOnly && item.note_zh
                     ? `<div class="voice-chip-note">${esc(item.note_zh)}</div>`
                     : ''
                 }
               </button>
             `
             )
             .join('')}
         </div>`;

  openWindowCard({
    title,
    bodyHtml: listHtml,
    onMount: (bodyEl) => {
      bodyEl?.querySelectorAll('[data-heard-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          bodyEl.querySelectorAll('.heard-log-item').forEach((el) => el.classList.remove('is-selected', 'is-playing'));
          btn.classList.add('is-selected', 'is-playing');
          const idx = Number(btn.dataset.heardIdx);
          const item = heardLog[idx];
          if (item) {
            focusDuckUntil = Date.now() + 3500;
            playLineById(item.sceneId, item.id, {
              clearReplay: true,
              playbackRate: 0.94,
              skipLog: true,
              skipChip: true,
              forceAudible: true,
            });
          }
        });
      });
    },
  });
}

// ---------------------------------------------------------------------------
// Directed Speech Mini-Interaction & Scene 12 7-Step Flow (§2.5 & §3)
// ---------------------------------------------------------------------------
function practiceSpeakLine(enText) {
  if (!enText || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(enText);
    utter.lang = 'en-GB';
    utter.rate = 0.92;
    utter.volume = 0.75;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore
  }
}

function getScene12BaristaLines() {
  const sceneObj = voicesDb?.['visit-3199'];
  if (!sceneObj || !Array.isArray(sceneObj.lines)) return [];
  const dirLines = sceneObj.lines.filter((l) => l.kind === 'dir');
  const nextPlease = sceneObj.lines.find((l) => l.en === 'Next, please!');
  return nextPlease ? [...dirLines, nextPlease] : dirLines;
}

function findRepeatLineFor(line, sceneId) {
  const sceneObj = voicesDb?.[sceneId];
  if (line.repeatId && sceneObj?.lines) {
    const found = sceneObj.lines.find((l) => l.id === line.repeatId);
    if (found) return found;
  }
  if (line.repeatLine) {
    return {
      id: `${line.id}-repeat`,
      role: line.role,
      kind: 'repeat',
      en: line.repeatLine.en,
      zh: line.repeatLine.zh,
      voice: line.voice,
      source: line.source,
    };
  }
  return {
    id: `${line.id}-repeat-fallback`,
    role: line.role,
    kind: 'repeat',
    en: REPEAT_FALLBACK.en,
    zh: REPEAT_FALLBACK.zh,
    voice: line.voice,
    source: line.source,
  };
}

function closeDirectedInteraction() {
  activeDirectedLine = null;
  if (dirBarEl) {
    dirBarEl.hidden = true;
    dirBarEl.innerHTML = '';
  }
}

function openDirectedInteraction(line, { stepReply = null, showHelperTip = false } = {}) {
  if (!dirBarEl || !line) return;
  if (stateApi.get()?.somatic?.emergencyFade) return;

  activeDirectedLine = line;
  const sceneId = currentSceneId || 'visit-3199';
  const replies = Array.isArray(line.replies) && line.replies.length > 0
    ? line.replies
    : [
        { en: 'Okay, thank you.', zh: '好的，谢谢。', tag: 'short' },
        { en: 'Just a moment, please.', zh: '请等一下。', tag: 'short' },
      ];

  const isTerminalBarista = sceneId === 'visit-3199' && line.en === 'Next, please!';
  const showChinese = isZh();

  dirBarEl.hidden = false;
  dirBarEl.innerHTML = `
    <div class="voice-dir-card" role="region" aria-label="${isZh() ? '有人在对你说话' : 'Someone spoke to you'}">
      <div class="voice-dir-head">
        <div>
          <span class="voice-chip-role">${esc(formatRole(line.role))}</span>
          ${line.example ? `<span class="voice-chip-example">${isZh() ? '示例' : 'Example'}</span>` : ''}
          <span style="font-size:0.74rem; font-weight:800; margin-left:4px;">
            ${isZh() ? '有人在对你说话（不限时）' : 'Spoken to you (no timer)'}
          </span>
        </div>
        <button type="button" class="voice-dir-close" data-dir-close="1" aria-label="${isZh() ? '关闭' : 'Dismiss'}">×</button>
      </div>

      <div class="voice-dir-quote">
        <div style="font-weight:800; font-size:0.95rem;">"${esc(line.en)}"</div>
        ${showChinese ? `<div style="font-weight:600; font-size:0.84rem; opacity:0.88;">${esc(line.zh)}</div>` : ''}
      </div>

      ${
        stepReply
          ? `<div class="voice-dir-tip" style="background:#FFF4DC;">
               <strong>${esc(formatRole(line.role))}:</strong> "${esc(stepReply.en)}"${showChinese ? ` — ${esc(stepReply.zh)}` : ''}
             </div>`
          : ''
      }

      ${
        showHelperTip
          ? `<div class="voice-dir-tip">${esc(isZh() ? HELPER_TIP.zh : HELPER_TIP.en)}</div>`
          : ''
      }

      <div class="voice-dir-replies">
        ${
          isTerminalBarista
            ? `<button type="button" class="voice-dir-reply-btn is-gesture" data-dir-finish="1">
                 ✓ ${isZh() ? '完成点单（拿好咖啡）' : 'Finish at the counter'}
               </button>`
            : replies
                .map(
                  (rep, idx) => `
                  <div class="voice-dir-reply-row">
                    <button type="button" class="voice-dir-reply-btn" data-dir-reply="${idx}">
                      <div>${esc(rep.en)}</div>
                      ${showChinese ? `<div style="font-size:0.74rem; font-weight:600; opacity:0.84;">${esc(rep.zh)}</div>` : ''}
                    </button>
                    <button type="button" class="voice-practice-btn voice-dir-practice-btn" data-dir-practice="${idx}" title="${isZh() ? '试说一遍（仅点击播放）' : 'Practice aloud'}">
                      🔊 ${isZh() ? '试说' : 'Practice'}
                    </button>
                  </div>
                `
                )
                .join('')
        }

        <div class="voice-dir-reply-row">
          <button type="button" class="voice-dir-reply-btn is-repeat" data-dir-repeat="1">
            <div>Sorry, could you say that again?</div>
            <div style="font-size:0.74rem; font-weight:600; opacity:0.84;">
              ${isZh() ? '不好意思，能再说一遍吗？（更慢更清楚）' : 'Ask them to repeat slowly and clearly'}
            </div>
          </button>
        </div>

        <div class="voice-dir-reply-row">
          <button type="button" class="voice-dir-reply-btn is-gesture" data-dir-gesture="1">
            ${isZh() ? '（点头 / 用手势 / 出示便条或手机）' : '(Nod / gesture / show note or phone)'}
          </button>
        </div>
      </div>
    </div>
  `;

  dirBarEl.querySelector('[data-dir-close]')?.addEventListener('click', closeDirectedInteraction);
  dirBarEl.querySelector('[data-dir-finish]')?.addEventListener('click', closeDirectedInteraction);

  dirBarEl.querySelectorAll('[data-dir-practice]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const rep = replies[Number(btn.dataset.dirPractice)];
      if (rep?.en) practiceSpeakLine(rep.en);
    });
  });

  dirBarEl.querySelectorAll('[data-dir-reply]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rep = replies[Number(btn.dataset.dirReply)];
      handleDirectedReplyChoice(line, rep, sceneId);
    });
  });

  dirBarEl.querySelector('[data-dir-gesture]')?.addEventListener('click', () => {
    handleDirectedReplyChoice(line, { en: '(Nod / gesture)', zh: '（点头 / 用手势）', tag: 'gesture' }, sceneId);
  });

  dirBarEl.querySelector('[data-dir-repeat]')?.addEventListener('click', async () => {
    const repeatLine = findRepeatLineFor(line, sceneId);
    focusDuckUntil = Date.now() + 4000;
    await playLineById(sceneId, repeatLine.id, {
      lineOverride: repeatLine,
      clearReplay: true,
      playbackRate: 0.88,
      forceAudible: true,
    });
    openDirectedInteraction(repeatLine.replies ? repeatLine : line, {
      stepReply: { en: repeatLine.en, zh: repeatLine.zh },
      showHelperTip: true,
    });
  });
}

async function handleDirectedReplyChoice(line, rep, sceneId) {
  if (sceneId === 'visit-3199') {
    const baristaFlow = getScene12BaristaLines();
    if (rep?.nextLineId) {
      const next = baristaFlow.find((l) => l.id === rep.nextLineId);
      if (next) {
        await playLineById(sceneId, next.id, { clearReplay: false, skipDirectedOpen: true });
        openDirectedInteraction(next);
        return;
      }
    }
    const idx = baristaFlow.findIndex((l) => l.id === line.id);
    if (idx >= 0 && idx + 1 < baristaFlow.length) {
      directedBaristaStep = idx + 1;
      const next = baristaFlow[directedBaristaStep];
      await playLineById(sceneId, next.id, { clearReplay: false, skipDirectedOpen: true });
      openDirectedInteraction(next);
      return;
    }
  }

  if (rep?.nextLineId) {
    const nextLine = voicesDb?.[sceneId]?.lines?.find((l) => l.id === rep.nextLineId);
    if (nextLine) {
      await playLineById(sceneId, nextLine.id, { skipDirectedOpen: true });
      openDirectedInteraction(nextLine);
      return;
    }
  }

  if (rep?.staffReply) {
    const replyLine = {
      id: `${line.id}-staff-reply`,
      role: line.role,
      kind: 'bg',
      en: rep.staffReply.en,
      zh: rep.staffReply.zh,
      voice: line.voice,
      source: line.source,
    };
    recordHeardEntry(replyLine, sceneId);
    renderSubtitleChip(replyLine, { normX: 0 }, getLoadProfile());
  }

  closeDirectedInteraction();
}

export async function triggerDirectedSequence(sceneId = currentSceneId) {
  await loadDatabases();
  const sid = sceneId || currentSceneId || 'visit-3199';
  const sceneObj = voicesDb?.[sid];
  if (!sceneObj || !Array.isArray(sceneObj.lines)) return null;

  if (sid === 'visit-3199') {
    directedBaristaStep = 0;
    const flow = getScene12BaristaLines();
    if (flow.length > 0) {
      await playLineById(sid, flow[0].id, { skipDirectedOpen: true });
      openDirectedInteraction(flow[0]);
      return flow[0];
    }
  }

  const dirLine = sceneObj.lines.find((l) => l.kind === 'dir');
  if (dirLine) {
    await playLineById(sid, dirLine.id, { skipDirectedOpen: true });
    openDirectedInteraction(dirLine);
    return dirLine;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Core Line Playback & Paired Dialogues
// ---------------------------------------------------------------------------
export async function playLineById(sceneId, lineId, opts = {}) {
  await loadDatabases();
  const sid = sceneId || currentSceneId;
  const sceneObj = voicesDb?.[sid];
  const line = opts.lineOverride || sceneObj?.lines?.find((l) => l.id === lineId);
  if (!line) return false;

  const snap = stateApi.get();
  const profile = getLoadProfile(snap);
  const binding = resolveSpeakerBinding(line);
  lastBinding = {
    sceneId: sid,
    lineId: line.id,
    role: line.role,
    kind: line.kind,
    bindingKind: binding.kind,
    speakerId: binding.speakerId,
    normX: binding.normX,
    depth: binding.depth,
  };

  if (!opts.skipLog) {
    recordHeardEntry(line, sid);
  }
  if (!opts.skipChip) {
    renderSubtitleChip(line, binding, profile);
  }

  if (line.kind === 'dir' && !opts.skipDirectedOpen) {
    busApi.emit('voices:directed', { sceneId: sid, line });
    openDirectedInteraction(line);
  }

  // Audio playback chain: decoded .m4a -> Web Speech fallback -> subtitle-only
  if (isVoicesAudible(snap) || opts.forceAudible) {
    const buffer = await fetchAndDecodeLine(sid, line.id);
    if (buffer) {
      playDecodedVoiceBuffer(buffer, line, binding, opts);
    } else {
      speakWithWebSpeechFallback(line, snap);
    }
  }

  // Paired dialogue (A -> 400-1000ms -> B with distinct voice)
  if (!opts.skipPair && line.pairWith && sceneObj?.lines) {
    const partner = sceneObj.lines.find((l) => l.id === line.pairWith);
    if (partner) {
      const gapMs = Math.round(randRange(420, 960));
      clearTimeout(pairFollowupTimer);
      pairFollowupTimer = setTimeout(() => {
        if (currentSceneId === sid && !stateApi.get()?.paused) {
          playLineById(sid, partner.id, { skipPair: true });
        }
      }, gapMs);
    }
  }

  return true;
}

// ---------------------------------------------------------------------------
// Line Selection & Poisson Scheduler (§2.2 & §2.3)
// ---------------------------------------------------------------------------
function isLineEligible(line, sceneId, snap) {
  const load = snap?.load ?? 1;
  if (typeof line.loadMin === 'number' && load < line.loadMin) return false;
  if (typeof line.loadMax === 'number' && load > line.loadMax) return false;
  if (line.kind === 'repeat') return false;
  // Don't fire replyTo standalone when pairWith initiates it
  if (line.replyTo && !line.pairWith) return false;
  // What-if lines only active when state.whatIf[sceneId] is set
  if (line.whatIfOnly && !snap?.whatIf?.[sceneId]) return false;

  if (Array.isArray(line.requires) && line.requires.length > 0) {
    for (const req of line.requires) {
      if (!snap?.flags?.[req] && !(Array.isArray(snap?.items) && snap.items.includes(req))) {
        return false;
      }
    }
  }

  const key = `${sceneId}/${line.id}`;
  const cdUntil = lineCooldownUntil.get(key) || 0;
  if (Date.now() < cdUntil) return false;

  return true;
}

function pickNextLineForScene(sceneId, snap) {
  const sceneObj = voicesDb?.[sceneId];
  if (!sceneObj || !Array.isArray(sceneObj.lines) || sceneObj.lines.length === 0) return null;

  const eligible = sceneObj.lines.filter((l) => isLineEligible(l, sceneId, snap));
  if (eligible.length === 0) return null;

  let usedSet = sceneUsedIds.get(sceneId);
  if (!usedSet) {
    usedSet = new Set();
    sceneUsedIds.set(sceneId, usedSet);
  }

  // No-repeat-before-exhaustion within current scene
  let pool = eligible.filter((l) => !usedSet.has(l.id));
  if (pool.length === 0) {
    usedSet.clear();
    pool = eligible;
  }

  // Global recency weight decay
  const now = Date.now();
  const weights = pool.map((line) => {
    const baseW = Math.max(0.1, Number(line.weight) || 1);
    const lastT = globalLastPlayed.get(`${sceneId}/${line.id}`) || 0;
    const ageSec = lastT ? (now - lastT) / 1000 : 999;
    const recencyFactor = ageSec < 30 ? 0.25 : ageSec < 90 ? 0.6 : 1.0;
    return baseW * recencyFactor;
  });

  const totalW = weights.reduce((a, b) => a + b, 0);
  let r = rand() * totalW;
  let picked = pool[0];
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      picked = pool[i];
      break;
    }
  }

  usedSet.add(picked.id);
  const key = `${sceneId}/${picked.id}`;
  globalLastPlayed.set(key, now);
  const cdSec = Number(picked.cooldown) || 14;
  lineCooldownUntil.set(key, now + cdSec * 1000);

  return picked;
}

function scheduleNextLine() {
  clearTimeout(schedulerTimer);
  if (!initialized || !currentSceneId || currentSceneId === 'home') return;

  const snap = stateApi.get();
  const vs = getVoicesSettings(snap);
  if (!vs.on) return;

  const profile = getLoadProfile(snap);
  // Poisson-like jittered delay inside [intervalMinMs, intervalMaxMs]
  const u = Math.max(0.05, Math.min(0.95, -Math.log(1 - rand() * 0.65)));
  const delayMs = Math.round(
    profile.intervalMinMs + u * (profile.intervalMaxMs - profile.intervalMinMs)
  );

  schedulerTimer = setTimeout(async () => {
    if (!initialized || !currentSceneId || currentSceneId === 'home') return;
    const curSnap = stateApi.get();
    if (!curSnap?.paused && getVoicesSettings(curSnap).on && !curSnap?.somatic?.emergencyFade) {
      const curProfile = getLoadProfile(curSnap);
      if (activeSources.size < curProfile.maxConcurrent) {
        const line = pickNextLineForScene(currentSceneId, curSnap);
        if (line) {
          await playLineById(currentSceneId, line.id);
        }
      }
    }
    scheduleNextLine();
  }, Math.max(700, Math.min(14000, delayMs)));
}

// ---------------------------------------------------------------------------
// Emergency / Calm / Stop Control (<= 150ms fadeout)
// ---------------------------------------------------------------------------
export function emergencyFadeOut() {
  emergencyMutedUntil = Date.now() + 800;
  clearTimeout(pairFollowupTimer);
  clearChips();
  closeDirectedInteraction();

  const busAdapter = getVoicesBusAdapter();
  const ctx = busAdapter?.getCtx();
  granularBedActive = false;
  busAdapter?.setGranularBedActive(false);

  if (ctx) {
    const now = ctx.currentTime;
    for (const inst of [...activeSources]) {
      try {
        inst.gainNode.gain.cancelScheduledValues(now);
        inst.gainNode.gain.setTargetAtTime(0.0001, now, 0.03); // ~90ms fade
        inst.source.stop(now + 0.12);
      } catch {
        // ignore
      }
    }
    for (const gr of [...activeGrains]) {
      try {
        gr.gainNode.gain.cancelScheduledValues(now);
        gr.gainNode.gain.setTargetAtTime(0.0001, now, 0.025);
        gr.source.stop(now + 0.1);
      } catch {
        // ignore
      }
    }
  }

  activeSources.clear();
  activeGrains.clear();

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function getVoicesSnapshot() {
  const snap = stateApi.get();
  const decodedSceneIds = [...new Set([...bufferCache.keys()].map((k) => k.split('/')[0]))];
  return {
    initialized,
    seed: initialSeedStr,
    sceneId: currentSceneId,
    sceneCount: voicesDb ? Object.keys(voicesDb).length : 0,
    decodedBufferCount: bufferCache.size,
    rawBufferCount: rawBufferCache.size,
    decodedSceneIds,
    activeSourceCount: activeSources.size,
    activeGrainCount: activeGrains.size,
    granularBedActive,
    heardLogCount: heardLog.length,
    profile: getLoadProfile(snap),
    directedActive: Boolean(activeDirectedLine),
    lastBinding,
    activeBindings: [...activeSources].map((inst) => ({
      lineId: inst.line?.id,
      role: inst.line?.role,
      speakerId: inst.speakerId,
      bindingKind: inst.bindingKind,
    })),
    dataLoaded: Boolean(voicesDb),
    manifestLoaded: Boolean(manifestDb),
  };
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
export async function init(ctx = {}) {
  if (ctx.bus) busApi = ctx.bus;
  if (ctx.state) stateApi = ctx.state;
  if (ctx.i18n) i18nApi = ctx.i18n;
  if (ctx.engine) engineApi = ctx.engine;

  initPrng(ctx.seed);
  injectFallbackStyles();
  ensureDomMounts();
  await loadDatabases();

  if (initialized) {
    return getVoicesSnapshot();
  }
  initialized = true;

  unsubscribers.push(
    busApi.on('scene:enter', async ({ sceneId }) => {
      emergencyMutedUntil = 0;
      clearTimeout(schedulerTimer);
      clearTimeout(granularTimer);
      clearTimeout(pairFollowupTimer);
      clearChips();
      closeDirectedInteraction();

      currentSceneId = sceneId || null;
      currentSceneData = voicesDb?.[currentSceneId] || null;
      directedBaristaStep = 0;

      if (!currentSceneId || currentSceneId === 'home') {
        emergencyFadeOut();
        return;
      }

      preloadCurrentAndNext(currentSceneId);

      // Fire an opening scene-appropriate passenger/PA line promptly after entry
      const snap = stateApi.get();
      if (getVoicesSettings(snap).on) {
        const initDelay = isCalmPreset(snap) ? 1200 : 750;
        schedulerTimer = setTimeout(async () => {
          if (currentSceneId && currentSceneId !== 'home' && !stateApi.get()?.paused) {
            const firstLine = pickNextLineForScene(currentSceneId, stateApi.get());
            if (firstLine) {
              await playLineById(currentSceneId, firstLine.id);
            }
            scheduleNextLine();
          }
        }, initDelay);
        tickGranularBed();
      }
    })
  );

  unsubscribers.push(
    busApi.on('audio:unlocked', () => {
      if (!currentSceneId || currentSceneId === 'home') return;
      const snap = stateApi.get();
      if (!getVoicesSettings(snap).on || snap?.paused || snap?.somatic?.emergencyFade) return;
      preloadCurrentAndNext(currentSceneId);
      tickGranularBed();
      if (activeSources.size === 0) {
        clearTimeout(schedulerTimer);
        schedulerTimer = setTimeout(async () => {
          if (currentSceneId && currentSceneId !== 'home' && !stateApi.get()?.paused) {
            const line = pickNextLineForScene(currentSceneId, stateApi.get());
            if (line) await playLineById(currentSceneId, line.id);
            scheduleNextLine();
          }
        }, 420);
      }
    })
  );

  unsubscribers.push(
    busApi.on('scene:exit', () => {
      clearTimeout(schedulerTimer);
      clearTimeout(granularTimer);
      emergencyFadeOut();
      currentSceneId = null;
      currentSceneData = null;
    })
  );

  unsubscribers.push(
    busApi.on('emergency:uncomfortable', () => {
      emergencyFadeOut();
    })
  );

  unsubscribers.push(
    busApi.on('voices:open-log', () => {
      openHeardLog();
    })
  );

  unsubscribers.push(
    busApi.on('audio:focus-listen', ({ active }) => {
      focusDuckUntil = active ? Date.now() + 4000 : 0;
    })
  );

  unsubscribers.push(
    busApi.on('settings:changed', ({ path, value }) => {
      const snap = stateApi.get();
      const vs = getVoicesSettings(snap);
      if (
        (path === 'voices.on' && !value) ||
        (path === 'volume.muted' && value) ||
        (path === 'preset' && value === 'calm')
      ) {
        emergencyFadeOut();
        if (path === 'preset' && value === 'calm' && currentSceneId && currentSceneId !== 'home' && vs.on) {
          emergencyMutedUntil = 0;
          scheduleNextLine();
        }
      } else if (path === 'voices.subtitleMode' && value === 'off') {
        clearChips();
      } else if (
        (path === 'voices.on' && value) ||
        (path === 'volume.muted' && !value) ||
        path === 'voices.density' ||
        path === 'preset'
      ) {
        emergencyMutedUntil = 0;
        if (currentSceneId && currentSceneId !== 'home' && vs.on) {
          scheduleNextLine();
          tickGranularBed();
        }
      }
    })
  );

  unsubscribers.push(
    busApi.on('load:changed', () => {
      const snap = stateApi.get();
      const profile = getLoadProfile(snap);
      if (!profile.granular) {
        granularBedActive = false;
        getVoicesBusAdapter()?.setGranularBedActive(false);
      }
    })
  );

  unsubscribers.push(
    busApi.on('whatif:changed', () => {
      if (currentSceneId) {
        sceneUsedIds.delete(currentSceneId);
      }
    })
  );

  if (typeof window !== 'undefined') {
    onUnlockGesture = () => {
      if (!currentSceneId || currentSceneId === 'home') return;
      if (rawBufferCache.size > 0 && bufferCache.size < 4) {
        setTimeout(() => {
          if (currentSceneId && currentSceneId !== 'home') {
            preloadCurrentAndNext(currentSceneId);
          }
        }, 40);
      }
    };
    window.addEventListener('pointerdown', onUnlockGesture, { passive: true });
    window.addEventListener('keydown', onUnlockGesture, { passive: true });
  }

  clearInterval(panTrackTimer);
  panTrackTimer = setInterval(updateActiveSpeakerPositions, 70);

  // If already inside a playable scene when initialized
  const snap = stateApi.get();
  if (snap?.sceneId && snap.sceneId !== 'home') {
    currentSceneId = snap.sceneId;
    currentSceneData = voicesDb?.[currentSceneId] || null;
    preloadCurrentAndNext(currentSceneId);
    scheduleNextLine();
    tickGranularBed();
  }

  return {
    init,
    destroy,
    openHeardLog,
    getHeardLog,
    playLineById,
    triggerDirectedSequence,
    emergencyFadeOut,
    getVoicesSnapshot,
  };
}

export function destroy() {
  clearTimeout(schedulerTimer);
  clearTimeout(granularTimer);
  clearTimeout(pairFollowupTimer);
  clearInterval(panTrackTimer);
  if (typeof window !== 'undefined' && onUnlockGesture) {
    window.removeEventListener('pointerdown', onUnlockGesture);
    window.removeEventListener('keydown', onUnlockGesture);
    onUnlockGesture = null;
  }
  emergencyFadeOut();
  while (unsubscribers.length) {
    unsubscribers.pop()?.();
  }
  initialized = false;
}

export default {
  init,
  destroy,
  openHeardLog,
  getHeardLog,
  playLineById,
  triggerDirectedSequence,
  emergencyFadeOut,
  getVoicesSnapshot,
};
