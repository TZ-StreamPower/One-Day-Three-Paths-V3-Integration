/**
 * Sensory Load, Hidden Fatigue & Somatic Relief System v2 (src/sensory.js).
 *
 * Implements MASTER_SPEC_codex_prompt_v2.md §4.3 & §4.9:
 *  - Channels S, L, C, O, T, U (0..3) weighted by player settings, preferences,
 *    equipped gear (headphones: S * 0.5; sunglasses: L * 0.6), somatic actions
 *    (coverEars: S * 0.25; closeEyes: L * 0; stepAside: C/T * 0.45), and crowd density.
 *  - Supports Standard (busy >= 4, overload >= 7) and Dramatic (busy >= 3, overload >= 6) presets
 *    (legacy 'strong' maps to 'dramatic').
 *  - Maps Load 0..10 -> Heartbeat BPM 70..130 via computeBpm(load).
 *  - Converges toward targetLoad at ~1 point per 3 seconds; supports ?demo=1 live load pinning.
 */

import EFFECTS_CONFIG, { normalizePreset } from './effects.config.js';
import { get as defaultGetState, set as defaultSetState } from './core/state.js';
import { emit as defaultEmit, on as defaultOn } from './core/bus.js';

let busApi = { emit: defaultEmit, on: defaultOn };
let stateApi = { get: defaultGetState, set: defaultSetState };

let currentScene = null;
let currentLoad = 1.0;
let targetLoad = 1.0;
let choiceOffset = 0;        // Immediate +/- offset from choices, somatic actions, or recovery
let demoPinnedLoad = null;   // Non-null when ?demo=1 slider pins load
let recoveringUntil = 0;     // Timestamp until 3s overload fade-out completes
let lastOverloadAt = 0;
let overloadTriggeredInScene = false;
let tickTimer = null;
let initialized = false;
const unsubscribers = [];

// Local tracking of active somatic toggles in case state.somatic is not yet hydrated
const activeSomatic = {
  coveringEars: false,
  eyesClosed: false,
  steppedAside: false,
};

function getEffectWeight(effects, key, fallback = 0.6) {
  const cfg = effects?.[key];
  if (!cfg) return fallback;
  if (!cfg.on) return 0.15;
  return Math.max(0, Math.min(1, Number(cfg.intensity ?? fallback)));
}

function getPresetMultiplier(preset, effects) {
  const norm = normalizePreset(preset);
  switch (norm) {
    case 'calm':
      return 0.3;
    case 'light':
      return 0.64;
    case 'standard':
      return 0.96;
    case 'dramatic':
      return 1.32;
    case 'custom': {
      const keys = ['ripple', 'babble', 'glare', 'vignette', 'sway', 'jostle', 'haze'];
      const sum = keys.reduce((acc, k) => acc + getEffectWeight(effects, k, 0.5), 0);
      return 0.45 + (sum / keys.length) * 0.85;
    }
    default:
      return 0.96;
  }
}

export function getOverloadThreshold(preset) {
  return normalizePreset(preset) === 'dramatic'
    ? EFFECTS_CONFIG.safety.dramaticOverloadThreshold
    : EFFECTS_CONFIG.safety.overloadThreshold;
}

export function getBusyThreshold(preset) {
  return normalizePreset(preset) === 'dramatic'
    ? EFFECTS_CONFIG.safety.dramaticBusyThreshold
    : EFFECTS_CONFIG.safety.busyThreshold;
}

/**
 * Pure mapping of Load (0..10) to Heartbeat BPM (70..130).
 */
export function computeBpm(load = 1) {
  const clamped = Math.max(0, Math.min(10, Number(load) || 0));
  const { min, max } = EFFECTS_CONFIG.sensory.bpm;
  return Math.round(min + (clamped / 10) * (max - min));
}

/**
 * Pure computation of target sensory load (0..10) for a resolved scene and state snapshot.
 */
export function computeTargetLoad(scene, snap) {
  if (!scene || scene.id === 'home' || !scene.senses) return 0.6;

  const s = snap || {};
  const settings = s.settings || {};
  const effects = settings.effects || {};
  const prefs = settings.preferences || {};
  const equipped = s.equipped || {};
  const somatic = s.somatic || activeSomatic;

  const { S = 0, L = 0, C = 0, O = 0, T = 0, U = 0 } = scene.senses;

  // Gear + Somatic reductions
  let sEff = equipped.headphones ? S * EFFECTS_CONFIG.sensory.headphonesSoundMultiplier : S;
  if (somatic.coveringEars) {
    sEff *= EFFECTS_CONFIG.sensory.coverEarsSoundMultiplier;
  }

  let lEff = equipped.sunglasses ? L * EFFECTS_CONFIG.sensory.sunglassesLightMultiplier : L;
  if (somatic.eyesClosed) {
    lEff *= EFFECTS_CONFIG.sensory.closeEyesLightMultiplier;
  }

  const crowdMul = somatic.steppedAside ? EFFECTS_CONFIG.sensory.stepAsideCrowdMultiplier : 1.0;
  const cEff = C * crowdMul;
  const tEff = T * crowdMul;

  // Channel weights driven by settings + preference cards
  const soundPref = prefs.sound ? 1.22 : 1.0;
  const lightPref = prefs.light ? 1.22 : 1.0;
  const changePref = prefs.change ? 1.22 : 1.0;

  const wS = ((getEffectWeight(effects, 'ripple', 0.6) + getEffectWeight(effects, 'babble', 0.6)) * 0.5 * 0.65 + 0.55) * soundPref;
  const wL = (getEffectWeight(effects, 'glare', 0.6) * 0.55 + 0.45) * lightPref;
  const wC = (getEffectWeight(effects, 'density', 0.7) * 0.6 + getEffectWeight(effects, 'jostle', 0.5) * 0.4) * 0.8 + 0.35;
  const wO = getEffectWeight(effects, 'haze', 0.6) * 0.5 + 0.35;
  const wT = getEffectWeight(effects, 'jostle', 0.5) * 0.45 + 0.4;
  const wU = (getEffectWeight(effects, 'sway', 0.6) * 0.45 + 0.6) * changePref;

  let densityKey = s.density || 'normal';
  if (scene.chapter === 1 && s.departure === 'early' && densityKey === 'normal') {
    densityKey = 'quiet';
  }
  const densityBase = EFFECTS_CONFIG.sensory.densityMultipliers[densityKey] ?? 1.0;
  const densitySetting = effects.density?.on === false ? 0.8 : 0.75 + (effects.density?.intensity ?? 0.7) * 0.35;
  const densityFactor = densityBase * densitySetting;

  const weightedSum =
    sEff * 1.12 * wS +
    lEff * 0.85 * wL +
    cEff * 1.05 * wC * densityFactor +
    O * 0.65 * wO +
    tEff * 0.55 * wT +
    U * 0.95 * wU;

  const normPreset = normalizePreset(settings.preset);
  const presetMul = getPresetMultiplier(normPreset, effects);
  let mapped = weightedSum * presetMul * 0.86;

  // Calm preset strictly stays inside the Calm band (< 3.2)
  if (normPreset === 'calm') {
    mapped = Math.min(3.2, mapped);
  }

  return Math.max(0, Math.min(10, Number(mapped.toFixed(2))));
}

function isUiBlockedForOverload() {
  if (typeof document === 'undefined') return false;
  const screenRoot = document.getElementById('ui-screen-root');
  const modalRoot = document.getElementById('ui-modal-root');
  return Boolean(
    (screenRoot && screenRoot.children.length > 0) ||
    (modalRoot && modalRoot.children.length > 0)
  );
}

function maybeTriggerOverload(snap) {
  if (!currentScene || currentScene.id === 'home') return;
  const normPreset = normalizePreset(snap.settings?.preset);
  if (snap.paused || normPreset === 'calm') return;
  const threshold = getOverloadThreshold(normPreset);
  if (currentLoad < threshold) return;
  if (overloadTriggeredInScene) return;

  const now = Date.now();
  if (now < recoveringUntil) return;
  if (now - lastOverloadAt < EFFECTS_CONFIG.sensory.overloadCooldownMs) return;
  if (isUiBlockedForOverload()) return;

  overloadTriggeredInScene = true;
  lastOverloadAt = now;
  busApi.emit('overload:start', { load: currentLoad, sceneId: currentScene.id });
}

function stepTick() {
  const snap = stateApi.get();
  if (snap.paused) return;

  if (typeof demoPinnedLoad === 'number') {
    currentLoad = demoPinnedLoad;
    if (Math.abs((snap.load ?? 0) - currentLoad) >= 0.05) {
      stateApi.set({ load: currentLoad });
    }
    return;
  }

  const dtSec = EFFECTS_CONFIG.sensory.tickMs / 1000;
  targetLoad = computeTargetLoad(currentScene, snap);

  if (Math.abs(choiceOffset) > 0.01) {
    choiceOffset *= 0.92;
  } else {
    choiceOffset = 0;
  }

  const normPreset = normalizePreset(snap.settings?.preset);
  const effectiveTarget = Math.max(
    0,
    Math.min(
      normPreset === 'calm' ? 3.2 : 10,
      targetLoad + choiceOffset
    )
  );

  let convRate = EFFECTS_CONFIG.sensory.convergencePointsPerSec;
  if (activeSomatic.coveringEars || activeSomatic.eyesClosed || activeSomatic.steppedAside) {
    convRate *= 1.8; // Faster relief when actively using somatic coping
  }
  const maxStep = convRate * dtSec;
  const diff = effectiveTarget - currentLoad;
  if (Math.abs(diff) <= maxStep) {
    currentLoad = effectiveTarget;
  } else {
    currentLoad += Math.sign(diff) * maxStep;
  }
  currentLoad = Math.max(0, Math.min(10, Number(currentLoad.toFixed(2))));

  const overloadThreshold = getOverloadThreshold(normPreset);
  const busyThreshold = getBusyThreshold(normPreset);

  let nextEnergy = snap.energy || 0;
  if (currentScene && currentScene.id !== 'home' && !isUiBlockedForOverload()) {
    if (currentLoad >= overloadThreshold) nextEnergy += 0.055 * dtSec;
    else if (currentLoad >= busyThreshold) nextEnergy += 0.022 * dtSec;
  }
  nextEnergy = Math.max(0, Math.round(nextEnergy * 100) / 100);

  const roundedLoad = Math.round(currentLoad * 10) / 10;
  const patch = {};
  if (Math.abs((snap.load ?? 0) - roundedLoad) >= 0.1) {
    patch.load = roundedLoad;
  }
  if (Math.abs((snap.energy ?? 0) - nextEnergy) >= 0.05) {
    patch.energy = nextEnergy;
  }
  if (Object.keys(patch).length > 0) {
    stateApi.set(patch);
  }

  maybeTriggerOverload(stateApi.get());
}

export function recalculateNow({ immediate = false } = {}) {
  const snap = stateApi.get();
  targetLoad = computeTargetLoad(currentScene, snap);
  if (immediate && demoPinnedLoad === null) {
    currentLoad = Math.max(0, Math.min(10, targetLoad + choiceOffset));
    stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
  }
}

export function getSensorySnapshot() {
  return {
    sceneId: currentScene?.id || null,
    currentLoad,
    targetLoad,
    bpm: computeBpm(currentLoad),
    choiceOffset,
    demoPinnedLoad,
    recovering: Date.now() < recoveringUntil,
    recoveringUntil,
  };
}

export function init({ bus, state } = {}) {
  if (initialized) return getSensorySnapshot();
  initialized = true;

  if (bus) busApi = bus;
  if (state) stateApi = state;

  currentLoad = stateApi.get().load ?? 1.0;

  unsubscribers.push(
    busApi.on('scene:enter', ({ scene, sceneId }) => {
      currentScene = scene || { id: sceneId, senses: { S: 1, L: 1, C: 1, O: 0, T: 0, U: 0 } };
      overloadTriggeredInScene = false;
      choiceOffset = 0;

      const snap = stateApi.get();
      targetLoad = computeTargetLoad(currentScene, snap);

      // Recovery refuge scenes (visit-3192 autumn trees, visit-3204 quiet study seats)
      const isRecoveryScene = currentScene.id === 'visit-3192' || currentScene.id === 'visit-3204';

      if (typeof demoPinnedLoad === 'number') {
        currentLoad = demoPinnedLoad;
        stateApi.set({ load: currentLoad });
      } else if (currentScene.id === 'home') {
        currentLoad = 0.6;
        stateApi.set({ load: 0.6 });
      } else if (isRecoveryScene) {
        recoveringUntil = Date.now() + EFFECTS_CONFIG.sensory.recoveryFadeOutMs;
        currentLoad = Math.min(currentLoad, Math.max(1.2, targetLoad));
        stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
      } else {
        currentLoad = currentLoad + (targetLoad - currentLoad) * 0.35;
        currentLoad = Math.max(0, Math.min(10, Math.round(currentLoad * 10) / 10));
        stateApi.set({ load: currentLoad });
        maybeTriggerOverload(stateApi.get());
      }
    })
  );

  unsubscribers.push(
    busApi.on('scene:exit', () => {
      overloadTriggeredInScene = false;
    })
  );

  unsubscribers.push(
    busApi.on('choice:made', ({ load: deltaLoad = 0, tags = [] }) => {
      const snap = stateApi.get();
      currentLoad = snap.load ?? currentLoad;
      if (typeof deltaLoad === 'number' && deltaLoad !== 0) {
        choiceOffset = Math.max(-4, Math.min(3, choiceOffset + deltaLoad));
      }
      if (tags.includes('rest') && (snap.energy ?? 0) > 0) {
        stateApi.set({ energy: Math.max(0, Number((snap.energy - 1).toFixed(2))) });
      }
      targetLoad = computeTargetLoad(currentScene, snap);
    })
  );

  unsubscribers.push(
    busApi.on('somatic:action', ({ action, active }) => {
      const relief = EFFECTS_CONFIG.sensory.somaticRelief;
      if (action === 'coverEars') {
        activeSomatic.coveringEars = Boolean(active);
        if (active) {
          choiceOffset = Math.max(-4.5, choiceOffset + relief.coverEars);
          currentLoad = Math.max(0.8, currentLoad - 1.2);
          stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
        }
      } else if (action === 'closeEyes') {
        activeSomatic.eyesClosed = Boolean(active);
        if (active) {
          choiceOffset = Math.max(-4.5, choiceOffset + relief.closeEyes);
          currentLoad = Math.max(0.8, currentLoad - 1.0);
          stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
        }
      } else if (action === 'stepAside') {
        activeSomatic.steppedAside = Boolean(active);
        if (active) {
          choiceOffset = Math.max(-4.5, choiceOffset + relief.stepAside);
          currentLoad = Math.max(0.8, currentLoad - 1.0);
          stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
        }
      } else if (action === 'drinkWater') {
        const snap = stateApi.get();
        const nextEnergy = Math.max(0, Number(((snap.energy || 0) + relief.drinkWaterEnergy).toFixed(2)));
        currentLoad = Math.max(0.8, currentLoad - 0.8);
        stateApi.set({
          energy: nextEnergy,
          load: Math.round(currentLoad * 10) / 10,
        });
      }
      targetLoad = computeTargetLoad(currentScene, stateApi.get());
    })
  );

  unsubscribers.push(
    busApi.on('audio:focus-listen', ({ active }) => {
      if (active) {
        const snap = stateApi.get();
        const nextEnergy = Math.max(
          0,
          Number(((snap.energy || 0) + EFFECTS_CONFIG.sensory.somaticRelief.focusListenEnergy).toFixed(2))
        );
        stateApi.set({ energy: nextEnergy });
      }
    })
  );

  unsubscribers.push(
    busApi.on('demo:set-load', ({ load }) => {
      if (typeof load === 'number' && !Number.isNaN(load)) {
        demoPinnedLoad = Math.max(0, Math.min(10, Number(load.toFixed(1))));
        currentLoad = demoPinnedLoad;
        stateApi.set({ load: currentLoad });
      } else {
        demoPinnedLoad = null;
      }
    })
  );

  unsubscribers.push(
    busApi.on('emergency:uncomfortable', () => {
      demoPinnedLoad = null;
      activeSomatic.coveringEars = false;
      activeSomatic.eyesClosed = false;
      activeSomatic.steppedAside = false;
      recoveringUntil = Date.now() + EFFECTS_CONFIG.sensory.recoveryFadeOutMs;
      choiceOffset = -3.0;
      currentLoad = Math.min(currentLoad, 1.8);
      stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
    })
  );

  unsubscribers.push(
    busApi.on('overload:recover', ({ via }) => {
      const now = Date.now();
      recoveringUntil = now + EFFECTS_CONFIG.sensory.recoveryFadeOutMs;
      lastOverloadAt = now;
      demoPinnedLoad = null;
      choiceOffset = via === 'quiet' ? -2.4 : -1.8;
      currentLoad = Math.min(3.8, Math.max(1.5, (stateApi.get().load ?? 7) - 3));
      stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
    })
  );

  unsubscribers.push(
    busApi.on('settings:changed', ({ path, value }) => {
      const snap = stateApi.get();
      targetLoad = computeTargetLoad(currentScene, snap);

      if (path === 'preset' && normalizePreset(value) === 'calm') {
        demoPinnedLoad = null;
        currentLoad = Math.min(currentLoad, 2.2);
        stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
      } else if (path === 'equipped.headphones' || path === 'equipped.sunglasses') {
        currentLoad = currentLoad + (targetLoad - currentLoad) * 0.5;
        stateApi.set({ load: Math.round(currentLoad * 10) / 10 });
      }
    })
  );

  unsubscribers.push(
    busApi.on('density:changed', () => {
      targetLoad = computeTargetLoad(currentScene, stateApi.get());
    })
  );

  unsubscribers.push(
    busApi.on('item:changed', () => {
      targetLoad = computeTargetLoad(currentScene, stateApi.get());
    })
  );

  tickTimer = setInterval(stepTick, EFFECTS_CONFIG.sensory.tickMs);

  return {
    init,
    computeTargetLoad,
    computeBpm,
    getOverloadThreshold,
    getBusyThreshold,
    recalculateNow,
    getSensorySnapshot,
  };
}

export function destroy() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  while (unsubscribers.length) {
    const off = unsubscribers.pop();
    off?.();
  }
  initialized = false;
}

export default {
  init,
  destroy,
  computeTargetLoad,
  computeBpm,
  getOverloadThreshold,
  getBusyThreshold,
  recalculateNow,
  getSensorySnapshot,
};
