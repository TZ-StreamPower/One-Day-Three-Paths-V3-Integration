/**
 * Core Game Engine Orchestrator (src/engine.js — v2).
 * Coordinates state, i18n, 7 play modes, 1024x1536 stage, first-person SVG hands,
 * sticker UI components, mandatory Dramatic gate & sound calibration, permanent
 * "I'm uncomfortable" breather flow, ?demo=1 presenter mode, and plug-in hooks
 * for WP3 (sensory/effects/audio/settings-view), WP4 (walk-overlay), WP5 (entities),
 * WP6 (prologue/ending), and WP9 (body-reactions/demo).
 */

import CONFIG from '../config.js';
import bus, { emit, on } from './core/bus.js';
import state, {
  get as getState,
  set as setState,
  applyPreset,
  setSomatic,
  normalizePresetName,
  resetRun,
} from './core/state.js';
import i18n, { loadLang, t, getUi } from './core/i18n.js';
import scenesApi, {
  loadScenes,
  getSceneImageUrl,
  preloadUpcomingScenes,
  resolveScene,
} from './scenes.js';
import modesApi, {
  parseUrlParams,
  getModeConfig,
  getModeSceneList,
  notifyParentExit,
} from './modes.js';
import stageApi, { initStage, transitionToSceneImage } from './stage.js';
import handsApi, { initHands } from './hands.js';
import { initTopbar, setCurrentSceneForTopbar, renderTopbar } from './ui/topbar.js';
import { initHotspots, setHotspotsForScene, setHotspotHandlers } from './ui/hotspots.js';
import { initPanel, setPanelScene } from './ui/panel.js';
import {
  closeModal,
  isModalOpen,
  showFallbackSettingsCard,
  showLoadStatusCard,
  showOverloadCard,
  showBreatherModal,
} from './ui/cards.js';
import { openPauseMenu } from './ui/pause.js';
import { openResourcesModal } from './ui/resources.js';
import {
  hideScreenOverlay,
  showWelcomeScreen,
  showCalibrationScreen,
  showQuickSetupScreen,
  showEndingCardScreen,
} from './ui/welcome.js';

let allScenes = [];
let modeScenes = [];
let currentIndex = 0;
let currentFlow = 'welcome'; // 'welcome' | 'calibration' | 'setup' | 'playing' | 'ending'
let sceneEventTimers = [];
let captionTimer = null;
let sceneGeneration = 0;
let advanceLockUntil = -Infinity;
const ADVANCE_GUARD_MS = 320;

// Peer modules
const plugins = {
  sensory: null,
  effects: null,
  audio: null,
  captions: null,
  settingsView: null,
  entities: null,
  atmosphere: null,
  prologue: null,
  ending: null,
  walkOverlay: null,
  bodyReactions: null,
  voices: null,
  demo: null,
};

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function clearSceneEventTimers() {
  for (const id of sceneEventTimers) clearTimeout(id);
  sceneEventTimers = [];
}

function clearFallbackCaption() {
  clearTimeout(captionTimer);
  if (plugins.captions && typeof plugins.captions.clearCaptions === 'function') {
    plugins.captions.clearCaptions();
    return;
  }
  const slot = document.getElementById('layer-captions');
  if (slot) slot.innerHTML = '';
}

function showFallbackCaption(text) {
  if (plugins.captions) return; // WP3 captions.js handles #layer-captions when mounted
  const slot = document.getElementById('layer-captions');
  if (!slot || !text) return;
  slot.innerHTML = `<div class="caption-pill">${String(text).replace(/</g, '&lt;')}</div>`;
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => {
    if (slot) slot.innerHTML = '';
  }, 4200);
}

function estimateFallbackLoad(scene) {
  if (plugins.sensory) return; // WP3 sensory.js owns continuous load when mounted
  if (!scene || !scene.senses) return;
  const s = getState();
  const { S = 0, L = 0, C = 0, O = 0, T = 0, U = 0 } = scene.senses;
  const sEff = s.equipped?.headphones ? S * 0.5 : S;
  const lEff = s.equipped?.sunglasses ? L * 0.6 : L;
  const preset = normalizePresetName(s.settings.preset);
  const presetFactor =
    preset === 'calm'
      ? 0.35
      : preset === 'light'
      ? 0.65
      : preset === 'dramatic'
      ? 1.25
      : 0.9;
  const raw = (sEff * 1.1 + lEff * 0.8 + C * 1.0 + O * 0.6 + T * 0.5 + U * 0.9) * presetFactor;
  const mapped = Math.max(0, Math.min(9, Math.round(raw * 0.72)));
  setState({ load: mapped });
}

function scheduleSceneEvents(scene) {
  clearSceneEventTimers();
  if (!scene || !Array.isArray(scene.events)) return;
  const gen = sceneGeneration;
  for (const ev of scene.events) {
    const delay = typeof ev.at === 'number' ? ev.at : 1500;
    const tid = setTimeout(() => {
      if (gen !== sceneGeneration || getState().paused || getState().somatic?.emergencyFade || currentFlow !== 'playing') return;
      if (ev.audio || ev.caption) {
        emit('audio:cue', {
          id: ev.audio || 'cue',
          captionKey: ev.audio || '',
          caption: ev.caption || '',
        });
      }
      if (ev.fx) {
        emit('fx:play', {
          id: ev.fx,
          intensity: ev.intensity,
          ms: ev.ms,
        });
      }
    }, delay);
    sceneEventTimers.push(tid);
  }
}

function openSettings() {
  if (plugins.settingsView && typeof plugins.settingsView.open === 'function') {
    plugins.settingsView.open();
    return;
  }
  showFallbackSettingsCard();
}

function openCalibration(onDone) {
  const prevFlow = currentFlow;
  currentFlow = 'calibration';
  if (isModalOpen()) closeModal();
  showCalibrationScreen({
    modeId: getState().mode,
    onToggleLang: () => toggleLanguage(),
    onBack: () => {
      hideScreenOverlay();
      currentFlow = prevFlow === 'calibration' ? 'playing' : prevFlow;
      openSettings();
    },
    onDone: () => {
      hideScreenOverlay();
      currentFlow = prevFlow === 'calibration' ? 'playing' : prevFlow;
      if (typeof onDone === 'function') {
        onDone();
      }
    },
  });
}

function openWelcomeNotice() {
  const prevFlow = currentFlow;
  currentFlow = 'welcome';
  if (isModalOpen()) closeModal();
  showWelcomeScreen({
    modeId: getState().mode,
    onToggleLang: () => toggleLanguage(),
    onStart: () => {
      hideScreenOverlay();
      currentFlow = prevFlow === 'welcome' ? 'playing' : prevFlow;
    },
  });
}

function triggerUncomfortable() {
  emit('emergency:uncomfortable', { source: 'api' });
}

function handleEmergencyUncomfortable() {
  sceneGeneration += 1;
  clearSceneEventTimers();
  clearFallbackCaption();
  setState({ paused: true });
  setSomatic({
    emergencyFade: true,
    coveringEars: false,
    eyesClosed: false,
    steppedAside: false,
    focusingListen: false,
  });
  if (plugins.bodyReactions && typeof plugins.bodyReactions.emergencyFadeOut === 'function') {
    try {
      plugins.bodyReactions.emergencyFadeOut();
    } catch {
      // ignore
    }
  }
  if (plugins.voices && typeof plugins.voices.emergencyFadeOut === 'function') {
    try {
      plugins.voices.emergencyFadeOut();
    } catch {
      // ignore
    }
  }
  if (plugins.atmosphere && typeof plugins.atmosphere.emergencyFadeOut === 'function') {
    try {
      plugins.atmosphere.emergencyFadeOut();
    } catch {
      // ignore
    }
  }

  showBreatherModal({
    onSwitchCalm: () => {
      applyPreset('calm');
      setSomatic({ emergencyFade: false });
      setState({ paused: false, load: Math.min(2, getState().load ?? 1) });
    },
    onResume: () => {
      setSomatic({ emergencyFade: false });
      setState({ paused: false });
    },
    onSettings: () => {
      setSomatic({ emergencyFade: false });
      setState({ paused: false });
      openSettings();
    },
  });
}

function enterSceneByIndex(index, { animate = true, preserveProgress = false } = {}) {
  if (!modeScenes.length) return;
  const prevSceneId = getState().sceneId;
  const clamped = Math.max(0, Math.min(modeScenes.length - 1, index));
  currentIndex = clamped;

  const baseScene = modeScenes[currentIndex];
  const resolved = resolveScene(baseScene, getState());
  if (!resolved) return;

  if (!preserveProgress) {
    sceneGeneration += 1;
    clearSceneEventTimers();
    clearFallbackCaption();
    if (isModalOpen()) closeModal();
    if (prevSceneId && prevSceneId !== resolved.id) {
      emit('scene:exit', { sceneId: prevSceneId });
    }
  }

  currentFlow = 'playing';
  hideScreenOverlay();
  setState({ sceneId: resolved.id, paused: false });
  if (!preserveProgress && getState().somatic?.emergencyFade) {
    setSomatic({ emergencyFade: false });
  }

  const imgUrl = getSceneImageUrl(resolved);
  transitionToSceneImage(imgUrl, resolved, { animate });
  preloadUpcomingScenes(modeScenes, currentIndex);

  setCurrentSceneForTopbar(resolved);
  setHotspotsForScene(resolved);
  setPanelScene(resolved, {
    isLastScene: currentIndex === modeScenes.length - 1,
    preserveProgress,
    sceneIndex: currentIndex,
    totalScenes: modeScenes.length,
    nextSceneTitle: modeScenes[currentIndex + 1]?.title || '',
  });

  if (resolved.id === 'home' && plugins.prologue && typeof plugins.prologue.mount === 'function') {
    plugins.prologue.mount({ scene: resolved, onContinue: () => advanceScene() });
  }

  estimateFallbackLoad(resolved);

  if (!preserveProgress) {
    emit('scene:enter', {
      sceneId: resolved.id,
      index: currentIndex,
      chapter: resolved.chapter ?? 0,
      mode: getState().mode,
      scene: resolved,
    });
    scheduleSceneEvents(resolved);
  }
}

function advanceScene({ fromModal = false, bypassGuard = false } = {}) {
  if (currentFlow !== 'playing') return false;
  const s = getState();
  if (s.paused || s.somatic?.emergencyFade) return false;
  if (!fromModal && isModalOpen()) return false;

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (!bypassGuard && now < advanceLockUntil) return false;
  advanceLockUntil = now + ADVANCE_GUARD_MS;

  sceneGeneration += 1;
  clearSceneEventTimers();
  if (currentIndex + 1 < modeScenes.length) {
    enterSceneByIndex(currentIndex + 1, { animate: true });
  } else {
    enterEnding();
  }
  return true;
}

function enterEnding() {
  sceneGeneration += 1;
  clearSceneEventTimers();
  clearFallbackCaption();
  if (isModalOpen()) closeModal();
  setCurrentSceneForTopbar(null);
  const prevId = getState().sceneId;
  if (prevId) emit('scene:exit', { sceneId: prevId });
  currentFlow = 'ending';
  const modeId = getState().mode;

  if (plugins.ending && typeof plugins.ending.show === 'function') {
    plugins.ending.show({
      modeId,
      scenes: modeScenes,
      onRetry: () => restartCurrentMode(),
      onPlayFull: () => switchMode('full'),
      onToggleLang: () => toggleLanguage(),
    });
    return;
  }

  showEndingCardScreen({
    modeId,
    scenes: modeScenes,
    onRetry: () => restartCurrentMode(),
    onPlayFull: () => switchMode('full'),
    onToggleLang: () => toggleLanguage(),
  });
}

function enterSetupStep(safeMode) {
  currentFlow = 'setup';
  showQuickSetupScreen({
    modeId: safeMode,
    onToggleLang: () => toggleLanguage(),
    onBack: () => startModeFlow(safeMode),
    onNeedCalibration: () => {
      openCalibration(() => enterSetupStep(safeMode));
    },
    onConfirm: () => {
      enterSceneByIndex(0, { animate: false });
    },
  });
}

function startModeFlow(modeId, { jumpScene = null, demo = false, preset = null } = {}) {
  const safeMode = getModeConfig(modeId).id;
  setState({ mode: safeMode });
  modeScenes = getModeSceneList(safeMode, allScenes);

  if (preset) {
    applyPreset(preset);
    if (preset === 'dramatic') setState({ calibrationDone: true });
  }

  if (demo) {
    if (!preset && !prefersReducedMotion()) {
      applyPreset('dramatic');
    }
    setState({ calibrationDone: true });
    const targetId = jumpScene || 'station';
    const idx = modeScenes.findIndex((s) => s.id === targetId);
    enterSceneByIndex(idx >= 0 ? idx : 0, { animate: false });
    return;
  }

  if (jumpScene) {
    const idx = modeScenes.findIndex((s) => s.id === jumpScene);
    if (idx >= 0) {
      enterSceneByIndex(idx, { animate: false });
      return;
    }
  }

  // Enter the first scene directly; Welcome/Content Notice, Sound Calibration,
  // and Sensory Setup are accessible anytime via Settings buttons.
  enterSceneByIndex(0, { animate: false });
}

function restartCurrentMode() {
  sceneGeneration += 1;
  advanceLockUntil = 0;
  clearSceneEventTimers();
  resetRun(true);
  startModeFlow(getState().mode);
}

function switchMode(newModeId) {
  sceneGeneration += 1;
  advanceLockUntil = 0;
  clearSceneEventTimers();
  resetRun(true);
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('play', newModeId);
    url.searchParams.delete('scene');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
  startModeFlow(newModeId);
}

async function toggleLanguage() {
  const nextLang = getState().lang === 'en-GB' ? 'zh-CN' : 'en-GB';
  await setLanguage(nextLang);
}

async function setLanguage(lang) {
  const safeLang = lang === 'zh-CN' ? 'zh-CN' : 'en-GB';
  clearFallbackCaption();
  if (isModalOpen()) closeModal();
  await loadLang(safeLang);
  allScenes = await loadScenes(safeLang);
  setState({ lang: safeLang });
  modeScenes = getModeSceneList(getState().mode, allScenes);

  try {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', safeLang);
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }

  renderTopbar();

  if (currentFlow === 'welcome') {
    openWelcomeNotice();
  } else if (currentFlow === 'calibration') {
    openCalibration();
  } else if (currentFlow === 'setup') {
    enterSetupStep(getState().mode);
  } else if (currentFlow === 'ending') {
    enterEnding();
  } else if (currentFlow === 'playing') {
    enterSceneByIndex(currentIndex, { animate: false, preserveProgress: true });
  }
}

async function loadOptionalModule(name, path, context) {
  try {
    const mod = await import(path);
    plugins[name] = mod.default || mod;
    if (typeof mod.init === 'function') {
      await mod.init(context);
    } else if (mod.default && typeof mod.default.init === 'function') {
      await mod.default.init(context);
    }
  } catch {
    // Peer WP module not yet present — fallbacks handle gracefully
  }
}

async function loadEnabledPlugins(params) {
  const flags = CONFIG.modules || {};
  const all = Boolean(params.loadAllModules);
  const ctx = {
    bus,
    state,
    i18n,
    scenes: scenesApi,
    modes: modesApi,
    stage: stageApi,
    hands: handsApi,
    engine: publicApi,
    seed: params.seed || null,
  };

  const tasks = [];
  if (all || flags.captions) tasks.push(loadOptionalModule('captions', './captions.js', ctx));
  if (all || flags.sensory) tasks.push(loadOptionalModule('sensory', './sensory.js', ctx));
  if (all || flags.effects) tasks.push(loadOptionalModule('effects', './effects.js', ctx));
  if (all || flags.audio) tasks.push(loadOptionalModule('audio', './audio.js', ctx));
  if (all || flags.settingsView) tasks.push(loadOptionalModule('settingsView', './ui/settings-view.js', ctx));
  if (all || flags.entities) tasks.push(loadOptionalModule('entities', './entities/index.js', ctx));
  if (all || flags.atmosphere) tasks.push(loadOptionalModule('atmosphere', './atmosphere.js', ctx));
  if (all || flags.prologue) tasks.push(loadOptionalModule('prologue', './prologue.js', ctx));
  if (all || flags.ending) tasks.push(loadOptionalModule('ending', './ending.js', ctx));
  if (all || flags.bodyReactions) tasks.push(loadOptionalModule('bodyReactions', './body-reactions.js', ctx));
  if (all || flags.voices) tasks.push(loadOptionalModule('voices', './voices.js', ctx));
  if (params.demo && (all || flags.demo !== false)) {
    tasks.push(loadOptionalModule('demo', './demo.js', ctx));
  }
  if (params.debugWalk && (all || flags.walkOverlay !== false)) {
    tasks.push(loadOptionalModule('walkOverlay', './debug/walk-overlay.js', ctx));
  }

  await Promise.all(tasks);
}

function bindGlobalEvents() {
  // Audio cues always render captions even when audio is muted or WP3 audio.js is not yet loaded
  on('audio:cue', ({ caption, captionKey }) => {
    const ui = getUi();
    const resolved = caption || ui.captions?.[captionKey] || (captionKey ? t(`captions.${captionKey}`) : '');
    if (resolved && resolved !== `captions.${captionKey}`) {
      showFallbackCaption(resolved);
    }
  });

  // Overload moment modal hook
  on('overload:start', () => {
    showOverloadCard(() => {
      showFallbackCaption(t('overload.recovered'));
    });
  });

  // Permanent "I'm uncomfortable" emergency breather hook
  on('emergency:uncomfortable', () => {
    handleEmergencyUncomfortable();
  });

  // Sync autism-friendly accessibility body classes
  const syncA11yClasses = (snap) => {
    const a11y = snap?.settings?.accessibility || {};
    document.body.classList.toggle('a11y-low-stim', Boolean(a11y.lowStim));
    document.body.classList.toggle('a11y-wide-spacing', Boolean(a11y.wideSpacing));
    document.body.classList.toggle('a11y-minimal-ui', Boolean(a11y.minimalUi));
  };
  syncA11yClasses(getState());
  state.subscribe(syncA11yClasses);

  // Keyboard accessibility: Escape pause/close + gentle single-key shortcuts (ignored while typing)
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable;
    if (e.key === 'Escape') {
      if (isModalOpen()) {
        closeModal();
      } else if (currentFlow === 'playing') {
        openPauseMenu({
          scenes: modeScenes,
          onSettings: openSettings,
          onJumpScene: (id) => {
            const idx = modeScenes.findIndex((s) => s.id === id);
            if (idx >= 0) enterSceneByIndex(idx, { animate: false });
          },
          onSwitchMode: switchMode,
          onRestart: restartCurrentMode,
        });
      }
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || currentFlow !== 'playing') return;
    const k = e.key.toLowerCase();
    if (k === 'c') {
      const cur = getState().settings?.preset;
      applyPreset(cur === 'calm' ? 'standard' : 'calm');
    } else if (k === 'm') {
      state.updateSetting('volume.muted', !getState().settings?.volume?.muted);
    } else if (k === 'h' && !isModalOpen()) {
      plugins.voices?.openHeardLog?.();
    } else if (k === 'u') {
      emit('emergency:uncomfortable', { source: 'keyboard' });
    }
  });
}

const publicApi = {
  enterSceneByIndex,
  enterSceneById: (id) => {
    const idx = modeScenes.findIndex((s) => s.id === id);
    if (idx >= 0) enterSceneByIndex(idx, { animate: false });
  },
  advanceScene,
  enterEnding,
  setLanguage,
  toggleLanguage,
  switchMode,
  restartCurrentMode,
  openSettings,
  openCalibration,
  openWelcomeNotice,
  openHeardLog: () => plugins.voices?.openHeardLog?.(),
  triggerDirectedVoice: (sceneId) => plugins.voices?.triggerDirectedSequence?.(sceneId || getState().sceneId),
  triggerUncomfortable,
  getCurrentScene: () => modeScenes[currentIndex] || null,
  getModeScenes: () => [...modeScenes],
  getAllScenes: () => [...allScenes],
  notifyParentExit,
};

async function boot() {
  const params = parseUrlParams();
  const initLang = params.lang || getState().lang || 'en-GB';

  await loadLang(initLang);
  allScenes = await loadScenes(initLang);
  setState({ lang: initLang, mode: params.mode });

  initStage();
  initHands();
  initHotspots();
  setHotspotHandlers({
    onHomeReady: () => advanceScene(),
  });

  initTopbar({
    onPause: () => {
      if (currentFlow !== 'playing') return;
      openPauseMenu({
        scenes: modeScenes,
        onSettings: openSettings,
        onJumpScene: (id) => {
          const idx = modeScenes.findIndex((s) => s.id === id);
          if (idx >= 0) enterSceneByIndex(idx, { animate: false });
        },
        onSwitchMode: switchMode,
        onRestart: restartCurrentMode,
      });
    },
    onSettings: openSettings,
    onResources: () => openResourcesModal('contacts'),
    onHeardLog: () => {
      if (plugins.voices && typeof plugins.voices.openHeardLog === 'function') {
        plugins.voices.openHeardLog();
      } else {
        emit('voices:open-log', {});
      }
    },
    onToggleLang: () => toggleLanguage(),
    onLoadInfo: () => showLoadStatusCard(),
  });

  initPanel({
    onContinue: (opts) => advanceScene(opts),
    onSceneReResolve: () => {
      enterSceneByIndex(currentIndex, { animate: false, preserveProgress: true });
    },
  });

  bindGlobalEvents();
  await loadEnabledPlugins(params);

  window.__UCL_EAST_GAME__ = {
    api: publicApi,
    bus,
    state,
    i18n,
    stage: stageApi,
    hands: handsApi,
    plugins,
  };

  startModeFlow(params.mode, {
    jumpScene: params.jumpScene,
    demo: params.demo,
    preset: params.preset,
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}

export default publicApi;
