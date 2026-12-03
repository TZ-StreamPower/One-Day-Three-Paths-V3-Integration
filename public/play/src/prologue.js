/**
 * Prologue Bedroom Interactive Scene (WP6: src/prologue.js).
 * 1:1 inspired by Dani's bedroom storyboards (00a_home_tea.png ~ 00g_home_ready.png):
 *  - Accurate 1024x1536 hotspot placement for Laptop (1), Backpack (2), Coat/Door (3)
 *  - Gentle <= 1 Hz SVG/CSS tea steam + subtle feet sway (disabled in Calm / reduced-motion)
 *  - 3 Dani mini-browser popovers: 4-group Before-you-arrive checklist, Bag packer, Departure time
 *  - "Ready to go?" confirmation modal after all 3 markers viewed, plus always-available skip button
 *  - Strictly <= 2 taps to inspect and return; no "Wake up" button or empty intro box
 */

import { get as getState, set as setState, toggleItem } from './core/state.js';
import { getUi, getLang, t } from './core/i18n.js';
import { setHotspotsForScene, setHotspotHandlers } from './ui/hotspots.js';
import { openWindowCard, closeModal } from './ui/cards.js';

// Verified 1024x1536 object coordinates on 00_home_tea.png (cover-fitted from 1086x1448)
const HOME_MARKER_COORDS = {
  laptop: { x: 220, y: 620, n: 1, action: 'openChecklist' },
  backpack: { x: 795, y: 560, n: 2, action: 'openPack' },
  door: { x: 940, y: 460, n: 3, action: 'openDeparture' },
};

// 4 grouped sections of the Before You Arrive checklist (MASTER_SPEC §5-3)
const CHECKLIST_GROUPS = [
  {
    id: 'support',
    en: '1. Support & adjustments',
    zh: '1. 申请与支持服务',
    keys: ['asq', 'askUCL', 'adjustments', 'welcome'],
  },
  {
    id: 'route',
    en: '2. Route & stadium events',
    zh: '2. 路线与活动日历',
    keys: ['quietWalk', 'stadiumCalendar'],
  },
  {
    id: 'tech',
    en: '3. Apps & Wi-Fi',
    zh: '3. 应用与校园网络',
    keys: ['uclGo', 'eduroam'],
  },
  {
    id: 'firstday',
    en: '4. First class & contacts',
    zh: '4. 第一节课与紧急联络',
    keys: ['firstRoom', 'saveReception', 'askLecturer'],
  },
];

// Checklist keys that directly unlock conditional branches in later scenes (18, 20, 22-24)
const BRANCH_AFFECTING_KEYS = new Set(['eduroam', 'askLecturer', 'stadiumCalendar', 'saveReception']);

let ctx = null;
let activeContinueFn = null;
let promptedReadyInVisit = false;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ensurePrologueStyles() {
  if (document.getElementById('wp6-prologue-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp6-prologue-styles';
  style.textContent = `
    /* Gentle tea steam (0.29 Hz <= 1 Hz) & subtle feet sway (0.28 Hz <= 1 Hz) */
    .wp6-steam-group {
      animation: wp6SteamFloat 3.4s ease-in-out infinite;
      transform-origin: 455px 1165px;
    }
    .wp6-feet-sway {
      animation: wp6FeetSway 3.6s ease-in-out infinite;
      transform-origin: 605px 1090px;
    }
    @keyframes wp6SteamFloat {
      0%, 100% { transform: translateY(0px) scaleY(1); opacity: 0.72; }
      50%      { transform: translateY(-10px) scaleY(1.07); opacity: 0.94; }
    }
    @keyframes wp6FeetSway {
      0%, 100% { transform: rotate(-1.4deg) translateX(-2px); opacity: 0.55; }
      50%      { transform: rotate(1.6deg) translateX(3px); opacity: 0.85; }
    }
    body.calm-mode .wp6-steam-group,
    body.calm-mode .wp6-feet-sway {
      animation: none !important;
      opacity: 0 !important;
    }
    @media (prefers-reduced-motion: reduce) {
      .wp6-steam-group,
      .wp6-feet-sway {
        animation: none !important;
        opacity: 0 !important;
      }
    }
    .wp6-cl-group-title {
      margin: 12px 0 6px;
      font-size: var(--text-xs);
      font-weight: 800;
      color: var(--teal-btn);
      letter-spacing: 0.01em;
    }
    .wp6-cl-group-title:first-of-type {
      margin-top: 2px;
    }
    .wp6-cl-badge {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 7px;
      border-radius: 999px;
      border: 1.5px solid var(--ink);
      background: var(--marker);
      font-size: 11px;
      font-weight: 800;
      vertical-align: middle;
    }
    .wp6-home-progress {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--text-xs);
      font-weight: 800;
      color: var(--ink-soft);
    }
    .wp6-home-dot {
      width: 11px;
      height: 11px;
      border-radius: 50%;
      border: 2px solid var(--ink);
      background: var(--paper-alt);
      display: inline-block;
    }
    .wp6-home-dot.is-done {
      background: var(--calm);
    }
  `;
  document.head.appendChild(style);
}

/**
 * Render subtle tea steam + feet motion SVG inside #bg-home-anim (1024x1536 plane).
 * Strictly <= 1 Hz and disabled automatically in Calm mode / prefers-reduced-motion.
 */
function renderHomeAmbientOverlay() {
  const host = document.getElementById('bg-home-anim');
  if (!host) return;
  host.hidden = false;
  host.innerHTML = `
    <svg viewBox="0 0 1024 1536" width="1024" height="1536" aria-hidden="true">
      <!-- Warm tea steam wisps rising gently above the mug (x=425..495, y=1040..1168) -->
      <g class="wp6-steam-group" fill="none" stroke="#FFFDF8" stroke-width="7" stroke-linecap="round">
        <path d="M438 1166 C424 1134, 452 1106, 438 1074" opacity="0.85" />
        <path d="M474 1160 C489 1126, 460 1096, 478 1058" opacity="0.78" />
      </g>
      <!-- Gentle feet-wiggle motion arcs near the white socks (<= 1 Hz, off in Calm) -->
      <g class="wp6-feet-sway" fill="none" stroke="#FFFDF8" stroke-width="5" stroke-linecap="round" opacity="0.65">
        <path d="M518 962 Q508 986 516 1010" />
        <path d="M684 934 Q694 958 686 984" />
      </g>
    </svg>
  `;
}

function renderHomeBottomHint() {
  const hintEl = document.getElementById('ui-stage-hint');
  if (!hintEl) return;
  const ui = getUi();
  const lang = getLang();
  const isZh = lang === 'zh-CN';
  const visited = getState().visitedHotspots?.home || [];
  const keys = ['laptop', 'backpack', 'door'];
  const doneCount = keys.filter((k) => visited.includes(k)).length;

  hintEl.hidden = false;
  hintEl.innerHTML = `
    <div style="display:flex; flex-direction:column; align-items:center; gap:8px;">
      <div style="display:flex; align-items:center; justify-content:center; gap:10px; flex-wrap:wrap;">
        <span>${esc(ui.prologue?.hint || t('panel.tapWhereToLook'))}</span>
        <span class="wp6-home-progress" aria-label="${esc(isZh ? `已查看 ${doneCount} / 3` : `Checked ${doneCount} of 3`)}">
          ${keys.map((k) => `<span class="wp6-home-dot ${visited.includes(k) ? 'is-done' : ''}"></span>`).join('')}
          <span>${doneCount}/3</span>
        </span>
      </div>
      <button type="button" class="btn btn-primary btn-sm" data-wp6-leave-now="1">
        ${esc(isZh ? '出发前往 Stratford Station ›' : 'Head to Stratford Station ›')}
      </button>
    </div>
  `;

  const leaveBtn = hintEl.querySelector('[data-wp6-leave-now]');
  if (leaveBtn) {
    leaveBtn.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.repeat) {
        e.preventDefault();
        e.stopPropagation();
      }
    });
    leaveBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      activeContinueFn?.();
    });
  }
}

function openChecklistWindow(onClosed) {
  const ui = getUi();
  const isZh = getLang() === 'zh-CN';
  const itemsMap = ui.prologue?.checklistItems || {};

  const renderBody = (container) => {
    const cl = getState().checklist || {};
    const total = CHECKLIST_GROUPS.reduce((n, g) => n + g.keys.length, 0);
    const checkedCount = Object.values(cl).filter(Boolean).length;

    container.innerHTML = `
      <p style="margin:0 0 8px; font-size:var(--text-sm); color:var(--ink-soft); font-weight:600;">
        ${esc(ui.prologue?.checklistSubtitle || (isZh ? '勾选对你有用的项目，也可以全不勾。' : 'Pick the items that are useful to you. Nothing is required.'))}
      </p>
      <div style="margin-bottom:10px; font-size:var(--text-xs); font-weight:800; color:var(--ink-soft);">
        ${esc(isZh ? `已勾选 ${checkedCount} / ${total} 项（不强制）` : `Checked ${checkedCount} / ${total} (optional)`)}
      </div>
      ${CHECKLIST_GROUPS.map((grp) => {
        const grpTitle = isZh ? grp.zh : grp.en;
        return `
          <div class="wp6-cl-group-title">${esc(grpTitle)}</div>
          <div class="cta-stack" style="margin-bottom:8px;">
            ${grp.keys
              .map((key) => {
                const label = itemsMap[key] || key;
                const active = Boolean(cl[key]);
                const affectsBranch = BRANCH_AFFECTING_KEYS.has(key);
                return `
                  <button type="button" class="pref-card" data-wp6-cl="${key}" aria-pressed="${active}">
                    <span>
                      ${esc(label)}
                      ${
                        affectsBranch
                          ? `<span class="wp6-cl-badge">${esc(isZh ? '影响后续场景' : 'Affects day')}</span>`
                          : ''
                      }
                    </span>
                    <span style="flex-shrink:0; font-size:18px; font-weight:900;">${active ? '✓' : '○'}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        `;
      }).join('')}
      <div style="margin-top:12px;">
        <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      </div>
    `;

    container.querySelectorAll('[data-wp6-cl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.wp6Cl;
        const curr = getState().checklist || {};
        setState({ checklist: { ...curr, [k]: !curr[k] } });
        renderBody(container);
      });
    });

    container.querySelector('[data-close-card]')?.addEventListener('click', () => closeModal());
  };

  openWindowCard({
    title: `💻 ${ui.prologue?.checklistTitle || (isZh ? '到校之前' : 'Before you arrive')}`,
    bodyHtml: `<div data-wp6-checklist-body="1"></div>`,
    onMount: (body) => renderBody(body.querySelector('[data-wp6-checklist-body]')),
    onClose: onClosed,
  });
}

function openBackpackWindow(onClosed) {
  const ui = getUi();
  const isZh = getLang() === 'zh-CN';
  const itemKeys = ['headphones', 'sunglasses', 'snack', 'note'];
  const icons = { headphones: '🎧', sunglasses: '🕶️', snack: '🥤', note: '📝' };

  const renderBody = (container) => {
    const packed = getState().items || [];
    container.innerHTML = `
      <p style="margin:0 0 8px; font-size:var(--text-sm); color:var(--ink-soft); font-weight:600;">
        ${esc(ui.prologue?.itemsSubtitle || t('setup.bagHint'))}
      </p>
      <div style="margin-bottom:10px; font-size:var(--text-xs); font-weight:800; color:var(--ink-soft);">
        ${esc(isZh ? `已装入 ${packed.length} / 4 件（也可以什么都不带）` : `Packed ${packed.length} / 4 items (optional)`)}
      </div>
      <div class="cta-stack" style="margin-bottom:14px;">
        ${itemKeys
          .map((id) => {
            const info = ui.prologue?.items?.[id] || ui.items?.[id] || { name: id, desc: '' };
            const active = packed.includes(id);
            return `
              <button type="button" class="bag-item" data-wp6-bag="${id}" aria-pressed="${active}">
                <span>
                  <strong style="display:block;">${icons[id]} ${esc(info.name)}</strong>
                  <span style="font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">${esc(info.desc)}</span>
                </span>
                <span style="flex-shrink:0; font-size:18px; font-weight:900;">${active ? '✓' : '+'}</span>
              </button>
            `;
          })
          .join('')}
      </div>
      <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
    `;

    container.querySelectorAll('[data-wp6-bag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggleItem(btn.dataset.wp6Bag);
        renderBody(container);
      });
    });

    container.querySelector('[data-close-card]')?.addEventListener('click', () => closeModal());
  };

  openWindowCard({
    title: `🎒 ${ui.prologue?.itemsTitle || (isZh ? '收拾背包' : 'Pack your bag')}`,
    bodyHtml: `<div data-wp6-bag-body="1"></div>`,
    onMount: (body) => renderBody(body.querySelector('[data-wp6-bag-body]')),
    onClose: onClosed,
  });
}

function openDepartureWindow(onClosed) {
  const ui = getUi();
  const isZh = getLang() === 'zh-CN';

  const renderBody = (container) => {
    const dep = getState().departure || 'normal';
    const opts = ui.prologue?.departureOptions || {
      early: isZh ? '9:00 前（较安静）' : 'Before 9:00 (quieter)',
      normal: isZh ? '常规时间（较繁忙）' : 'Standard time (busier)',
    };

    container.innerHTML = `
      <p style="margin:0 0 12px; font-size:var(--text-sm); color:var(--ink-soft); font-weight:600;">
        ${esc(ui.prologue?.departureSubtitle || (isZh ? '这会影响第 1 章的人流密度。' : 'This changes how busy Chapter 1 feels.'))}
      </p>
      <div class="cta-stack" style="margin-bottom:14px;">
        <button type="button" class="pref-card" data-wp6-dep="early" aria-pressed="${dep === 'early'}">
          <span>
            <strong style="display:block;">🌅 ${esc(opts.early)}</strong>
            <span style="font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">
              ${esc(isZh ? '第 1 章步道路上行人更少，方便熟悉路线与地标。' : 'Fewer crowds in Chapter 1, easier to notice landmarks.')}
            </span>
          </span>
          <span style="flex-shrink:0; font-size:18px; font-weight:900;">${dep === 'early' ? '✓' : '○'}</span>
        </button>
        <button type="button" class="pref-card" data-wp6-dep="normal" aria-pressed="${dep === 'normal'}">
          <span>
            <strong style="display:block;">🕚 ${esc(opts.normal)}</strong>
            <span style="font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">
              ${esc(isZh ? '约 11:00 到站，体验常规工作日人流。' : 'Arrive around 11:00 with typical weekday crowds.')}
            </span>
          </span>
          <span style="flex-shrink:0; font-size:18px; font-weight:900;">${dep === 'normal' ? '✓' : '○'}</span>
        </button>
      </div>
      <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
    `;

    container.querySelectorAll('[data-wp6-dep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.wp6Dep;
        setState({ departure: val, density: val === 'early' ? 'quiet' : 'normal' });
        renderBody(container);
      });
    });

    container.querySelector('[data-close-card]')?.addEventListener('click', () => closeModal());
  };

  openWindowCard({
    title: `🧥 ${ui.prologue?.departureTitle || (isZh ? '什么时候出发？' : 'When will you leave?')}`,
    bodyHtml: `<div data-wp6-dep-body="1"></div>`,
    onMount: (body) => renderBody(body.querySelector('[data-wp6-dep-body]')),
    onClose: onClosed,
  });
}

/**
 * Dani 00g_home_ready.png style confirmation modal once all 3 bedroom items have been checked.
 */
function maybeShowReadyModal() {
  renderHomeBottomHint();
  if (promptedReadyInVisit) return;
  const visited = getState().visitedHotspots?.home || [];
  const allChecked = ['laptop', 'backpack', 'door'].every((id) => visited.includes(id));
  if (!allChecked) return;

  promptedReadyInVisit = true;
  const ui = getUi();
  const isZh = getLang() === 'zh-CN';
  const promptTitle = ui.prologue?.readyPrompt || (isZh ? '准备出发了吗？' : 'Ready to go?');
  const goText = isZh ? '出发前往 Stratford Station' : 'Yes, head to Stratford Station';
  const stayText = ui.prologue?.readyLookAgain || (isZh ? '再看一遍' : 'Look around again');

  openWindowCard({
    title: promptTitle,
    bodyHtml: `
      <div style="text-align:center; padding:6px 2px 4px;">
        <h2 style="margin:0 0 14px; font-size:var(--text-xl); font-weight:900;">${esc(promptTitle)}</h2>
        <div class="cta-stack">
          <button type="button" class="btn btn-primary btn-block" data-wp6-ready-go="1">
            ${esc(goText)} ›
          </button>
          <button type="button" class="btn btn-soft btn-block" data-close-card="1">
            ${esc(stayText)}
          </button>
        </div>
      </div>
    `,
    onMount: (body, close) => {
      body.querySelector('[data-wp6-ready-go]')?.addEventListener('click', () => {
        close();
        activeContinueFn?.();
      });
    },
  });
}

function handleHomeHotspotAction(hs, scene) {
  if (!scene || scene.id !== 'home') return false;
  const action = hs.action || HOME_MARKER_COORDS[hs.id]?.action;
  if (action === 'openChecklist') {
    openChecklistWindow(() => maybeShowReadyModal());
    return true;
  }
  if (action === 'openPack') {
    openBackpackWindow(() => maybeShowReadyModal());
    return true;
  }
  if (action === 'openDeparture') {
    openDepartureWindow(() => maybeShowReadyModal());
    return true;
  }
  return false;
}

/**
 * Mount enhanced bedroom prologue when entering scene `home`.
 * Called by engine.js: plugins.prologue.mount({ scene, onContinue })
 */
export function mount({ scene, onContinue } = {}) {
  ensurePrologueStyles();
  activeContinueFn = typeof onContinue === 'function' ? onContinue : () => ctx?.engine?.advanceScene?.();

  // Only reset promptedReadyInVisit if not all 3 already visited (prevents re-popup on lang toggle)
  const visited = getState().visitedHotspots?.home || [];
  promptedReadyInVisit = ['laptop', 'backpack', 'door'].every((id) => visited.includes(id));

  // Patch hotspot coordinates to align 1:1 with 00_home_tea.png objects (1024x1536)
  if (scene && Array.isArray(scene.hotspots)) {
    const patchedHotspots = scene.hotspots.map((hs, idx) => {
      const target = HOME_MARKER_COORDS[hs.id];
      if (!target) return hs;
      return {
        ...hs,
        n: target.n ?? hs.n ?? idx + 1,
        x: target.x,
        y: target.y,
        action: hs.action || target.action,
      };
    });
    setHotspotsForScene({ ...scene, hotspots: patchedHotspots });
  }

  setHotspotHandlers({
    onAction: handleHomeHotspotAction,
    onHomeReady: () => activeContinueFn?.(),
  });

  renderHomeAmbientOverlay();
  renderHomeBottomHint();
}

export function init(context = {}) {
  ctx = context;
  ensurePrologueStyles();
  return { mount };
}

export default {
  init,
  mount,
};
