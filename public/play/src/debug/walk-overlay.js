/**
 * Walkmap Visual Debug Overlay (WP4: src/debug/walk-overlay.js).
 * Activated when URL contains ?debug=walk (loaded dynamically by engine.js).
 * Renders a 1024x1536 SVG inside #layer-walk-debug aligned 1:1 with #layer-bg:
 *  - Translucent green walkable polygons
 *  - Translucent red blocked polygons (with obstacle IDs)
 *  - Orange dashed barrier polylines
 *  - Blue directional lane paths with arrowheads & corridor ribbons
 *  - Purple anchor dots (with facing ticks, labels & onFurniture distinction)
 *  - Yellow dashed horizonY line, perspective human-height scale ruler, and stopLineX
 */

import { on as defaultOn } from '../core/bus.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const PLANE_W = 1024;
const PLANE_H = 1536;

let indexPromise = null;
const walkmapCache = new Map();
let containerEl = null;
let svgEl = null;
let unsubs = [];
let currentSceneId = null;

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = text;
  return node;
}

function pointsAttr(pts) {
  return pts.map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).join(' ');
}

function polygonCentroid(pts) {
  if (!pts.length) return [0, 0];
  let sx = 0;
  let sy = 0;
  for (const [x, y] of pts) {
    sx += x;
    sy += y;
  }
  return [sx / pts.length, sy / pts.length];
}

function interpolateHeight(scale, y) {
  if (!scale) return 180;
  const span = Math.max(1, scale.yNear - scale.yFar);
  const t = Math.max(0, Math.min(1.2, (y - scale.yFar) / span));
  return scale.hFar + t * (scale.hNear - scale.hFar);
}

export async function getIndex() {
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

  const idx = await getIndex();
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

function ensureSvg() {
  containerEl = document.getElementById('layer-walk-debug');
  if (!containerEl) return null;

  containerEl.style.pointerEvents = 'none';
  if (!svgEl || !containerEl.contains(svgEl)) {
    containerEl.innerHTML = '';
    svgEl = el('svg', {
      viewBox: `0 0 ${PLANE_W} ${PLANE_H}`,
      width: PLANE_W,
      height: PLANE_H,
      class: 'walk-debug-svg',
      'aria-hidden': 'true',
      style: 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;overflow:visible;',
    });
    containerEl.appendChild(svgEl);
  }
  return svgEl;
}

export function clear() {
  currentSceneId = null;
  if (svgEl) svgEl.innerHTML = '';
}

function addDefs(svg) {
  const defs = el('defs');

  const mkArrow = (id, refX, orient) => {
    const m = el('marker', {
      id,
      viewBox: '0 0 12 12',
      refX,
      refY: 6,
      markerWidth: 8,
      markerHeight: 8,
      orient,
    });
    m.appendChild(el('path', { d: 'M1,1 L11,6 L1,11 Z', fill: '#1D8FE1' }));
    return m;
  };

  defs.appendChild(mkArrow('walk-arrow-end', 9, 'auto'));
  defs.appendChild(mkArrow('walk-arrow-start', 3, 'auto-start-reverse'));
  svg.appendChild(defs);
}

function drawLabel(parent, x, y, text, bg = 'rgba(20, 20, 30, 0.82)', color = '#FFF8EC', fontSize = 16) {
  const padX = 10;
  const approxW = Math.max(36, text.length * (fontSize * 0.64) + padX * 2);
  const h = fontSize + 8;
  const cx = Math.max(approxW / 2 + 8, Math.min(PLANE_W - approxW / 2 - 8, x));
  const cy = Math.max(h / 2 + 8, Math.min(PLANE_H - h / 2 - 8, y));

  const g = el('g');
  g.appendChild(
    el('rect', {
      x: cx - approxW / 2,
      y: cy - h / 2,
      width: approxW,
      height: h,
      rx: 5,
      fill: bg,
      stroke: 'rgba(255,255,255,0.28)',
      'stroke-width': 1,
    })
  );
  g.appendChild(
    el(
      'text',
      {
        x: cx,
        y: cy + fontSize * 0.34,
        'text-anchor': 'middle',
        fill: color,
        'font-family': 'ui-monospace, SFMono-Regular, Menlo, monospace',
        'font-size': fontSize,
        'font-weight': '700',
      },
      text
    )
  );
  parent.appendChild(g);
}

function drawPersonGauge(parent, x, footY, height, label) {
  const headR = Math.max(6, Math.min(20, height * 0.085));
  const bodyW = Math.max(12, height * 0.24);
  const topY = footY - height;
  const g = el('g', { opacity: 0.92 });

  // Vertical ruler line + foot tick
  g.appendChild(el('line', { x1: x, y1: footY, x2: x, y2: topY, stroke: '#FFE066', 'stroke-width': 3 }));
  g.appendChild(el('line', { x1: x - 14, y1: footY, x2: x + 14, y2: footY, stroke: '#FFE066', 'stroke-width': 3 }));
  g.appendChild(el('line', { x1: x - 10, y1: topY, x2: x + 10, y2: topY, stroke: '#FFE066', 'stroke-width': 2 }));

  // Simple person silhouette outline
  g.appendChild(
    el('circle', {
      cx: x,
      cy: topY + headR,
      r: headR,
      fill: 'rgba(255, 224, 102, 0.25)',
      stroke: '#FFE066',
      'stroke-width': 2.5,
    })
  );
  g.appendChild(
    el('rect', {
      x: x - bodyW / 2,
      y: topY + headR * 2 + 2,
      width: bodyW,
      height: Math.max(8, height - headR * 2 - 2),
      rx: bodyW * 0.3,
      fill: 'rgba(255, 224, 102, 0.16)',
      stroke: '#FFE066',
      'stroke-width': 2,
      'stroke-dasharray': '6 4',
    })
  );
  drawLabel(g, x, topY - 16, label, 'rgba(30, 24, 38, 0.88)', '#FFE066', 14);
  parent.appendChild(g);
}

export function render(wm) {
  const svg = ensureSvg();
  if (!svg) return;
  svg.innerHTML = '';
  if (!wm) return;

  addDefs(svg);

  // 1. Horizon line
  if (typeof wm.horizonY === 'number') {
    const hy = wm.horizonY;
    svg.appendChild(
      el('line', {
        x1: 0,
        y1: hy,
        x2: PLANE_W,
        y2: hy,
        stroke: '#FFD43B',
        'stroke-width': 3,
        'stroke-dasharray': '14 10',
        opacity: 0.9,
      })
    );
    drawLabel(svg, 250, hy - 18, `horizonY=${hy}`, 'rgba(30,24,38,0.86)', '#FFD43B', 15);
  }

  // 2. Walkable polygons (translucent green)
  const gWalk = el('g', { class: 'walk-debug-walkable' });
  for (const poly of wm.walkable || []) {
    gWalk.appendChild(
      el('polygon', {
        points: pointsAttr(poly),
        fill: 'rgba(46, 204, 113, 0.28)',
        stroke: '#27AE60',
        'stroke-width': 3.5,
      })
    );
  }
  svg.appendChild(gWalk);

  // 3. Blocked polygons (translucent red)
  const gBlock = el('g', { class: 'walk-debug-blocked' });
  for (const b of wm.blocked || []) {
    if (!b?.poly?.length) continue;
    gBlock.appendChild(
      el('polygon', {
        points: pointsAttr(b.poly),
        fill: 'rgba(231, 76, 60, 0.36)',
        stroke: '#C0392B',
        'stroke-width': 3,
      })
    );
    const [cx, cy] = polygonCentroid(b.poly);
    drawLabel(gBlock, cx, cy, b.id || 'blocked', 'rgba(155, 32, 24, 0.82)', '#FFF5F5', 13);
  }
  svg.appendChild(gBlock);

  // 4. Barriers (orange dashed polylines)
  const gBar = el('g', { class: 'walk-debug-barriers' });
  for (const bar of wm.barriers || []) {
    if (!bar?.line?.length) continue;
    gBar.appendChild(
      el('polyline', {
        points: pointsAttr(bar.line),
        fill: 'none',
        stroke: '#FF9100',
        'stroke-width': 6,
        'stroke-linecap': 'round',
        'stroke-dasharray': '16 10',
      })
    );
    for (const [bx, by] of bar.line) {
      gBar.appendChild(el('circle', { cx: bx, cy: by, r: 5, fill: '#FF9100', stroke: '#2E2433', 'stroke-width': 1.5 }));
    }
  }
  svg.appendChild(gBar);

  // 5. Optional stopLineX (scene 24 Westfield)
  if (typeof wm.stopLineX === 'number') {
    const sx = wm.stopLineX;
    svg.appendChild(
      el('line', {
        x1: sx,
        y1: wm.horizonY || 880,
        x2: sx,
        y2: PLANE_H - 20,
        stroke: '#FF2E93',
        'stroke-width': 6,
        'stroke-dasharray': '18 10',
      })
    );
    drawLabel(svg, sx, (wm.horizonY || 880) + 28, `stopLineX=${sx}`, 'rgba(170, 16, 86, 0.92)', '#FFF', 15);
  }

  // 6. Lanes (blue arrows + subtle width corridor)
  const gLane = el('g', { class: 'walk-debug-lanes' });
  for (const lane of wm.lanes || []) {
    if (!lane?.points || lane.points.length < 2) continue;
    const ptsStr = pointsAttr(lane.points);
    if (lane.width) {
      gLane.appendChild(
        el('polyline', {
          points: ptsStr,
          fill: 'none',
          stroke: 'rgba(29, 143, 225, 0.16)',
          'stroke-width': lane.width,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        })
      );
    }
    const lineAttrs = {
      points: ptsStr,
      fill: 'none',
      stroke: '#1D8FE1',
      'stroke-width': 5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'marker-end': 'url(#walk-arrow-end)',
    };
    if (lane.dir === 'both') {
      lineAttrs['marker-start'] = 'url(#walk-arrow-start)';
    }
    gLane.appendChild(el('polyline', lineAttrs));

    const midIdx = Math.floor((lane.points.length - 1) / 2);
    const pA = lane.points[midIdx];
    const pB = lane.points[midIdx + 1] || pA;
    const mx = (pA[0] + pB[0]) / 2;
    const my = (pA[1] + pB[1]) / 2;
    const tag = lane.activity ? `${lane.id} (${lane.activity})` : lane.id;
    drawLabel(gLane, mx, my - 18, tag, 'rgba(17, 79, 130, 0.88)', '#EBF8FF', 13);
  }
  svg.appendChild(gLane);

  // 7. Anchors (purple dots + facing ticks + subtle height indicator)
  const gAnc = el('g', { class: 'walk-debug-anchors' });
  const facingVec = { left: [-24, 0], right: [24, 0], front: [0, 22], back: [0, -22] };
  for (const anc of wm.anchors || []) {
    if (!anc?.pos) continue;
    const [ax, ay] = anc.pos;
    const h = typeof anc.height === 'number' ? anc.height : interpolateHeight(wm.scale, ay);
    const fill = anc.onFurniture ? '#E056FD' : '#8E44AD';

    // Vertical human-height stick preview
    gAnc.appendChild(
      el('line', {
        x1: ax,
        y1: ay,
        x2: ax,
        y2: ay - h,
        stroke: fill,
        'stroke-width': 2.5,
        'stroke-dasharray': '5 4',
        opacity: 0.72,
      })
    );
    gAnc.appendChild(
      el('circle', {
        cx: ax,
        cy: ay - h,
        r: Math.max(5, Math.min(12, h * 0.055)),
        fill: 'none',
        stroke: fill,
        'stroke-width': 2,
        opacity: 0.78,
      })
    );

    // Facing arrow stub
    const [dx, dy] = facingVec[anc.facing] || [0, 0];
    if (dx || dy) {
      gAnc.appendChild(
        el('line', {
          x1: ax,
          y1: ay,
          x2: ax + dx,
          y2: ay + dy,
          stroke: '#FFFFFF',
          'stroke-width': 3.5,
          'stroke-linecap': 'round',
        })
      );
    }

    gAnc.appendChild(
      el('circle', {
        cx: ax,
        cy: ay,
        r: 10,
        fill,
        stroke: '#FFFFFF',
        'stroke-width': 3,
      })
    );
    const suffix = anc.onFurniture ? '*' : '';
    drawLabel(gAnc, ax, ay + 24, `${anc.type}:${anc.id}${suffix}`, 'rgba(74, 24, 96, 0.88)', '#FAF0FF', 12);
  }
  svg.appendChild(gAnc);

  // 8. Perspective human-height scale ruler (positioned within 390x844 cover-safe x-band)
  if (wm.scale) {
    const gScale = el('g', { class: 'walk-debug-scale' });
    drawPersonGauge(gScale, 815, wm.scale.yFar, wm.scale.hFar, `far ${wm.scale.hFar}px`);
    if (wm.scale.yNear - wm.scale.yFar > 120) {
      drawPersonGauge(gScale, 755, wm.scale.yNear, wm.scale.hNear, `near ${wm.scale.hNear}px`);
    }
    svg.appendChild(gScale);
  }

  // 9. Compact summary banner inside 390x844 safe area (below topbar + subbar pill)
  const d = wm.density || {};
  const hud = `DEBUG ${wm.sceneId} · ${wm.entities} · d:${d.quiet}/${d.normal}/${d.busy} · L:${(wm.lanes || []).length} A:${(wm.anchors || []).length}`;
  drawLabel(svg, PLANE_W / 2, 224, hud, 'rgba(30, 24, 38, 0.90)', '#F6CE2E', 14);
}

async function handleSceneEnter(detail) {
  const sid = detail?.sceneId || detail?.scene?.id;
  currentSceneId = sid || null;
  if (!sid || sid === 'home') {
    clear();
    return;
  }
  const wm = await loadWalkmap(sid);
  if (currentSceneId === sid) {
    render(wm);
  }
}

export async function init(context = {}) {
  // Clean previous subscriptions if re-initialized
  for (const fn of unsubs) {
    try {
      fn();
    } catch {
      // ignore
    }
  }
  unsubs = [];

  const subscribeFn = context?.bus?.on || defaultOn;
  ensureSvg();
  await getIndex();

  unsubs.push(
    subscribeFn('scene:enter', (detail) => {
      handleSceneEnter(detail);
    })
  );
  unsubs.push(
    subscribeFn('scene:exit', () => {
      clear();
    })
  );

  const activeId = context?.state?.get?.()?.sceneId;
  if (activeId && activeId !== 'home') {
    await handleSceneEnter({ sceneId: activeId });
  }

  return { loadWalkmap, render, clear, getIndex };
}

export default {
  init,
  loadWalkmap,
  render,
  clear,
  getIndex,
};
