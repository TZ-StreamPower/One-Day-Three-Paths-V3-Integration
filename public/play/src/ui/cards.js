/**
 * Dani mini-browser modal card system (src/ui/cards.js).
 * Every modal uses the warm cream sticker window with lilac 3-dot titlebar.
 * Strictly supports <= 2-tap inspection & close, Escape key, and focus management.
 */

import { emit } from '../core/bus.js';
import {
  get as getState,
  set as setState,
  applyPreset,
  updateSetting,
  toggleItem,
  toggleEquipped,
  setSomatic,
  logSomaticStrategy,
} from '../core/state.js';
import { t, getUi, getFact, getLang } from '../core/i18n.js';
import { SKIN_TONES } from '../hands.js';

let modalRoot = null;
let currentCloseFn = null;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Translate with graceful fallback: use the bilingual UI key when WP1 content provides it,
 * otherwise fall back to inline en-GB / zh-CN strings so the UI never shows raw keys.
 */
export function tr(key, en, zh) {
  const v = t(key);
  if (typeof v === 'string' && v !== key) return v;
  return getLang() === 'zh-CN' ? (zh ?? en) : en;
}

function getBodyReactionsPlugin() {
  try {
    return window.__UCL_EAST_GAME__?.plugins?.bodyReactions || null;
  } catch {
    return null;
  }
}

export function closeModal() {
  if (!modalRoot) return;
  modalRoot.innerHTML = '';
  const cb = currentCloseFn;
  currentCloseFn = null;
  emit('panel:toggle', { open: false });
  if (typeof cb === 'function') cb();
}

export function isModalOpen() {
  return Boolean(modalRoot && modalRoot.children.length > 0);
}

/**
 * Open a Dani mini-browser styled modal window.
 * Clicking backdrop, close button, or pressing Esc closes immediately (1 tap back).
 */
function stripLeadingIcons(text) {
  return String(text ?? '')
    .replace(/^[\p{Extended_Pictographic}\p{Emoji_Presentation}\u2600-\u27BF\uFE0F\u200D\s]+/gu, '')
    .trim();
}

export function openWindowCard({ title, bodyHtml, onMount, onClose, closeLabel }) {
  if (!modalRoot) modalRoot = document.getElementById('ui-modal-root');
  if (!modalRoot) return;

  const cleanTitle = stripLeadingIcons(title) || String(title ?? '');
  currentCloseFn = onClose || null;
  emit('panel:toggle', { open: true });

  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-modal-backdrop="1" role="dialog" aria-modal="true" aria-label="${esc(cleanTitle)}">
      <div class="sticker-window">
        <div class="window-bar">
          <span class="window-title">${esc(cleanTitle)}</span>
          <button type="button" class="window-close" data-modal-close="1" aria-label="${esc(closeLabel || t('panel.close'))}">×</button>
        </div>
        <div class="window-body">
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;

  const backdrop = modalRoot.querySelector('[data-modal-backdrop]');
  const closeBtn = modalRoot.querySelector('[data-modal-close]');

  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });
  closeBtn?.addEventListener('click', () => closeModal());
  modalRoot.querySelectorAll('[data-close-card]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal());
  });

  if (typeof onMount === 'function') {
    onMount(modalRoot.querySelector('.window-body'), closeModal);
  }
  closeBtn?.focus?.();
}

export function showFactCard(fact, { title, onBack } = {}) {
  if (!fact) return;
  const isToVerify = fact.status === 'to_verify';
  const badgeText = isToVerify ? t('panel.stillChecking') : t('panel.confirmedFact');
  const cardTitle = title || fact.title || badgeText;

  openWindowCard({
    title: cardTitle,
    bodyHtml: `
      <div class="fact-block ${isToVerify ? 'is-to-verify' : ''}" style="margin-top:0;">
        <span class="badge ${isToVerify ? 'badge-verify' : 'badge-confirmed'}">${esc(badgeText)}</span>
        <p style="margin:10px 0 0; font-weight:600;">${esc(fact.text || '')}</p>
        ${fact.source ? `<div class="fact-source">${esc(fact.source)}</div>` : ''}
      </div>
      <div style="display:flex; gap:8px; margin-top:16px;">
        ${
          typeof onBack === 'function'
            ? `<button type="button" class="btn btn-soft" data-fact-back="1">${esc(t('panel.back'))}</button>`
            : ''
        }
        <button type="button" class="btn btn-primary" style="flex:1;" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      </div>
    `,
    onMount: (body) => {
      body.querySelector('[data-fact-back]')?.addEventListener('click', () => {
        onBack?.();
      });
    },
  });
}

export function showHotspotCard(hotspot) {
  const fact = hotspot.factId ? getFact(hotspot.factId) : null;

  openWindowCard({
    title: hotspot.label || `#${hotspot.n}`,
    bodyHtml: `
      <p style="margin:0 0 16px; font-weight:600;">${esc(hotspot.text || '')}</p>
      <div class="cta-stack">
        ${
          fact
            ? `<button type="button" class="btn btn-lilac btn-block" data-hotspot-learn-more="1">📖 ${esc(t('panel.learnMore'))}</button>`
            : ''
        }
        <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      </div>
    `,
    onMount: (body) => {
      body.querySelector('[data-hotspot-learn-more]')?.addEventListener('click', () => {
        showFactCard(fact, {
          title: fact.title || hotspot.label,
          onBack: () => showHotspotCard(hotspot),
        });
      });
    },
  });
}

export function showInnerThoughtCard({ lines = [], hasChoices = true, onGoChoices, onClose } = {}) {
  const ui = getUi();
  const title = `💭 ${ui.hud?.innerTitle || t('panel.innerToggle')}`;
  const safeLines = Array.isArray(lines) && lines.length ? lines : [];

  openWindowCard({
    title,
    bodyHtml: `
      <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:16px;">
        ${safeLines.map((line) => `<p style="margin:0; font-weight:600;">${esc(line)}</p>`).join('')}
      </div>
      <div class="cta-stack">
        ${
          hasChoices
            ? `<button type="button" class="btn btn-warm btn-block" data-inner-to-choices="1">${esc(t('panel.goToChoices'))}</button>`
            : ''
        }
        <button type="button" class="btn ${hasChoices ? 'btn-soft' : 'btn-primary'} btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      </div>
    `,
    onMount: (body) => {
      body.querySelector('[data-inner-to-choices]')?.addEventListener('click', () => {
        onGoChoices?.();
      });
    },
    onClose,
  });
}

export function showHelpCard(helpCard, { onBack } = {}) {
  if (!helpCard) return;
  const items = Array.isArray(helpCard.items) ? helpCard.items : [];
  openWindowCard({
    title: helpCard.title || t('panel.helpBtn'),
    bodyHtml: `
      <ul class="resource-list" style="margin-bottom:14px;">
        ${items.map((item) => `<li class="resource-item">${esc(item)}</li>`).join('')}
      </ul>
      ${helpCard.source ? `<p class="fact-source" style="margin:0 0 14px;">${esc(helpCard.source)}</p>` : ''}
      <div style="display:flex; gap:8px;">
        ${
          typeof onBack === 'function'
            ? `<button type="button" class="btn btn-soft" data-help-back="1">${esc(t('panel.back'))}</button>`
            : ''
        }
        <button type="button" class="btn btn-primary" style="flex:1;" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      </div>
    `,
    onMount: (body) => {
      body.querySelector('[data-help-back]')?.addEventListener('click', () => {
        onBack?.();
      });
    },
  });
}

export function showWhatIfCard(whatIf, { onBack } = {}) {
  if (!whatIf) return;
  const ui = getUi();
  const title = whatIf.label || ui.hud?.whatIfBtn || t('panel.whatIfTitle');
  openWindowCard({
    title: `🔄 ${title}`,
    bodyHtml: `
      <div class="whatif-banner" style="margin-bottom:14px; gap:8px;">
        <strong>✨ ${esc(ui.hud?.whatIfActive || t('panel.whatIfOn'))}</strong>
        ${whatIf.narration ? `<p style="margin:0; font-weight:600;">${esc(whatIf.narration)}</p>` : ''}
        ${
          whatIf.dialogue
            ? `<div class="dialogue-box" style="margin-top:4px;"><p class="dialogue-line">${esc(whatIf.dialogue)}</p></div>`
            : ''
        }
      </div>
      <div style="display:flex; gap:8px;">
        ${
          typeof onBack === 'function'
            ? `<button type="button" class="btn btn-soft" data-whatif-back="1">${esc(t('panel.back'))}</button>`
            : ''
        }
        <button type="button" class="btn btn-primary" style="flex:1;" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      </div>
    `,
    onMount: (body) => {
      body.querySelector('[data-whatif-back]')?.addEventListener('click', () => {
        onBack?.();
      });
    },
  });
}

/**
 * Overload moment card: 3 classic recovery options (headphones / quiet spot / pause)
 * plus v2 somatic coping actions (cover ears / close eyes / step aside).
 * Nothing here is scored; every option simply helps the player slow things down.
 */
export function showOverloadCard(onRecovered) {
  const somaticChips = [
    { id: 'coverEars', icon: '🙉', label: tr('somatic.coverEars', 'Cover ears', '捂住耳朵'), via: 'headphones' },
    { id: 'closeEyes', icon: '😌', label: tr('somatic.closeEyes', 'Close eyes', '闭上眼睛'), via: 'quiet' },
    { id: 'stepAside', icon: '↔️', label: tr('somatic.stepAside', 'Step aside', '退到一边'), via: 'quiet' },
  ];

  openWindowCard({
    title: t('overload.title'),
    bodyHtml: `
      <p style="margin:0 0 14px; font-weight:600;">${esc(t('overload.body'))}</p>
      <div class="cta-stack">
        <button type="button" class="btn btn-warm btn-block" data-recover="headphones">🎧 ${esc(t('overload.optHeadphones'))}</button>
        <button type="button" class="btn btn-primary btn-block" data-recover="quiet">🌿 ${esc(t('overload.optQuiet'))}</button>
        <button type="button" class="btn btn-lilac btn-block" data-recover="pause">⏸ ${esc(t('overload.optPause'))}</button>
      </div>
      <p class="somatic-heading">${esc(tr('somatic.title', 'Body coping actions', '身体应对动作'))}</p>
      <div class="somatic-chip-row">
        ${somaticChips
          .map(
            (c) =>
              `<button type="button" class="somatic-chip" data-somatic-recover="${c.id}" data-via="${c.via}"><span aria-hidden="true">${c.icon}</span><span>${esc(c.label)}</span></button>`
          )
          .join('')}
      </div>
    `,
    onMount: (body, close) => {
      body.querySelectorAll('[data-recover]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const via = btn.dataset.recover;
          if (via === 'headphones' && !getState().equipped?.headphones) {
            toggleEquipped('headphones');
          }
          setState({ load: Math.max(2, (getState().load ?? 7) - 3) });
          emit('overload:recover', { via });
          close();
          if (typeof onRecovered === 'function') onRecovered(via);
        });
      });

      body.querySelectorAll('[data-somatic-recover]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const action = btn.dataset.somaticRecover;
          const via = btn.dataset.via || 'quiet';
          const plugin = getBodyReactionsPlugin();
          const setterName = {
            coverEars: 'setCoveringEars',
            closeEyes: 'setEyesClosed',
            stepAside: 'setSteppedAside',
          }[action];

          if (plugin && typeof plugin[setterName] === 'function') {
            plugin[setterName](true);
          } else {
            const flag = { coverEars: 'coveringEars', closeEyes: 'eyesClosed', stepAside: 'steppedAside' }[action];
            setSomatic({ [flag]: true });
            logSomaticStrategy(action, getState().sceneId);
            emit('somatic:action', { action, active: true });
          }

          setState({ load: Math.max(2, (getState().load ?? 7) - 2) });
          emit('overload:recover', { via });
          close();
          if (typeof onRecovered === 'function') onRecovered(via);
        });
      });
    },
  });
}

/**
 * "I'm uncomfortable" breather panel: all effects have already begun fading (<=200 ms) and the game is paused.
 * One tap to switch to Calm, resume, or open settings.
 */
export function showBreatherModal({ onSwitchCalm, onResume, onSettings } = {}) {
  let handled = false;
  const finish = (cb) => {
    handled = true;
    cb?.();
  };

  openWindowCard({
    title: `🌿 ${tr('uncomfortable.title', 'Take a breather', '歇一会儿')}`,
    closeLabel: tr('uncomfortable.resume', 'Resume', '继续体验'),
    bodyHtml: `
      <p style="margin:0 0 16px; font-weight:600;">${esc(
        tr(
          'uncomfortable.body',
          'All sound and visual effects have faded out and paused. Take your time — there is no rush.',
          '所有声音和画面效果已暂停并淡出。你可以慢慢休息，不需要赶时间。'
        )
      )}</p>
      <div class="cta-stack">
        <button type="button" class="btn btn-primary btn-block" data-breather="calm">🍃 ${esc(tr('uncomfortable.switchCalm', 'Switch to Calm mode', '切换到平静模式'))}</button>
        <button type="button" class="btn btn-warm btn-block" data-breather="resume">▶ ${esc(tr('uncomfortable.resume', 'Resume', '继续体验'))}</button>
        <button type="button" class="btn btn-lilac btn-block" data-breather="settings">⚙ ${esc(tr('uncomfortable.openSettings', 'Adjust settings', '调整感官设置'))}</button>
      </div>
    `,
    onMount: (body, close) => {
      body.querySelector('[data-breather="calm"]')?.addEventListener('click', () => {
        finish(onSwitchCalm);
        close();
      });
      body.querySelector('[data-breather="resume"]')?.addEventListener('click', () => {
        finish(onResume);
        close();
      });
      body.querySelector('[data-breather="settings"]')?.addEventListener('click', () => {
        finish(onSettings);
        close();
      });
    },
    onClose: () => {
      // Backdrop / x / Esc: treat as a plain resume so the player is never trapped in the paused state
      if (!handled) onResume?.();
    },
  });
}

export function showLoadStatusCard() {
  const s = getState();
  const band = s.loadBand || 'calm';
  const bandLabel = t(`topbar.bands.${band}`);
  const isZh = getLang() === 'zh-CN';
  const desc = isZh
    ? '这个圆环只表示此刻的环境感官强度（平静 / 较吵 / 过载时刻），不是分数，也没有好坏之分。你可以随时开启「平静」模式或暂停。'
    : 'This ring shows how intense the sensory environment feels right now (Calm / Busy / Overload moment). It is not a score and never judges your choices.';

  openWindowCard({
    title: bandLabel,
    bodyHtml: `
      <p style="margin:0 0 14px;">${esc(desc)}</p>
      <p style="margin:0 0 14px; font-size:var(--text-sm); color:var(--ink-soft); font-weight:700;">${esc(t('disclaimer'))}</p>
      <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
    `,
  });
}

/**
 * Built-in fallback sensory & sound settings window (used until WP3 settings-view.js mounts).
 */
export function showFallbackSettingsCard() {
  const renderBody = (container) => {
    const s = getState();
    const presets = ['calm', 'light', 'standard', 'dramatic'];
    const isZh = getLang() === 'zh-CN';

    container.innerHTML = `
      <p style="margin:0 0 10px; font-size:var(--text-sm); color:var(--ink-soft); font-weight:600;">
        ${esc(isZh ? '如果你容易晕动或对闪光敏感，请选择「平静」或关闭动态效果。' : 'If you are sensitive to motion or bright lights, choose Calm or turn effects off.')}
      </p>

      <div style="margin-bottom:14px;">
        <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">${esc(t('setup.presetLabel'))}</strong>
        <div class="preset-row">
          ${presets
            .map(
              (p) => `
            <button type="button" class="preset-btn" data-set-preset="${p}" aria-pressed="${s.settings.preset === p}">
              ${esc(t(`setup.presets.${p}`))}
            </button>
          `
            )
            .join('')}
        </div>
      </div>

      <div style="margin-bottom:14px;">
        <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">${esc(isZh ? '文本与可读性' : 'Text & readability')}</strong>
        <div class="cta-stack">
          <button type="button" class="pref-card" data-toggle-clear="1" aria-pressed="${Boolean(s.settings.text.clear)}">
            <span>${esc(t('topbar.clearText'))}</span>
            <span>${s.settings.text.clear ? '✓' : ''}</span>
          </button>
          <div class="resource-item" style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
            <span>${esc(isZh ? '字号大小' : 'Text size')}</span>
            <div style="display:flex; gap:6px;">
              ${[0.95, 1, 1.12]
                .map(
                  (sc, i) => `
                <button type="button" class="btn btn-sm ${Math.abs((s.settings.text.scale || 1) - sc) < 0.03 ? 'btn-warm' : ''}" data-text-scale="${sc}">
                  ${['A', 'A+', 'A++'][i]}
                </button>
              `
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>

      <div style="margin-bottom:14px;">
        <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">${esc(t('setup.skinLabel'))}</strong>
        <div class="swatch-row">
          ${SKIN_TONES.map(
            (tone) => `
            <button type="button" class="swatch-btn" data-skin="${tone.id}"
                    style="background:${tone.base};"
                    aria-label="${esc(tone.name)}"
                    aria-pressed="${(s.settings.skinTone ?? 1) === tone.id}"></button>
          `
          ).join('')}
        </div>
      </div>

      <div style="margin-bottom:14px;">
        <button type="button" class="pref-card" data-toggle-construction="1" aria-pressed="${Boolean(s.settings.volume.construction)}">
          <span>${esc(isZh ? '施工声音（默认关闭）' : 'Construction sounds (off by default)')}</span>
          <span>${s.settings.volume.construction ? '✓' : '—'}</span>
        </button>
      </div>

      <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.close'))}</button>
    `;

    container.querySelectorAll('[data-set-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyPreset(btn.dataset.setPreset);
        renderBody(container);
      });
    });
    container.querySelector('[data-toggle-clear]')?.addEventListener('click', () => {
      updateSetting('text.clear', !getState().settings.text.clear);
      renderBody(container);
    });
    container.querySelectorAll('[data-text-scale]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateSetting('text.scale', Number(btn.dataset.textScale));
        renderBody(container);
      });
    });
    container.querySelectorAll('[data-skin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        updateSetting('skinTone', Number(btn.dataset.skin));
        renderBody(container);
      });
    });
    container.querySelector('[data-toggle-construction]')?.addEventListener('click', () => {
      updateSetting('volume.construction', !getState().settings.volume.construction);
      renderBody(container);
    });
    container.querySelector('[data-close-card]')?.addEventListener('click', () => closeModal());
  };

  openWindowCard({
    title: t('topbar.settings'),
    bodyHtml: `<div data-settings-fallback="1"></div>`,
    onMount: (body) => {
      renderBody(body.querySelector('[data-settings-fallback]'));
    },
  });
}

/**
 * Scene 00 (home) fallback interactive popovers for Laptop (Checklist), Backpack (Items),
 * and Door/Coat (Departure time) when WP6 prologue.js is not mounted yet.
 */
export function showHomeActionCard(action, onDone) {
  const ui = getUi();
  const isZh = getLang() === 'zh-CN';

  if (action === 'openChecklist') {
    const itemsMap = ui.prologue?.checklistItems || {
      asq: isZh ? '在申请者支持问卷（ASQ）中告知 UCL（自愿）' : 'Inform UCL on the ASQ (optional)',
      askUCL: isZh ? '通过 askUCL 联系残障与神经多样性团队' : 'Contact Disability & Neurodiversity via askUCL',
      adjustments: isZh ? '咨询合理学业调整' : 'Ask about Reasonable Academic Adjustments',
      welcome: isZh ? '留意自闭症新生欢迎活动邀请' : 'Look for autism welcome event invite',
      quietWalk: isZh ? '找安静的时间先走一遍路线（如工作日 9:00 前）' : 'Do a practice walk before 9:00',
      stadiumCalendar: isZh ? '查看伦敦体育场活动日历' : 'Check London Stadium events calendar',
      uclGo: isZh ? '下载 UCL Go 应用' : 'Download UCL Go app',
      eduroam: isZh ? '提前设置好 eduroam Wi-Fi' : 'Set up eduroam Wi-Fi before arrival',
      firstRoom: isZh ? '确认第一节课的楼宇、教室编号和楼层' : 'Check first building, room and floor',
      saveReception: isZh ? '把前台 24 小时电话存进手机' : 'Save 24h reception numbers in phone',
      askLecturer: isZh ? '提前问老师课堂要求' : 'Ask lecturer ahead about class expectations',
    };

    const renderList = (el) => {
      const cl = getState().checklist;
      el.innerHTML = `
        <p style="margin:0 0 10px; font-size:var(--text-sm); color:var(--ink-soft);">
          ${esc(ui.prologue?.checklistSubtitle || (isZh ? '勾选对你有用的项目，也可以全不勾。' : 'Tick anything helpful — nothing is required.'))}
        </p>
        <div class="cta-stack" style="margin-bottom:14px;">
          ${Object.entries(itemsMap)
            .map(
              ([key, label]) => `
            <button type="button" class="pref-card" data-cl="${key}" aria-pressed="${Boolean(cl[key])}">
              <span>${esc(label)}</span>
              <span style="flex-shrink:0; font-size:18px;">${cl[key] ? '✓' : '○'}</span>
            </button>
          `
            )
            .join('')}
        </div>
        <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      `;
      el.querySelectorAll('[data-cl]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const k = btn.dataset.cl;
          const next = { ...getState().checklist, [k]: !getState().checklist[k] };
          setState({ checklist: next });
          renderList(el);
        });
      });
      el.querySelector('[data-close-card]')?.addEventListener('click', () => closeModal());
    };

    openWindowCard({
      title: ui.prologue?.checklistTitle || (isZh ? '到校之前清单' : 'Before you arrive'),
      bodyHtml: `<div data-home-cl="1"></div>`,
      onMount: (body) => renderList(body.querySelector('[data-home-cl]')),
      onClose: onDone,
    });
    return true;
  }

  if (action === 'openPack') {
    const itemKeys = ['headphones', 'sunglasses', 'snack', 'note'];
    const icons = { headphones: '🎧', sunglasses: '🕶️', snack: '🥤', note: '📝' };
    const renderBag = (el) => {
      const packed = getState().items;
      el.innerHTML = `
        <p style="margin:0 0 10px; font-size:var(--text-sm); color:var(--ink-soft);">
          ${esc(ui.prologue?.itemsSubtitle || t('setup.bagHint'))}
        </p>
        <div class="cta-stack" style="margin-bottom:14px;">
          ${itemKeys
            .map((id) => {
              const info = ui.prologue?.items?.[id] || ui.items?.[id] || { name: id, desc: '' };
              const active = packed.includes(id);
              return `
                <button type="button" class="bag-item" data-bag="${id}" aria-pressed="${active}">
                  <span>
                    <strong style="display:block;">${icons[id]} ${esc(info.name)}</strong>
                    <span style="font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">${esc(info.desc)}</span>
                  </span>
                  <span style="flex-shrink:0; font-size:18px;">${active ? '✓' : '+'}</span>
                </button>
              `;
            })
            .join('')}
        </div>
        <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      `;
      el.querySelectorAll('[data-bag]').forEach((btn) => {
        btn.addEventListener('click', () => {
          toggleItem(btn.dataset.bag);
          renderBag(el);
        });
      });
      el.querySelector('[data-close-card]')?.addEventListener('click', () => closeModal());
    };

    openWindowCard({
      title: ui.prologue?.itemsTitle || (isZh ? '收拾随身包' : 'Pack your bag'),
      bodyHtml: `<div data-home-bag="1"></div>`,
      onMount: (body) => renderBag(body.querySelector('[data-home-bag]')),
      onClose: onDone,
    });
    return true;
  }

  if (action === 'openDeparture') {
    const renderDep = (el) => {
      const dep = getState().departure;
      const opts = ui.prologue?.departureOptions || {
        early: isZh ? '9:00 前（较安静）' : 'Before 9:00 (quieter)',
        normal: isZh ? '常规时间（较繁忙）' : 'Standard time (busier)',
      };
      el.innerHTML = `
        <p style="margin:0 0 10px; font-size:var(--text-sm); color:var(--ink-soft);">
          ${esc(ui.prologue?.departureSubtitle || (isZh ? '这会影响第 1 章路上的人流密度。' : 'This changes how busy Chapter 1 feels.'))}
        </p>
        <div class="cta-stack" style="margin-bottom:14px;">
          <button type="button" class="pref-card" data-dep="early" aria-pressed="${dep === 'early'}">
            <span>🌅 ${esc(opts.early)}</span>
            <span>${dep === 'early' ? '✓' : ''}</span>
          </button>
          <button type="button" class="pref-card" data-dep="normal" aria-pressed="${dep === 'normal'}">
            <span>🕚 ${esc(opts.normal)}</span>
            <span>${dep === 'normal' ? '✓' : ''}</span>
          </button>
        </div>
        <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.gotIt'))}</button>
      `;
      el.querySelectorAll('[data-dep]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.dep;
          setState({ departure: val, density: val === 'early' ? 'quiet' : 'normal' });
          renderDep(el);
        });
      });
      el.querySelector('[data-close-card]')?.addEventListener('click', () => closeModal());
    };

    openWindowCard({
      title: ui.prologue?.departureTitle || (isZh ? '出发时间' : 'When will you leave?'),
      bodyHtml: `<div data-home-dep="1"></div>`,
      onMount: (body) => renderDep(body.querySelector('[data-home-dep]')),
      onClose: onDone,
    });
    return true;
  }

  return false;
}

export default {
  openWindowCard,
  closeModal,
  isModalOpen,
  showFactCard,
  showHotspotCard,
  showInnerThoughtCard,
  showHelpCard,
  showWhatIfCard,
  showOverloadCard,
  showBreatherModal,
  showLoadStatusCard,
  showFallbackSettingsCard,
  showHomeActionCard,
  tr,
};
