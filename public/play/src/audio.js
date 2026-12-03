/**
 * Pure Web Audio API Synthesizer & v2 "Loss of Filtering" Engine (src/audio.js).
 *
 * Zero external audio files required (supports optional CONFIG.audioOverrides *.ogg).
 * Implements MASTER_SPEC_codex_prompt_v2.md §4.5, §4.9, & §6:
 *  - User-gesture unlock only (never auto-plays before gesture), 500 ms master fade-in
 *  - Emergency duck <= 100 ms on Mute / Calm / "I'm uncomfortable"
 *  - Master chain: [Ambient + Events + NoiseFloor + Babble + Body + Construction]
 *      -> Reverb Send + Dry -> Loss-of-Filtering DynamicsCompressor (1.5:1 -> 8:1)
 *      -> Master Lowpass (normal / headphones / coverEars -18dB / closeEyes -6dB / overload)
 *      -> MasterGain -> Brickwall Limiter (Peak <= -3 dBFS, Sustained RMS <= -18 dBFS)
 *  - Spatialized stereo cues (StereoPannerNode): dogBark (-0.65 left, 2-3 bursts in Dramatic),
 *      siren (+0.85 -> -0.85 R->L Doppler sweep), trayClatter, whistle, trainRail, crowdShout,
 *      stationPA, stairsSteps, excavatorWork, maintenanceWork, clockTick, keyboardClick, chairScrape
 *  - Burst gap limiter: enforces >= 1.5s between bursts above -6 dBFS
 *  - Body sounds: Heartbeat (70->130 BPM), Breathing, Tinnitus (<= -30 dBFS), Cloth rustle
 *  - Focus Listen (audio:focus-listen): +6 dB target events, -12 dB background/babble for 4s
 *  - Audio Calibration (audio:calibrate-play): 'pink' reference & 'peak' dramatic preview
 *  - Exports renderLoudestDramaticOffline() for 30s OfflineAudioContext loudness QA
 */

import CONFIG from '../config.js';
import EFFECTS_CONFIG, { normalizePreset } from './effects.config.js';
import { computeBpm, getOverloadThreshold, getBusyThreshold } from './sensory.js';
import { get as defaultGetState, set as defaultSetState, subscribe as defaultSubscribe } from './core/state.js';
import { on as defaultOn, emit as defaultEmit } from './core/bus.js';

let busApi = { on: defaultOn, emit: defaultEmit };
let stateApi = { get: defaultGetState, set: defaultSetState, subscribe: defaultSubscribe };

let ctx = null;
let masterGain = null;
let limiterGain = null;
let lossCompressor = null;
let brickwallLimiter = null;
let masterFilter = null;
let reverbDelay = null;
let reverbFeedback = null;
let reverbWetGain = null;
let outputAnalyser = null;
let outputSamples = null;

let ambientGain = null;
let eventsGain = null;
let noiseFloorGain = null;
let babbleGain = null;
let bodyGain = null;
let constructionGain = null;
let voicesGain = null;
let voicesReverbSend = null;
let granularBedActive = false;

let pinkNoiseBuffer = null;
let activeAmbientNodes = [];
let activeNoiseFloorNodes = [];
let activeBabbleNodes = [];
let activeCalibrationNodes = [];

let overloadHumOsc = null;
let overloadHumGain = null;
let tinnitusOsc = null;
let tinnitusGain = null;
let tinnitusTimeout = null;

let heartbeatTimer = null;
let breathingTimer = null;
let constructionTimer = null;
let ambientTextureTimer = null;
let dramaticTrayTimer = null;
let lectureTickTimer = null;
let focusListenTimer = null;

let focusListenActive = false;
let somaticEarCover = false;
let somaticEyesClosed = false;
let lastHighBurstAt = 0;

let currentScene = null;
let initialized = false;
let unlocked = false;
const oggBufferCache = new Map();
const unsubscribers = [];

const STATION_SCENES = new Set([
  'station',
  'station-stairs',
  'station-subway-entry',
  'station-subway-corridor',
  'station-ticket-hall',
]);

const TILE_SCENES = new Set([
  'station',
  'station-stairs',
  'station-subway-entry',
  'station-subway-corridor',
  'station-ticket-hall',
  'visit-3195',
  'visit-atrium-lobby',
  'visit-3196',
  'visit-3199',
  'visit-3207',
]);
const LEAVES_SCENES = new Set([
  'construction-dog', 'visit-3192', 'visit-3193', 'visit-3194',
]);
const CARPET_SCENES = new Set([
  'visit-3204', 'visit-3205', 'visit-3210', 'visit-3188',
]);

export function getSurfaceForScene(sceneId) {
  if (TILE_SCENES.has(sceneId)) return 'tile';
  if (LEAVES_SCENES.has(sceneId)) return 'leaves';
  if (CARPET_SCENES.has(sceneId)) return 'carpet';
  return 'pavement';
}

const ACOUSTICS_PROFILES = Object.freeze({
  tile_hall: Object.freeze({ type: 'tile_hall', reverbWet: 0.34, lowpassNearHz: 14000, lowpassFarHz: 3200 }),
  corridor: Object.freeze({ type: 'corridor', reverbWet: 0.30, lowpassNearHz: 13000, lowpassFarHz: 2800 }),
  stairs: Object.freeze({ type: 'stairs', reverbWet: 0.38, lowpassNearHz: 13000, lowpassFarHz: 2600 }),
  lecture: Object.freeze({ type: 'lecture', reverbWet: 0.28, lowpassNearHz: 14000, lowpassFarHz: 3400 }),
  classroom: Object.freeze({ type: 'classroom', reverbWet: 0.18, lowpassNearHz: 14000, lowpassFarHz: 3800 }),
  outdoor: Object.freeze({ type: 'outdoor', reverbWet: 0.08, lowpassNearHz: 15000, lowpassFarHz: 2400 }),
});

const SCENE_ACOUSTIC_TYPE = Object.freeze({
  station: 'tile_hall',
  'station-ticket-hall': 'tile_hall',
  'visit-3195': 'tile_hall',
  'visit-atrium-lobby': 'tile_hall',
  'visit-3196': 'tile_hall',
  'visit-3199': 'tile_hall',
  'visit-3200': 'tile_hall',
  'visit-3201': 'tile_hall',
  'visit-3202': 'tile_hall',
  'station-subway-entry': 'corridor',
  'station-subway-corridor': 'corridor',
  'visit-3203': 'corridor',
  'visit-3204': 'corridor',
  'visit-3208': 'corridor',
  'station-stairs': 'stairs',
  'visit-3206': 'stairs',
  'visit-3210': 'lecture',
  'visit-3188': 'classroom',
  'visit-3205': 'classroom',
  'construction-dog': 'outdoor',
  aquatics: 'outdoor',
  'visit-3189': 'outdoor',
  'visit-3191': 'outdoor',
  'visit-3192': 'outdoor',
  'visit-3193': 'outdoor',
  'visit-3194': 'outdoor',
  'visit-3207': 'outdoor',
  'aquatics-matchday': 'outdoor',
  westfield: 'outdoor',
});

export function getSceneAcoustics(sceneId) {
  const key = SCENE_ACOUSTIC_TYPE[sceneId] || 'outdoor';
  return { ...(ACOUSTICS_PROFILES[key] || ACOUSTICS_PROFILES.outdoor) };
}

/**
 * Shared Ambient Voices (v2.1) audio sub-bus contract.
 * Routes all voice clips & granular beds through voicesGain -> lossCompressor
 * -> masterFilter -> masterGain -> brickwallLimiter -> limiterGain (-3 dBFS ceiling).
 */
export function getVoicesBus() {
  return {
    get ctx() {
      return ctx;
    },
    get inputNode() {
      return voicesGain;
    },
    get reverbSend() {
      return voicesReverbSend || reverbDelay;
    },
    ensureReady() {
      return unlocked && ctx ? ctx : null;
    },
    getReverbSend() {
      return voicesReverbSend || reverbDelay;
    },
    getNodes() {
      return {
        ctx,
        inputNode: voicesGain,
        reverbSend: voicesReverbSend || reverbDelay,
        reverbWet: reverbWetGain,
        masterFilter,
      };
    },
    getSceneAcoustics(sceneId) {
      return getSceneAcoustics(sceneId);
    },
    setGranularBedActive(active) {
      const next = Boolean(active);
      if (granularBedActive === next) return;
      granularBedActive = next;
      syncMixSettings();
    },
  };
}

function ensureContext() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    // Safari can otherwise route Web Audio as ambient, respecting the ring/silent switch.
    try {
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch { /* Older browsers do not expose AudioSession. */ }
    ctx = new AudioCtx();
    buildMasterGraph();
    ctx.addEventListener('statechange', syncUnlockedState);
  }
  return ctx;
}

function createPinkNoiseBufferForCtx(targetCtx, seconds = 3.0) {
  const length = Math.floor(targetCtx.sampleRate * seconds);
  const buffer = targetCtx.createBuffer(1, length, targetCtx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  // Deterministic PRNG for reproducible offline & online pink noise
  let seed = 133742;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  for (let i = 0; i < length; i++) {
    const white = nextRand();
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.075;
    b6 = white * 0.115926;
  }
  return buffer;
}

function buildMasterGraph() {
  if (!ctx) return;

  // 1. Sub-bus gains
  ambientGain = ctx.createGain();
  eventsGain = ctx.createGain();
  noiseFloorGain = ctx.createGain();
  babbleGain = ctx.createGain();
  bodyGain = ctx.createGain();
  constructionGain = ctx.createGain();
  constructionGain.gain.value = 0;
  voicesGain = ctx.createGain();
  voicesGain.gain.value = 1.45;
  voicesReverbSend = ctx.createGain();
  voicesReverbSend.gain.value = 1.1;

  // 2. Loss-of-Filtering dynamic range compressor (1.5:1 -> 8:1 at high load)
  lossCompressor = ctx.createDynamicsCompressor();
  lossCompressor.threshold.value = -14;
  lossCompressor.knee.value = 8;
  lossCompressor.ratio.value = 1.8;
  lossCompressor.attack.value = 0.008;
  lossCompressor.release.value = 0.22;

  // 3. Spatial reverb tail network (lengthens as load rises)
  reverbDelay = ctx.createDelay(0.5);
  reverbDelay.delayTime.value = 0.11;
  reverbFeedback = ctx.createGain();
  reverbFeedback.gain.value = 0.22;
  const reverbLp = ctx.createBiquadFilter();
  reverbLp.type = 'lowpass';
  reverbLp.frequency.value = 2600;
  reverbWetGain = ctx.createGain();
  reverbWetGain.gain.value = 0.12;

  reverbDelay.connect(reverbLp);
  reverbLp.connect(reverbFeedback);
  reverbFeedback.connect(reverbDelay);
  reverbLp.connect(reverbWetGain);
  reverbWetGain.connect(lossCompressor);

  for (const sub of [ambientGain, eventsGain, noiseFloorGain, babbleGain, constructionGain]) {
    sub.connect(lossCompressor);
    sub.connect(reverbDelay);
  }
  // Ambient Voices (v2.1): dry path into lossCompressor + subtle room glue + dedicated wet send
  voicesGain.connect(lossCompressor);
  const voicesRoomGlue = ctx.createGain();
  voicesRoomGlue.gain.value = 0.2;
  voicesGain.connect(voicesRoomGlue);
  voicesRoomGlue.connect(reverbDelay);
  voicesReverbSend.connect(reverbDelay);
  // Body sounds stay close/intimate (no hall reverb)
  bodyGain.connect(lossCompressor);

  // 4. Master Lowpass Filter (headphones / coverEars / closeEyes / overload)
  masterFilter = ctx.createBiquadFilter();
  masterFilter.type = 'lowpass';
  masterFilter.frequency.value = EFFECTS_CONFIG.audio.normalLowpassHz;
  masterFilter.Q.value = 0.7;

  // 5. Master Gain (starts at 0 and fades in over 500 ms on unlock)
  masterGain = ctx.createGain();
  masterGain.gain.value = 0.0001;

  // 6. Brickwall Limiter + Hard -3 dBFS Ceiling (Peak <= -3 dBFS, RMS <= -18 dBFS)
  brickwallLimiter = ctx.createDynamicsCompressor();
  brickwallLimiter.threshold.value = -6;
  brickwallLimiter.knee.value = 2;
  brickwallLimiter.ratio.value = 20;
  brickwallLimiter.attack.value = 0.001;
  brickwallLimiter.release.value = 0.09;

  limiterGain = ctx.createGain();
  limiterGain.gain.value = EFFECTS_CONFIG.audio.maxLimiterGain; // 0.707 (-3.01 dBFS ceiling)

  lossCompressor.connect(masterFilter);
  masterFilter.connect(masterGain);
  masterGain.connect(brickwallLimiter);
  brickwallLimiter.connect(limiterGain);
  limiterGain.connect(ctx.destination);

  outputAnalyser = ctx.createAnalyser();
  outputAnalyser.fftSize = 1024;
  outputSamples = new Float32Array(outputAnalyser.fftSize);
  limiterGain.connect(outputAnalyser);

  pinkNoiseBuffer = createPinkNoiseBufferForCtx(ctx, 3.0);
}

function connectWithPan(targetCtx, sourceNode, destNode, pan = 0) {
  if (pan !== 0 && typeof targetCtx.createStereoPanner === 'function') {
    const panner = targetCtx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), targetCtx.currentTime);
    sourceNode.connect(panner);
    panner.connect(destNode);
    return panner;
  }
  sourceNode.connect(destNode);
  return null;
}

function syncUnlockedState() {
  if (!ctx) return false;
  const wasUnlocked = unlocked;
  unlocked = ctx.state === 'running';
  if (stateApi.get()?.audioUnlocked !== unlocked) {
    stateApi.set({ audioUnlocked: unlocked });
  }
  if (unlocked && !wasUnlocked && masterGain) {
    // 500 ms smooth master fade-in on first unlock
    const now = ctx.currentTime;
    const snap = stateApi.get();
    const vol = snap.settings?.volume || {};
    const target = vol.muted || snap.paused || snap.somatic?.emergencyFade
      ? 0
      : (vol.master ?? EFFECTS_CONFIG.audio.defaultMasterVolume);
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(Math.max(0.0001, target), now + EFFECTS_CONFIG.audio.fadeInMs / 1000);
  }
  // Scene entry often precedes mobile playback permission. Restart the bed and
  // notify voices immediately once permission is granted.
  if (unlocked && !wasUnlocked) {
    startAmbientForScene(currentScene);
    busApi.emit('audio:unlocked', { sceneId: currentScene?.id || null });
  }
  syncMixSettings();
  return unlocked;
}

export async function unlockAudio({ fromGesture = false } = {}) {
  const c = ensureContext();
  if (!c || c.state === 'closed') return false;
  if (fromGesture && c.state !== 'running') {
    // Silent 1-sample unlock buffer ensures iOS Safari opens playback audio without any BGM.
    try {
      const silentBuf = c.createBuffer(1, 1, 22050);
      const src = c.createBufferSource();
      src.buffer = silentBuf;
      src.connect(c.destination);
      src.start(0);
    } catch { /* ignore */ }
  }
  try {
    // iOS also uses "interrupted" after app switches and screen locks.
    if (c.state !== 'running') await c.resume();
  } catch {
    return false;
  }
  return syncUnlockedState();
}

export function getAudioSnapshot() {
  let outputRmsDbfs = -120;
  if (outputAnalyser && outputSamples && ctx?.state === 'running') {
    outputAnalyser.getFloatTimeDomainData(outputSamples);
    const rms = Math.sqrt(outputSamples.reduce((sum, n) => sum + n * n, 0) / outputSamples.length);
    if (rms > 1e-6) outputRmsDbfs = Math.round(20 * Math.log10(rms) * 10) / 10;
  }
  return {
    contextState: ctx?.state || 'uninitialized',
    unlocked,
    hasMusic: false,
    sceneId: currentScene?.id || null,
    ambientNodeCount: activeAmbientNodes.length,
    outputRmsDbfs,
  };
}

/**
 * Emergency duck within <= 100 ms (Mute, Calm, or "I'm uncomfortable").
 */
export function emergencyDuckAudio() {
  stopCalibrationAudio();
  if (!ctx || !masterGain) return;
  const now = ctx.currentTime;
  const tau = (EFFECTS_CONFIG.audio.emergencyDuckMs / 1000) / 3; // reaches ~95% in 100ms
  masterGain.gain.cancelScheduledValues(now);
  masterGain.gain.setTargetAtTime(0.0001, now, Math.max(0.015, tau));
  if (voicesGain) {
    voicesGain.gain.cancelScheduledValues(now);
    voicesGain.gain.setTargetAtTime(0.0001, now, Math.max(0.015, tau));
  }
  if (voicesReverbSend) {
    voicesReverbSend.gain.cancelScheduledValues(now);
    voicesReverbSend.gain.setTargetAtTime(0.0001, now, Math.max(0.015, tau));
  }
  syncOverloadHum(false);
  stopTinnitus();
}

function syncMixSettings() {
  if (!ctx || !masterGain || !masterFilter || !ambientGain || !eventsGain) return;
  const snap = stateApi.get();
  const normPreset = normalizePreset(snap.settings?.preset);
  const isDramatic = normPreset === 'dramatic';
  const isCalm = normPreset === 'calm';
  const vol = snap.settings?.volume || {};
  const muted = Boolean(vol.muted) || Boolean(snap.paused) ||
    Boolean(snap.somatic?.emergencyFade) || (typeof document !== 'undefined' && document.hidden);
  const hp = Boolean(snap.equipped?.headphones);
  const earCover = Boolean(snap.somatic?.coveringEars || somaticEarCover);
  const eyesClosed = Boolean(snap.somatic?.eyesClosed || somaticEyesClosed);
  const load = snap.load ?? 1;
  const now = ctx.currentTime;

  if (muted) {
    masterGain.gain.setTargetAtTime(0, now, 0.025); // <= 100ms duck
    syncOverloadHum(false);
    stopTinnitus();
    return;
  }

  // Master level with gear & somatic attenuation
  const master = Math.max(0, Math.min(1, Number(vol.master ?? EFFECTS_CONFIG.audio.defaultMasterVolume)));
  let gearScale = hp ? 0.5 : 1.0;
  if (earCover) gearScale *= 0.126; // -18 dB
  if (eyesClosed) gearScale *= 0.501; // -6 dB

  const tau = isCalm ? 0.025 : 0.08;
  masterGain.gain.setTargetAtTime(master * gearScale, now, tau);

  // Focus Listen: +6 dB target cues, -12 dB background/babble
  const bgFocusMul = focusListenActive ? 0.25 : 1.0;
  const fgFocusMul = focusListenActive ? 1.85 : 1.0;
  const dramaticEvMul = isDramatic ? 1.45 : 1.0;

  const ambLevel = Math.max(0, Math.min(1.2, Number(vol.ambient ?? 0.65) * 1.15)) * bgFocusMul;
  const evLevel = Math.max(0, Math.min(1.5, Number(vol.events ?? 0.7) * dramaticEvMul * fgFocusMul));
  const bodyLevel = isCalm ? 0 : Math.max(0, Math.min(1, Number(vol.body ?? 0.7)));
  const voicesEnabled = snap.settings?.voices?.on !== false;
  const voicesVol = Math.max(0, Math.min(1, Number(vol.voices ?? 0.75)));
  const voicesLevel = voicesEnabled ? voicesVol * (focusListenActive ? 2.4 : 2.0) : 0;

  ambientGain.gain.setTargetAtTime(ambLevel, now, 0.08);
  eventsGain.gain.setTargetAtTime(evLevel, now, 0.08);
  if (bodyGain) bodyGain.gain.setTargetAtTime(bodyLevel, now, 0.08);
  if (voicesGain) voicesGain.gain.setTargetAtTime(voicesLevel, now, voicesEnabled ? 0.06 : 0.035);
  if (voicesReverbSend) voicesReverbSend.gain.setTargetAtTime(voicesLevel * 0.75, now, voicesEnabled ? 0.06 : 0.035);
  if (constructionGain) {
    constructionGain.gain.setTargetAtTime(vol.construction && !isCalm ? 0.26 * bgFocusMul : 0, now, 0.12);
  }

  // "Loss of Filtering" (失去过滤): dynamic range compression, noise-floor lift, reverb tail, speech babble
  const lofCfg = EFFECTS_CONFIG.audio.lossOfFilter;
  const lofStart = isDramatic ? lofCfg.minLoadDramatic : lofCfg.minLoadStandard;
  const babbleStart = isDramatic ? lofCfg.babbleLoadDramatic : lofCfg.babbleLoadStandard;
  const isLectureContrast = currentScene?.id === 'visit-3210';

  if (lossCompressor && reverbWetGain && reverbFeedback && noiseFloorGain && babbleGain) {
    if (isCalm || load < lofStart - 1) {
      lossCompressor.ratio.setTargetAtTime(1.5, now, 0.2);
      lossCompressor.threshold.setTargetAtTime(-12, now, 0.2);
      reverbWetGain.gain.setTargetAtTime(0.10, now, 0.2);
      reverbFeedback.gain.setTargetAtTime(0.20, now, 0.2);
      noiseFloorGain.gain.setTargetAtTime(isLectureContrast ? 0.18 * bgFocusMul : 0.02 * bgFocusMul, now, 0.25);
      babbleGain.gain.setTargetAtTime(0, now, 0.25);
    } else {
      const lofFrac = Math.min(1, Math.max(0, (load - lofStart + 1) / (10 - lofStart + 1)));
      const ratio = 1.8 + lofFrac * (lofCfg.maxCompressionRatio - 1.8); // up to 8:1
      lossCompressor.ratio.setTargetAtTime(ratio, now, 0.2);
      lossCompressor.threshold.setTargetAtTime(-12 - lofFrac * 10, now, 0.2);

      // Longer reverb tail as load rises
      reverbWetGain.gain.setTargetAtTime(0.12 + lofFrac * 0.22, now, 0.25);
      reverbFeedback.gain.setTargetAtTime(0.22 + lofFrac * 0.26, now, 0.25);

      // Noise floor lifted +6 to +12 dB forward (especially prominent in visit-3210 lecture hall)
      const nfBase = isLectureContrast ? 0.24 : 0.05 + lofFrac * 0.16;
      noiseFloorGain.gain.setTargetAtTime(nfBase * bgFocusMul, now, 0.25);

      // Non-verbal formant speech-masking babble at load >= 7 (Dramatic >= 6)
      // When v2.1 scene-word granular bed is active, smoothly blend synthetic babble (x0.35)
      const showBabble = load >= babbleStart;
      const granularDuck = granularBedActive ? 0.35 : 1.0;
      const babbleTarget = showBabble
        ? (0.14 + ((load - babbleStart + 1) / 5) * 0.16) * bgFocusMul * granularDuck
        : 0;
      babbleGain.gain.setTargetAtTime(babbleTarget, now, 0.3);
    }
  }

  // Master Lowpass frequency: coverEars (420 Hz) < overload (650 Hz) < headphones (1100 Hz) < closeEyes (2400 Hz) < normal
  const overloadThreshold = getOverloadThreshold(normPreset);
  let targetHz = EFFECTS_CONFIG.audio.normalLowpassHz;
  if (earCover) {
    targetHz = EFFECTS_CONFIG.audio.earCoverLowpassHz;
  } else if (load >= overloadThreshold && !isCalm) {
    targetHz = EFFECTS_CONFIG.audio.overloadLowpassHz;
  } else if (hp) {
    targetHz = EFFECTS_CONFIG.audio.headphonesLowpassHz;
  } else if (eyesClosed) {
    targetHz = EFFECTS_CONFIG.audio.eyesClosedLowpassHz;
  }
  masterFilter.frequency.setTargetAtTime(targetHz, now, 0.22);

  const inOverload = load >= overloadThreshold && !isCalm;
  syncOverloadHum(inOverload);

  // Tinnitus at load >= 6 (Dramatic >= 5) when ears bodyReaction is enabled
  const earsEnabled = snap.settings?.bodyReactions?.ears !== false;
  const tinnitusLoadMin = isDramatic ? 5.5 : 6.2;
  if (earsEnabled && !isCalm && load >= tinnitusLoadMin) {
    startTinnitus({ continuous: true });
  } else if (!tinnitusTimeout) {
    stopTinnitus();
  }
}

function syncOverloadHum(active) {
  if (!ctx || !bodyGain) return;
  const now = ctx.currentTime;
  if (active && !overloadHumOsc && unlocked) {
    overloadHumOsc = ctx.createOscillator();
    overloadHumOsc.type = 'sine';
    overloadHumOsc.frequency.value = EFFECTS_CONFIG.audio.overloadHumHz;
    overloadHumGain = ctx.createGain();
    overloadHumGain.gain.setValueAtTime(0.0001, now);
    overloadHumGain.gain.linearRampToValueAtTime(EFFECTS_CONFIG.audio.overloadHumGain, now + 0.6);
    overloadHumOsc.connect(overloadHumGain);
    overloadHumGain.connect(bodyGain);
    overloadHumOsc.start(now);
  } else if (!active && overloadHumOsc && overloadHumGain) {
    const osc = overloadHumOsc;
    const g = overloadHumGain;
    overloadHumOsc = null;
    overloadHumGain = null;
    try {
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      osc.stop(now + 1.15);
    } catch {
      // ignore
    }
  }
}

/**
 * Tinnitus 4.1 kHz sine strictly capped <= -30 dBFS (0.022 linear = -33.1 dBFS).
 */
export function startTinnitus({ durationMs = 1800, continuous = false } = {}) {
  if (!ctx || !bodyGain || !unlocked) return;
  const snap = stateApi.get();
  if (snap.settings?.volume?.muted || snap.paused || normalizePreset(snap.settings?.preset) === 'calm') return;
  if (snap.settings?.bodyReactions?.ears === false) return;

  const now = ctx.currentTime;
  const maxGain = Math.min(0.022, EFFECTS_CONFIG.audio.tinnitusMaxGain); // Strictly <= -30 dBFS

  if (!tinnitusOsc) {
    tinnitusOsc = ctx.createOscillator();
    tinnitusOsc.type = 'sine';
    tinnitusOsc.frequency.value = 4150;
    tinnitusGain = ctx.createGain();
    tinnitusGain.gain.setValueAtTime(0.0001, now);
    tinnitusGain.gain.linearRampToValueAtTime(maxGain, now + 0.45);
    tinnitusOsc.connect(tinnitusGain);
    tinnitusGain.connect(bodyGain);
    tinnitusOsc.start(now);
  } else if (tinnitusGain) {
    tinnitusGain.gain.setTargetAtTime(maxGain, now, 0.25);
  }

  if (!continuous) {
    clearTimeout(tinnitusTimeout);
    tinnitusTimeout = setTimeout(() => {
      tinnitusTimeout = null;
      const curLoad = stateApi.get().load ?? 1;
      if (curLoad < 6) stopTinnitus();
    }, durationMs);
  }
}

export function stopTinnitus() {
  clearTimeout(tinnitusTimeout);
  tinnitusTimeout = null;
  if (!ctx || !tinnitusOsc || !tinnitusGain) return;
  const now = ctx.currentTime;
  const osc = tinnitusOsc;
  const g = tinnitusGain;
  tinnitusOsc = null;
  tinnitusGain = null;
  try {
    g.gain.setValueAtTime(g.gain.value, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
    osc.stop(now + 0.85);
  } catch {
    // ignore
  }
}

/**
 * Heartbeat lub-dub + overload temple thump (synced to 70..130 BPM).
 */
function synthHeartbeatBeat() {
  if (!ctx || !bodyGain || !unlocked) return;
  const snap = stateApi.get();
  const normPreset = normalizePreset(snap.settings?.preset);
  if (snap.paused || snap.settings?.volume?.muted || normPreset === 'calm') return;
  if (snap.settings?.bodyReactions?.body === false && snap.settings?.bodyReactions?.head === false) return;

  const load = snap.load ?? 1;
  const busyThreshold = getBusyThreshold(normPreset);
  if (load < busyThreshold) return;

  const now = ctx.currentTime;
  const intensity = Math.min(1, Math.max(0.25, (load - busyThreshold + 1) / 7));
  const baseAmp = 0.085 * intensity;

  // Lub-dub pair
  for (const [off, f0, f1, scale] of [[0, 64, 42, 1.0], [0.16, 56, 38, 0.72]]) {
    const t = now + off;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f1, t + 0.11);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(baseAmp * scale, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

    osc.connect(g);
    g.connect(bodyGain);
    osc.start(t);
    osc.stop(t + 0.14);
  }
}

function scheduleHeartbeatLoop() {
  clearTimeout(heartbeatTimer);
  const tick = () => {
    const snap = stateApi.get();
    const load = snap.load ?? 1;
    const bpm = computeBpm(load);
    const intervalMs = Math.max(460, Math.round(60000 / bpm));
    if (unlocked && !snap.paused && !snap.settings?.volume?.muted && currentScene && currentScene.id !== 'home') {
      synthHeartbeatBeat();
    }
    heartbeatTimer = setTimeout(tick, intervalMs);
  };
  heartbeatTimer = setTimeout(tick, 900);
}

/**
 * Subtle breathing cycle (slow -> shallow/faster with load; pauses briefly on strong smell O >= 3).
 */
function synthBreathCycle() {
  if (!ctx || !bodyGain || !pinkNoiseBuffer || !unlocked) return;
  const snap = stateApi.get();
  const normPreset = normalizePreset(snap.settings?.preset);
  if (snap.paused || snap.settings?.volume?.muted || normPreset === 'calm') return;
  if (snap.settings?.bodyReactions?.body === false) return;
  if (!currentScene || currentScene.id === 'home') return;
  if ((currentScene.senses?.O ?? 0) >= 3) return; // Holding breath in strong food smell (visit-3200)

  const load = snap.load ?? 1;
  const busyThreshold = getBusyThreshold(normPreset);
  if (load < busyThreshold + 0.5) return;

  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = pinkNoiseBuffer;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 520;
  bp.Q.value = 1.8;

  const dur = load >= 7 ? 0.65 : 0.95;
  const amp = Math.min(0.045, 0.018 + (load / 10) * 0.026);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(amp, now + dur * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  src.connect(bp);
  bp.connect(g);
  g.connect(bodyGain);
  src.start(now);
  src.stop(now + dur + 0.05);
}

function scheduleBreathingLoop() {
  clearTimeout(breathingTimer);
  const tick = () => {
    const snap = stateApi.get();
    const load = snap.load ?? 1;
    const periodMs = load >= 7 ? 2100 : load >= 4 ? 2900 : 3800;
    if (unlocked && !snap.paused && !snap.settings?.volume?.muted) {
      synthBreathCycle();
    }
    breathingTimer = setTimeout(tick, periodMs);
  };
  breathingTimer = setTimeout(tick, 1800);
}

function synthClothRustle() {
  if (!ctx || !bodyGain || !pinkNoiseBuffer || !unlocked) return;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = pinkNoiseBuffer;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1350;
  bp.Q.value = 1.4;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.055, now + 0.045);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
  src.connect(bp);
  bp.connect(g);
  g.connect(bodyGain);
  src.start(now);
  src.stop(now + 0.25);
}

function stopAmbientBed() {
  for (const list of [activeAmbientNodes, activeNoiseFloorNodes, activeBabbleNodes]) {
    for (const item of list) {
      try {
        if (item.gain && ctx) {
          item.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
        }
        if (item.node) {
          setTimeout(() => {
            try { item.node.stop(); } catch { /* ignore */ }
            try { item.node.disconnect(); } catch { /* ignore */ }
          }, 350);
        }
      } catch {
        // ignore
      }
    }
    list.length = 0;
  }
  clearInterval(constructionTimer);
  constructionTimer = null;
  clearInterval(ambientTextureTimer);
  ambientTextureTimer = null;
  clearInterval(dramaticTrayTimer);
  dramaticTrayTimer = null;
  clearInterval(lectureTickTimer);
  lectureTickTimer = null;
}

function startLossOfFilterLayers(scene) {
  if (!ctx || !unlocked || !noiseFloorGain || !babbleGain || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;

  // 1. Noise-floor continuous bed: 100 Hz fluorescent hum + ventilation hiss
  const humOsc = ctx.createOscillator();
  humOsc.type = 'sine';
  humOsc.frequency.value = 100;
  const humG = ctx.createGain();
  humG.gain.value = 0.035;
  humOsc.connect(humG);
  humG.connect(noiseFloorGain);
  humOsc.start(now);

  const hissSrc = ctx.createBufferSource();
  hissSrc.buffer = pinkNoiseBuffer;
  hissSrc.loop = true;
  const hissBp = ctx.createBiquadFilter();
  hissBp.type = 'bandpass';
  hissBp.frequency.value = 1850;
  hissBp.Q.value = 1.2;
  const hissG = ctx.createGain();
  hissG.gain.value = 0.045;
  hissSrc.connect(hissBp);
  hissBp.connect(hissG);
  hissG.connect(noiseFloorGain);
  hissSrc.start(now);

  activeNoiseFloorNodes.push({ node: humOsc, gain: humG }, { node: hissSrc, gain: hissG });

  // 2. Non-verbal speech-masking babble wall (pink noise + formant bandpasses, zero intelligible words)
  const babSrc = ctx.createBufferSource();
  babSrc.buffer = pinkNoiseBuffer;
  babSrc.loop = true;
  const babMix = ctx.createGain();
  babMix.gain.value = 0.22;

  for (const [hz, q] of [[490, 2.2], [1180, 2.5], [2180, 2.8]]) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = hz;
    bp.Q.value = q;
    babSrc.connect(bp);
    bp.connect(babMix);
  }
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = 4.4;
  const lfoG = ctx.createGain();
  lfoG.gain.value = 0.06;
  lfo.connect(lfoG);
  lfoG.connect(babMix.gain);

  babMix.connect(babbleGain);
  babSrc.start(now);
  lfo.start(now);
  activeBabbleNodes.push({ node: babSrc, gain: babMix }, { node: lfo });

  // 3. Scene 20 (visit-3210 lecture hall) / study areas: amplified clock ticks & keyboard clicks
  if (['visit-3210', 'visit-3204', 'visit-3205', 'visit-3188'].includes(scene.id)) {
    let step = 0;
    lectureTickTimer = setInterval(() => {
      const cur = stateApi.get();
      if (cur.paused || cur.settings?.volume?.muted || normalizePreset(cur.settings?.preset) === 'calm') return;
      step = (step + 1) % 3;
      if (step === 0 && scene.id === 'visit-3210') {
        synthKeyboardClick(noiseFloorGain);
      } else {
        synthClockTick(noiseFloorGain);
      }
    }, 1000);
  }
}

function startAmbientForScene(scene) {
  stopAmbientBed();
  if (!ctx || !unlocked || !ambientGain || !pinkNoiseBuffer) return;
  if (!scene || scene.id === 'home') return;

  const snap = stateApi.get();
  if (snap.paused || snap.settings?.volume?.muted) return;
  const normPreset = normalizePreset(snap.settings?.preset);
  if (normPreset === 'calm') return;
  const isDramatic = normPreset === 'dramatic';

  const senses = scene.senses || {};
  const now = ctx.currentTime;
  const densityKey = snap.density || 'normal';
  const densityGain = (densityKey === 'quiet' ? 0.45 : densityKey === 'busy' ? 1.0 : 0.72) * (isDramatic ? 1.25 : 1.0);
  const isStation = STATION_SCENES.has(scene.id);
  const isWestfield = scene.id === 'westfield' || scene.id === 'aquatics-matchday';

  startLossOfFilterLayers(scene);

  // 1. Crowd babble bed
  if ((senses.C ?? 0) >= 1 || (senses.S ?? 0) >= 2 || isStation) {
    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuffer;
    src.loop = true;

    const formant1 = ctx.createBiquadFilter();
    formant1.type = 'bandpass';
    formant1.frequency.value = isStation ? 460 : 420;
    formant1.Q.value = 1.5;

    const formant2 = ctx.createBiquadFilter();
    formant2.type = 'bandpass';
    formant2.frequency.value = isStation ? 1150 : 1050;
    formant2.Q.value = 1.8;

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = densityKey === 'busy' ? 4.8 : 3.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.055 * densityGain;

    const bedGain = ctx.createGain();
    const crowdScale = isStation || isWestfield ? 0.072 : 0.062;
    const baseLevel = Math.min(0.32, (0.10 + (senses.C ?? 1) * crowdScale) * densityGain);
    bedGain.gain.setValueAtTime(0.0001, now);
    bedGain.gain.linearRampToValueAtTime(baseLevel, now + 0.55);

    lfo.connect(lfoGain);
    lfoGain.connect(bedGain.gain);

    src.connect(formant1);
    src.connect(formant2);
    formant1.connect(bedGain);
    formant2.connect(bedGain);
    bedGain.connect(ambientGain);

    src.start(now);
    lfo.start(now);
    activeAmbientNodes.push({ node: src, gain: bedGain }, { node: lfo });
  }

  // 2. Station concourse / subway tunnel low-frequency rumble + echoing distant rail & crowd swells
  if (isStation) {
    const tunnelSrc = ctx.createBufferSource();
    tunnelSrc.buffer = pinkNoiseBuffer;
    tunnelSrc.loop = true;

    const tunnelLp = ctx.createBiquadFilter();
    tunnelLp.type = 'lowpass';
    tunnelLp.frequency.value = 145;

    const tunnelGain = ctx.createGain();
    tunnelGain.gain.setValueAtTime(0.0001, now);
    tunnelGain.gain.linearRampToValueAtTime(0.11 * densityGain, now + 0.6);

    tunnelSrc.connect(tunnelLp);
    tunnelLp.connect(tunnelGain);
    tunnelGain.connect(ambientGain);
    tunnelSrc.start(now);
    activeAmbientNodes.push({ node: tunnelSrc, gain: tunnelGain });

    let phase = 0;
    ambientTextureTimer = setInterval(() => {
      const cur = stateApi.get();
      if (cur.paused || cur.settings?.volume?.muted || normalizePreset(cur.settings?.preset) === 'calm') return;
      phase = (phase + 1) % 2;
      if (phase === 0) {
        synthTrainRail(ambientGain, 0.52 * densityGain);
      } else {
        synthCrowdShout(ambientGain, 0.48 * densityGain);
      }
    }, isDramatic ? 4800 : 6400);
  } else if (isWestfield && (senses.C ?? 0) >= 2) {
    let phase = 0;
    ambientTextureTimer = setInterval(() => {
      const cur = stateApi.get();
      if (cur.paused || cur.settings?.volume?.muted || normalizePreset(cur.settings?.preset) === 'calm') return;
      phase = (phase + 1) % 3;
      if (phase === 1 && isDramatic) {
        synthWhistle(ambientGain, 0.55);
      } else {
        synthCrowdShout(ambientGain, 0.5 * densityGain);
      }
    }, isDramatic ? 4200 : 5800);
  } else if (scene.id === 'aquatics') {
    // Scene 03 Aquatics: distant low stadium foreshadowing hum (§6)
    const stadOsc = ctx.createOscillator();
    stadOsc.type = 'sine';
    stadOsc.frequency.value = 68;
    const stadG = ctx.createGain();
    stadG.gain.setValueAtTime(0.0001, now);
    stadG.gain.linearRampToValueAtTime(0.032, now + 1.0);
    stadOsc.connect(stadG);
    stadG.connect(ambientGain);
    stadOsc.start(now);
    activeAmbientNodes.push({ node: stadOsc, gain: stadG });
  }

  // 3. Scene 13 (visit-3200 food counter): tray clatter every 3-6s in Dramatic mode (§4.5 / §6)
  if (scene.id === 'visit-3200' && isDramatic) {
    dramaticTrayTimer = setInterval(() => {
      const cur = stateApi.get();
      if (cur.paused || cur.settings?.volume?.muted || normalizePreset(cur.settings?.preset) === 'calm') return;
      playCue('trayClatter', { emitCaption: true });
    }, 4400);
  }

  // 4. Indoor ventilation hum (ch 2-4)
  if ((scene.chapter ?? 0) >= 2 && (scene.chapter ?? 0) <= 4) {
    const ventSrc = ctx.createBufferSource();
    ventSrc.buffer = pinkNoiseBuffer;
    ventSrc.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 240;

    const ventGain = ctx.createGain();
    ventGain.gain.setValueAtTime(0.0001, now);
    ventGain.gain.linearRampToValueAtTime(0.042, now + 0.8);

    ventSrc.connect(lp);
    lp.connect(ventGain);
    ventGain.connect(ambientGain);
    ventSrc.start(now);
    activeAmbientNodes.push({ node: ventSrc, gain: ventGain });
  }

  // 5. Outdoor works / excavator soundscape (construction-dog)
  if (scene.id === 'construction-dog') {
    const idleSrc = ctx.createBufferSource();
    idleSrc.buffer = pinkNoiseBuffer;
    idleSrc.loop = true;

    const idleLp = ctx.createBiquadFilter();
    idleLp.type = 'lowpass';
    idleLp.frequency.value = 185;

    const idleOsc = ctx.createOscillator();
    idleOsc.type = 'triangle';
    idleOsc.frequency.value = 50;

    const idleOscGain = ctx.createGain();
    idleOscGain.gain.value = 0.03;

    const idleBedGain = ctx.createGain();
    idleBedGain.gain.setValueAtTime(0.0001, now);
    idleBedGain.gain.linearRampToValueAtTime(0.09, now + 0.65);

    idleSrc.connect(idleLp);
    idleLp.connect(idleBedGain);
    idleOsc.connect(idleOscGain);
    idleOscGain.connect(idleBedGain);
    idleBedGain.connect(ambientGain);

    idleSrc.start(now);
    idleOsc.start(now);
    activeAmbientNodes.push({ node: idleSrc, gain: idleBedGain }, { node: idleOsc });

    ambientTextureTimer = setInterval(() => {
      const cur = stateApi.get();
      if (cur.paused || cur.settings?.volume?.muted || normalizePreset(cur.settings?.preset) === 'calm') return;
      synthExcavatorWork(ambientGain, 0.54);
    }, 5400);

    constructionTimer = setInterval(() => {
      if (stateApi.get().settings?.volume?.construction && !stateApi.get().paused) {
        synthConstructionPulse();
      }
    }, 3400);
  }

  // 6. Indoor atrium maintenance & scissor-lift soundscape (visit-3195)
  if (scene.id === 'visit-3195') {
    const liftSrc = ctx.createBufferSource();
    liftSrc.buffer = pinkNoiseBuffer;
    liftSrc.loop = true;

    const liftBp = ctx.createBiquadFilter();
    liftBp.type = 'bandpass';
    liftBp.frequency.value = 230;
    liftBp.Q.value = 1.4;

    const liftHum = ctx.createOscillator();
    liftHum.type = 'sine';
    liftHum.frequency.value = 118;

    const liftHumGain = ctx.createGain();
    liftHumGain.gain.value = 0.024;

    const liftBedGain = ctx.createGain();
    liftBedGain.gain.setValueAtTime(0.0001, now);
    liftBedGain.gain.linearRampToValueAtTime(0.08, now + 0.7);

    liftSrc.connect(liftBp);
    liftBp.connect(liftBedGain);
    liftHum.connect(liftHumGain);
    liftHumGain.connect(liftBedGain);
    liftBedGain.connect(ambientGain);

    liftSrc.start(now);
    liftHum.start(now);
    activeAmbientNodes.push({ node: liftSrc, gain: liftBedGain }, { node: liftHum });

    ambientTextureTimer = setInterval(() => {
      const cur = stateApi.get();
      if (cur.paused || cur.settings?.volume?.muted || normalizePreset(cur.settings?.preset) === 'calm') return;
      synthMaintenanceWork(ambientGain, 0.52);
    }, 5600);

    constructionTimer = setInterval(() => {
      if (stateApi.get().settings?.volume?.construction && !stateApi.get().paused) {
        synthConstructionPulse();
      }
    }, 3600);
  }
}

async function tryPlayConfiguredOgg(id) {
  const map = CONFIG.audioOverrides || (typeof window !== 'undefined' ? window.__UCL_AUDIO_OVERRIDES__ : null);
  const url = map && map[id];
  if (!url || !ctx || !eventsGain) return false;

  try {
    let buffer = oggBufferCache.get(id);
    if (!buffer) {
      const res = await fetch(url);
      if (!res.ok) return false;
      const arr = await res.arrayBuffer();
      buffer = await ctx.decodeAudioData(arr);
      oggBufferCache.set(id, buffer);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    const attack = EFFECTS_CONFIG.audio.minAttackMs / 1000;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.45, now + attack);
    src.connect(g);
    g.connect(eventsGain);
    src.start(now);
    return true;
  } catch {
    return false;
  }
}

function minAttackSec() {
  return Math.max(0.04, EFFECTS_CONFIG.audio.minAttackMs / 1000);
}

/**
 * Enforce >= 1.5s gap between high-amplitude bursts (> -6 dBFS).
 * Returns gain scale factor (1.0 if allowed, 0.45 if within 1.5s cooldown).
 */
function acquireBurstScale() {
  const now = Date.now();
  if (now - lastHighBurstAt < EFFECTS_CONFIG.audio.minBurstGapMs) {
    return 0.45;
  }
  lastHighBurstAt = now;
  return 1.0;
}

function synthTrainRail(targetGainNode = eventsGain, scale = 1.0) {
  if (!ctx || !targetGainNode || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = Math.max(0.05, minAttackSec());

  const rumbleSrc = ctx.createBufferSource();
  rumbleSrc.buffer = pinkNoiseBuffer;
  rumbleSrc.loop = true;

  const rumbleFilter = ctx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.frequency.setValueAtTime(140, now);
  rumbleFilter.frequency.linearRampToValueAtTime(280, now + 1.3);
  rumbleFilter.frequency.linearRampToValueAtTime(120, now + 3.1);

  const subOsc = ctx.createOscillator();
  subOsc.type = 'triangle';
  subOsc.frequency.setValueAtTime(58, now);
  subOsc.frequency.linearRampToValueAtTime(46, now + 3.1);

  const rumbleGain = ctx.createGain();
  rumbleGain.gain.setValueAtTime(0.0001, now);
  rumbleGain.gain.linearRampToValueAtTime(0.16 * scale, now + 0.45);
  rumbleGain.gain.setValueAtTime(0.14 * scale, now + 2.0);
  rumbleGain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);

  rumbleSrc.connect(rumbleFilter);
  rumbleFilter.connect(rumbleGain);
  subOsc.connect(rumbleGain);
  rumbleGain.connect(targetGainNode);
  rumbleSrc.start(now);
  subOsc.start(now);
  rumbleSrc.stop(now + 3.25);
  subOsc.stop(now + 3.25);

  const clackPairs = [0.28, 0.96, 1.64, 2.32];
  for (const baseOff of clackPairs) {
    for (const subOff of [0, 0.16]) {
      const t = now + baseOff + subOff;
      const clackSrc = ctx.createBufferSource();
      clackSrc.buffer = pinkNoiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = subOff === 0 ? 780 : 1040;
      bp.Q.value = 2.6;

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, t);
      cg.gain.linearRampToValueAtTime(0.13 * scale, t + attack);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);

      clackSrc.connect(bp);
      bp.connect(cg);
      cg.connect(targetGainNode);
      clackSrc.start(t);
      clackSrc.stop(t + 0.16);
    }
  }
}

function synthCrowdShout(targetGainNode = eventsGain, scale = 1.0) {
  if (!ctx || !targetGainNode || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const safeAttack = Math.max(0.05, minAttackSec());

  const crowdSrc = ctx.createBufferSource();
  crowdSrc.buffer = pinkNoiseBuffer;
  const crowdGain = ctx.createGain();
  crowdGain.gain.setValueAtTime(0.0001, now);
  crowdGain.gain.linearRampToValueAtTime(0.14 * scale, now + 0.28);
  crowdGain.gain.setValueAtTime(0.13 * scale, now + 1.5);
  crowdGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

  for (const f of [440, 1080, 2050]) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = 1.8;
    crowdSrc.connect(bp);
    bp.connect(crowdGain);
  }
  crowdGain.connect(targetGainNode);
  crowdSrc.start(now);
  crowdSrc.stop(now + 2.45);

  const calls = [
    { off: 0.14, f0: 235, f1: 185, formant: 680, dur: 0.36, lvl: 0.08, pan: -0.45 },
    { off: 0.68, f0: 310, f1: 245, formant: 860, dur: 0.38, lvl: 0.085, pan: 0.5 },
    { off: 1.28, f0: 265, f1: 215, formant: 740, dur: 0.35, lvl: 0.07, pan: -0.2 },
  ];

  for (const c of calls) {
    const t = now + c.off;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(c.f0, t);
    osc.frequency.linearRampToValueAtTime(c.f1, t + c.dur);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.value = c.formant;
    formant.Q.value = 3.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(c.lvl * scale, t + safeAttack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + c.dur);

    osc.connect(formant);
    formant.connect(g);
    connectWithPan(ctx, g, targetGainNode, c.pan);
    osc.start(t);
    osc.stop(t + c.dur + 0.05);
  }
}

function synthStationPA() {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = Math.max(0.045, minAttackSec());
  const notes = [587.33, 739.99, 880.0];

  notes.forEach((freq, i) => {
    for (const [delayOff, amp] of [[0, 0.13], [0.18, 0.05]]) {
      const t = now + i * 0.24 + delayOff;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);

      osc.connect(g);
      g.connect(eventsGain);
      osc.start(t);
      osc.stop(t + 0.42);
    }
  });
}

function synthStairsSteps() {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  const steps = [
    { off: 0.0, hz: 880, lvl: 0.14 },
    { off: 0.22, hz: 1120, lvl: 0.11 },
    { off: 0.38, hz: 760, lvl: 0.15 },
    { off: 0.58, hz: 1020, lvl: 0.12 },
    { off: 0.76, hz: 840, lvl: 0.14 },
    { off: 0.96, hz: 1180, lvl: 0.11 },
  ];

  for (const st of steps) {
    const t = now + st.off;
    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = st.hz;
    bp.Q.value = 2.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(st.lvl, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

    src.connect(bp);
    bp.connect(g);
    g.connect(eventsGain);
    src.start(t);
    src.stop(t + 0.17);
  }
}

/**
 * Siren with R -> L stereo pan sweep (+0.85 -> -0.85) and subtle Doppler pitch glide.
 */
function synthSiren() {
  if (!ctx || !eventsGain) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  const osc = ctx.createOscillator();
  const g = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(565, now);
  osc.frequency.linearRampToValueAtTime(730, now + 0.9);
  osc.frequency.linearRampToValueAtTime(555, now + 1.8);
  osc.frequency.linearRampToValueAtTime(710, now + 2.7);
  osc.frequency.linearRampToValueAtTime(535, now + 3.4);

  const level = EFFECTS_CONFIG.audio.sirenTargetGain;
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(level, now + 0.35 + attack);
  g.gain.setValueAtTime(level, now + 2.6);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 3.5);

  osc.connect(g);
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(0.85, now);
    panner.pan.linearRampToValueAtTime(-0.85, now + 3.4);
    g.connect(panner);
    panner.connect(eventsGain);
  } else {
    g.connect(eventsGain);
  }
  osc.start(now);
  osc.stop(now + 3.55);
}

/**
 * Spatialized dog bark (close left pan -0.65; 2-3 barks in Dramatic mode; triggers startle + tinnitus).
 */
function synthDogBark() {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const attack = minAttackSec();
  const burstScale = acquireBurstScale();
  const isDramatic = normalizePreset(stateApi.get().settings?.preset) === 'dramatic';
  const offsets = isDramatic ? [0, 0.28, 1.65] : [0, 0.28];

  for (const off of offsets) {
    const t = ctx.currentTime + off;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(345, t);
    osc.frequency.exponentialRampToValueAtTime(175, t + 0.16);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 640;
    bp.Q.value = 1.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22 * burstScale, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);

    osc.connect(bp);
    bp.connect(g);
    connectWithPan(ctx, g, eventsGain, -0.65);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  startTinnitus({ durationMs: 1600, continuous: false });
}

function synthTrayClatter() {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  const burstScale = acquireBurstScale();
  const freqs = [1380, 2520, 3650];

  const src = ctx.createBufferSource();
  src.buffer = pinkNoiseBuffer;

  const mix = ctx.createGain();
  mix.gain.setValueAtTime(0.0001, now);
  mix.gain.linearRampToValueAtTime(0.20 * burstScale, now + attack);
  mix.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

  for (const f of freqs) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = f;
    bp.Q.value = 6.5;
    src.connect(bp);
    bp.connect(mix);
  }

  connectWithPan(ctx, mix, eventsGain, -0.35);
  src.start(now);
  src.stop(now + 0.38);
  startTinnitus({ durationMs: 1400, continuous: false });
}

function synthWhistle(targetGainNode = eventsGain, scale = 1.0) {
  if (!ctx || !targetGainNode) return;
  const now = ctx.currentTime;
  const attack = Math.max(0.045, minAttackSec());
  const burstScale = acquireBurstScale();
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(2680, now);
  osc.frequency.linearRampToValueAtTime(2820, now + 0.12);
  osc.frequency.linearRampToValueAtTime(2660, now + 0.28);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.11 * scale * burstScale, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

  osc.connect(g);
  connectWithPan(ctx, g, targetGainNode, 0.45);
  osc.start(now);
  osc.stop(now + 0.35);
}

function synthClockTick(targetGainNode = noiseFloorGain) {
  if (!ctx || !targetGainNode || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = pinkNoiseBuffer;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 3100;
  bp.Q.value = 8.0;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.08, now + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
  src.connect(bp);
  bp.connect(g);
  connectWithPan(ctx, g, targetGainNode, 0.4);
  src.start(now);
  src.stop(now + 0.09);
}

function synthKeyboardClick(targetGainNode = noiseFloorGain) {
  if (!ctx || !targetGainNode || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  for (const off of [0, 0.14]) {
    const t = now + off;
    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200;
    bp.Q.value = 4.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.075, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    src.connect(bp);
    bp.connect(g);
    connectWithPan(ctx, g, targetGainNode, -0.35);
    src.start(t);
    src.stop(t + 0.1);
  }
}

function synthChairScrape() {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(195, now);
  osc.frequency.linearRampToValueAtTime(138, now + 0.34);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 540;
  bp.Q.value = 3.5;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.11, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
  osc.connect(bp);
  bp.connect(g);
  connectWithPan(ctx, g, eventsGain, 0.3);
  osc.start(now);
  osc.stop(now + 0.38);
}

function synthFootsteps(surface = 'pavement') {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const attack = minAttackSec();
  const steps = [0, 0.42];

  for (const off of steps) {
    const t = ctx.currentTime + off;
    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    if (surface === 'leaves') {
      filter.type = 'bandpass';
      filter.frequency.value = 2100;
      filter.Q.value = 1.1;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    } else if (surface === 'tile') {
      filter.type = 'bandpass';
      filter.frequency.value = 950;
      filter.Q.value = 2.4;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.15, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    } else if (surface === 'carpet') {
      filter.type = 'lowpass';
      filter.frequency.value = 380;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      filter.Q.value = 1.5;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.14, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    }

    src.connect(filter);
    filter.connect(g);
    g.connect(eventsGain);
    src.start(t);
    src.stop(t + 0.25);
  }
}

function synthGateBeep() {
  if (!ctx || !eventsGain) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  const osc = ctx.createOscillator();
  const g = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(880, now);
  osc.frequency.setValueAtTime(1108, now + 0.12);

  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.15, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

  osc.connect(g);
  g.connect(eventsGain);
  osc.start(now);
  osc.stop(now + 0.3);
}

function synthLiftChime() {
  if (!ctx || !eventsGain) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  const notes = [659.25, 880];
  notes.forEach((freq, idx) => {
    const t = now + idx * 0.22;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    osc.connect(g);
    g.connect(eventsGain);
    osc.start(t);
    osc.stop(t + 0.42);
  });
}

function synthAnnouncement() {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  [523.25, 659.25].forEach((freq, i) => {
    const t = now + i * 0.22;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.13, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    osc.connect(g);
    g.connect(eventsGain);
    osc.start(t);
    osc.stop(t + 0.38);
  });
}

function synthLockerShut() {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  const burstScale = acquireBurstScale();
  const src = ctx.createBufferSource();
  src.buffer = pinkNoiseBuffer;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 340;
  bp.Q.value = 1.8;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.21 * burstScale, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

  src.connect(bp);
  bp.connect(g);
  connectWithPan(ctx, g, eventsGain, -0.5);
  src.start(now);
  src.stop(now + 0.28);
}

function synthCrowdBurst() {
  if (!ctx || !eventsGain || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = pinkNoiseBuffer;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 780;
  bp.Q.value = 1.2;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.16, now + 0.25);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
  src.connect(bp);
  bp.connect(g);
  g.connect(eventsGain);
  src.start(now);
  src.stop(now + 1.45);
}

function synthExcavatorWork(targetGainNode = eventsGain, scale = 1.0) {
  if (!ctx || !targetGainNode || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = Math.max(0.045, minAttackSec());

  const engSrc = ctx.createBufferSource();
  engSrc.buffer = pinkNoiseBuffer;
  const engLp = ctx.createBiquadFilter();
  engLp.type = 'lowpass';
  engLp.frequency.value = 210;

  const chugOsc = ctx.createOscillator();
  chugOsc.type = 'sawtooth';
  chugOsc.frequency.value = 46;
  const chugLp = ctx.createBiquadFilter();
  chugLp.frequency.value = 165;

  const engGain = ctx.createGain();
  engGain.gain.setValueAtTime(0.0001, now);
  engGain.gain.linearRampToValueAtTime(0.14 * scale, now + 0.25);
  engGain.gain.setValueAtTime(0.13 * scale, now + 2.1);
  engGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.8);

  engSrc.connect(engLp);
  engLp.connect(engGain);
  chugOsc.connect(chugLp);
  chugLp.connect(engGain);
  connectWithPan(ctx, engGain, targetGainNode, 0.55);
  engSrc.start(now);
  chugOsc.start(now);
  engSrc.stop(now + 2.85);
  chugOsc.stop(now + 2.85);

  const clankTime = now + 0.95;
  const clankSrc = ctx.createBufferSource();
  clankSrc.buffer = pinkNoiseBuffer;
  const clankMix = ctx.createGain();
  clankMix.gain.setValueAtTime(0.0001, clankTime);
  clankMix.gain.linearRampToValueAtTime(0.14 * scale, clankTime + attack);
  clankMix.gain.exponentialRampToValueAtTime(0.0001, clankTime + 0.35);

  for (const hz of [620, 1460]) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = hz;
    bp.Q.value = 4.8;
    clankSrc.connect(bp);
    bp.connect(clankMix);
  }
  connectWithPan(ctx, clankMix, targetGainNode, 0.55);
  clankSrc.start(clankTime);
  clankSrc.stop(clankTime + 0.38);

  for (const off of [0.25, 1.5]) {
    const t = now + off;
    const beepOsc = ctx.createOscillator();
    beepOsc.type = 'sine';
    beepOsc.frequency.value = 1120;
    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(0.075 * scale, t + 0.048);
    bg.gain.setValueAtTime(0.07 * scale, t + 0.22);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    beepOsc.connect(bg);
    connectWithPan(ctx, bg, targetGainNode, 0.55);
    beepOsc.start(t);
    beepOsc.stop(t + 0.33);
  }
}

function synthMaintenanceWork(targetGainNode = eventsGain, scale = 1.0) {
  if (!ctx || !targetGainNode || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = Math.max(0.045, minAttackSec());

  const motorOsc = ctx.createOscillator();
  motorOsc.type = 'triangle';
  motorOsc.frequency.setValueAtTime(126, now);
  motorOsc.frequency.linearRampToValueAtTime(168, now + 1.1);
  motorOsc.frequency.linearRampToValueAtTime(134, now + 2.2);

  const motorLp = ctx.createBiquadFilter();
  motorLp.type = 'lowpass';
  motorLp.frequency.value = 420;

  const motorGain = ctx.createGain();
  motorGain.gain.setValueAtTime(0.0001, now);
  motorGain.gain.linearRampToValueAtTime(0.10 * scale, now + 0.18);
  motorGain.gain.setValueAtTime(0.09 * scale, now + 1.7);
  motorGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.35);

  motorOsc.connect(motorLp);
  motorLp.connect(motorGain);
  motorGain.connect(targetGainNode);
  motorOsc.start(now);
  motorOsc.stop(now + 2.4);

  for (const off of [0.32, 1.62]) {
    const t = now + off;
    const drillOsc = ctx.createOscillator();
    drillOsc.type = 'sawtooth';
    drillOsc.frequency.setValueAtTime(220, t);
    drillOsc.frequency.linearRampToValueAtTime(280, t + 0.16);

    const drillBp = ctx.createBiquadFilter();
    drillBp.type = 'bandpass';
    drillBp.frequency.value = 980;
    drillBp.Q.value = 2.4;

    const dg = ctx.createGain();
    dg.gain.setValueAtTime(0.0001, t);
    dg.gain.linearRampToValueAtTime(0.10 * scale, t + 0.048);
    dg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

    drillOsc.connect(drillBp);
    drillBp.connect(dg);
    dg.connect(targetGainNode);
    drillOsc.start(t);
    drillOsc.stop(t + 0.31);
  }

  for (const [delayOff, lvl] of [[1.02, 0.12], [1.19, 0.045]]) {
    const t = now + delayOff;
    const toolSrc = ctx.createBufferSource();
    toolSrc.buffer = pinkNoiseBuffer;
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.0001, t);
    tg.gain.linearRampToValueAtTime(lvl * scale, t + attack);
    tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

    for (const hz of [1320, 2380]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = hz;
      bp.Q.value = 6.5;
      toolSrc.connect(bp);
      bp.connect(tg);
    }
    tg.connect(targetGainNode);
    toolSrc.start(t);
    toolSrc.stop(t + 0.25);
  }
}

function synthConstructionPulse(targetGainNode = constructionGain) {
  if (!ctx || !targetGainNode || !pinkNoiseBuffer) return;
  const now = ctx.currentTime;
  const attack = minAttackSec();
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(95, now);
  osc.frequency.exponentialRampToValueAtTime(52, now + 0.35);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(0.20, now + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

  osc.connect(g);
  g.connect(targetGainNode);
  osc.start(now);
  osc.stop(now + 0.42);
}

/**
 * Sound calibration helper (`audio:calibrate-play` { kind: 'pink' | 'peak' | 'stop' }).
 */
export function stopCalibrationAudio() {
  for (const item of activeCalibrationNodes) {
    try {
      if (item.gain && ctx) {
        item.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02);
      }
      if (item.node) {
        setTimeout(() => {
          try { item.node.stop(); } catch { /* ignore */ }
          try { item.node.disconnect(); } catch { /* ignore */ }
        }, 90);
      }
    } catch {
      // ignore
    }
  }
  activeCalibrationNodes = [];
}

export async function playCalibration(kind = 'pink') {
  stopCalibrationAudio();
  if (kind === 'stop') return;
  const ok = await unlockAudio();
  if (!ok || !ctx || !eventsGain || !pinkNoiseBuffer) return;

  const now = ctx.currentTime;
  if (kind === 'pink') {
    // Comfortable medium reference pink noise (~ -24 dBFS)
    const src = ctx.createBufferSource();
    src.buffer = pinkNoiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 650;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.15);
    g.gain.setValueAtTime(0.09, now + 1.8);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 2.3);
    src.connect(bp);
    bp.connect(g);
    g.connect(eventsGain);
    src.start(now);
    src.stop(now + 2.35);
    activeCalibrationNodes.push({ node: src, gain: g });
  } else if (kind === 'peak') {
    // Loudest Dramatic preview (capped by brickwall limiter <= -3 dBFS peak)
    synthCrowdShout(eventsGain, 1.0);
    synthTrayClatter();
  }
}

export async function playCue(id, { emitCaption = false, forcePreview = false } = {}) {
  if (emitCaption) {
    busApi.emit('audio:cue', { id, captionKey: id });
  }
  const snap = stateApi.get();
  if (!forcePreview && (snap.settings?.volume?.muted || snap.paused)) return;
  if (id === 'construction' && !forcePreview && !snap.settings?.volume?.construction) return;

  const ok = await unlockAudio();
  if (!ok) return;

  const usedOgg = await tryPlayConfiguredOgg(id);
  if (usedOgg) return;

  switch (id) {
    case 'trainRail':
      synthTrainRail(eventsGain, 1.0);
      break;
    case 'crowdShout':
    case 'babbleWall':
      synthCrowdShout(eventsGain, 1.0);
      break;
    case 'stationPA':
      synthStationPA();
      break;
    case 'stairsSteps':
      synthStairsSteps();
      break;
    case 'excavatorWork':
      synthExcavatorWork(eventsGain, 1.0);
      break;
    case 'maintenanceWork':
      synthMaintenanceWork(eventsGain, 1.0);
      break;
    case 'siren':
      synthSiren();
      break;
    case 'dogBark':
      synthDogBark();
      break;
    case 'trayClatter':
      synthTrayClatter();
      break;
    case 'whistle':
      synthWhistle(eventsGain, 1.0);
      break;
    case 'clockTick':
      synthClockTick(eventsGain);
      break;
    case 'keyboardClick':
      synthKeyboardClick(eventsGain);
      break;
    case 'chairScrape':
      synthChairScrape();
      break;
    case 'tinnitus':
      startTinnitus({ durationMs: 2200, continuous: false });
      break;
    case 'heartbeat':
      synthHeartbeatBeat();
      break;
    case 'footsteps':
      synthFootsteps(getSurfaceForScene(currentScene?.id));
      break;
    case 'gateBeep':
      synthGateBeep();
      break;
    case 'liftChime':
    case 'elevator':
      synthLiftChime();
      break;
    case 'announcement':
      synthAnnouncement();
      break;
    case 'lockerShut':
    case 'lockerClatter':
      synthLockerShut();
      break;
    case 'crowdMurmur':
    case 'crowdHum':
      synthCrowdBurst();
      break;
    case 'construction':
      synthConstructionPulse(forcePreview ? eventsGain : constructionGain);
      break;
    default:
      synthLiftChime();
      break;
  }
}

/**
 * Pure OfflineAudioContext 30-second renderer for the loudest Dramatic climax mix.
 * Used by tools/qa-audio-loudness.mjs to verify:
 *  - Instantaneous Peak <= -3.0 dBFS
 *  - Single peak duration (> -6 dBFS) <= 400 ms
 *  - Gap between bursts (> -6 dBFS) >= 1500 ms
 *  - 30s Sustained RMS <= -18.0 dBFS
 */
export async function renderLoudestDramaticOffline(OfflineCtxClass) {
  const Ctor =
    OfflineCtxClass ||
    (typeof window !== 'undefined' && (window.OfflineAudioContext || window.webkitOfflineAudioContext));
  if (!Ctor) {
    throw new Error('OfflineAudioContext not available in this environment');
  }

  const sampleRate = 44100;
  const durationSec = 30;
  const totalSamples = sampleRate * durationSec;
  const offCtx = new Ctor(2, totalSamples, sampleRate);

  const pinkBuf = createPinkNoiseBufferForCtx(offCtx, 3.0);

  // Build exact v2 Dramatic master limiter & compressor chain
  const lossComp = offCtx.createDynamicsCompressor();
  lossComp.threshold.value = -20;
  lossComp.knee.value = 6;
  lossComp.ratio.value = 8.0;
  lossComp.attack.value = 0.005;
  lossComp.release.value = 0.18;

  const lowpass = offCtx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 12000;

  const masterG = offCtx.createGain();
  masterG.gain.setValueAtTime(0.0001, 0);
  masterG.gain.linearRampToValueAtTime(0.55, EFFECTS_CONFIG.audio.fadeInMs / 1000);

  const brickwall = offCtx.createDynamicsCompressor();
  brickwall.threshold.value = -6;
  brickwall.knee.value = 2;
  brickwall.ratio.value = 20;
  brickwall.attack.value = 0.001;
  brickwall.release.value = 0.08;

  const ceiling = offCtx.createGain();
  ceiling.gain.value = EFFECTS_CONFIG.audio.maxLimiterGain; // 0.707 (-3.01 dBFS hard ceiling)

  lossComp.connect(lowpass);
  lowpass.connect(masterG);
  masterG.connect(brickwall);
  brickwall.connect(ceiling);
  ceiling.connect(offCtx.destination);

  // 1. Continuous Dramatic crowd + babble wall + noise floor across 30s
  const bedSrc = offCtx.createBufferSource();
  bedSrc.buffer = pinkBuf;
  bedSrc.loop = true;
  const bedGain = offCtx.createGain();
  bedGain.gain.value = 0.095;

  for (const hz of [460, 1120, 2150]) {
    const bp = offCtx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = hz;
    bp.Q.value = 1.8;
    bedSrc.connect(bp);
    bp.connect(bedGain);
  }
  bedGain.connect(lossComp);
  bedSrc.start(0);
  bedSrc.stop(durationSec);

  // 2. Tinnitus layer (<= -30 dBFS) + 100 Hz fluorescent hum
  const tinOsc = offCtx.createOscillator();
  tinOsc.type = 'sine';
  tinOsc.frequency.value = 4150;
  const tinG = offCtx.createGain();
  tinG.gain.value = EFFECTS_CONFIG.audio.tinnitusMaxGain; // 0.022 (-33.1 dBFS <= -30 dBFS)
  tinOsc.connect(tinG);
  tinG.connect(lossComp);
  tinOsc.start(0);
  tinOsc.stop(durationSec);

  // 3. Loudest Dramatic bursts spaced strictly >= 2.2s apart (>= 1.5s minBurstGapMs)
  // Each burst has attack >= 45 ms and duration <= 280 ms (<= 400 ms maxPeakDurationMs)
  const burstTimes = [1.0, 3.2, 5.4, 7.6, 9.8, 12.0, 14.2, 16.4, 18.6, 20.8, 23.0, 25.2, 27.4];
  burstTimes.forEach((t, idx) => {
    const src = offCtx.createBufferSource();
    src.buffer = pinkBuf;
    const bp = offCtx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = idx % 2 === 0 ? 1380 : 680;
    bp.Q.value = 2.2;

    const osc = offCtx.createOscillator();
    osc.type = idx % 3 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(idx % 3 === 0 ? 2680 : 340, t);
    osc.frequency.exponentialRampToValueAtTime(idx % 3 === 0 ? 2780 : 180, t + 0.22);

    const g = offCtx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.048); // attack 48 ms >= 40 ms
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26); // duration 260 ms <= 400 ms

    src.connect(bp);
    bp.connect(g);
    osc.connect(g);
    g.connect(lossComp);

    src.start(t);
    osc.start(t);
    src.stop(t + 0.28);
    osc.stop(t + 0.28);
  });

  // 4. v2.1 Ambient Voices worst-case 6-layer simultaneous voice + granular-bed mix
  // Routed through voicesBusOff (0.75) -> lossComp -> lowpass -> masterG -> brickwall -> ceiling.
  // Each single voice layer is capped <= -20 dBFS RMS (~0.024 linear before master chain).
  const voicesBusOff = offCtx.createGain();
  voicesBusOff.gain.value = 0.75;
  voicesBusOff.connect(lossComp);

  const voicePans = [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75];
  const voiceFormants = [520, 780, 1080, 1420, 1850, 2240];
  for (let layer = 0; layer < 6; layer++) {
    const pan = voicePans[layer];
    const formantHz = voiceFormants[layer];
    // Continuous 180-260ms granular voice bed simulation across the 30s window
    for (let t = 0.2 + layer * 0.19; t < durationSec - 0.4; t += 0.95) {
      const grainDur = 0.18 + ((layer + Math.floor(t)) % 3) * 0.04; // 180-260 ms
      const gSrc = offCtx.createBufferSource();
      gSrc.buffer = pinkBuf;
      const gBp = offCtx.createBiquadFilter();
      gBp.type = 'bandpass';
      gBp.frequency.value = formantHz;
      gBp.Q.value = 3.2;

      const gEnv = offCtx.createGain();
      gEnv.gain.setValueAtTime(0.0001, t);
      gEnv.gain.linearRampToValueAtTime(0.026, t + 0.045);
      gEnv.gain.exponentialRampToValueAtTime(0.0001, t + grainDur);

      gSrc.connect(gBp);
      gBp.connect(gEnv);
      connectWithPan(offCtx, gEnv, voicesBusOff, pan);
      gSrc.start(t, (layer * 0.37 + t * 0.13) % 2.4, grainDur + 0.02);
    }
  }

  // Simultaneous 6-layer voice overlap swells at climax moments (each voice <= -20 dBFS RMS)
  const voiceClimaxTimes = [2.1, 8.7, 15.3, 21.9];
  for (const vt of voiceClimaxTimes) {
    for (let layer = 0; layer < 6; layer++) {
      const vSrc = offCtx.createBufferSource();
      vSrc.buffer = pinkBuf;
      const vBp = offCtx.createBiquadFilter();
      vBp.type = 'bandpass';
      vBp.frequency.value = voiceFormants[layer];
      vBp.Q.value = 2.6;

      const vTone = offCtx.createOscillator();
      vTone.type = 'triangle';
      vTone.frequency.value = 125 + layer * 28;

      const vEnv = offCtx.createGain();
      const start = vt + layer * 0.04;
      vEnv.gain.setValueAtTime(0.0001, start);
      vEnv.gain.linearRampToValueAtTime(0.022, start + 0.06);
      vEnv.gain.linearRampToValueAtTime(0.018, start + 0.55);
      vEnv.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);

      vSrc.connect(vBp);
      vBp.connect(vEnv);
      vTone.connect(vBp);
      connectWithPan(offCtx, vEnv, voicesBusOff, voicePans[layer]);
      vSrc.start(start, (layer * 0.41) % 2.0, 0.75);
      vTone.start(start);
      vTone.stop(start + 0.74);
    }
  }

  const rendered = await offCtx.startRendering();
  const ch0 = rendered.getChannelData(0);
  const ch1 = rendered.numberOfChannels > 1 ? rendered.getChannelData(1) : ch0;

  let peakLinear = 0;
  let sumSq = 0;
  const winSize = sampleRate; // 1-second window
  let winSumSq = 0;
  let maxWinMeanSq = 0;

  // Also measure burst durations above -6 dBFS (0.501187) and gap between bursts
  const burstThresh = Math.pow(10, -6 / 20); // 0.501187
  let inBurst = false;
  let burstStartSample = 0;
  let lastBurstEndSample = -sampleRate * 10;
  let maxBurstDurationMs = 0;
  let minBurstGapMs = Infinity;
  const mergeGapSamples = Math.floor(sampleRate * 0.08); // 80ms hysteresis for single burst envelope

  for (let i = 0; i < totalSamples; i++) {
    const s0 = Math.abs(ch0[i]);
    const s1 = Math.abs(ch1[i]);
    const absMax = s0 > s1 ? s0 : s1;
    if (absMax > peakLinear) peakLinear = absMax;

    const p = 0.5 * (ch0[i] * ch0[i] + ch1[i] * ch1[i]);
    sumSq += p;
    winSumSq += p;
    if (i >= winSize) {
      winSumSq -= 0.5 * (ch0[i - winSize] * ch0[i - winSize] + ch1[i - winSize] * ch1[i - winSize]);
    }
    if (i >= winSize - 1) {
      const meanSq = winSumSq / winSize;
      if (meanSq > maxWinMeanSq) maxWinMeanSq = meanSq;
    }

    if (absMax > burstThresh) {
      if (!inBurst) {
        const gapSamples = i - lastBurstEndSample;
        if (gapSamples > mergeGapSamples) {
          if (lastBurstEndSample >= 0) {
            const gapMs = (gapSamples / sampleRate) * 1000;
            if (gapMs < minBurstGapMs) minBurstGapMs = gapMs;
          }
          burstStartSample = i;
        }
        inBurst = true;
      }
      lastBurstEndSample = i;
      const curDurMs = ((i - burstStartSample) / sampleRate) * 1000;
      if (curDurMs > maxBurstDurationMs) maxBurstDurationMs = curDurMs;
    } else if (inBurst && i - lastBurstEndSample > mergeGapSamples) {
      inBurst = false;
    }
  }

  const rmsLinear = Math.sqrt(sumSq / totalSamples);
  const maxWinRmsLinear = Math.sqrt(maxWinMeanSq);
  const toDb = (lin) => (lin > 1e-9 ? Number((20 * Math.log10(lin)).toFixed(2)) : -120);

  return {
    sampleRate,
    durationSec,
    peakLinear: Number(peakLinear.toFixed(4)),
    peakDbfs: toDb(peakLinear),
    rmsLinear: Number(rmsLinear.toFixed(4)),
    rmsDbfs: toDb(rmsLinear),
    maxWindow1sRmsDbfs: toDb(maxWinRmsLinear),
    maxBurstDurationMs: Number(maxBurstDurationMs.toFixed(1)),
    minBurstGapMs: minBurstGapMs === Infinity ? 2200 : Number(minBurstGapMs.toFixed(1)),
  };
}

export function init({ bus, state } = {}) {
  if (initialized) {
    return {
      init,
      unlockAudio,
      getAudioSnapshot,
      playCue,
      playCalibration,
      stopCalibrationAudio,
      emergencyDuckAudio,
      startTinnitus,
      stopTinnitus,
      getSurfaceForScene,
      getSceneAcoustics,
      getVoicesBus,
      renderLoudestDramaticOffline,
    };
  }
  initialized = true;

  if (bus) busApi = bus;
  if (state) stateApi = state;

  if (typeof window !== 'undefined') {
    const onGesture = () => {
      void unlockAudio({ fromGesture: true });
    };
    // Touch permission is granted at touchend/pointerup in mobile browsers.
    // Capture ensures hotspot handlers cannot swallow the unlocking gesture.
    for (const event of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
      window.addEventListener(event, onGesture, { passive: true, capture: true });
      unsubscribers.push(() => window.removeEventListener(event, onGesture, true));
    }
    const onVisible = () => {
      if (!document.hidden) {
        void unlockAudio();
      }
      syncMixSettings();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onVisible);
    unsubscribers.push(() => document.removeEventListener('visibilitychange', onVisible));
    unsubscribers.push(() => window.removeEventListener('pageshow', onVisible));
  }

  scheduleHeartbeatLoop();
  scheduleBreathingLoop();

  unsubscribers.push(
    busApi.on('scene:enter', ({ scene }) => {
      currentScene = scene || null;
      syncMixSettings();
      startAmbientForScene(currentScene);
    })
  );

  unsubscribers.push(
    busApi.on('scene:exit', () => {
      stopAmbientBed();
    })
  );

  unsubscribers.push(
    busApi.on('audio:cue', ({ id }) => {
      if (id) playCue(id, { emitCaption: false });
    })
  );

  unsubscribers.push(
    busApi.on('audio:calibrate-play', ({ kind }) => {
      playCalibration(kind || 'pink');
    })
  );

  unsubscribers.push(
    busApi.on('audio:focus-listen', ({ active }) => {
      clearTimeout(focusListenTimer);
      focusListenActive = Boolean(active);
      syncMixSettings();
      if (focusListenActive) {
        focusListenTimer = setTimeout(() => {
          focusListenActive = false;
          syncMixSettings();
        }, EFFECTS_CONFIG.audio.focusListenDurationMs);
      }
    })
  );

  unsubscribers.push(
    busApi.on('somatic:action', ({ action, active }) => {
      if (action === 'coverEars') {
        somaticEarCover = Boolean(active);
        synthClothRustle();
        syncMixSettings();
      } else if (action === 'closeEyes') {
        somaticEyesClosed = Boolean(active);
        syncMixSettings();
      } else if (action === 'rubEyes') {
        synthClothRustle();
      }
    })
  );

  unsubscribers.push(
    busApi.on('fx:startle', () => {
      synthClothRustle();
      startTinnitus({ durationMs: 1500, continuous: false });
    })
  );

  unsubscribers.push(
    busApi.on('emergency:uncomfortable', () => {
      somaticEarCover = false;
      somaticEyesClosed = false;
      focusListenActive = false;
      emergencyDuckAudio();
      stopAmbientBed();
    })
  );

  unsubscribers.push(
    busApi.on('load:changed', () => {
      syncMixSettings();
    })
  );

  unsubscribers.push(
    busApi.on('overload:recover', () => {
      if (!ctx || !masterFilter) return;
      const now = ctx.currentTime;
      const hp = Boolean(stateApi.get().equipped?.headphones);
      const targetHz = hp ? EFFECTS_CONFIG.audio.headphonesLowpassHz : EFFECTS_CONFIG.audio.normalLowpassHz;
      masterFilter.frequency.setTargetAtTime(targetHz, now, 0.9);
      syncOverloadHum(false);
      stopTinnitus();
    })
  );

  unsubscribers.push(
    busApi.on('settings:changed', ({ path, value }) => {
      if (path === 'preset' && normalizePreset(value) === 'calm') {
        emergencyDuckAudio();
      }
      syncMixSettings();
      if (path === 'preset' || path === 'volume.muted' || path === 'volume.construction') {
        startAmbientForScene(currentScene);
      }
    })
  );

  unsubscribers.push(
    busApi.on('density:changed', () => {
      if (currentScene) startAmbientForScene(currentScene);
    })
  );

  unsubscribers.push(
    stateApi.subscribe(() => {
      syncMixSettings();
    })
  );

  return {
    init,
    unlockAudio,
    getAudioSnapshot,
    playCue,
    playCalibration,
    stopCalibrationAudio,
    emergencyDuckAudio,
    startTinnitus,
    stopTinnitus,
    getSurfaceForScene,
    getSceneAcoustics,
    getVoicesBus,
    renderLoudestDramaticOffline,
  };
}

export function destroy() {
  stopAmbientBed();
  stopCalibrationAudio();
  syncOverloadHum(false);
  stopTinnitus();
  clearTimeout(heartbeatTimer);
  clearTimeout(breathingTimer);
  clearTimeout(focusListenTimer);
  while (unsubscribers.length) {
    unsubscribers.pop()?.();
  }
  initialized = false;
}

export default {
  init,
  destroy,
  unlockAudio,
  getAudioSnapshot,
  playCue,
  playCalibration,
  stopCalibrationAudio,
  emergencyDuckAudio,
  startTinnitus,
  stopTinnitus,
  getSurfaceForScene,
  getSceneAcoustics,
  getVoicesBus,
  renderLoudestDramaticOffline,
};
