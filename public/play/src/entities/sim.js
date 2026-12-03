/**
 * Deterministic Pedestrian & Dynamic Entity Simulation (WP5: src/entities/sim.js).
 * Pure simulation module (no DOM dependencies):
 *  - Enforces <= 14 active entities per scene (including companions)
 *  - Uses shuffled without-replacement unique character deck (7 side / 7 back / 7 front)
 *  - Rush-hour Stratford Station scenes pack 11-14 active commuters across far/mid/near depth
 *  - Dedicated stairSlope up/down gait & upper-bridge perspective support (01a_station-stairs)
 *  - Hard floor constraints: inside walkable, outside blocked, >= halfBodyWidth from barriers
 *  - Non-group separation >= 0.6 * max(bodyWidth_a, bodyWidth_b)
 *  - Single-frame displacement <= 1.5 * speed * dt (zero teleportation)
 */

import {
  interpolateHeight,
  bodyWidthForHeight,
  halfBodyWidth,
  isFloorPositionValid,
  projectToValidFloor,
  prepareLanePolyline,
  samplePolyline,
  computeFacing,
  clamp,
} from './walkmath.js';
import {
  buildAppearance,
  createCharacterDeck,
  BACK_PERSONAS,
} from './parts.js';
import {
  resolveAnchorPose,
  getAppearanceOptions,
  selectActiveAnchors,
  createStopGoController,
  shouldYieldAtStopLine,
  resolveLaneActivity,
  getGroupSize,
  isRushHourStation,
  isAquaticsMatchday,
} from './activities.js';

export const MAX_ENTITIES = 14;
export const SEPARATION_RATIO = 0.64; // Safety buffer above 0.60 bodyWidth requirement

function seededRng(seed) {
  let a = (seed || 1) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSimulation(walkmap, options = {}) {
  const sceneId = options.sceneId || walkmap?.id || 'unknown';
  const densityLevel = options.densityLevel || 'normal';
  const isCalm = Boolean(options.isCalm);
  const densityFactor = options.densityFactor ?? 1.0;
  const sceneSeed = hashString(`${sceneId}:${densityLevel}:${options.seed || 42}`);
  const rng = seededRng(sceneSeed);
  const isWestfield = sceneId === 'westfield' || sceneId === '24_westfield';
  const isAquaticsCrowd = isAquaticsMatchday(sceneId);
  const isRushStation = isRushHourStation(sceneId);
  const charDeck = createCharacterDeck(
    sceneSeed ^ 0x9e3779b9,
    isAquaticsCrowd ? 'aquatics' : isWestfield ? 'westfield' : false
  );

  const enabled =
    walkmap &&
    walkmap.entities !== 'off' &&
    options.sceneEntities !== 'off' &&
    densityFactor > 0;

  if (!enabled) {
    return {
      sceneId,
      densityLevel,
      isCalm,
      enabled: false,
      walkmap,
      simTime: 0,
      entities: [],
      groups: [],
      stopGo: null,
      step: () => [],
      getEntities: () => [],
      getStopGoState: () => null,
    };
  }

  const preparedLanes = (walkmap.lanes || [])
    .map((lane) => prepareLanePolyline(lane, walkmap))
    .filter(Boolean);

  const stopGoController = isWestfield ? createStopGoController(walkmap, isCalm) : null;

  let nextEntityId = 1;
  let nextGroupId = 1;
  let simTime = 0;
  const entities = [];
  const groups = [];

  const hasLanes = preparedLanes.length > 0;
  const minWalkerReserve = hasLanes ? (isRushStation || isAquaticsCrowd ? 12 : isWestfield ? 9 : 5) : 0;
  const maxAnchorBudget = Math.max(0, MAX_ENTITIES - minWalkerReserve);

  const activeAnchors = selectActiveAnchors(walkmap, densityLevel, maxAnchorBudget);

  for (let aIdx = 0; aIdx < activeAnchors.length; aIdx++) {
    const anchor = activeAnchors[aIdx];
    if (entities.length >= MAX_ENTITIES) break;
    const pose = resolveAnchorPose(anchor);
    const onFloor = !anchor.onFurniture;
    const act = anchor.activity || anchor.type || 'stand';
    const appOpts = getAppearanceOptions(sceneId, act, true);

    const cap = Number(anchor.capacity) || 1;
    const desiredCluster =
      onFloor && cap > 1
        ? densityLevel === 'quiet'
          ? 1
          : densityLevel === 'busy'
          ? Math.min(cap, 3)
          : Math.min(cap, 2)
        : 1;

    const clusterGroupId = -nextEntityId;
    const clusterOffsets = [
      [0, 0],
      [34, 18],
      [-32, 22],
    ];

    for (let slot = 0; slot < desiredCluster; slot++) {
      if (entities.length >= MAX_ENTITIES) break;
      const [ox, oy] = clusterOffsets[slot] || [0, 0];
      let ax = anchor.pos[0] + ox;
      let ay = anchor.pos[1] + oy;

      if (onFloor) {
        const proj = projectToValidFloor(ax, ay, walkmap, 3.5);
        if (!proj.valid) continue;
        ax = proj.x;
        ay = proj.y;

        const hTmp = anchor.height || interpolateHeight(walkmap.scale, ay);
        const bwTmp = bodyWidthForHeight(hTmp);
        let conflicts = false;
        for (const other of entities) {
          if (!other.onFloor || other.groupId === clusterGroupId) continue;
          const minReq = SEPARATION_RATIO * Math.max(bwTmp, bodyWidthForHeight(other.height));
          if (Math.hypot(ax - other.x, ay - other.y) < minReq) {
            conflicts = true;
            break;
          }
        }
        if (conflicts) continue;
      }

      const h =
        typeof anchor.height === 'number'
          ? anchor.height
          : interpolateHeight(walkmap.scale, ay);

      const entId = nextEntityId++;
      const slotFacing =
        slot === 1 && desiredCluster > 1
          ? 'left'
          : slot === 2 && desiredCluster > 1
          ? 'right'
          : anchor.facing || 'front';

      const persona = !appOpts.staff && !appOpts.hiVis ? charDeck.next() : undefined;
      const backSheetOverride =
        pose === 'lecture-sit'
          ? BACK_PERSONAS[(entId - 1) % BACK_PERSONAS.length]
          : undefined;

      entities.push({
        id: entId,
        kind: 'anchor',
        anchorId: anchor.id,
        groupId: clusterGroupId,
        onFloor,
        onFurniture: Boolean(anchor.onFurniture),
        x: ax,
        y: ay,
        vx: 0,
        vy: 0,
        speed: 0,
        maxStepSpeed: 0,
        height: h,
        bodyWidth: bodyWidthForHeight(h),
        facing: slotFacing,
        pose,
        stairDir: null,
        activity: act,
        walkPhase: 0,
        walkStride: 0,
        idlePhase: rng() * Math.PI * 2,
        isCalm: Boolean(isCalm),
        opacity: 1,
        signState: act === 'steward-stop-go' ? 'GO' : null,
        appearance: buildAppearance(
          hashString(`${sceneId}:anc:${anchor.id}:${entId}`),
          { ...appOpts, persona, backSheetOverride }
        ),
      });
    }
  }

  function countRenderedSlots() {
    let total = 0;
    for (const e of entities) {
      total += e.activity === 'dog-walk' ? 2 : 1;
    }
    return total;
  }

  function isSpawnClear(x, y, h, groupId) {
    if (!isFloorPositionValid(x, y, walkmap, 1.0)) return false;
    const bw = bodyWidthForHeight(h);
    for (const other of entities) {
      if (!other.onFloor || other.groupId === groupId) continue;
      const minReq = SEPARATION_RATIO * Math.max(bw, other.bodyWidth) + 14;
      if (Math.hypot(x - other.x, y - other.y) < minReq) return false;
    }
    return true;
  }

  function spawnGroup(lane, initialProgressRatio = null) {
    if (!lane || lane.totalLen < 24) return false;
    const gIndex = nextGroupId;
    const activity = resolveLaneActivity(sceneId, lane, gIndex - 1);
    const desiredSize = getGroupSize(sceneId, lane, densityLevel, gIndex - 1);
    const costPerMember = activity === 'dog-walk' ? 2 : 1;
    const freeSlots = MAX_ENTITIES - countRenderedSlots();
    const size = Math.min(desiredSize, Math.floor(freeSlots / costPerMember));
    if (size < 1) return false;

    const dirSign =
      lane.dir === 'forward'
        ? 1
        : lane.dir === 'backward'
        ? -1
        : gIndex % 2 === 0
        ? 1
        : -1;

    const speedMult =
      activity === 'jog'
        ? 1.55
        : isCalm
        ? 0.36
        : 1.08 + rng() * 0.16;
    const groupSpeed = clamp(lane.speed * speedMult, 20, 145);

    let startDist = dirSign > 0 ? 12 : lane.totalLen - 12;
    if (initialProgressRatio !== null) {
      startDist = clamp(initialProgressRatio * lane.totalLen, 16, lane.totalLen - 16);
    }

    // UK Keep-Left separated lateral tracks on bidirectional lanes:
    // walking normal (-dirY, dirX) equals dirSign * (-pt.ty, pt.tx) = dirSign * laneNormal
    const laneOffset =
      lane.dir === 'both'
        ? dirSign * clamp((lane.width || 60) * 0.34, 18, 44)
        : 0;

    const groupId = nextGroupId++;
    const members = [];

    for (let m = 0; m < size; m++) {
      const alongOffset = -dirSign * m * 38;
      const spreadOffset = (m % 2 === 0 ? -1 : 1) * Math.floor((m + 1) / 2) * 18;
      const sampleDist = clamp(startDist + alongOffset, 4, lane.totalLen - 4);
      const pt = samplePolyline(lane, sampleDist);
      const nx = -pt.ty;
      const ny = pt.tx;

      // Try staged keep-left lateral offsets so opposing lanes stay separated whenever floor allows
      const offsetCandidates = [
        laneOffset + spreadOffset,
        laneOffset * 0.85,
        laneOffset * 0.55,
        0,
      ];
      const activeScale = lane.scale || walkmap.scale;
      let chosenProj = null;
      let usedLatOffset = 0;
      let chosenH = 120;

      for (const off of offsetCandidates) {
        const candX = pt.x + nx * off;
        const candY = pt.y + ny * off;
        const proj = projectToValidFloor(candX, candY, walkmap, 4);
        if (!proj.valid) continue;
        const hTmp = interpolateHeight(activeScale, proj.y);
        if (isSpawnClear(proj.x, proj.y, hTmp, groupId)) {
          chosenProj = proj;
          usedLatOffset = off;
          chosenH = hTmp;
          break;
        }
      }

      if (!chosenProj) {
        continue;
      }

      const proj = chosenProj;
      const h = chosenH;
      const memberSpeed = groupSpeed * (0.985 + (m % 3) * 0.015);
      const entId = nextEntityId++;
      const dirX = pt.tx * dirSign;
      const dirY = pt.ty * dirSign;
      const initVx = dirX * memberSpeed;
      const initVy = dirY * memberSpeed;

      const persona = charDeck.next();
      const appOpts = getAppearanceOptions(sceneId, activity, false);

      let initialFacing = computeFacing(initVx, initVy, null);
      if (lane.facing) initialFacing = lane.facing;
      if (lane.stairSlope && lane.stairDir === 'up') initialFacing = 'front';
      if (lane.stairSlope && lane.stairDir === 'down') initialFacing = 'back';

      const ent = {
        id: entId,
        kind: 'walker',
        laneId: lane.id,
        laneScale: lane.scale || null,
        forceFacing: lane.facing || null,
        stairSlope: Boolean(lane.stairSlope),
        stairDir: lane.stairDir || null,
        groupId,
        onFloor: true,
        onFurniture: false,
        x: proj.x,
        y: proj.y,
        vx: initVx,
        vy: initVy,
        speed: memberSpeed,
        maxStepSpeed: memberSpeed,
        speedScale: 1.0,
        height: h,
        bodyWidth: bodyWidthForHeight(h),
        facing: initialFacing,
        facingLockUntil: 0,
        tangentX: dirX,
        tangentY: dirY,
        pose: 'walk',
        activity,
        walkPhase: rng() * Math.PI * 2,
        walkStride: 1,
        idlePhase: rng() * Math.PI * 2,
        isCalm: Boolean(isCalm),
        opacity: initialProgressRatio !== null ? 1 : 0.14,
        signState: null,
        alongOffset,
        latOffset: usedLatOffset,
        baseLatOffset: usedLatOffset,
        avoidLat: 0,
        laneDist: sampleDist,
        stuckFrames: 0,
        appearance: buildAppearance(
          hashString(`${sceneId}:w:${entId}`),
          { ...appOpts, persona, allowFrontSheet: true }
        ),
      };
      entities.push(ent);
      members.push(ent);
    }

    if (members.length === 0) return false;

    groups.push({
      id: groupId,
      lane,
      dirSign,
      speed: groupSpeed,
      dist: startDist,
      members,
    });
    return true;
  }

  // Rush-hour stations target higher group count (up to 14 total commuters) in Standard/Busy
  const densityTable = walkmap.density || { quiet: 1, normal: 2, busy: 3 };
  const rawTargetGroups =
    densityLevel === 'quiet'
      ? densityTable.quiet ?? 1
      : densityLevel === 'busy'
      ? densityTable.busy ?? 3
      : densityTable.normal ?? 2;

  const maxGroupCap = isRushStation || isAquaticsCrowd ? 10 : 6;
  const targetGroups = hasLanes
    ? Math.max(1, Math.min(maxGroupCap, Math.round(rawTargetGroups * clamp(densityFactor, 0.35, 1.3))))
    : 0;

  // Populate initial groups evenly across all lanes and depths
  for (let i = 0; i < targetGroups; i++) {
    const lane = preparedLanes[i % preparedLanes.length];
    const ratio = 0.08 + ((i * 0.23) % 0.82);
    spawnGroup(lane, ratio);
  }

  // On rush-hour station & aquatics matchday scenes (normal/busy, non-calm), top up to 11-14 commuters/fans across depth
  if ((isRushStation || isAquaticsCrowd) && hasLanes && !isCalm && densityLevel !== 'quiet') {
    const rushMin = isAquaticsCrowd
      ? densityLevel === 'busy'
        ? 14
        : 12
      : densityLevel === 'busy'
      ? 13
      : 11;
    let attempts = 0;
    while (countRenderedSlots() < rushMin && attempts < 16) {
      const lane = preparedLanes[attempts % preparedLanes.length];
      const ratio = 0.12 + ((attempts * 0.37) % 0.78);
      spawnGroup(lane, ratio);
      attempts++;
    }
  }

  function hasNonGroupCollision(x, y, bw, selfId, groupId) {
    for (const other of entities) {
      if (other.id === selfId || !other.onFloor || other.groupId === groupId) continue;
      const minReq = SEPARATION_RATIO * Math.max(bw, other.bodyWidth);
      if (Math.hypot(x - other.x, y - other.y) < minReq) {
        return true;
      }
    }
    return false;
  }

  function step(dtRaw) {
    const dt = clamp(dtRaw || 0.016, 0.001, 0.05);
    simTime += dt;

    const stopGoState = stopGoController ? stopGoController.getState(simTime) : null;

    for (const e of entities) {
      if (e.kind !== 'anchor') continue;
      if (!isCalm) {
        e.idlePhase += dt * 1.8;
      }
      if (stopGoState && e.activity === 'steward-stop-go') {
        e.signState = stopGoState.sign;
      }
    }

    const finishedGroupIds = new Set();

    for (const grp of groups) {
      let groupYielding = false;
      if (stopGoState) {
        for (const m of grp.members) {
          if (shouldYieldAtStopLine(m, stopGoState, halfBodyWidth(m.height))) {
            groupYielding = true;
            break;
          }
        }
      }

      if (
        (grp.dirSign > 0 && grp.dist >= grp.lane.totalLen - 6) ||
        (grp.dirSign < 0 && grp.dist <= 6)
      ) {
        finishedGroupIds.add(grp.id);
        continue;
      }

      let grpMovedAlongSum = 0;
      let grpMovedAlongMin = Infinity;
      let grpMemberCount = 0;

      for (const m of grp.members) {
        if (!isCalm) {
          m.idlePhase += dt * 2.0;
        }

        // Advance trial distance slightly ahead of group dist so smooth steering keeps momentum
        const currentTargetDist = clamp(grp.dist + m.alongOffset, 4, grp.lane.totalLen - 4);
        const curPt = samplePolyline(grp.lane, currentTargetDist);
        const curDirX = curPt.tx * grp.dirSign;
        const curDirY = curPt.ty * grp.dirSign;
        const curNx = -curPt.ty;
        const curNy = curPt.tx;

        // 1.2s predictive lookahead against non-group walkers and floor anchors (UK keep-left bias)
        let desiredSpeedScale = 1.0;

        if (!groupYielding) {
          const lookDist = clamp(m.speed * 1.2, 32, 136);
          let avoidDemand = 0;

          for (const other of entities) {
            if (other.id === m.id || !other.onFloor || other.groupId === m.groupId) continue;
            const rx = other.x - m.x;
            const ry = other.y - m.y;
            const fwd = rx * curDirX + ry * curDirY;
            if (fwd < -8 || fwd > lookDist) continue;

            // Lateral offset of obstacle relative to lane centerline at curPt
            const obsLaneLat = (other.x - curPt.x) * curNx + (other.y - curPt.y) * curNy;
            const desiredTotalLat = m.baseLatOffset + m.avoidLat;
            const sepAtGoal = Math.abs(obsLaneLat - desiredTotalLat);
            const safeClear = SEPARATION_RATIO * Math.max(m.bodyWidth, other.bodyWidth) + 20;

            const otherFwdVel = (other.vx || 0) * curDirX + (other.vy || 0) * curDirY;
            const closingOrSlow = otherFwdVel < m.speed * 0.72 || fwd < safeClear * 1.4;

            if (closingOrSlow && sepAtGoal < safeClear) {
              const urgency = clamp(1 - Math.max(0, fwd) / lookDist, 0.14, 1.0);
              // Keep committed passing side once established; otherwise UK keep-left or clear side
              let passSign;
              if (Math.abs(m.avoidLat) > 10) {
                passSign = m.avoidLat >= 0 ? 1 : -1;
              } else {
                const delta = desiredTotalLat - obsLaneLat;
                passSign = Math.abs(delta) > 5 ? (delta > 0 ? 1 : -1) : grp.dirSign;
              }
              const probeX = other.x + curNx * passSign * (safeClear + 6);
              const probeY = other.y + curNy * passSign * (safeClear + 6);
              if (!isFloorPositionValid(probeX, probeY, walkmap, 1.4)) {
                const altX = other.x - curNx * passSign * (safeClear + 6);
                const altY = other.y - curNy * passSign * (safeClear + 6);
                if (isFloorPositionValid(altX, altY, walkmap, 1.4)) {
                  passSign = -passSign;
                }
              }
              const targetLaneLat = obsLaneLat + passSign * safeClear;
              const deltaAvoid = targetLaneLat - m.baseLatOffset;
              avoidDemand += deltaAvoid * urgency;

              if (fwd < safeClear * 0.95) {
                desiredSpeedScale = Math.min(desiredSpeedScale, 0.45);
              } else if (fwd < safeClear * 1.8) {
                desiredSpeedScale = Math.min(desiredSpeedScale, 0.72);
              }
            }
          }

          let candAvoid = clamp(avoidDemand, -58, 58);
          const testGoalX = curPt.x + curNx * (m.baseLatOffset + candAvoid);
          const testGoalY = curPt.y + curNy * (m.baseLatOffset + candAvoid);
          if (!isFloorPositionValid(testGoalX, testGoalY, walkmap, 1.5)) {
            candAvoid *= 0.45;
          }

          const easeRate = Math.abs(candAvoid) > Math.abs(m.avoidLat) ? dt * 4.8 : dt * 2.2;
          m.avoidLat += (candAvoid - m.avoidLat) * clamp(easeRate, 0.04, 0.26);
          m.speedScale += (desiredSpeedScale - m.speedScale) * clamp(dt * 4.8, 0.05, 0.28);
        }

        const effSpeed = m.speed * clamp(m.speedScale, 0.35, 1.0);
        const lookStepDist = groupYielding ? 0 : grp.dirSign * Math.max(effSpeed * dt, 18 * Math.min(1, Math.abs(m.avoidLat) / 24));
        const goalDist = clamp(grp.dist + lookStepDist + m.alongOffset, 4, grp.lane.totalLen - 4);
        const pt = samplePolyline(grp.lane, goalDist);
        const nx = -pt.ty;
        const ny = pt.tx;

        const desiredLat = clamp(m.baseLatOffset + m.avoidLat, -68, 68);
        m.latOffset = desiredLat;
        const desiredX = pt.x + nx * desiredLat;
        const desiredY = pt.y + ny * desiredLat;

        let dx = desiredX - m.x;
        let dy = desiredY - m.y;
        const distToGoal = Math.hypot(dx, dy);
        const maxStep = Math.min(effSpeed * dt * 1.32, m.maxStepSpeed * dt * 1.42);

        if (groupYielding || distToGoal < 0.12) {
          dx = 0;
          dy = 0;
        } else if (distToGoal > maxStep) {
          const s = maxStep / distToGoal;
          dx *= s;
          dy *= s;
        }

        const stepLen = Math.hypot(dx, dy);
        const ux = stepLen > 1e-4 ? dx / stepLen : curDirX;
        const uy = stepLen > 1e-4 ? dy / stepLen : curDirY;
        const sideSign = m.avoidLat >= 0 ? 1 : -1;

        // Progressive small-angle steering candidates avoid sudden 50/90-deg crab snaps
        const candidates =
          stepLen < 1e-4
            ? [[m.x, m.y]]
            : [];

        if (stepLen >= 1e-4) {
          const anglesDeg = [0, 15, -15, 30, -30, 48, -48, 68, -68];
          for (const deg of anglesDeg) {
            const rad = ((deg * sideSign) * Math.PI) / 180;
            const c = Math.cos(rad);
            const s = Math.sin(rad);
            const rx = ux * c - uy * s;
            const ry = ux * s + uy * c;
            candidates.push([m.x + rx * stepLen, m.y + ry * stepLen]);
          }
          // Gentle partial-stride tangent glide if meeting circular obstacle arc
          for (const deg of [82 * sideSign, -82 * sideSign, 28 * sideSign, -28 * sideSign, 0]) {
            const rad = (deg * Math.PI) / 180;
            const c = Math.cos(rad);
            const s = Math.sin(rad);
            const rx = ux * c - uy * s;
            const ry = ux * s + uy * c;
            candidates.push([m.x + rx * stepLen * 0.6, m.y + ry * stepLen * 0.6]);
          }
          candidates.push([m.x, m.y]);
        }

        let acceptedX = m.x;
        let acceptedY = m.y;
        const activeScale = m.laneScale || walkmap.scale;

        for (const [cx, cy] of candidates) {
          const proj = projectToValidFloor(cx, cy, walkmap, 3.0);
          if (!proj.valid) continue;
          const stepDist = Math.hypot(proj.x - m.x, proj.y - m.y);
          if (stepDist > m.maxStepSpeed * dt * 1.48) continue;
          const candH = interpolateHeight(activeScale, proj.y);
          const candBw = bodyWidthForHeight(candH);
          if (hasNonGroupCollision(proj.x, proj.y, candBw, m.id, m.groupId)) continue;
          acceptedX = proj.x;
          acceptedY = proj.y;
          break;
        }

        const movedX = acceptedX - m.x;
        const movedY = acceptedY - m.y;
        const moved = Math.hypot(movedX, movedY);
        const movedAlong = (movedX * curPt.tx + movedY * curPt.ty) * grp.dirSign;
        m.laneDist = clamp((m.laneDist ?? goalDist) + grp.dirSign * Math.max(0, movedAlong), 0, grp.lane.totalLen);

        grpMovedAlongSum += Math.max(0, movedAlong);
        if (movedAlong < grpMovedAlongMin) grpMovedAlongMin = movedAlong;
        grpMemberCount++;

        if (!groupYielding && moved < 0.08) {
          m.stuckFrames++;
          m.speedScale = Math.max(0.35, m.speedScale * 0.88);
          if (m.stuckFrames >= 5) {
            const flipPass = m.avoidLat >= 0 ? -1 : 1;
            m.avoidLat = clamp(m.avoidLat + flipPass * 18, -44, 44);
            m.stuckFrames = 0;
          }
        } else {
          m.stuckFrames = 0;
        }

        const instVx = moved > 0.01 ? movedX / dt : curDirX * effSpeed * 0.35;
        const instVy = moved > 0.01 ? movedY / dt : curDirY * effSpeed * 0.35;
        const velBlend = clamp(dt * 6.0, 0.08, 0.35);
        m.vx = m.vx + (instVx - m.vx) * velBlend;
        m.vy = m.vy + (instVy - m.vy) * velBlend;

        const tangBlend = clamp(dt * 4.5, 0.05, 0.25);
        m.tangentX = m.tangentX + (pt.tx * grp.dirSign - m.tangentX) * tangBlend;
        m.tangentY = m.tangentY + (pt.ty * grp.dirSign - m.tangentY) * tangBlend;

        m.x = acceptedX;
        m.y = acceptedY;
        m.height = interpolateHeight(activeScale, m.y);
        m.bodyWidth = bodyWidthForHeight(m.height);

        const stepDivisor = m.stairSlope ? Math.max(14, m.height * 0.28) : Math.max(16, m.height * 0.34);
        if (moved > 0.035) {
          m.walkPhase += (moved / stepDivisor) * Math.PI;
          const targetStride = clamp(moved / Math.max(0.2, m.speed * dt), 0.25, 1.0);
          m.walkStride += (targetStride - m.walkStride) * clamp(dt * 9, 0.15, 0.65);
        } else {
          m.walkStride = Math.max(0, m.walkStride - dt * 5.5);
        }

        // Facing computed from 75% smoothed lane tangent + 25% smoothed velocity with >=0.85s hold cooldown
        if (m.stairSlope && m.stairDir === 'up') {
          m.facing = 'front';
        } else if (m.stairSlope && m.stairDir === 'down') {
          m.facing = 'back';
        } else if (m.forceFacing) {
          m.facing = m.forceFacing;
        } else {
          const vLen = Math.hypot(m.vx, m.vy);
          const nvx = vLen > 1 ? m.vx / vLen : m.tangentX;
          const nvy = vLen > 1 ? m.vy / vLen : m.tangentY;
          const faceX = m.tangentX * 0.75 + nvx * 0.25;
          const faceY = m.tangentY * 0.75 + nvy * 0.25;
          const candFacing = computeFacing(faceX, faceY, m.facing);
          if (candFacing !== m.facing && simTime >= (m.facingLockUntil || 0)) {
            m.facing = candFacing;
            m.facingLockUntil = simTime + 0.85;
          }
        }

        const edgeDist = Math.min(goalDist, grp.lane.totalLen - goalDist);
        const edgeFade = clamp(edgeDist / 48, 0.15, 1);
        m.opacity = Math.min(edgeFade, m.opacity + dt * 1.6);
      }

      // Group-tethered progress: never sprint ahead of yielding/bottlenecked members
      if (!groupYielding && grpMemberCount > 0) {
        const avgAdvance = grpMovedAlongSum / grpMemberCount;
        const tetheredAdvance =
          grpMovedAlongMin <= 0.05
            ? avgAdvance * 0.45
            : grpMovedAlongMin * 0.65 + avgAdvance * 0.35;
        const maxGroupStep = grp.speed * dt;
        const stepAdvance = clamp(
          Math.max(tetheredAdvance, maxGroupStep * 0.25),
          0,
          maxGroupStep * 1.05
        );
        grp.dist = clamp(grp.dist + grp.dirSign * stepAdvance, 0, grp.lane.totalLen);
      }
    }

    if (finishedGroupIds.size > 0) {
      for (let i = entities.length - 1; i >= 0; i--) {
        if (finishedGroupIds.has(entities[i].groupId)) {
          entities.splice(i, 1);
        }
      }
      for (let i = groups.length - 1; i >= 0; i--) {
        if (finishedGroupIds.has(groups[i].id)) {
          groups.splice(i, 1);
        }
      }
    }

    const rushFloor =
      (isRushStation || isAquaticsCrowd) && !isCalm && densityLevel !== 'quiet'
        ? isAquaticsCrowd
          ? densityLevel === 'busy'
            ? 14
            : 12
          : densityLevel === 'busy'
          ? 13
          : 11
        : 0;
    if (hasLanes && (groups.length < targetGroups || countRenderedSlots() < rushFloor)) {
      const laneIdx = Math.floor(rng() * preparedLanes.length);
      spawnGroup(preparedLanes[laneIdx], null);
    }

    return entities;
  }

  return {
    sceneId,
    densityLevel,
    isCalm,
    enabled: true,
    walkmap,
    get simTime() {
      return simTime;
    },
    entities,
    groups,
    step,
    getEntities: () => entities,
    getStopGoState: () => (stopGoController ? stopGoController.getState(simTime) : null),
  };
}
