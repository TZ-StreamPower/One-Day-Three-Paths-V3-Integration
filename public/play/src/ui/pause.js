/**
 * Pause menu, My Day replay list & Mode switcher (src/ui/pause.js).
 */

import { get as getState, set as setState } from '../core/state.js';
import { t, getUi, getLang } from '../core/i18n.js';
import { MODE_ORDER, notifyParentExit, hubUrl } from '../modes.js';
import { openWindowCard, closeModal } from './cards.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openPauseMenu({ scenes, onSettings, onJumpScene, onSwitchMode, onRestart }) {
  setState({ paused: true });

  openWindowCard({
    title: t('pause.title'),
    bodyHtml: `
      <div class="cta-stack">
        <button type="button" class="btn btn-primary btn-block" data-p="resume">▶ ${esc(t('pause.resume'))}</button>
        <button type="button" class="btn btn-warm btn-block" data-p="myday">📖 ${esc(t('pause.myDay'))}</button>
        <button type="button" class="btn btn-lilac btn-block" data-p="settings">⚙ ${esc(t('pause.settings'))}</button>
        <button type="button" class="btn btn-block" data-p="modes">🧭 ${esc(t('pause.modes'))}</button>
        <button type="button" class="btn btn-soft btn-block" data-p="restart">↺ ${esc(t('pause.restart'))}</button>
        <!-- V3 Final Integration: back to the combined app (Guide · Play · Sensory Map · Community) -->
        <a class="btn btn-soft btn-block" data-p="home" href="${esc(hubUrl(''))}">🏠 ${esc(getLang() === 'zh-CN' ? 'UCL East 首页 · 地图 · 社区' : 'UCL East home · Map · Community')}</a>
        <button type="button" class="btn btn-soft btn-block" data-p="exit">← ${esc(t('pause.exitGuide'))}</button>
      </div>
    `,
    onMount: (body) => {
      body.querySelector('[data-p="resume"]')?.addEventListener('click', () => closeModal());
      body.querySelector('[data-p="myday"]')?.addEventListener('click', () => {
        openMyDayModal({ scenes, onJumpScene });
      });
      body.querySelector('[data-p="settings"]')?.addEventListener('click', () => {
        closeModal();
        onSettings?.();
      });
      body.querySelector('[data-p="modes"]')?.addEventListener('click', () => {
        openModeSwitcherModal({ onSwitchMode });
      });
      body.querySelector('[data-p="restart"]')?.addEventListener('click', () => {
        closeModal();
        onRestart?.();
      });
      body.querySelector('[data-p="exit"]')?.addEventListener('click', () => {
        notifyParentExit('pause-exit');
        closeModal();
        onRestart?.();
      });
    },
    onClose: () => {
      setState({ paused: false });
    },
  });
}

export function openMyDayModal({ scenes, onJumpScene }) {
  const s = getState();
  const ui = getUi();
  const byScene = new Map();
  for (const entry of s.log || []) {
    if (!byScene.has(entry.sceneId)) byScene.set(entry.sceneId, new Set());
    for (const tg of entry.tags || []) byScene.get(entry.sceneId).add(tg);
  }

  const listHtml = (scenes || [])
    .map((sc) => {
      const tags = [...(byScene.get(sc.id) || [])];
      const isCurrent = s.sceneId === sc.id;
      return `
        <button type="button" class="pref-card" data-jump-scene="${esc(sc.id)}" aria-pressed="${isCurrent}" style="flex-direction:column; align-items:flex-start; gap:6px;">
          <div style="display:flex; width:100%; justify-content:space-between; align-items:center; gap:8px;">
            <strong>${sc.order != null ? `${String(sc.order).padStart(2, '0')} · ` : ''}${esc(sc.title)}</strong>
            <span style="font-size:var(--text-xs); color:var(--teal-btn); font-weight:800;">${esc(sc.clock || '')}</span>
          </div>
          ${
            tags.length
              ? `<div class="result-tags">${tags.map((tg) => `<span class="badge badge-tag">${esc(ui.strategyLabels?.[tg] || t(`tags.${tg}`))}</span>`).join('')}</div>`
              : ''
          }
        </button>
      `;
    })
    .join('');

  openWindowCard({
    title: t('pause.myDay'),
    bodyHtml: `
      <p style="margin:0 0 10px; font-size:var(--text-sm); color:var(--ink-soft); font-weight:600;">
        ${esc(t('pause.noLogYet'))}
      </p>
      <div class="cta-stack" style="margin-bottom:14px;">
        ${listHtml}
      </div>
      <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.close'))}</button>
    `,
    onMount: (body) => {
      body.querySelectorAll('[data-jump-scene]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const targetId = btn.dataset.jumpScene;
          closeModal();
          onJumpScene?.(targetId);
        });
      });
    },
    onClose: () => {
      setState({ paused: false });
    },
  });
}

export function openModeSwitcherModal({ onSwitchMode }) {
  const currentMode = getState().mode;
  const buttonsHtml = MODE_ORDER.map(
    (m) => `
      <button type="button" class="pref-card" data-pick-mode="${m}" aria-pressed="${currentMode === m}" style="flex-direction:column; align-items:flex-start; gap:3px;">
        <strong>${esc(t(`modes.${m}.name`))}</strong>
        <span style="font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">${esc(t(`modes.${m}.desc`))}</span>
      </button>
    `
  ).join('');

  openWindowCard({
    title: t('pause.modes'),
    bodyHtml: `
      <div class="cta-stack" style="margin-bottom:14px;">
        ${buttonsHtml}
      </div>
      <button type="button" class="btn btn-soft btn-block" data-close-card="1">${esc(t('panel.close'))}</button>
    `,
    onMount: (body) => {
      body.querySelectorAll('[data-pick-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const modeId = btn.dataset.pickMode;
          closeModal();
          onSwitchMode?.(modeId);
        });
      });
    },
    onClose: () => {
      setState({ paused: false });
    },
  });
}

export default { openPauseMenu, openMyDayModal, openModeSwitcherModal };
