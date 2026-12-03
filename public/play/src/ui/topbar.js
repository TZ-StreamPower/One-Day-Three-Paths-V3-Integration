/**
 * Top bar & floating scene subbar (src/ui/topbar.js).
 * All buttons >= 44px touch target, accessible aria-pressed/aria-label,
 * non-numeric sensory load ring (Calm / Busy / Overload moment),
 * and permanent "I'm uncomfortable / 我不舒服" emergency breather button.
 */

import { emit } from '../core/bus.js';
import {
  get as getState,
  subscribe,
  applyPreset,
  updateSetting,
  toggleEquipped,
} from '../core/state.js';
import { t, getUi, getLang } from '../core/i18n.js';
import { setPhoneOverlay, getPhoneOverlay } from '../hands.js';

let topbarEl = null;
let subbarEl = null;
let callbacks = {};
let currentScene = null;
let lastNonCalmPreset = 'standard';

function getLoadOffset(load) {
  const r = 13;
  const circ = 2 * Math.PI * r;
  const frac = Math.max(0.12, Math.min(1, (load + 1) / 11));
  return { circ: circ.toFixed(1), offset: (circ * (1 - frac)).toFixed(1) };
}

function getUncomfortableLabel() {
  const ui = getUi();
  if (ui.uncomfortable?.button) return ui.uncomfortable.button;
  if (ui.breather?.button) return ui.breather.button;
  return getLang() === 'zh-CN' ? '我不舒服' : "I'm uncomfortable";
}

function getHeardLabel() {
  const ui = getUi();
  if (ui.voices?.heardButton) return ui.voices.heardButton;
  if (ui.topBar?.heard) return ui.topBar.heard;
  return getLang() === 'zh-CN' ? '听到的话' : 'Heard';
}

export function setCurrentSceneForTopbar(scene) {
  currentScene = scene;
  renderTopbar();
}

export function renderTopbar() {
  if (!topbarEl || !subbarEl) return;
  const s = getState();
  const lang = getLang();
  const isCalm = s.settings?.preset === 'calm';
  const isMuted = Boolean(s.settings?.volume?.muted);
  const isClear = Boolean(s.settings?.text?.clear);
  const band = s.loadBand || 'calm';
  const bandLabel = t(`topbar.bands.${band}`);
  const { circ, offset } = getLoadOffset(s.load ?? 1);

  const uncomfLabel = getUncomfortableLabel();

  // Streamlined 5-control topbar: Load Ring + Permanent "I'm uncomfortable" | Sound + Settings + Pause
  // (Calm mode, Clear Text, Resources, Language, Calibration & Accessibility live cleanly inside Settings/Pause)
  topbarEl.innerHTML = `
    <div class="topbar-row">
      <div class="topbar-group">
        <button type="button" class="load-ring-btn" data-band="${band}" data-tb="load"
                aria-label="${t('topbar.loadAria', { band: bandLabel })}"
                title="${t('topbar.loadAria', { band: bandLabel })}">
          <svg class="load-ring-svg" viewBox="0 0 36 36" aria-hidden="true">
            <circle class="load-ring-track" cx="18" cy="18" r="13"></circle>
            <circle class="load-ring-arc" cx="18" cy="18" r="13"
                    stroke-dasharray="${circ}" stroke-dashoffset="${offset}"></circle>
          </svg>
          <span class="load-ring-dot" aria-hidden="true"></span>
        </button>

        <button type="button" class="uncomfortable-btn" data-tb="uncomfortable"
                aria-label="${uncomfLabel}" title="${uncomfLabel}">
          <span aria-hidden="true">🌿</span>
          <span>${uncomfLabel}</span>
        </button>
      </div>

      <div class="topbar-group">
        <button type="button" class="tb-btn ${isMuted ? '' : 'is-active'}" data-tb="sound"
                aria-pressed="${!isMuted}"
                aria-label="${isMuted ? t('topbar.soundOff') : t('topbar.soundOn')}"
                title="${isMuted ? t('topbar.soundOff') : t('topbar.soundOn')}">
          ${
            isMuted
              ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>`
              : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/></svg>`
          }
        </button>

        <button type="button" class="tb-btn ${isCalm ? 'is-calm-active' : ''}" data-tb="settings"
                aria-label="${t('topbar.settings')}" title="${t('topbar.settings')}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>
        </button>

        <button type="button" class="tb-btn" data-tb="pause"
                aria-label="${t('topbar.pause')}" title="${t('topbar.pause')}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/></svg>
        </button>
      </div>
    </div>
  `;

  // Subbar: slim translucent scene pill + Heard log pill + quick gear chips when equipped
  if (!currentScene) {
    subbarEl.innerHTML = '';
  } else {
    const hasHp = s.items.includes('headphones');
    const hasSg = s.items.includes('sunglasses');
    const hpEquipped = Boolean(s.equipped?.headphones);
    const sgEquipped = Boolean(s.equipped?.sunglasses);
    const isHome = currentScene.id === 'home';
    const showHp = !isHome && (hasHp || hpEquipped);
    const showSg = !isHome && (hasSg || sgEquipped);
    const showPhoneBtn = !isHome && ['visit-3189', 'visit-3193', 'visit-3203', 'visit-3205'].includes(currentScene.id);

    const hpText = hpEquipped ? t('panel.gearOff') : t('panel.gearOn');
    const sgText = sgEquipped ? t('panel.gearOff') : t('panel.gearOn');
    const hpAria = `${t('items.headphones.name')}: ${hpText}`;
    const sgAria = `${t('items.sunglasses.name')}: ${sgText}`;
    const showHeardBtn = !isHome && s.settings?.voices?.showHeardEntry !== false;
    const heardLabel = getHeardLabel();

    subbarEl.innerHTML = `
      <div class="scene-pill" title="${currentScene.title || ''}">
        ${currentScene.clock ? `<span class="scene-pill-clock">${currentScene.clock}</span>` : ''}
        <span class="scene-pill-title">${currentScene.title || ''}</span>
      </div>
      <div class="gear-bar">
        ${
          showHeardBtn
            ? `<button type="button" class="gear-chip heard-chip" data-tb-heard="1" aria-label="${heardLabel}" title="${heardLabel}">💬 <span>${heardLabel}</span></button>`
            : ''
        }
        ${
          showHp
            ? `<button type="button" class="gear-chip" data-gear="headphones" aria-pressed="${hpEquipped}" aria-label="${hpAria}" title="${hpAria}">🎧 <span>${hpText}</span></button>`
            : ''
        }
        ${
          showSg
            ? `<button type="button" class="gear-chip" data-gear="sunglasses" aria-pressed="${sgEquipped}" aria-label="${sgAria}" title="${sgAria}">🕶️ <span>${sgText}</span></button>`
            : ''
        }
        ${
          showPhoneBtn
            ? `<button type="button" class="gear-chip" data-gear="phone" aria-pressed="${Boolean(getPhoneOverlay())}" aria-label="${t('panel.phoneMap')}" title="${t('panel.phoneMap')}">📱</button>`
            : ''
        }
      </div>
    `;
  }

  // Bind topbar events
  topbarEl.querySelectorAll('[data-tb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.tb;
      if (action === 'uncomfortable') {
        emit('emergency:uncomfortable', { source: 'topbar' });
      } else if (action === 'pause') callbacks.onPause?.();
      else if (action === 'sound') {
        const muted = !getState().settings?.volume?.muted;
        updateSetting('volume.muted', muted);
      } else if (action === 'calm') {
        const curPreset = getState().settings?.preset || 'standard';
        if (curPreset === 'calm') {
          applyPreset(lastNonCalmPreset || 'standard');
        } else {
          lastNonCalmPreset = curPreset;
          applyPreset('calm');
        }
      } else if (action === 'clear') {
        const nextClear = !getState().settings?.text?.clear;
        updateSetting('text.clear', nextClear);
      } else if (action === 'settings') {
        callbacks.onSettings?.();
      } else if (action === 'resources') {
        callbacks.onResources?.();
      } else if (action === 'lang') {
        callbacks.onToggleLang?.();
      } else if (action === 'load') {
        callbacks.onLoadInfo?.();
      }
    });
  });

  subbarEl.querySelector('[data-tb-heard]')?.addEventListener('click', () => {
    callbacks.onHeardLog?.();
  });

  subbarEl.querySelectorAll('[data-gear]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const gear = btn.dataset.gear;
      if (gear === 'headphones' || gear === 'sunglasses') {
        toggleEquipped(gear);
      } else if (gear === 'phone') {
        if (getPhoneOverlay()) {
          setPhoneOverlay(null);
        } else {
          const defaultTab =
            currentScene?.id === 'visit-3205'
              ? getState().checklist?.eduroam ? 'timetable' : 'error'
              : currentScene?.id === 'visit-3203' || currentScene?.id === 'visit-3193'
              ? 'timetable'
              : 'map';
          setPhoneOverlay(defaultTab);
        }
        renderTopbar();
      }
    });
  });
}

export function initTopbar(cbs = {}) {
  callbacks = cbs;
  topbarEl = document.getElementById('ui-topbar');
  subbarEl = document.getElementById('ui-subbar');
  subscribe(() => renderTopbar());
  renderTopbar();
  return { renderTopbar, setCurrentSceneForTopbar };
}

export default { initTopbar, renderTopbar, setCurrentSceneForTopbar };
