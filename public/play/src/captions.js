/**
 * Accessible Sound Captions Renderer (src/captions.js).
 *
 * Mounts into #layer-captions (aria-live="polite").
 * Guarantees every audio:cue and overload recovery has a clear, readable
 * bilingual caption so the entire experience works cleanly with sound muted.
 */

import { on as defaultOn } from './core/bus.js';
import { getUi as defaultGetUi, t as defaultT, getLang as defaultGetLang } from './core/i18n.js';

let busApi = { on: defaultOn };
let i18nApi = { getUi: defaultGetUi, t: defaultT, getLang: defaultGetLang };

let slotEl = null;
let initialized = false;
let activePills = []; // { key, text, icon, timerId }
const MAX_PILLS = 2;
const unsubscribers = [];

const FALLBACK_CAPTIONS = {
  'en-GB': {
    footsteps: 'Footsteps on the path',
    gateBeep: 'Ticket gate: soft beep',
    trayClatter: 'Nearby: trays clattering',
    dogBark: 'Nearby: a dog barking',
    siren: 'In the distance: an ambulance siren',
    crowdHum: 'Around you: crowd hum',
    crowdMurmur: 'Crowd voices nearby',
    lockerShut: 'Corridor: locker door shutting',
    lockerClatter: 'Corridor: locker door shutting',
    announcement: 'Station announcement',
    liftChime: 'Lift: gentle chime',
    ventHum: 'Indoors: soft ventilation hum',
    construction: 'Works area: distant low rumble',
    trainRail: 'Platforms: train rolling & clacking on rails',
    crowdShout: 'Around you: loud crowd voices calling',
    stationPA: 'Station PA: three-tone chime & announcement',
    stairsSteps: 'Stairs: dense footsteps up and down',
    excavatorWork: 'Behind the fence: excavator engine and works noise',
    maintenanceWork: 'Inside the barriers: scissor-lift hum and maintenance tools',
  },
  'zh-CN': {
    footsteps: '路上的脚步声',
    gateBeep: '闸机：轻声「滴」',
    trayClatter: '附近：餐盘碰撞声',
    dogBark: '附近：狗叫声',
    siren: '远处：救护车警笛声',
    crowdHum: '周围：人群嗡嗡声',
    crowdMurmur: '附近的人群交谈声',
    lockerShut: '走廊：储物柜门关上',
    lockerClatter: '走廊：储物柜门关上',
    announcement: '车站广播声',
    liftChime: '电梯：柔和提示音',
    ventHum: '室内：轻柔通风声',
    construction: '施工区：远处低沉声响',
    trainRail: '站台方向：列车压过铁轨的哐当轰鸣',
    crowdShout: '周围：嘈杂的人群交谈与呼喊声',
    stationPA: '车站广播：三音提示音与播报声',
    stairsSteps: '楼梯间：密集的上下踏步声',
    excavatorWork: '右侧围栏后：挖掘机轰鸣与施工声',
    maintenanceWork: '中庭围挡内：升降平台与维修施工声',
  },
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp3-caption-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp3-caption-styles';
  style.textContent = `
    .wp3-caption-pill {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      background: var(--ink, #2E2433);
      color: var(--paper, #FFF8EC);
      border: 2px solid var(--paper, #FFF8EC);
      border-radius: 999px;
      padding: 5px 13px;
      font-size: var(--text-xs, 13.5px);
      font-weight: 700;
      line-height: 1.4;
      box-shadow: 0 2px 0 rgba(46, 36, 51, 0.4);
      max-width: 94%;
      text-align: left;
      pointer-events: auto;
    }
    .wp3-caption-pill.is-recovery {
      background: #DDF2E7;
      color: #1A1320;
      border-color: var(--ink, #2E2433);
    }
    body.clear-text .wp3-caption-pill {
      background: #1A1320;
      color: #FFFDF8;
      border-color: #FFFDF8;
      font-size: var(--text-sm, 15px);
    }
    body.clear-text .wp3-caption-pill.is-recovery {
      background: #FFFDF8;
      color: #1A1320;
      border-color: #1A1320;
    }
  `;
  document.head.appendChild(style);
}

function resolveCaptionText({ id, captionKey, caption }) {
  const key = captionKey || id || '';
  const ui = i18nApi.getUi?.() || {};
  const lang = i18nApi.getLang?.() === 'zh-CN' ? 'zh-CN' : 'en-GB';

  // Prefer UI JSON localization if key exists so switching language renders correctly
  if (key && ui.captions?.[key]) return ui.captions[key];
  if (key) {
    const translated = i18nApi.t?.(`captions.${key}`);
    if (translated && translated !== `captions.${key}`) return translated;
  }
  if (key && FALLBACK_CAPTIONS[lang]?.[key]) return FALLBACK_CAPTIONS[lang][key];
  if (caption) return caption;
  return '';
}

function render() {
  if (!slotEl) return;
  slotEl.innerHTML = activePills
    .map(
      (p) => `
      <div class="wp3-caption-pill ${p.kind === 'recovery' ? 'is-recovery' : ''}" data-caption-id="${esc(p.id)}">
        <span>${esc(p.text)}</span>
      </div>
    `
    )
    .join('');
}

export function showCaption(text, { id = 'cue', icon = '🔊', kind = 'cue', durationMs = 5200 } = {}) {
  if (!slotEl || !text) return;

  // Replace existing pill with same id/text so repeated footsteps don't duplicate
  const existingIdx = activePills.findIndex((p) => p.id === id || p.text === text);
  if (existingIdx >= 0) {
    clearTimeout(activePills[existingIdx].timerId);
    activePills.splice(existingIdx, 1);
  }

  while (activePills.length >= MAX_PILLS) {
    const oldest = activePills.shift();
    clearTimeout(oldest.timerId);
  }

  const entry = { id, text, icon, kind, timerId: null };
  if (durationMs > 0) {
    entry.timerId = setTimeout(() => {
      const idx = activePills.indexOf(entry);
      if (idx >= 0) {
        activePills.splice(idx, 1);
        render();
      }
    }, durationMs);
  }

  activePills.push(entry);
  render();
}

export function clearCaptions() {
  for (const p of activePills) clearTimeout(p.timerId);
  activePills = [];
  if (slotEl) slotEl.innerHTML = '';
}

export function init({ bus, i18n } = {}) {
  if (initialized) return;
  initialized = true;

  if (bus) busApi = bus;
  if (i18n) i18nApi = i18n;

  slotEl = document.getElementById('layer-captions');
  injectStyles();

  unsubscribers.push(
    busApi.on('audio:cue', (detail = {}) => {
      const text = resolveCaptionText(detail);
      if (!text) return;
      const icon =
        detail.id === 'siren'
          ? '🚨'
          : detail.id === 'footsteps' || detail.id === 'stairsSteps'
          ? '👣'
          : detail.id === 'trainRail'
          ? '🚆'
          : detail.id === 'crowdShout'
          ? '🗣️'
          : detail.id === 'dogBark'
          ? '🐕'
          : detail.id === 'excavatorWork' || detail.id === 'maintenanceWork'
          ? '🚧'
          : detail.id === 'gateBeep' || detail.id === 'stationPA'
          ? '🔔'
          : '🔊';
      showCaption(text, { id: detail.id || 'cue', icon });
    })
  );

  unsubscribers.push(
    busApi.on('overload:recover', () => {
      const msg = i18nApi.t?.('overload.recovered') || 'You are back in a state where you can think clearly.';
      showCaption(msg, { id: 'recovered', icon: '🌿', kind: 'recovery', durationMs: 5800 });
    })
  );

  unsubscribers.push(
    busApi.on('scene:exit', () => {
      clearCaptions();
    })
  );

  return { init, showCaption, clearCaptions };
}

export function destroy() {
  clearCaptions();
  while (unsubscribers.length) {
    unsubscribers.pop()?.();
  }
  initialized = false;
}

export default {
  init,
  destroy,
  showCaption,
  clearCaptions,
};
