/**
 * Reactive state store (SPEC_PATCH_v2 §J3).
 * API: get(), set(patch), subscribe(fn) -> unsubscribe
 */

import { emit } from './bus.js';
import { loadSavedState, saveStateSnapshot } from './storage.js';

export const PRESET_EFFECTS = {
  calm: {
    ripple: { on: false, intensity: 0 },
    babble: { on: false, intensity: 0 },
    glare: { on: false, intensity: 0 },
    vignette: { on: true, intensity: 0.15 },
    sway: { on: false, intensity: 0 },
    startle: { on: false, intensity: 0 },
    doubleVision: { on: false, intensity: 0 },
    jostle: { on: false, intensity: 0 },
    haze: { on: false, intensity: 0 },
    haptics: { on: false, intensity: 0 },
    density: { on: true, intensity: 0.25 },
  },
  light: {
    ripple: { on: true, intensity: 0.35 },
    babble: { on: true, intensity: 0.3 },
    glare: { on: true, intensity: 0.3 },
    vignette: { on: true, intensity: 0.3 },
    sway: { on: true, intensity: 0.3 },
    startle: { on: true, intensity: 0.25 },
    doubleVision: { on: false, intensity: 0 },
    jostle: { on: false, intensity: 0 },
    haze: { on: true, intensity: 0.3 },
    haptics: { on: false, intensity: 0 },
    density: { on: true, intensity: 0.5 },
  },
  standard: {
    ripple: { on: true, intensity: 0.65 },
    babble: { on: true, intensity: 0.6 },
    glare: { on: true, intensity: 0.6 },
    vignette: { on: true, intensity: 0.55 },
    sway: { on: true, intensity: 0.6 },
    startle: { on: true, intensity: 0.5 },
    doubleVision: { on: true, intensity: 0.4 },
    jostle: { on: true, intensity: 0.5 },
    haze: { on: true, intensity: 0.6 },
    haptics: { on: false, intensity: 0 },
    density: { on: true, intensity: 0.7 },
  },
  dramatic: {
    ripple: { on: true, intensity: 0.9 },
    babble: { on: true, intensity: 0.85 },
    glare: { on: true, intensity: 0.85 },
    vignette: { on: true, intensity: 0.85 },
    sway: { on: true, intensity: 0.9 },
    startle: { on: true, intensity: 0.9 },
    doubleVision: { on: true, intensity: 0.85 },
    jostle: { on: true, intensity: 0.8 },
    haze: { on: true, intensity: 0.85 },
    haptics: { on: false, intensity: 0 },
    density: { on: true, intensity: 1.0 },
  },
};

// Legacy alias: 'strong' (v1.x) -> 'dramatic' (v2). Non-enumerable so UIs iterating presets only see v2 names.
export const PRESET_ALIASES = { strong: 'dramatic' };
Object.defineProperty(PRESET_EFFECTS, 'strong', {
  value: PRESET_EFFECTS.dramatic,
  enumerable: false,
});

export function normalizePresetName(name) {
  if (!name) return 'standard';
  const mapped = PRESET_ALIASES[name] || name;
  return mapped === 'custom' || PRESET_EFFECTS[mapped] ? mapped : 'standard';
}

export const DEFAULT_BODY_REACTIONS = Object.freeze({
  eyes: true,
  head: true,
  ears: true,
  body: true,
  fatigue: true,
  captions: true,
});

export const DEFAULT_SOMATIC = Object.freeze({
  coveringEars: false,
  eyesClosed: false,
  steppedAside: false,
  focusingListen: false,
  emergencyFade: false,
});

export const DEFAULT_VOICES_SETTINGS = Object.freeze({
  on: true,
  density: 'standard', // 'low' | 'standard' | 'high'
  subtitleMode: 'bilingual', // 'bilingual' | 'zh' | 'en' | 'off'; English UI resolves to 'en' unless off
  showUnwrittenNotes: true,
  showHeardEntry: true,
});

export const DEFAULT_ACCESSIBILITY = Object.freeze({
  lowStim: false,
  wideSpacing: false,
  predictabilityBar: true,
  minimalUi: false,
});

function cloneEffects(presetName) {
  const base = PRESET_EFFECTS[presetName] || PRESET_EFFECTS.standard;
  const out = {};
  for (const [k, v] of Object.entries(base)) {
    out[k] = { ...v };
  }
  return out;
}

export function detectInitialLang() {
  try {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('lang');
    if (q === 'en-GB' || q === 'zh-CN') return q;
  } catch {
    // ignore
  }
  const saved = loadSavedState();
  if (saved && (saved.lang === 'en-GB' || saved.lang === 'zh-CN')) {
    return saved.lang;
  }
  return 'en-GB';
}

export function createDefaultState() {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const initialPreset = prefersReduced ? 'calm' : 'standard';

  return {
    lang: detectInitialLang(),
    mode: 'full',
    audience: 'self', // 'self' | 'experience'
    settings: {
      preset: initialPreset,
      skinTone: 1, // 0..4
      preferences: { sound: false, light: false, change: false },
      effects: cloneEffects(initialPreset),
      bodyReactions: { ...DEFAULT_BODY_REACTIONS },
      voices: { ...DEFAULT_VOICES_SETTINGS },
      accessibility: { ...DEFAULT_ACCESSIBILITY },
      volume: {
        master: 0.5,
        ambient: 0.65,
        events: 0.7,
        body: 0.7,
        voices: 0.75,
        construction: false, // default OFF per spec
        muted: false,
      },
      text: {
        scale: 1,
        clear: false,
      },
    },
    checklist: {
      asq: false,
      askUCL: false,
      adjustments: false,
      welcome: false,
      quietWalk: false,
      stadiumCalendar: false,
      uclGo: false,
      eduroam: false,
      firstRoom: false,
      saveReception: false,
      askLecturer: false,
    },
    items: [], // 'headphones' | 'sunglasses' | 'snack' | 'note'
    equipped: {
      headphones: false,
      sunglasses: false,
    },
    departure: 'normal', // 'early' | 'normal'
    sceneId: 'home',
    load: 1,
    loadBand: 'calm', // 'calm' | 'busy' | 'overload'
    energy: 0,
    density: 'normal', // 'quiet' | 'normal' | 'busy'
    flags: {},
    visitedHotspots: {},
    log: [], // { sceneId, optionId, tags, t }
    landmarks: [],
    phrases: [],
    whatIf: {},
    plan: {
      primaryRoute: '',
      backupRoute: '',
      customNote: '',
      pledge: '',
    },
    // Runtime UI flags (not persisted)
    paused: false,
    panelOpen: false,
    audioUnlocked: false,
    calibrationDone: false,
    somatic: { ...DEFAULT_SOMATIC },
  };
}

function hydrateState() {
  const base = createDefaultState();
  const saved = loadSavedState();
  if (!saved || typeof saved !== 'object') return base;

  // Respect URL ?lang override over saved state
  let urlLang = null;
  try {
    const q = new URLSearchParams(window.location.search).get('lang');
    if (q === 'en-GB' || q === 'zh-CN') urlLang = q;
  } catch {
    // ignore
  }

  const savedSettings = saved.settings || {};
  return {
    ...base,
    ...saved,
    lang: urlLang || saved.lang || base.lang,
    calibrationDone: false,
    somatic: { ...DEFAULT_SOMATIC },
    paused: false,
    settings: {
      ...base.settings,
      ...savedSettings,
      preset: savedSettings.preset ? normalizePresetName(savedSettings.preset) : base.settings.preset,
      bodyReactions: {
        ...base.settings.bodyReactions,
        ...(savedSettings.bodyReactions || {}),
      },
      voices: {
        ...base.settings.voices,
        ...(savedSettings.voices || {}),
      },
      accessibility: {
        ...base.settings.accessibility,
        ...(savedSettings.accessibility || {}),
      },
      effects: {
        ...base.settings.effects,
        ...((saved.settings && saved.settings.effects) || {}),
      },
      volume: {
        ...base.settings.volume,
        ...((saved.settings && saved.settings.volume) || {}),
      },
      text: {
        ...base.settings.text,
        ...((saved.settings && saved.settings.text) || {}),
      },
      preferences: {
        ...base.settings.preferences,
        ...((saved.settings && saved.settings.preferences) || {}),
      },
    },
    checklist: {
      ...base.checklist,
      ...(saved.checklist || {}),
    },
    equipped: {
      ...base.equipped,
      ...(saved.equipped || {}),
    },
    plan: {
      ...base.plan,
      ...(saved.plan || {}),
    },
    flags: { ...(saved.flags || {}) },
    visitedHotspots: { ...(saved.visitedHotspots || {}) },
    items: Array.isArray(saved.items) ? [...saved.items] : [],
    log: Array.isArray(saved.log) ? [...saved.log] : [],
    landmarks: Array.isArray(saved.landmarks) ? [...saved.landmarks] : [],
    phrases: Array.isArray(saved.phrases) ? [...saved.phrases] : [],
    whatIf: { ...(saved.whatIf || {}) },
  };
}

let state = hydrateState();
const subscribers = new Set();

export function bandForLoad(load, preset) {
  const isDramatic = normalizePresetName(preset) === 'dramatic';
  const overloadAt = isDramatic ? 6 : 7;
  const busyAt = isDramatic ? 3 : 4;
  if (load >= overloadAt) return 'overload';
  if (load >= busyAt) return 'busy';
  return 'calm';
}

function makeSnapshot(s) {
  return Object.freeze({
    ...s,
    settings: Object.freeze({
      ...s.settings,
      effects: Object.freeze({ ...s.settings.effects }),
      volume: Object.freeze({ ...s.settings.volume }),
      text: Object.freeze({ ...s.settings.text }),
      preferences: Object.freeze({ ...s.settings.preferences }),
      bodyReactions: Object.freeze({ ...(s.settings.bodyReactions || DEFAULT_BODY_REACTIONS) }),
      voices: Object.freeze({ ...(s.settings.voices || DEFAULT_VOICES_SETTINGS) }),
      accessibility: Object.freeze({ ...(s.settings.accessibility || DEFAULT_ACCESSIBILITY) }),
    }),
    somatic: Object.freeze({ ...(s.somatic || DEFAULT_SOMATIC) }),
    checklist: Object.freeze({ ...s.checklist }),
    equipped: Object.freeze({ ...s.equipped }),
    items: Object.freeze([...s.items]),
    log: Object.freeze([...s.log]),
    landmarks: Object.freeze([...s.landmarks]),
    phrases: Object.freeze([...s.phrases]),
    flags: Object.freeze({ ...s.flags }),
    visitedHotspots: Object.freeze({ ...s.visitedHotspots }),
    whatIf: Object.freeze({ ...s.whatIf }),
    plan: Object.freeze({ ...s.plan }),
  });
}

export function get() {
  return makeSnapshot(state);
}

export function set(patch) {
  if (!patch || typeof patch !== 'object') return get();
  const prev = state;
  const next = { ...prev, ...patch };

  if (typeof patch.load === 'number') {
    next.load = Math.max(0, Math.min(10, patch.load));
  }
  if (next.settings && next.settings.preset === 'strong') {
    next.settings = { ...next.settings, preset: 'dramatic' };
  }
  if (typeof patch.load === 'number' || patch.settings) {
    next.loadBand = bandForLoad(next.load, next.settings?.preset);
  }

  state = next;
  saveStateSnapshot(state);

  const snap = get();
  for (const fn of [...subscribers]) {
    try {
      fn(snap, prev);
    } catch (err) {
      console.error('[state] subscriber error:', err);
    }
  }

  if (prev.density !== state.density) {
    emit('density:changed', { level: state.density });
  }
  if (prev.items !== state.items) {
    emit('item:changed', { items: [...state.items] });
  }
  if (prev.load !== state.load || prev.loadBand !== state.loadBand) {
    emit('load:changed', { load: state.load, band: state.loadBand });
  }

  return snap;
}

export function subscribe(fn) {
  if (typeof fn !== 'function') return () => {};
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

export function applyPreset(presetName) {
  const aliased = PRESET_ALIASES[presetName] || presetName;
  const valid = PRESET_EFFECTS[aliased] ? aliased : 'standard';
  const curr = state.settings;
  const nextSettings = {
    ...curr,
    preset: valid,
    effects: cloneEffects(valid),
  };
  set({ settings: nextSettings });
  emit('settings:changed', { path: 'preset', value: valid });
}

export function updateSetting(path, value) {
  const parts = path.split('.');
  const nextSettings = structuredClone(state.settings);
  let target = nextSettings;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!target[parts[i]] || typeof target[parts[i]] !== 'object') {
      target[parts[i]] = {};
    }
    target = target[parts[i]];
  }
  target[parts[parts.length - 1]] = value;
  if (path.startsWith('effects.') && nextSettings.preset !== 'custom') {
    nextSettings.preset = 'custom';
  }
  set({ settings: nextSettings });
  emit('settings:changed', { path, value });
}

export function toggleItem(itemId) {
  const items = [...state.items];
  const idx = items.indexOf(itemId);
  if (idx >= 0) {
    items.splice(idx, 1);
    const equipped = { ...state.equipped };
    if (itemId === 'headphones') equipped.headphones = false;
    if (itemId === 'sunglasses') equipped.sunglasses = false;
    set({ items, equipped });
  } else if (items.length < 4) {
    items.push(itemId);
    set({ items });
  }
}

export function toggleEquipped(gearId) {
  if (gearId !== 'headphones' && gearId !== 'sunglasses') return;
  const equipped = { ...state.equipped, [gearId]: !state.equipped[gearId] };
  set({ equipped });
  emit('settings:changed', { path: `equipped.${gearId}`, value: equipped[gearId] });
}

export function markHotspotVisited(sceneId, hotspotId) {
  const prevList = state.visitedHotspots[sceneId] || [];
  if (prevList.includes(hotspotId)) return;
  const nextVisited = {
    ...state.visitedHotspots,
    [sceneId]: [...prevList, hotspotId],
  };
  set({ visitedHotspots: nextVisited });
}

/**
 * Runtime-only somatic coping flags (cover ears / close eyes / step aside / focus listen / emergency fade).
 * Never persisted and never scored.
 */
export function setSomatic(patch) {
  if (!patch || typeof patch !== 'object') return get();
  return set({ somatic: { ...(state.somatic || DEFAULT_SOMATIC), ...patch } });
}

/**
 * Appends a non-scored coping-strategy record into state.log (deduplicated per scene + tag),
 * so the "My day" review and ending can list somatic strategies the player chose.
 */
export function logSomaticStrategy(tagId, sceneId) {
  if (!tagId) return false;
  const sid = sceneId || state.sceneId || 'unknown';
  const optionId = `somatic:${tagId}`;
  const exists = state.log.some((e) => e.sceneId === sid && e.optionId === optionId);
  if (exists) return false;
  set({ log: [...state.log, { sceneId: sid, optionId, tags: [tagId], t: Date.now() }] });
  return true;
}

export function resetRun(keepSettings = true) {
  const fresh = createDefaultState();
  fresh.somatic = { ...DEFAULT_SOMATIC };
  const next = keepSettings
    ? {
        ...fresh,
        lang: state.lang,
        mode: state.mode,
        audience: state.audience,
        settings: state.settings,
        calibrationDone: state.calibrationDone,
      }
    : { ...fresh, lang: state.lang, mode: state.mode };
  set(next);
}

export default {
  get,
  set,
  subscribe,
  applyPreset,
  updateSetting,
  toggleItem,
  toggleEquipped,
  markHotspotVisited,
  resetRun,
  bandForLoad,
  setSomatic,
  logSomaticStrategy,
  normalizePresetName,
  PRESET_EFFECTS,
};
