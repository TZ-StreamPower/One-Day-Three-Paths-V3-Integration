/**
 * Scene-Specialized Activities & Behavioural Rules (WP5: src/entities/activities.js).
 * Maps walkmap anchors/lanes and scene IDs to illustrated poses, props,
 * group sizes, and Scene 24 Westfield STOP/GO crowd regulation.
 */

export const COUNTER_ACTIVITIES = new Set([
  'staff-desk',
  'staff-serve',
  'staff-till',
  'lecturer',
]);

export const SEATED_ACTIVITIES = new Set([
  'cafe-sit',
  'mezzanine-sit',
  'eat',
  'chat',
  'laptop',
  'phone',
  'study',
  'rest',
  'seminar-discuss',
]);

export function resolveAnchorPose(anchor) {
  const act = anchor?.activity || anchor?.type || 'stand';
  if (act === 'lecture-sit') return 'lecture-sit';
  if (anchor?.onFurniture) {
    if (COUNTER_ACTIVITIES.has(act) || anchor.type === 'work') return 'counter-work';
    if (SEATED_ACTIVITIES.has(act) || anchor.type === 'sit') return 'seated';
  }
  return 'stand';
}

/**
 * Behavioral animation descriptor for anchored characters so seated, queue,
 * counter-staff, lecture, and waiting figures exhibit lifelike micro-motions
 * without foot sliding or flashing (paused in Calm / prefers-reduced-motion).
 */
export function getAnchorMotionProfile(pose, activity) {
  const act = activity || 'stand';
  if (pose === 'lecture-sit' || act === 'lecture-sit') {
    return {
      style: 'lecture',
      bobFreq: 0.52,
      leanAmpDeg: 2.2,
      swayAmp: 0.008,
      skewAmp: 0.014,
      glanceInterval: 5.8,
      frameSeq: [1],
    };
  }
  if (pose === 'counter-work' || COUNTER_ACTIVITIES.has(act)) {
    return {
      style: 'serving',
      bobFreq: 0.72,
      leanAmpDeg: 3.1,
      swayAmp: 0.013,
      skewAmp: 0.018,
      glanceInterval: 4.0,
      frameSeq: act === 'lecturer' ? [1, 2, 1, 3] : [0, 1, 2, 1, 3, 1],
    };
  }
  if (act === 'laptop' || act === 'study' || act === 'seminar-discuss') {
    return {
      style: 'study',
      bobFreq: 0.68,
      leanAmpDeg: 2.4,
      swayAmp: 0.009,
      skewAmp: 0.016,
      glanceInterval: 4.8,
      frameSeq: [1, 2, 1, 0],
    };
  }
  if (pose === 'seated' || SEATED_ACTIVITIES.has(act)) {
    return {
      style: 'cafe-social',
      bobFreq: 0.58,
      leanAmpDeg: 2.8,
      swayAmp: 0.011,
      skewAmp: 0.018,
      glanceInterval: 4.5,
      frameSeq: [1, 0, 1, 2],
    };
  }
  if (act === 'steward-stop-go') {
    return {
      style: 'steward',
      bobFreq: 0.45,
      leanAmpDeg: 1.3,
      swayAmp: 0.006,
      skewAmp: 0.01,
      glanceInterval: 6.0,
      frameSeq: [1],
    };
  }
  if (act === 'chat' || act === 'chat-blocking' || act === 'wave') {
    return {
      style: 'stand-chat',
      bobFreq: 0.62,
      leanAmpDeg: 2.7,
      swayAmp: 0.004,
      skewAmp: 0.024,
      glanceInterval: 3.8,
      frameSeq: [1],
    };
  }
  if (act === 'noticeboard' || act === 'locker') {
    return {
      style: 'observe',
      bobFreq: 0.48,
      leanAmpDeg: 2.3,
      swayAmp: 0.003,
      skewAmp: 0.02,
      glanceInterval: 4.6,
      frameSeq: [1],
    };
  }
  // stand, queue, wait, rest, look-landmark, hi-vis-staff: subtle weight-shift + periodic phone check
  return {
    style: 'stand-wait',
    bobFreq: 0.46,
    leanAmpDeg: 2.1,
    swayAmp: 0.003,
    skewAmp: 0.021,
    glanceInterval: 6.4,
    frameSeq: [1],
  };
}

export function isMatchdayScene(sceneId) {
  return (
    sceneId === 'westfield' ||
    sceneId === '24_westfield' ||
    sceneId === 'aquatics-matchday' ||
    sceneId === '23b_aquatics-matchday'
  );
}

export function isAquaticsMatchday(sceneId) {
  return sceneId === 'aquatics-matchday' || sceneId === '23b_aquatics-matchday';
}

export function getAppearanceOptions(sceneId, activity, isAnchor = false) {
  const isMatchday = isMatchdayScene(sceneId);
  return {
    hiVis: activity === 'hi-vis-staff' || activity === 'steward-stop-go',
    staff:
      activity === 'staff-serve' ||
      activity === 'staff-till' ||
      activity === 'staff-desk',
    forceStaff:
      activity === 'staff-serve' ||
      activity === 'staff-till' ||
      activity === 'staff-desk',
    matchday: isMatchday && activity !== 'steward-stop-go',
    jogger: activity === 'jog',
    noBag: isAnchor && (activity === 'cafe-sit' || activity === 'eat' || activity === 'mezzanine-sit'),
  };
}

/**
 * Determine how many anchors to populate per density level while staying well below the 14 cap.
 * On scenes that already have active walking lanes, trim generic floor standers so most
 * characters on screen are actively walking rather than standing still.
 */
export function selectActiveAnchors(walkmap, densityLevel, maxBudget = 10) {
  const anchors = Array.isArray(walkmap?.anchors) ? walkmap.anchors : [];
  if (!anchors.length) return [];

  const hasLanes = Array.isArray(walkmap?.lanes) && walkmap.lanes.length > 0;

  const essential = [];
  const furniture = [];
  const genericStand = [];

  for (const a of anchors) {
    const act = a.activity || '';
    if (
      act === 'steward-stop-go' ||
      act === 'lecturer' ||
      act === 'staff-serve' ||
      act === 'staff-till' ||
      act === 'staff-desk' ||
      act === 'hi-vis-staff' ||
      act === 'wave' ||
      act === 'locker' ||
      act === 'noticeboard' ||
      act === 'queue' ||
      act === 'chat-blocking'
    ) {
      essential.push(a);
    } else if (a.onFurniture) {
      furniture.push(a);
    } else {
      genericStand.push(a);
    }
  }

  // On scenes with lanes, keep at most 0..1 generic floor stander and <=3 queue slots in normal
  const maxGeneric = hasLanes
    ? densityLevel === 'quiet'
      ? 0
      : 1
    : genericStand.length;

  let filteredEssential = essential;
  const queueAnchors = essential.filter((a) => a.activity === 'queue');
  if (queueAnchors.length > 0) {
    const maxQueue = densityLevel === 'quiet' ? 1 : densityLevel === 'busy' ? 4 : 3;
    let qSeen = 0;
    filteredEssential = essential.filter((a) => {
      if (a.activity !== 'queue') return true;
      qSeen++;
      return qSeen <= maxQueue;
    });
  }

  const combined = [
    ...filteredEssential,
    ...furniture,
    ...genericStand.slice(0, maxGeneric),
  ];

  const ratio = densityLevel === 'quiet' ? 0.55 : densityLevel === 'busy' ? 1.0 : 0.85;
  const target = Math.min(maxBudget, Math.max(filteredEssential.length > 0 ? 1 : 0, Math.round(combined.length * ratio)));
  return combined.slice(0, Math.max(filteredEssential.length, target)).slice(0, maxBudget);
}

/**
 * Scene 24 Westfield STOP/GO controller (zero flicker, deterministic phase).
 *  - GO phase: 8.5s (crowds cross horizontally in staggered batches)
 *  - STOP phase: 5.5s (steward holds steady STOP sign; walkers halt cleanly before stopLineX)
 *  - Calm mode: holds steady STOP sign or calm slow pace without rapid transitions
 */
export function createStopGoController(walkmap, isCalm = false) {
  const stopLineX = Number.isFinite(walkmap?.stopLineX) ? walkmap.stopLineX : 500;
  const goDuration = 8.5;
  const stopDuration = 5.5;
  const cycle = goDuration + stopDuration;

  return {
    stopLineX,
    getState(simTime) {
      if (isCalm) {
        return { sign: 'STOP', phaseTime: 0, stopLineX };
      }
      const t = ((simTime % cycle) + cycle) % cycle;
      if (t < goDuration) {
        return { sign: 'GO', phaseTime: t, stopLineX };
      }
      return { sign: 'STOP', phaseTime: t - goDuration, stopLineX };
    },
  };
}

/**
 * Check whether a walker in Scene 24 must yield behind stopLineX.
 * Walkers moving left-to-right wait on the left side (x <= stopLineX - pad).
 * Walkers moving right-to-left wait on the right side (x >= stopLineX + pad).
 */
export function shouldYieldAtStopLine(entity, stopGoState, halfW) {
  if (!stopGoState || stopGoState.sign !== 'STOP') return false;
  const lineX = stopGoState.stopLineX;
  const pad = Math.max(24, halfW + 18);
  const vx = entity.vx || 0;

  if (vx > 1 && entity.x < lineX && entity.x >= lineX - pad - 48) {
    return true;
  }
  if (vx < -1 && entity.x > lineX && entity.x <= lineX + pad + 48) {
    return true;
  }
  return false;
}

/**
 * Pick a lane activity flavor (e.g. luggage in station, dog-walk in 02, carry-tray in 14).
 */
export function resolveLaneActivity(sceneId, lane, groupIndex) {
  if (lane.activity) return lane.activity;
  if (sceneId === 'station' && groupIndex === 0) return 'luggage';
  if (sceneId === 'station' && groupIndex === 1) return 'phone';
  if ((sceneId === 'visit-3189' || sceneId === 'visit-3195') && groupIndex === 0) return 'phone';
  return 'walk';
}

export const RUSH_HOUR_STATION_SCENES = new Set([
  'station',
  '01_station',
  'station-stairs',
  '01a_station-stairs',
  'station-subway-entry',
  '01b_station-subway-entry',
  'station-subway-corridor',
  '01c_station-subway-corridor',
  'station-ticket-hall',
  '01d_station-ticket-hall',
]);

export function isRushHourStation(sceneId) {
  return RUSH_HOUR_STATION_SCENES.has(sceneId);
}

/**
 * Group size distribution per density & scene (always 1..3 to stay <= 14 total).
 */
export function getGroupSize(sceneId, lane, densityLevel, groupIndex) {
  if (lane.activity === 'dog-walk' || lane.activity === 'jog' || lane.activity === 'ta-patrol') {
    return 1;
  }
  if (lane.stairSlope || lane.scale || lane.id === 'lower-hall-cross') {
    // Keep stair and upper-bridge commuters cleanly spaced in single/pair depth waves
    return densityLevel === 'busy' && groupIndex % 2 === 0 ? 2 : 1;
  }
  if (isRushHourStation(sceneId)) {
    if (densityLevel === 'quiet') return 1;
    if (densityLevel === 'busy') return (groupIndex % 2) + 2; // 2..3
    return (groupIndex % 2) + 1; // 1..2
  }
  if (sceneId === 'visit-3196' || sceneId === 'visit-3192' || sceneId === 'visit-3204') {
    return groupIndex % 2 === 0 ? 1 : 2;
  }
  if (isAquaticsMatchday(sceneId)) {
    if (densityLevel === 'quiet') return 1;
    return 2; // 6*2=12 in normal, up to 14 cap in busy
  }
  if (sceneId === 'westfield' || sceneId === '24_westfield') {
    if (densityLevel === 'quiet') return 2;
    if (densityLevel === 'busy') return (groupIndex % 2) + 2; // 2..3
    return 2;
  }
  if (densityLevel === 'quiet') return 1;
  if (densityLevel === 'busy') return (groupIndex % 3) + 1; // 1..3
  return (groupIndex % 2) + 1; // 1..2
}
