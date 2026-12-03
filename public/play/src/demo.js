/**
 * Pitch & Presenter Demo Toolbar (src/demo.js — activated ONLY when ?demo=1).
 *
 * Implements v2 Master Spec §4.9 Demo Mode:
 *  - Activates only when new URLSearchParams(window.location.search).get('demo') === '1'
 *  - Renders a sleek, collapsible floating presenter toolbar inside #ui-demo-bar:
 *      * 30-scene dropdown selector (engine.getAllScenes() -> engine.enterSceneById(id))
 *      * Live Load 0.0-10.0 slider (step 0.5) emitting demo:set-load { load } & state.set({ load })
 *      * Preset quick buttons: 平静 / 标准 / 夸张 (calm / standard / dramatic)
 *      * 1-tap reaction triggers: 受惊 (Startle), 强光 (Glare), 过载 (Overload), 擦肩 (Brush), 重置 (Reset)
 *  - Never bypasses any hard safety ceiling (<= 1.0 Hz flicker, <= -3 dBFS limiter, reduced-motion, etc.).
 */

import { on as defaultOn, emit as defaultEmit } from './core/bus.js';
import stateDefault, {
  get as defaultGetState,
  set as defaultSetState,
  subscribe as defaultSubscribe,
  applyPreset as defaultApplyPreset,
} from './core/state.js';
import { t as defaultT, getLang as defaultGetLang } from './core/i18n.js';

const FALLBACK_DEMO = {
  'zh-CN': {
    title: '演示模式',
    scene: '场景',
    load: '负荷',
    calm: '平静',
    standard: '标准',
    dramatic: '夸张',
    startle: '受惊',
    glare: '强光',
    overload: '过载',
    brush: '擦肩',
    reset: '重置',
  },
  'en-GB': {
    title: 'Demo mode',
    scene: 'Scene',
    load: 'Load',
    calm: 'Calm',
    standard: 'Standard',
    dramatic: 'Dramatic',
    startle: 'Startle',
    glare: 'Glare',
    overload: 'Overload',
    brush: 'Brush',
    reset: 'Reset',
  },
};

let busApi = { on: defaultOn, emit: defaultEmit };
let stateApi = {
  get: defaultGetState,
  set: defaultSetState,
  subscribe: defaultSubscribe,
  applyPreset: defaultApplyPreset,
  setSomatic: stateDefault.setSomatic,
};
let i18nApi = { t: defaultT, getLang: defaultGetLang };
let engineApi = null;

let demoBarEl = null;
let isCollapsed = false;
let brushSide = 'left';
let initialized = false;
const unsubscribers = [];

export function isDemoMode() {
  try {
    return new URLSearchParams(window.location.search).get('demo') === '1';
  } catch {
    return false;
  }
}

function trDemo(subKey) {
  const fullKey = `demo.${subKey}`;
  const val = i18nApi.t ? i18nApi.t(fullKey) : fullKey;
  if (val && val !== fullKey) return val;
  const lang = i18nApi.getLang ? i18nApi.getLang() : 'en-GB';
  return (FALLBACK_DEMO[lang] || FALLBACK_DEMO['en-GB'])[subKey] || subKey;
}

function injectDemoStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp9-demo-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp9-demo-styles';
  style.textContent = `
    #ui-demo-bar {
      position: absolute;
      top: calc(98px + env(safe-area-inset-top, 0px));
      right: 10px;
      z-index: 88;
      max-width: min(368px, calc(100vw - 20px));
      pointer-events: auto;
      font-family: inherit;
    }
    #ui-demo-bar[hidden] {
      display: none !important;
    }
    .demo-shell {
      background: rgba(255, 248, 236, 0.96);
      color: #2E2433;
      border: 2.5px solid #2E2433;
      border-radius: 16px;
      box-shadow: 0 4px 0 #2E2433;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .demo-shell.is-collapsed {
      padding: 5px 10px;
      border-radius: 999px;
    }
    .demo-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .demo-toggle-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: transparent;
      border: none;
      color: #2E2433;
      font-family: inherit;
      font-size: 0.78rem;
      font-weight: 800;
      padding: 2px 4px;
      cursor: pointer;
    }
    .demo-load-badge {
      display: inline-block;
      background: #F6CE2E;
      color: #2E2433;
      border: 1.5px solid #2E2433;
      border-radius: 999px;
      padding: 1px 7px;
      font-size: 0.72rem;
      font-weight: 800;
    }
    .demo-body {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .demo-shell.is-collapsed .demo-body {
      display: none;
    }
    .demo-row {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .demo-label {
      font-size: 0.72rem;
      font-weight: 800;
      min-width: 34px;
    }
    .demo-select {
      flex: 1;
      min-width: 0;
      background: #FFFDF8;
      color: #2E2433;
      border: 2px solid #2E2433;
      border-radius: 10px;
      padding: 4px 8px;
      font-family: inherit;
      font-size: 0.74rem;
      font-weight: 700;
    }
    .demo-slider {
      flex: 1;
      accent-color: #E86643;
      cursor: pointer;
    }
    .demo-btn {
      background: #FFFDF8;
      color: #2E2433;
      border: 2px solid #2E2433;
      border-radius: 999px;
      padding: 4px 9px;
      font-family: inherit;
      font-size: 0.72rem;
      font-weight: 800;
      box-shadow: 0 2px 0 #2E2433;
      cursor: pointer;
      transition: transform 100ms ease, background-color 120ms ease;
    }
    .demo-btn:active {
      transform: translateY(1.5px);
    }
    .demo-btn.is-active {
      background: #F6CE2E;
    }
    .demo-btn-trigger {
      background: #EDE8FA;
    }
    .demo-btn-overload {
      background: #FAD4C8;
    }
    .demo-btn-reset {
      background: #DDF2E7;
    }
  `;
  document.head.appendChild(style);
}

function getScenesList() {
  if (engineApi && typeof engineApi.getAllScenes === 'function') {
    const list = engineApi.getAllScenes();
    if (Array.isArray(list) && list.length > 0) return list;
  }
  const winApi = typeof window !== 'undefined' ? window.__UCL_EAST_GAME__?.api : null;
  if (winApi && typeof winApi.getAllScenes === 'function') {
    const list = winApi.getAllScenes();
    if (Array.isArray(list) && list.length > 0) return list;
  }
  return [];
}

function jumpToScene(sceneId) {
  if (!sceneId) return;
  const api = engineApi || (typeof window !== 'undefined' ? window.__UCL_EAST_GAME__?.api : null);
  if (api && typeof api.enterSceneById === 'function') {
    api.enterSceneById(sceneId);
  }
}

function renderDemoToolbar() {
  if (!demoBarEl || !isDemoMode()) return;
  demoBarEl.hidden = false;

  const snap = stateApi.get();
  const load = Number(snap?.load ?? 1).toFixed(1);
  const preset = snap?.settings?.preset === 'strong' ? 'dramatic' : (snap?.settings?.preset || 'standard');
  const scenes = getScenesList();
  const currentSceneId = snap?.sceneId || 'home';

  const sceneOptionsHtml = scenes
    .map((sc, i) => {
      const num = String(i + 1).padStart(2, '0');
      const title = sc.title ? `${num}. ${sc.title} (${sc.id})` : `${num}. ${sc.id}`;
      const selected = sc.id === currentSceneId ? 'selected' : '';
      return `<option value="${sc.id}" ${selected}>${title}</option>`;
    })
    .join('');

  demoBarEl.innerHTML = `
    <div class="demo-shell ${isCollapsed ? 'is-collapsed' : ''}" role="region" aria-label="${trDemo('title')}">
      <div class="demo-header">
        <button type="button" class="demo-toggle-btn" data-demo-toggle="1" aria-expanded="${!isCollapsed}">
          <span>🎬 ${trDemo('title')}</span>
          <span class="demo-load-badge" data-demo-load-readout="1">${trDemo('load')} ${load}</span>
          <span>${isCollapsed ? '▾' : '▴'}</span>
        </button>
      </div>

      <div class="demo-body">
        <!-- 30-scene dropdown selector -->
        <div class="demo-row">
          <label class="demo-label" for="demo-scene-select">${trDemo('scene')}</label>
          <select id="demo-scene-select" class="demo-select" data-demo-scene="1">
            ${sceneOptionsHtml}
          </select>
        </div>

        <!-- Live Load 0-10 slider -->
        <div class="demo-row">
          <label class="demo-label" for="demo-load-slider">${trDemo('load')}</label>
          <input id="demo-load-slider" class="demo-slider" type="range"
                 min="0" max="10" step="0.5" value="${snap?.load ?? 1}" data-demo-slider="1" />
          <span class="demo-load-badge" data-demo-slider-val="1">${load}</span>
        </div>

        <!-- Preset quick buttons -->
        <div class="demo-row">
          <button type="button" class="demo-btn ${preset === 'calm' ? 'is-active' : ''}" data-demo-preset="calm">
            ${trDemo('calm')}
          </button>
          <button type="button" class="demo-btn ${preset === 'standard' ? 'is-active' : ''}" data-demo-preset="standard">
            ${trDemo('standard')}
          </button>
          <button type="button" class="demo-btn ${preset === 'dramatic' ? 'is-active' : ''}" data-demo-preset="dramatic">
            ${trDemo('dramatic')}
          </button>
        </div>

        <!-- 1-tap reaction triggers -->
        <div class="demo-row">
          <button type="button" class="demo-btn demo-btn-trigger" data-demo-trigger="startle">
            ⚡ ${trDemo('startle')}
          </button>
          <button type="button" class="demo-btn demo-btn-trigger" data-demo-trigger="glare">
            ☀️ ${trDemo('glare')}
          </button>
          <button type="button" class="demo-btn demo-btn-overload" data-demo-trigger="overload">
            🌊 ${trDemo('overload')}
          </button>
          <button type="button" class="demo-btn demo-btn-trigger" data-demo-trigger="brush">
            👋 ${trDemo('brush')}
          </button>
          <button type="button" class="demo-btn demo-btn-reset" data-demo-trigger="reset">
            ↺ ${trDemo('reset')}
          </button>
        </div>
      </div>
    </div>
  `;

  const toggleBtn = demoBarEl.querySelector('[data-demo-toggle]');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      isCollapsed = !isCollapsed;
      renderDemoToolbar();
    });
  }

  const sceneSelect = demoBarEl.querySelector('[data-demo-scene]');
  if (sceneSelect) {
    sceneSelect.addEventListener('change', (e) => {
      jumpToScene(e.target.value);
    });
  }

  const loadSlider = demoBarEl.querySelector('[data-demo-slider]');
  if (loadSlider) {
    loadSlider.addEventListener('input', (e) => {
      const val = Math.max(0, Math.min(10, parseFloat(e.target.value) || 0));
      const badge = demoBarEl.querySelector('[data-demo-slider-val]');
      const topBadge = demoBarEl.querySelector('[data-demo-load-readout]');
      if (badge) badge.textContent = val.toFixed(1);
      if (topBadge) topBadge.textContent = `${trDemo('load')} ${val.toFixed(1)}`;
      busApi.emit('demo:set-load', { load: val });
      stateApi.set({ load: val });
    });
  }

  demoBarEl.querySelectorAll('[data-demo-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetPreset = btn.dataset.demoPreset;
      if (typeof stateApi.applyPreset === 'function') {
        stateApi.applyPreset(targetPreset);
      }
      if (targetPreset === 'calm') {
        busApi.emit('demo:set-load', { load: 1.5 });
        stateApi.set({ load: 1.5 });
      }
      renderDemoToolbar();
    });
  });

  demoBarEl.querySelectorAll('[data-demo-trigger]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.demoTrigger;
      if (kind === 'startle') {
        busApi.emit('fx:startle', { source: 'demo', pan: -0.65, intensity: 1.0 });
        busApi.emit('audio:cue', { id: 'dogBark', captionKey: 'dogBark' });
      } else if (kind === 'glare') {
        busApi.emit('fx:glare-flash', { x: 0.52, y: 0.3, intensity: 0.14 });
        busApi.emit('audio:cue', { id: 'glareAfterimage', captionKey: 'glareAfterimage' });
      } else if (kind === 'overload') {
        const curEnergy = stateApi.get()?.energy ?? 0;
        busApi.emit('demo:set-load', { load: 9.0 });
        stateApi.set({ load: 9.0, energy: Math.max(curEnergy, 2.5) });
        busApi.emit('fx:play', { id: 'sway', intensity: 1.0, ms: 5500 });
      } else if (kind === 'brush') {
        brushSide = brushSide === 'left' ? 'right' : 'left';
        busApi.emit('fx:tactile-brush', { side: brushSide });
      } else if (kind === 'reset') {
        busApi.emit('demo:set-load', { load: null });
        if (typeof stateApi.setSomatic === 'function') {
          stateApi.setSomatic({
            coveringEars: false,
            eyesClosed: false,
            steppedAside: false,
            focusingListen: false,
            emergencyFade: false,
          });
        }
        stateApi.set({ load: 1.0, energy: 0 });
        busApi.emit('overload:recover', { via: 'quiet' });
      }
      syncSliderReadout();
    });
  });
}

function syncSliderReadout() {
  if (!demoBarEl || !isDemoMode()) return;
  const snap = stateApi.get();
  const load = Number(snap?.load ?? 1);
  const slider = demoBarEl.querySelector('[data-demo-slider]');
  if (slider && document.activeElement !== slider) {
    slider.value = String(load);
  }
  const badge = demoBarEl.querySelector('[data-demo-slider-val]');
  if (badge) badge.textContent = load.toFixed(1);
  const topBadge = demoBarEl.querySelector('[data-demo-load-readout]');
  if (topBadge) topBadge.textContent = `${trDemo('load')} ${load.toFixed(1)}`;
}

export function init({ bus, state, i18n, engine } = {}) {
  if (bus) busApi = bus;
  if (state) stateApi = state;
  if (i18n) i18nApi = i18n;
  if (engine) engineApi = engine;

  if (!isDemoMode()) {
    return { active: false };
  }

  injectDemoStyles();
  demoBarEl = document.getElementById('ui-demo-bar');
  if (!demoBarEl && typeof document !== 'undefined') {
    const uiLayer = document.getElementById('layer-ui');
    if (uiLayer) {
      demoBarEl = document.createElement('div');
      demoBarEl.id = 'ui-demo-bar';
      uiLayer.appendChild(demoBarEl);
    }
  }

  if (initialized) {
    renderDemoToolbar();
    return { active: true, renderDemoToolbar };
  }
  initialized = true;

  unsubscribers.push(
    busApi.on('scene:enter', () => {
      renderDemoToolbar();
    })
  );

  unsubscribers.push(
    busApi.on('load:changed', () => {
      syncSliderReadout();
    })
  );

  unsubscribers.push(
    busApi.on('settings:changed', () => {
      renderDemoToolbar();
    })
  );

  if (typeof stateApi.subscribe === 'function') {
    unsubscribers.push(
      stateApi.subscribe((snap, prev) => {
        if (snap?.lang !== prev?.lang || snap?.sceneId !== prev?.sceneId) {
          renderDemoToolbar();
        } else {
          syncSliderReadout();
        }
      })
    );
  }

  renderDemoToolbar();
  return { active: true, renderDemoToolbar, destroy };
}

export function destroy() {
  while (unsubscribers.length) {
    const off = unsubscribers.pop();
    off?.();
  }
  if (demoBarEl) {
    demoBarEl.hidden = true;
    demoBarEl.innerHTML = '';
  }
  initialized = false;
}

export default {
  isDemoMode,
  init,
  destroy,
};
