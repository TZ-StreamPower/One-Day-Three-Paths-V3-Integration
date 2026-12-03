/**
 * Walkmap geometry, perspective scaling, and floor-constraint solver (WP5).
 * Pure math module (no DOM dependencies) shared by sim.js and qa-entities.mjs.
 * All coordinates operate in the 1024x1536 portrait art plane.
 */

export const PLANE_W = 1024;
export const PLANE_H = 1536;
export const BODY_WIDTH_RATIO = 0.24; // Matches WP4 walk-overlay.js human gauge

export function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function interpolateHeight(scale, y) {
  if (!scale) return 180;
  const yFar = Number.isFinite(scale.yFar) ? scale.yFar : 700;
  const yNear = Number.isFinite(scale.yNear) ? scale.yNear : 1460;
  const hFar = Number.isFinite(scale.hFar) ? scale.hFar : 90;
  const hNear = Number.isFinite(scale.hNear) ? scale.hNear : 460;
  const span = Math.max(1, yNear - yFar);
  const t = clamp((y - yFar) / span, 0, 1.2);
  return Math.max(28, hFar + t * (hNear - hFar));
}

export function bodyWidthForHeight(h) {
  return Math.max(12, h * BODY_WIDTH_RATIO);
}

export function halfBodyWidth(h) {
  return bodyWidthForHeight(h) * 0.5;
}

export function pointInPolygon(x, y, poly) {
  if (!Array.isArray(poly) || poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const denom = yj - yi;
    const intersect =
      (yi > y) !== (yj > y) &&
      x < ((xj - xi) * (y - yi)) / (Math.abs(denom) < 1e-9 ? 1e-9 : denom) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointInWalkable(x, y, walkmap) {
  const polys = walkmap?.walkable;
  if (!Array.isArray(polys) || polys.length === 0) return false;
  for (let i = 0; i < polys.length; i++) {
    if (pointInPolygon(x, y, polys[i])) return true;
  }
  return false;
}

export function isPointInBlocked(x, y, walkmap) {
  const blocked = walkmap?.blocked;
  if (!Array.isArray(blocked) || blocked.length === 0) return false;
  for (let i = 0; i < blocked.length; i++) {
    const poly = blocked[i]?.poly;
    if (poly && pointInPolygon(x, y, poly)) return true;
  }
  return false;
}

export function distPointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) {
    const dist = Math.hypot(px - ax, py - ay);
    return { dist, cx: ax, cy: ay, t: 0 };
  }
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  const dist = Math.hypot(px - cx, py - cy);
  return { dist, cx, cy, t };
}

export function closestPointOnPolygonEdge(px, py, poly) {
  let best = { dist: Infinity, cx: px, cy: py, ax: px, ay: py, bx: px, by: py };
  if (!Array.isArray(poly) || poly.length < 2) return best;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0];
    const ay = poly[j][1];
    const bx = poly[i][0];
    const by = poly[i][1];
    const res = distPointToSegment(px, py, ax, ay, bx, by);
    if (res.dist < best.dist) {
      best = { dist: res.dist, cx: res.cx, cy: res.cy, ax, ay, bx, by };
    }
  }
  return best;
}

export function minBarrierDistance(x, y, walkmap) {
  const barriers = walkmap?.barriers;
  let best = { dist: Infinity, cx: x, cy: y, nx: 0, ny: 1, barrierId: null };
  if (!Array.isArray(barriers) || barriers.length === 0) return best;

  for (let b = 0; b < barriers.length; b++) {
    const bar = barriers[b];
    const line = bar?.line;
    if (!Array.isArray(line) || line.length < 2) continue;
    for (let i = 1; i < line.length; i++) {
      const res = distPointToSegment(x, y, line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]);
      if (res.dist < best.dist) {
        let nx = x - res.cx;
        let ny = y - res.cy;
        const len = Math.hypot(nx, ny);
        if (len > 1e-6) {
          nx /= len;
          ny /= len;
        } else {
          // Perpendicular fallback to segment
          const sx = line[i][0] - line[i - 1][0];
          const sy = line[i][1] - line[i - 1][1];
          const slen = Math.hypot(sx, sy) || 1;
          nx = -sy / slen;
          ny = sx / slen;
        }
        best = { dist: res.dist, cx: res.cx, cy: res.cy, nx, ny, barrierId: bar.id || null };
      }
    }
  }
  return best;
}

export function isFloorPositionValid(x, y, walkmap, barrierScale = 1.0) {
  if (!walkmap) return false;
  if (!isPointInWalkable(x, y, walkmap)) return false;
  if (isPointInBlocked(x, y, walkmap)) return false;
  const h = interpolateHeight(walkmap.scale, y);
  const req = halfBodyWidth(h) * barrierScale;
  const bar = minBarrierDistance(x, y, walkmap);
  return bar.dist >= req - 1e-4;
}

/**
 * Push an edge-snapped point slightly inward into a polygon or outward from a blocked polygon.
 */
function nudgeAcrossEdge(cx, cy, ax, ay, bx, by, step, wantInsidePoly) {
  const sx = bx - ax;
  const sy = by - ay;
  const len = Math.hypot(sx, sy) || 1;
  const n1x = -sy / len;
  const n1y = sx / len;
  const p1x = cx + n1x * step;
  const p1y = cy + n1y * step;
  const p2x = cx - n1x * step;
  const p2y = cy - n1y * step;
  const in1 = pointInPolygon(p1x, p1y, wantInsidePoly);
  const in2 = pointInPolygon(p2x, p2y, wantInsidePoly);
  return { p1x, p1y, p2x, p2y, in1, in2 };
}

/**
 * Project candidate floor coordinate (x, y) into the valid floor region:
 * inside walkable, outside blocked, and >= halfBodyWidth + extraPad from all barriers.
 */
export function projectToValidFloor(x, y, walkmap, extraPad = 2.5) {
  if (!walkmap) return { x, y, valid: false };
  let px = clamp(x, 2, PLANE_W - 2);
  let py = clamp(y, 2, PLANE_H - 2);

  for (let iter = 0; iter < 8; iter++) {
    let changed = false;

    // 1. Keep inside walkable
    if (!isPointInWalkable(px, py, walkmap)) {
      let bestEdge = null;
      let bestPoly = null;
      for (const poly of walkmap.walkable || []) {
        const edge = closestPointOnPolygonEdge(px, py, poly);
        if (!bestEdge || edge.dist < bestEdge.dist) {
          bestEdge = edge;
          bestPoly = poly;
        }
      }
      if (bestEdge && bestPoly) {
        const res = nudgeAcrossEdge(
          bestEdge.cx,
          bestEdge.cy,
          bestEdge.ax,
          bestEdge.ay,
          bestEdge.bx,
          bestEdge.by,
          Math.max(3, extraPad + 1),
          bestPoly
        );
        if (res.in1) {
          px = res.p1x;
          py = res.p1y;
        } else if (res.in2) {
          px = res.p2x;
          py = res.p2y;
        } else {
          px = bestEdge.cx;
          py = bestEdge.cy;
        }
        changed = true;
      }
    }

    // 2. Keep outside blocked
    for (const b of walkmap.blocked || []) {
      if (b?.poly && pointInPolygon(px, py, b.poly)) {
        const edge = closestPointOnPolygonEdge(px, py, b.poly);
        const res = nudgeAcrossEdge(
          edge.cx,
          edge.cy,
          edge.ax,
          edge.ay,
          edge.bx,
          edge.by,
          Math.max(3, extraPad + 1),
          b.poly
        );
        if (!res.in1) {
          px = res.p1x;
          py = res.p1y;
        } else if (!res.in2) {
          px = res.p2x;
          py = res.p2y;
        } else {
          px = edge.cx;
          py = edge.cy;
        }
        changed = true;
      }
    }

    // 3. Keep >= halfBodyWidth + extraPad away from barriers
    const h = interpolateHeight(walkmap.scale, py);
    const req = halfBodyWidth(h) + extraPad;
    const bar = minBarrierDistance(px, py, walkmap);
    if (bar.dist < req) {
      const push = req - bar.dist + 1.0;
      let nx = bar.nx;
      let ny = bar.ny;
      // Pick side that remains inside walkable if possible
      const ax = px + nx * push;
      const ay = py + ny * push;
      const bx = px - nx * push;
      const by = py - ny * push;
      if (isPointInWalkable(ax, ay, walkmap) && !isPointInBlocked(ax, ay, walkmap)) {
        px = ax;
        py = ay;
      } else if (isPointInWalkable(bx, by, walkmap) && !isPointInBlocked(bx, by, walkmap)) {
        px = bx;
        py = by;
      } else {
        px = ax;
        py = ay;
      }
      changed = true;
    }

    px = clamp(px, 2, PLANE_W - 2);
    py = clamp(py, 2, PLANE_H - 2);
    if (!changed && isFloorPositionValid(px, py, walkmap, 1.0)) {
      return { x: px, y: py, valid: true };
    }
  }

  return {
    x: px,
    y: py,
    valid: isFloorPositionValid(px, py, walkmap, 1.0),
  };
}

/**
 * Prepare a walkmap lane into a resampled, floor-validated polyline with arc lengths.
 * Endpoints outside the 1024x1536 plane or outside walkable are trimmed cleanly
 * so entities spawn/despawn right inside valid floor boundaries and fade softly.
 */
export function prepareLanePolyline(lane, walkmap, stepPx = 14) {
  if (!lane || !Array.isArray(lane.points) || lane.points.length < 2) return null;

  // Densify raw polyline
  const dense = [];
  for (let i = 1; i < lane.points.length; i++) {
    const [ax, ay] = lane.points[i - 1];
    const [bx, by] = lane.points[i];
    const segLen = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(segLen / stepPx));
    const startK = i === 1 ? 0 : 1;
    for (let k = startK; k <= steps; k++) {
      const t = k / steps;
      dense.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }

  // Project onto valid floor & keep longest contiguous valid run
  let bestRun = [];
  let currentRun = [];

  for (const [rx, ry] of dense) {
    if (rx < 2 || rx > PLANE_W - 2 || ry < 2 || ry > PLANE_H - 2) {
      if (currentRun.length > bestRun.length) bestRun = currentRun;
      currentRun = [];
      continue;
    }
    const proj = projectToValidFloor(rx, ry, walkmap, 4.5);
    const shift = Math.hypot(proj.x - rx, proj.y - ry);
    if (proj.valid && shift < 68) {
      // Smoothly avoid sudden jumps between consecutive points
      if (currentRun.length > 0) {
        const prev = currentRun[currentRun.length - 1];
        const jump = Math.hypot(proj.x - prev[0], proj.y - prev[1]);
        if (jump > stepPx * 3.5) {
          if (currentRun.length > bestRun.length) bestRun = currentRun;
          currentRun = [[proj.x, proj.y]];
          continue;
        }
      }
      currentRun.push([proj.x, proj.y]);
    } else {
      if (currentRun.length > bestRun.length) bestRun = currentRun;
      currentRun = [];
    }
  }
  if (currentRun.length > bestRun.length) bestRun = currentRun;

  if (bestRun.length < 2) return null;

  // Gentle 1-pass Chaikin-like midpoint smoothing for barrier-nudged corners, keeping validity
  const smoothed = [bestRun[0]];
  for (let i = 1; i < bestRun.length - 1; i++) {
    const mx = bestRun[i - 1][0] * 0.25 + bestRun[i][0] * 0.5 + bestRun[i + 1][0] * 0.25;
    const my = bestRun[i - 1][1] * 0.25 + bestRun[i][1] * 0.5 + bestRun[i + 1][1] * 0.25;
    if (isFloorPositionValid(mx, my, walkmap, 1.03)) {
      smoothed.push([mx, my]);
    } else {
      smoothed.push(bestRun[i]);
    }
  }
  smoothed.push(bestRun[bestRun.length - 1]);

  const cumLen = [0];
  let totalLen = 0;
  for (let i = 1; i < smoothed.length; i++) {
    totalLen += Math.hypot(smoothed[i][0] - smoothed[i - 1][0], smoothed[i][1] - smoothed[i - 1][1]);
    cumLen.push(totalLen);
  }
  if (totalLen < 24) return null;

  return {
    id: lane.id || 'lane',
    dir: lane.dir || 'both',
    speed: Number(lane.speed) || 64,
    width: Number(lane.width) || 60,
    activity: lane.activity || null,
    stairSlope: Boolean(lane.stairSlope),
    stairDir: lane.stairDir || null,
    facing: lane.facing || null,
    scale: lane.scale || null,
    points: smoothed,
    cumLen,
    totalLen,
  };
}

export function samplePolyline(preparedLane, dist) {
  const pts = preparedLane.points;
  const cum = preparedLane.cumLen;
  const total = preparedLane.totalLen;
  const d = clamp(dist, 0, total);

  let lo = 0;
  let hi = cum.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }

  const segLen = Math.max(1e-6, cum[hi] - cum[lo]);
  const t = clamp((d - cum[lo]) / segLen, 0, 1);
  const ax = pts[lo][0];
  const ay = pts[lo][1];
  const bx = pts[hi][0];
  const by = pts[hi][1];

  const tx = (bx - ax) / segLen;
  const ty = (by - ay) / segLen;

  return {
    x: ax + (bx - ax) * t,
    y: ay + (by - ay) * t,
    tx,
    ty,
  };
}

export function computeFacing(vx, vy, currentFacing = null) {
  const mag = Math.hypot(vx, vy);
  if (mag < 1e-4) return currentFacing || 'front';

  const nx = vx / mag;
  const ny = vy / mag;
  const anx = Math.abs(nx);
  const any = Math.abs(ny);

  // Wide angular + directional hysteresis prevents left<->right or front<->side flutter
  if (currentFacing === 'left') {
    if (nx <= 0.28 && anx >= any * 0.52) return 'left';
    if (nx > 0.34 && anx >= any * 0.68) return 'right';
    return ny < 0 ? 'back' : 'front';
  }
  if (currentFacing === 'right') {
    if (nx >= -0.28 && anx >= any * 0.52) return 'right';
    if (nx < -0.34 && anx >= any * 0.68) return 'left';
    return ny < 0 ? 'back' : 'front';
  }
  if (currentFacing === 'front') {
    if (ny >= -0.28 && any >= anx * 0.52) return 'front';
    if (ny < -0.34 && any >= anx * 0.68) return 'back';
    return nx >= 0 ? 'right' : 'left';
  }
  if (currentFacing === 'back') {
    if (ny <= 0.28 && any >= anx * 0.52) return 'back';
    if (ny > 0.34 && any >= anx * 0.68) return 'front';
    return nx >= 0 ? 'right' : 'left';
  }

  // Initial direction without hysteresis
  if (anx >= any * 0.72) return nx >= 0 ? 'right' : 'left';
  return ny < 0 ? 'back' : 'front';
}

function orient2d(ax, ay, bx, by, cx, cy) {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function onSegmentBox(ax, ay, bx, by, px, py) {
  return (
    px >= Math.min(ax, bx) - 1e-6 &&
    px <= Math.max(ax, bx) + 1e-6 &&
    py >= Math.min(ay, by) - 1e-6 &&
    py <= Math.max(ay, by) + 1e-6
  );
}

export function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const o1 = orient2d(ax, ay, bx, by, cx, cy);
  const o2 = orient2d(ax, ay, bx, by, dx, dy);
  const o3 = orient2d(cx, cy, dx, dy, ax, ay);
  const o4 = orient2d(cx, cy, dx, dy, bx, by);

  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) {
    return true;
  }
  if (Math.abs(o1) < 1e-6 && onSegmentBox(ax, ay, bx, by, cx, cy)) return true;
  if (Math.abs(o2) < 1e-6 && onSegmentBox(ax, ay, bx, by, dx, dy)) return true;
  if (Math.abs(o3) < 1e-6 && onSegmentBox(cx, cy, dx, dy, ax, ay)) return true;
  if (Math.abs(o4) < 1e-6 && onSegmentBox(cx, cy, dx, dy, bx, by)) return true;
  return false;
}
