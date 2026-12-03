/**
 * Central Safety & Sensory Effects Configuration v2 (src/effects.config.js).
 *
 * ALL periodic frequencies, amplitudes, durations, opacities, Standard vs Dramatic
 * parameters, body reaction limits, and Web Audio safety ceilings are defined here
 * and verified by tools/lint-effects.mjs and tools/qa-audio-loudness.mjs.
 *
 * Unbypassable hard safety ceilings (MASTER_SPEC_codex_prompt_v2.md §4.3, §4.5, §4.9):
 *  - Every periodic visual / brightness effect <= 1.0 Hz (period >= 1000 ms); never > 3 Hz flicker
 *  - No full-screen red or high-contrast flash (maxRedFlashAreaRatio === 0)
 *  - Single brightness change <= 15% (Standard) / <= 20% (Dramatic), transition >= 1000 ms
 *  - No 360-degree rotation; continuous shake <= 3.0 Hz; startle jolt <= 400 ms & <= 2 per 5s
 *  - World sway: Standard (load >= 7, <= +/-3.5 deg, period >= 6s, duration <= 6s, cooldown >= 8s, zoom <= +/-2%)
 *                Dramatic (load >= 6, <= +/-8.0 deg, period >= 3s, duration <= 10s, cooldown >= 10s, zoom <= +/-5%)
 *  - Bloodshot eye pulse: slow non-flashing opacity variation <= +/-12% (period >= 2400 ms)
 *  - Emergency "I'm uncomfortable" fade starts within <= 200 ms; audio ducks within <= 100 ms
 *  - Calm preset and prefers-reduced-motion: reduce disable ALL motion effects
 *  - Clear Text disables dialogue blur, babble overlap, and brain-fog overlap (>= 4.5:1 contrast)
 *  - Audio: brickwall peak <= -3 dBFS (<= 400 ms), sustained RMS <= -18 dBFS,
 *           burst gap (> -6 dBFS) >= 1.5s, tinnitus <= -30 dBFS, construction default OFF
 */

export const SAFETY_LIMITS = Object.freeze({
  maxFrequencyHz: 1.0,
  forbiddenFlickerMinHz: 3.0,
  minPeriodMs: 1000,
  allowLargeRedFlash: false,
  maxRedFlashAreaRatio: 0,
  maxBrightnessChange: 0.15,
  dramaticMaxBrightnessChange: 0.20,
  minBrightnessFadeMs: 1000,
  forbidFullscreenCssBlur: true,
  allowFullRotation: false,
  maxContinuousShakeHz: 3.0,
  emergencyFadeStartMs: 200,
  emergencyAudioDuckMs: 100,
  busyThreshold: 4,
  dramaticBusyThreshold: 3,
  overloadThreshold: 7,
  dramaticOverloadThreshold: 6,
  recoveryFadeOutMs: 3000,
});

export function normalizePreset(preset) {
  if (preset === 'strong' || preset === 'dramatic') return 'dramatic';
  if (preset === 'calm' || preset === 'light' || preset === 'standard' || preset === 'custom') {
    return preset;
  }
  return 'standard';
}

export const EFFECTS_CONFIG = Object.freeze({
  safety: SAFETY_LIMITS,

  // 1. Sound ripples at screen edge (S >= 2 or audio:cue)
  ripple: Object.freeze({
    minSoundLevel: 2,
    periodMs: 1600,          // 0.625 Hz <= 1.0 Hz
    frequencyHz: 0.625,
    maxDurationMs: 2600,
    maxRings: 3,
    maxOpacity: 0.72,
    dramaticMaxOpacity: 0.88,
  }),

  // 2. Overlapping speech bubbles & mild dialogue blur (S >= 2 & C >= 2, or load >= 5)
  babble: Object.freeze({
    minSoundLevel: 2,
    minCrowdLevel: 2,
    minLoadForBlur: 6,
    dramaticMinLoadForBlur: 5,
    periodMs: 3600,          // 0.278 Hz <= 1.0 Hz
    frequencyHz: 0.278,
    maxBubbles: 4,
    dramaticMaxBubbles: 6,
    maxTextBlurPx: 1.6,      // Mild blur only on .dialogue-line; strictly 0 in Clear Text
    dramaticMaxTextBlurPx: 2.2,
    clearTextMustDisableBlur: true,
    maxBubbleOpacity: 0.88,
  }),

  // 3. Light bloom & glass reflections (L >= 2; reduced x0.6 by sunglasses; transition >= 1s)
  glare: Object.freeze({
    minLightLevel: 2,
    periodMs: 4200,          // 0.238 Hz <= 1.0 Hz
    frequencyHz: 0.238,
    minFadeMs: 1000,
    maxOpacity: 0.14,        // <= 0.15 Standard ceiling
    dramaticMaxOpacity: 0.19, // <= 0.20 Dramatic ceiling
    sunglassesMultiplier: 0.4,
  }),

  // 4. High-load vignette & pre-synthesized peripheral soft-focus mask
  vignette: Object.freeze({
    maxOpacity: 0.55,        // <= 55% Standard hard limit
    dramaticMaxOpacity: 0.75, // <= 75% Dramatic hard limit
    minLoadOpacity: 0.08,
    busyOpacity: 0.26,
    dramaticBusyOpacity: 0.36,
    overloadOpacity: 0.52,
    dramaticOverloadOpacity: 0.72,
    forbidFullscreenCssBlur: true,
    overloadSaturation: 0.84,
    dramaticOverloadSaturation: 0.72,
    fadeOutMs: 3000,
  }),

  // 5. Gentle / Dramatic world sway (Standard load >= 7, Dramatic load >= 6)
  sway: Object.freeze({
    minTriggerLoad: 7,
    maxDurationMs: 5600,     // Standard <= 6000 ms
    easeOutMs: 1200,
    cooldownMs: 8000,        // Standard >= 8000 ms
    minPeriodMs: 6400,       // Standard >= 6000 ms (0.156 Hz <= 1.0 Hz)
    frequencyHz: 0.156,
    defaultMaxRollDeg: 3.5,  // Standard <= +/-3.5 deg
    hardMaxRollDeg: 5.0,     // Standard 100% slider <= +/-5.0 deg
    maxZoomDelta: 0.02,      // Standard <= +/-2%
    dramatic: Object.freeze({
      minTriggerLoad: 6,
      maxDurationMs: 9600,   // Dramatic <= 10000 ms
      easeOutMs: 1400,
      cooldownMs: 10000,     // Dramatic >= 10000 ms
      minPeriodMs: 3200,     // Dramatic >= 3000 ms (0.3125 Hz <= 1.0 Hz)
      frequencyHz: 0.3125,
      maxRollDeg: 8.0,       // Dramatic <= +/-8.0 deg
      maxZoomDelta: 0.05,    // Dramatic <= +/-5%
    }),
  }),

  // 6. Sudden-sound damped startle jolt (single impulse <= 400 ms, max 2 per 5s)
  startle: Object.freeze({
    maxDurationMs: 380,      // Strictly <= 400 ms
    maxPer5s: 2,             // At most 2 startle jolts per 5000 ms
    windowMs: 5000,
    minPeriodMs: 2500,       // Effective average period >= 2500 ms (0.4 Hz <= 1.0 Hz)
    frequencyHz: 0.4,
    standard: Object.freeze({
      maxTranslatePx: 4,     // <= 4 px
      maxRollDeg: 1.0,       // <= 1.0 deg
    }),
    dramatic: Object.freeze({
      maxTranslatePx: 14,    // <= 14 px
      maxRollDeg: 3.0,       // <= 3.0 deg
    }),
  }),

  // 7. Heartbeat zoom pulse synced to load BPM (70..130 BPM, capped <= 1.5 Hz)
  heartbeatPulse: Object.freeze({
    minBpm: 70,
    maxBpm: 130,
    maxFrequencyHz: 1.5,     // Hard cap <= 1.5 Hz for zoom pulse
    opacityFrequencyHz: 1.0, // Any brightness/opacity pulse strictly <= 1.0 Hz
    minPeriodMs: 1000,
    frequencyHz: 1.0,
    standard: Object.freeze({
      maxZoomDelta: 0.008,   // <= +/-0.8%
    }),
    dramatic: Object.freeze({
      maxZoomDelta: 0.02,    // <= +/-2.0%
    }),
  }),

  // 8. Double vision & chromatic edge offset (overload, zero CSS blur)
  doubleVision: Object.freeze({
    minTriggerLoad: 7,
    dramaticMinTriggerLoad: 6,
    periodMs: 3400,          // 0.294 Hz <= 1.0 Hz
    frequencyHz: 0.294,
    forbidFullscreenCssBlur: true,
    standard: Object.freeze({
      maxOffsetPx: 6,        // <= 6 px
      maxOpacity: 0.26,
    }),
    dramatic: Object.freeze({
      maxOffsetPx: 14,       // <= 14 px
      maxOpacity: 0.42,
    }),
  }),

  // 9. Crowd brush nudge (C >= 2)
  jostle: Object.freeze({
    minCrowdLevel: 2,
    maxOffsetPx: 4,          // Standard <= 4 px
    dramaticMaxOffsetPx: 8,  // Dramatic <= 8 px
    maxDurationMs: 280,      // <= 300 ms
    minIntervalMs: 4500,     // 0.22 Hz <= 1.0 Hz
    frequencyHz: 0.22,
  }),

  // 10. Warm smell haze & wavy icon (O >= 2)
  haze: Object.freeze({
    minSmellLevel: 2,
    periodMs: 3200,          // 0.3125 Hz <= 1.0 Hz
    frequencyHz: 0.3125,
    maxOpacity: 0.14,        // <= 0.15 brightness delta
    dramaticMaxOpacity: 0.18, // <= 0.20 dramatic brightness delta
  }),

  // 11. Scripted distant ambulance edge glow (fx:play id="sirenGlow")
  sirenGlow: Object.freeze({
    periodMs: 1600,          // 0.625 Hz <= 1.0 Hz
    frequencyHz: 0.625,
    maxDurationMs: 4200,
    maxOpacity: 0.14,        // <= 0.15 brightness delta; NO red full-screen flash
    dramaticMaxOpacity: 0.18,
    allowLargeRedFlash: false,
    maxRedFlashAreaRatio: 0,
  }),

  // 12. Gentle haptics (default OFF)
  haptics: Object.freeze({
    defaultOn: false,
    pulsePatternMs: Object.freeze([25, 90, 25]),
    minCooldownMs: 4000,
  }),

  // 13. Body Reactions Layer (§4.9)
  bodyReactions: Object.freeze({
    bloodshot: Object.freeze({
      color: '#b3262d',
      standardMaxOpacity: 0.55,
      dramaticMaxOpacity: 0.80,
      pulseRange: 0.12,      // Strictly <= +/-12% non-flashing slow oscillation
      pulsePeriodMs: 2400,   // 0.417 Hz <= 1.0 Hz
      frequencyHz: 0.417,
    }),
    squint: Object.freeze({
      standardMaxRatio: 0.35, // 0..35%
      dramaticMaxRatio: 0.50, // 0..50%
    }),
    floaters: Object.freeze({
      maxCount: 6,           // <= 6 slow non-flashing floaters
    }),
    templePulse: Object.freeze({
      maxFrequencyHz: 1.0,   // Visual opacity pulse <= 1.0 Hz (and <= 1.5 Hz spec)
      minPeriodMs: 1000,
      opacityDelta: 0.12,    // <= +/-12%
    }),
    handTremor: Object.freeze({
      maxOffsetPx: 6,        // 0..6 px
    }),
    fatigue: Object.freeze({
      eyelidDroopMin: 0.10,
      eyelidDroopMax: 0.25,
      maxCameraSinkPx: 16,
    }),
    autoEyeRub: Object.freeze({
      minCooldownMs: 15000,  // >= 15s between auto rubs
      durationMs: 1000,
    }),
    captionFadeMs: 4000,
  }),

  // 14. Sensory load convergence, BPM & somatic coping factors
  sensory: Object.freeze({
    convergencePointsPerSec: 1 / 3, // ~1 point per 3 seconds
    tickMs: 1000,
    headphonesSoundMultiplier: 0.5,
    sunglassesLightMultiplier: 0.6,
    coverEarsSoundMultiplier: 0.25,
    closeEyesLightMultiplier: 0,
    stepAsideCrowdMultiplier: 0.45,
    somaticRelief: Object.freeze({
      coverEars: -1.8,
      closeEyes: -1.4,
      stepAside: -1.5,
      drinkWaterEnergy: -1.2,
      focusListenEnergy: 0.15,
    }),
    bpm: Object.freeze({
      min: 70,
      max: 130,
    }),
    densityMultipliers: Object.freeze({
      quiet: 0.78,
      normal: 1.0,
      busy: 1.24,
    }),
    overloadCooldownMs: 18000,
    recoveryFadeOutMs: 3000,
  }),

  // 15. Web Audio v2 "Loss of Filtering" & Hard Safety Limits (§4.5)
  audio: Object.freeze({
    defaultMasterVolume: 0.5,
    constructionDefaultOn: false,
    maxPeakDbfs: -3,         // Hard brickwall peak <= -3.0 dBFS
    maxLimiterGain: 0.707,   // -3.01 dBFS linear ceiling
    maxPeakDurationMs: 400,  // Single peak <= 400 ms
    maxSustainedRmsDbfs: -18, // 30s sustained RMS <= -18.0 dBFS
    minBurstGapMs: 1500,     // Bursts > -6 dBFS separated by >= 1500 ms
    burstThresholdDbfs: -6,
    minAttackMs: 40,         // Sudden cues >= 40 ms attack
    fadeInMs: 500,           // Master start fade-in 500 ms
    emergencyDuckMs: 100,    // Mute / Calm / Uncomfortable ducks within <= 100 ms
    tinnitusMaxDbfs: -30,    // Tinnitus sine strictly <= -30 dBFS
    tinnitusMaxGain: 0.022,  // ~ -33.1 dBFS linear
    sirenMinDbfs: -24,
    sirenTargetGain: 0.095,  // ~ -20.4 dBFS
    dramaticEventGainDb: 6,
    dramaticDensityMultiplier: 1.5,
    earCoverAttenDb: -18,
    eyesClosedAttenDb: -6,
    focusListenTargetBoostDb: 6,
    focusListenBgDuckDb: -12,
    focusListenDurationMs: 4000,
    lossOfFilter: Object.freeze({
      minLoadStandard: 5,
      minLoadDramatic: 4,
      babbleLoadStandard: 7,
      babbleLoadDramatic: 6,
      minCompressionRatio: 1.5,
      maxCompressionRatio: 8.0,
      noiseFloorBoostMinDb: 6,
      noiseFloorBoostMaxDb: 12,
    }),
    headphonesLowpassHz: 1100,
    earCoverLowpassHz: 420,
    eyesClosedLowpassHz: 2400,
    overloadLowpassHz: 650,
    normalLowpassHz: 16000,
    overloadHumHz: 84,
    overloadHumGain: 0.036,
    recoveryFadeOutMs: 3000,
  }),

  // 16. Reduced-motion & Calm rules
  reducedMotion: Object.freeze({
    disablesMotionEffects: Object.freeze([
      'sway',
      'startle',
      'heartbeatPulse',
      'jostle',
      'zoomBreath',
      'ripplePulse',
      'hazeFloat',
      'sirenPulse',
      'handTremor',
      'cameraSink',
    ]),
    fallbackMode: 'static-vignette-and-captions',
  }),
});

/**
 * Pure clamped calculation for world sway transform (Standard vs Dramatic).
 * Guaranteed to satisfy all safety limits regardless of caller inputs.
 */
export function computeSwayTransform({
  elapsedMs = 0,
  intensity = 0.6,
  reducedMotion = false,
  preset = 'standard',
  durationMs,
} = {}) {
  const normPreset = normalizePreset(preset);
  if (reducedMotion || normPreset === 'calm' || intensity <= 0) {
    return { rollDeg: 0, zoom: 1, active: false };
  }

  const isDramatic = normPreset === 'dramatic';
  const cfg = isDramatic ? EFFECTS_CONFIG.sway.dramatic : EFFECTS_CONFIG.sway;
  const clampedIntensity = Math.max(0, Math.min(1, Number(intensity) || 0));

  const maxAllowedDur = cfg.maxDurationMs;
  const safeDuration = Math.min(
    maxAllowedDur,
    Math.max(500, typeof durationMs === 'number' ? durationMs : maxAllowedDur)
  );
  const easeOutMs = cfg.easeOutMs;
  const totalMs = safeDuration + easeOutMs;

  if (elapsedMs < 0 || elapsedMs >= totalMs) {
    return { rollDeg: 0, zoom: 1, active: false };
  }

  const fadeIn = Math.min(1, elapsedMs / 500);
  const fadeOut = elapsedMs > safeDuration
    ? Math.max(0, 1 - (elapsedMs - safeDuration) / easeOutMs)
    : 1;
  const envelope = fadeIn * fadeOut;

  let maxRoll = 0;
  if (isDramatic) {
    maxRoll = Math.min(EFFECTS_CONFIG.sway.dramatic.maxRollDeg, EFFECTS_CONFIG.sway.dramatic.maxRollDeg * clampedIntensity);
  } else {
    const ceilingDeg = clampedIntensity > 0.95
      ? EFFECTS_CONFIG.sway.hardMaxRollDeg
      : EFFECTS_CONFIG.sway.defaultMaxRollDeg;
    maxRoll = Math.min(
      ceilingDeg,
      clampedIntensity > 0.95
        ? EFFECTS_CONFIG.sway.defaultMaxRollDeg +
            ((clampedIntensity - 0.95) / 0.05) *
              (EFFECTS_CONFIG.sway.hardMaxRollDeg - EFFECTS_CONFIG.sway.defaultMaxRollDeg)
        : (clampedIntensity / 0.95) * EFFECTS_CONFIG.sway.defaultMaxRollDeg
    );
  }

  const periodMs = Math.max(cfg.minPeriodMs, cfg.minPeriodMs);
  const phase = (2 * Math.PI * elapsedMs) / periodMs;

  const rollDeg = Number((Math.sin(phase) * maxRoll * envelope).toFixed(3));
  const maxZoom = cfg.maxZoomDelta;
  const zoomDelta = Math.sin(phase * 0.5) * maxZoom * clampedIntensity * envelope;
  const zoom = Number((1 + zoomDelta).toFixed(4));

  return { rollDeg, zoom, active: true };
}

/**
 * Pure clamped calculation for single damped startle jolt (<= 400 ms).
 */
export function computeStartleTransform({
  elapsedMs = 0,
  intensity = 0.7,
  reducedMotion = false,
  preset = 'standard',
  dirX = 1,
  dirY = -1,
} = {}) {
  const normPreset = normalizePreset(preset);
  if (reducedMotion || normPreset === 'calm' || intensity <= 0) {
    return { tx: 0, ty: 0, rollDeg: 0, active: false };
  }

  const maxDur = EFFECTS_CONFIG.startle.maxDurationMs;
  if (elapsedMs < 0 || elapsedMs >= maxDur) {
    return { tx: 0, ty: 0, rollDeg: 0, active: false };
  }

  const isDramatic = normPreset === 'dramatic';
  const limits = isDramatic ? EFFECTS_CONFIG.startle.dramatic : EFFECTS_CONFIG.startle.standard;
  const clampedInt = Math.max(0, Math.min(1, Number(intensity) || 0.7));

  // Damped single impulse: peaks at ~45ms and decays smoothly to 0 by 380ms
  const progress = elapsedMs / maxDur;
  const damping = Math.exp(-progress * 4.2) * (1 - progress);
  const wave = Math.sin(progress * Math.PI * 2.2);
  const factor = damping * wave * clampedInt;

  const maxPx = limits.maxTranslatePx;
  const maxDeg = limits.maxRollDeg;

  const tx = Number(Math.max(-maxPx, Math.min(maxPx, dirX * maxPx * factor)).toFixed(2));
  const ty = Number(Math.max(-maxPx, Math.min(maxPx, dirY * maxPx * 0.75 * factor)).toFixed(2));
  const rollDeg = Number(Math.max(-maxDeg, Math.min(maxDeg, dirX * maxDeg * factor)).toFixed(3));

  return { tx, ty, rollDeg, active: true };
}

export default EFFECTS_CONFIG;
