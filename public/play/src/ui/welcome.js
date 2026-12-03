/**
 * Welcome & Content Notice screen, Mandatory v2 Sound Calibration & Visual Preview screen,
 * One-screen Quick Setup, and Mini-game / Full-day Ending Card fallback (src/ui/welcome.js).
 */

import CONFIG from '../../config.js';
import { emit } from '../core/bus.js';
import {
  get as getState,
  set as setState,
  applyPreset,
  updateSetting,
  toggleItem,
  normalizePresetName,
} from '../core/state.js';
import { t, getUi, getLang } from '../core/i18n.js';
import { getModeConfig, notifyParentExit } from '../modes.js';
import { SKIN_TONES } from '../hands.js';

let screenRoot = null;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function tr(key, en, zh) {
  const v = t(key);
  if (typeof v === 'string' && v !== key) return v;
  return getLang() === 'zh-CN' ? (zh ?? en) : en;
}

function getPresetLabel(preset) {
  const ui = getUi();
  if (ui.settings?.presets?.[preset]) return ui.settings.presets[preset];
  if (preset === 'dramatic') {
    return tr('setup.presets.dramatic', 'Dramatic', '夸张');
  }
  return t(`setup.presets.${preset}`);
}

export function hideScreenOverlay() {
  if (!screenRoot) screenRoot = document.getElementById('ui-screen-root');
  if (screenRoot) screenRoot.innerHTML = '';
}

export function showWelcomeScreen({ modeId, onStart, onToggleLang }) {
  if (!screenRoot) screenRoot = document.getElementById('ui-screen-root');
  if (!screenRoot) return;

  const s = getState();
  const ui = getUi();
  const lang = getLang();
  const modeCfg = getModeConfig(modeId);
  const modeTitle = t(`modes.${modeCfg.id}.name`);
  const modeDesc = t(`modes.${modeCfg.id}.desc`);

  const guideQuote = ui.welcome?.guideQuote || t('welcome.lead');
  const noticeTitle = ui.contentNotice?.title || t('welcome.noticeTitle');
  const noticeBody =
    ui.contentNotice?.body ||
    tr(
      'contentNotice.body',
      'This experience includes louder sounds, bright light changes, camera sway, visual distortion, and physical-feeling visuals (such as eye redness or temple pressure cues, representing one possible physical feeling) that may cause dizziness or discomfort. You can click "I\'m uncomfortable", switch to Calm mode, mute sound, or pause at any time.',
      '本体验包含较大的声音、灯光变化、镜头摇晃、视觉变形，以及身体感受画面（如眼睛发红、头痛的视觉表现，仅代表一种可能的身体感受），可能引起头晕或不适。你可以随时点击「我不舒服」、切换到「平静」模式、静音或暂停。'
    );
  const disclaimer = ui.common?.everyAutisticPerson || t('disclaimer');
  const startSound = ui.contentNotice?.startSound || t('welcome.startSound');
  const startMuted = ui.contentNotice?.startMuted || t('welcome.startMuted');

  const selfTitle = ui.welcome?.audiences?.self?.title || t('welcome.audienceSelf');
  const selfSub =
    ui.welcome?.audiences?.self?.desc ||
    tr('welcome.audienceSelfSub', 'Defaults to Standard — adjust to suit your own sensory needs', '默认标准档，按你自己的感官偏好调整');
  const expTitle = ui.welcome?.audiences?.experience?.title || t('welcome.audienceExp');
  const expSub =
    ui.welcome?.audiences?.experience?.desc ||
    tr('welcome.audienceExpSub', 'Defaults to Dramatic after sound calibration', '默认夸张档，进入前可校准声音');

  screenRoot.innerHTML = `
    <div class="screen-overlay" role="region" aria-label="${esc(t('welcome.heading'))}">
      <div class="screen-inner">
        <div class="sticker-window">
          <div class="window-bar">
            <span class="window-title">UCL East · ${esc(modeTitle)}</span>
            <button type="button" class="btn btn-sm" data-welcome-lang="1" style="min-height:44px; min-width:44px; padding:4px 12px;">
              ${lang === 'en-GB' ? '中文' : 'EN'}
            </button>
          </div>
          <div class="window-body" style="display:flex; flex-direction:column; gap:10px;">
            <div>
              <h1 class="welcome-title" style="font-size:calc(22px * var(--text-scale));">${esc(t('welcome.heading'))}</h1>
              <p class="welcome-subtitle">${esc(modeDesc)}</p>
            </div>

            <p style="margin:0; font-size:var(--text-sm); font-weight:600;">${esc(guideQuote)}</p>

            <div class="notice-box" style="padding:10px 12px;">
              <strong>🔔 ${esc(noticeTitle)}</strong>
              <span>${esc(noticeBody)}</span>
            </div>

            <div>
              <strong style="display:block; margin-bottom:7px; font-size:var(--text-sm);">${esc(t('welcome.audiencePrompt'))}</strong>
              <div class="segment-row">
                <button type="button" class="pref-card" data-audience="self" aria-pressed="${s.audience === 'self'}" style="flex-direction:column; align-items:flex-start; gap:3px;">
                  <strong>${esc(selfTitle)}</strong>
                  <span style="font-size:12.5px; color:var(--ink-soft); font-weight:600;">${esc(selfSub)}</span>
                </button>
                <button type="button" class="pref-card" data-audience="experience" aria-pressed="${s.audience === 'experience'}" style="flex-direction:column; align-items:flex-start; gap:3px;">
                  <strong>${esc(expTitle)}</strong>
                  <span style="font-size:12.5px; color:var(--ink-soft); font-weight:600;">${esc(expSub)}</span>
                </button>
              </div>
            </div>

            <div class="cta-stack">
              <button type="button" class="btn btn-primary btn-block" data-start-sound="1">🔊 ${esc(startSound)}</button>
              <button type="button" class="btn btn-warm btn-block" data-start-muted="1">🔇 ${esc(startMuted)}</button>
            </div>

            <p style="margin:0; font-size:var(--text-xs); color:var(--ink-soft); font-weight:700; text-align:center;">
              ${esc(disclaimer)}
            </p>
          </div>
        </div>
      </div>
    </div>
  `;

  screenRoot.querySelector('[data-welcome-lang]')?.addEventListener('click', () => {
    onToggleLang?.();
  });

  screenRoot.querySelectorAll('[data-audience]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const aud = btn.dataset.audience;
      setState({ audience: aud });
      if (aud === 'self') {
        // Self NEVER defaults to dramatic
        if (normalizePresetName(getState().settings?.preset) === 'dramatic') {
          applyPreset('standard');
        }
      }
      showWelcomeScreen({ modeId, onStart, onToggleLang });
    });
  });

  screenRoot.querySelector('[data-start-sound]')?.addEventListener('click', () => {
    updateSetting('volume.muted', false);
    setState({ audioUnlocked: true });
    onStart?.({ muted: false });
  });

  screenRoot.querySelector('[data-start-muted]')?.addEventListener('click', () => {
    updateSetting('volume.muted', true);
    setState({ audioUnlocked: true });
    onStart?.({ muted: true });
  });
}

/**
 * Mandatory v2 Sound Calibration & Visual Preview screen before entering Dramatic preset.
 */
export function showCalibrationScreen({ modeId, onDone, onBack, onToggleLang }) {
  if (!screenRoot) screenRoot = document.getElementById('ui-screen-root');
  if (!screenRoot) return;

  let feedbackMsg = '';

  const render = () => {
    const s = getState();
    const ui = getUi();
    const lang = getLang();
    const cal = ui.calibration || {};
    const vol = Math.round((s.settings?.volume?.master ?? 0.5) * 100);

    const title = cal.title || tr('calibration.title', 'Sound calibration', '声音校准');
    const subtitle =
      cal.subtitle ||
      tr(
        'calibration.subtitle',
        'Before entering Dramatic mode, listen to the reference sounds and adjust your volume to a comfortable level.',
        '进入夸张档之前，请先试听参考声音并将设备音量调到舒适水平。'
      );
    const step1 = cal.step1 || tr('calibration.step1', 'Step 1: Listen to reference sound', '步骤 1：试听中等背景声');
    const step1Desc =
      cal.step1Desc ||
      tr('calibration.step1Desc', 'Plays a medium-level reference pink noise as an everyday baseline.', '播放一段中等响度的参考粉噪声，作为日常环境基准。');
    const playPink = cal.playPink || tr('calibration.playPink', 'Play reference sound', '播放参考声');
    const step2 = cal.step2 || tr('calibration.step2', 'Step 2: Preview loudest dramatic cue', '步骤 2：试听夸张档最响片段');
    const step2Desc =
      cal.step2Desc ||
      tr('calibration.step2Desc', 'Plays a short preview of the loudest cue in Dramatic mode (capped within safe limits).', '播放夸张档中最响事件的短预览（严格受安全上限保护）。');
    const playPeak = cal.playPeak || tr('calibration.playPeak', 'Preview loudest cue', '试听最响片段');
    const stopAudio = cal.stopAudio || tr('calibration.stopAudio', 'Stop preview', '停止试听');
    const volumeLabel = cal.volumeLabel || tr('calibration.volumeLabel', 'Master volume', '主音量');
    const tooLoud = cal.tooLoud || tr('calibration.tooLoud', 'Too loud — lower level', '太响了，自动调低');
    const tryIt = cal.tryIt || tr('calibration.tryIt', 'Try visual preview', '试一下画面效果');
    const confirmBtn = cal.confirmBtn || tr('calibration.confirmBtn', 'Confirm and continue', '确认并继续');
    const skipMuted = cal.skipMuted || tr('calibration.skipMuted', 'Continue muted', '静音跳过');

    screenRoot.innerHTML = `
      <div class="screen-overlay" role="region" aria-label="${esc(title)}">
        <div class="screen-inner">
          <div class="sticker-window">
            <div class="window-bar">
              <span class="window-title">${esc(title)}</span>
              <button type="button" class="btn btn-sm" data-calib-lang="1" style="min-height:44px; min-width:44px; padding:4px 12px;">
                ${lang === 'en-GB' ? '中文' : 'EN'}
              </button>
            </div>
            <div class="window-body" style="display:flex; flex-direction:column; gap:11px;">
              <p style="margin:0; font-size:var(--text-sm); font-weight:600;">${esc(subtitle)}</p>

              <div class="calibration-step">
                <strong>${esc(step1)}</strong>
                <p style="margin:4px 0 8px; font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">${esc(step1Desc)}</p>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm btn-primary" data-calib-play="pink">🔊 ${esc(playPink)}</button>
                  <button type="button" class="btn btn-sm btn-soft" data-calib-play="stop">⏹ ${esc(stopAudio)}</button>
                </div>
              </div>

              <div class="calibration-step">
                <strong>${esc(step2)}</strong>
                <p style="margin:4px 0 8px; font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">${esc(step2Desc)}</p>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                  <button type="button" class="btn btn-sm btn-warm" data-calib-play="peak">⚡ ${esc(playPeak)}</button>
                  <button type="button" class="btn btn-sm btn-lilac" data-calib-tryit="1">👁️ ${esc(tryIt)}</button>
                </div>
              </div>

              <div class="calibration-step">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                  <label for="calib-vol-slider" style="font-size:var(--text-sm); font-weight:800;">${esc(volumeLabel)}</label>
                  <span data-calib-vol-label="1" style="font-size:var(--text-sm); font-weight:800;">${vol}%</span>
                </div>
                <input id="calib-vol-slider" type="range" min="0" max="100" step="5" value="${vol}"
                       data-calib-vol="1" style="width:100%; min-height:44px; accent-color:var(--teal-btn);" />
                <button type="button" class="btn btn-sm btn-soft btn-block" data-calib-tooloud="1" style="margin-top:6px;">
                  🔉 ${esc(tooLoud)}
                </button>
                ${
                  feedbackMsg
                    ? `<p style="margin:6px 0 0; font-size:var(--text-xs); font-weight:700; color:var(--teal-btn);" role="status">${esc(feedbackMsg)}</p>`
                    : ''
                }
              </div>

              <div class="cta-stack">
                <button type="button" class="btn btn-primary btn-block" data-calib-confirm="1">✓ ${esc(confirmBtn)}</button>
                <div style="display:flex; gap:8px;">
                  <button type="button" class="btn btn-soft" data-calib-back="1">${esc(t('setup.backBtn'))}</button>
                  <button type="button" class="btn btn-warm" style="flex:1;" data-calib-muted="1">🔇 ${esc(skipMuted)}</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    screenRoot.querySelector('[data-calib-lang]')?.addEventListener('click', () => {
      emit('audio:calibrate-play', { kind: 'stop' });
      onToggleLang?.();
    });

    screenRoot.querySelectorAll('[data-calib-play]').forEach((btn) => {
      btn.addEventListener('click', () => {
        emit('audio:calibrate-play', { kind: btn.dataset.calibPlay });
      });
    });

    screenRoot.querySelector('[data-calib-tryit]')?.addEventListener('click', () => {
      emit('fx:play', { id: 'calibrationPreview', intensity: 0.75, ms: 2000 });
      emit('fx:glare-flash', { intensity: 0.65 });
    });

    const slider = screenRoot.querySelector('[data-calib-vol]');
    const volLabel = screenRoot.querySelector('[data-calib-vol-label]');
    slider?.addEventListener('input', () => {
      const v = Math.max(0, Math.min(1, Number(slider.value) / 100));
      updateSetting('volume.master', v);
      if (volLabel) volLabel.textContent = `${Math.round(v * 100)}%`;
    });

    screenRoot.querySelector('[data-calib-tooloud]')?.addEventListener('click', () => {
      emit('audio:calibrate-play', { kind: 'stop' });
      const curVol = getState().settings?.volume?.master ?? 0.5;
      if (curVol <= 0.15) {
        updateSetting('volume.muted', true);
        applyPreset('standard');
      } else {
        const lowered = Math.max(0.1, Number((curVol * 0.7).toFixed(2)));
        updateSetting('volume.master', lowered);
      }
      feedbackMsg =
        cal.tooLoudFeedback ||
        tr('calibration.tooLoudFeedback', 'Volume and intensity lowered for you.', '已为你自动调低音量与强度。');
      render();
    });

    screenRoot.querySelector('[data-calib-confirm]')?.addEventListener('click', () => {
      emit('audio:calibrate-play', { kind: 'stop' });
      setState({ calibrationDone: true });
      applyPreset('dramatic');
      onDone?.();
    });

    screenRoot.querySelector('[data-calib-muted]')?.addEventListener('click', () => {
      emit('audio:calibrate-play', { kind: 'stop' });
      updateSetting('volume.muted', true);
      setState({ calibrationDone: true });
      applyPreset('dramatic');
      onDone?.();
    });

    screenRoot.querySelector('[data-calib-back]')?.addEventListener('click', () => {
      emit('audio:calibrate-play', { kind: 'stop' });
      onBack?.();
    });
  };

  render();
}

export function showQuickSetupScreen({ modeId, onConfirm, onBack, onToggleLang, onNeedCalibration }) {
  if (!screenRoot) screenRoot = document.getElementById('ui-screen-root');
  if (!screenRoot) return;

  const s = getState();
  const ui = getUi();
  const lang = getLang();
  const isMini = getModeConfig(modeId).isMini;
  const presets = ['calm', 'light', 'standard', 'dramatic'];
  const curPreset = normalizePresetName(s.settings?.preset);
  const itemKeys = ['headphones', 'sunglasses', 'snack', 'note'];
  const icons = { headphones: '🎧', sunglasses: '🕶️', snack: '🥤', note: '📝' };
  const prefs = s.settings.preferences || { sound: false, light: false, change: false };

  const title = isMini ? (ui.miniMode?.quickSetupTitle || t('setup.title')) : t('setup.fullTitle');
  const goLabel = isMini ? (ui.miniMode?.startScene || t('setup.goBtn')) : t('setup.goBedroom');

  screenRoot.innerHTML = `
    <div class="screen-overlay" role="region" aria-label="${esc(title)}">
      <div class="screen-inner">
        <div class="sticker-window">
          <div class="window-bar">
            <span class="window-title">${esc(title)}</span>
            <button type="button" class="btn btn-sm" data-setup-lang="1" style="min-height:44px; min-width:44px; padding:4px 12px;">
              ${lang === 'en-GB' ? '中文' : 'EN'}
            </button>
          </div>
          <div class="window-body" style="display:flex; flex-direction:column; gap:14px;">
            <div>
              <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">${esc(t('setup.prefPrompt'))}</strong>
              <div class="pref-grid">
                <button type="button" class="pref-card" data-pref="sound" aria-pressed="${Boolean(prefs.sound)}">
                  <span>🔊 ${esc(t('setup.prefSound'))}</span>
                  <span>${prefs.sound ? '✓' : ''}</span>
                </button>
                <button type="button" class="pref-card" data-pref="light" aria-pressed="${Boolean(prefs.light)}">
                  <span>☀️ ${esc(t('setup.prefLight'))}</span>
                  <span>${prefs.light ? '✓' : ''}</span>
                </button>
                <button type="button" class="pref-card" data-pref="change" aria-pressed="${Boolean(prefs.change)}">
                  <span>🔀 ${esc(t('setup.prefChange'))}</span>
                  <span>${prefs.change ? '✓' : ''}</span>
                </button>
              </div>
            </div>

            <div>
              <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">${esc(t('setup.presetLabel'))}</strong>
              <div class="preset-row">
                ${presets
                  .map(
                    (p) => `
                  <button type="button" class="preset-btn" data-preset="${p}" aria-pressed="${curPreset === p}">
                    ${esc(getPresetLabel(p))}
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>

            ${
              isMini
                ? `
              <div>
                <strong style="display:block; margin-bottom:4px; font-size:var(--text-sm);">${esc(t('setup.bagLabel'))}</strong>
                <p style="margin:0 0 8px; font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">${esc(t('setup.bagHint'))}</p>
                <div class="pref-grid">
                  ${itemKeys
                    .map((id) => {
                      const active = s.items.includes(id);
                      const info = ui.prologue?.items?.[id] || ui.items?.[id] || { name: id, desc: '' };
                      return `
                        <button type="button" class="bag-item" data-bag-item="${id}" aria-pressed="${active}">
                          <span>
                            <strong style="display:block;">${icons[id]} ${esc(info.name)}</strong>
                            <span style="font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">${esc(info.desc)}</span>
                          </span>
                          <span style="font-size:18px;">${active ? '✓' : '+'}</span>
                        </button>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `
                : `
              <div>
                <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">${esc(t('setup.skinLabel'))}</strong>
                <div class="swatch-row">
                  ${SKIN_TONES.map(
                    (tone) => `
                    <button type="button" class="swatch-btn" data-skin-tone="${tone.id}"
                            style="background:${tone.base};"
                            aria-label="${esc(tone.name)}"
                            aria-pressed="${(s.settings.skinTone ?? 1) === tone.id}"></button>
                  `
                  ).join('')}
                </div>
              </div>
            `
            }

            <div style="display:flex; gap:8px;">
              <button type="button" class="btn btn-soft" data-setup-back="1">${esc(t('setup.backBtn'))}</button>
              <button type="button" class="btn btn-primary" style="flex:1;" data-setup-go="1">${esc(goLabel)} ›</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  screenRoot.querySelector('[data-setup-lang]')?.addEventListener('click', () => onToggleLang?.());
  screenRoot.querySelector('[data-setup-back]')?.addEventListener('click', () => onBack?.());
  screenRoot.querySelector('[data-setup-go]')?.addEventListener('click', () => {
    hideScreenOverlay();
    onConfirm?.();
  });

  screenRoot.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const picked = btn.dataset.preset;
      const curState = getState();
      if (picked === 'dramatic' && !curState.calibrationDone && !curState.settings?.volume?.muted) {
        if (typeof onNeedCalibration === 'function') {
          onNeedCalibration();
          return;
        }
        showCalibrationScreen({
          modeId,
          onToggleLang,
          onBack: () => showQuickSetupScreen({ modeId, onConfirm, onBack, onToggleLang, onNeedCalibration }),
          onDone: () => showQuickSetupScreen({ modeId, onConfirm, onBack, onToggleLang, onNeedCalibration }),
        });
        return;
      }
      applyPreset(picked);
      showQuickSetupScreen({ modeId, onConfirm, onBack, onToggleLang, onNeedCalibration });
    });
  });

  screenRoot.querySelectorAll('[data-pref]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.pref;
      const nextVal = !getState().settings.preferences?.[k];
      updateSetting(`preferences.${k}`, nextVal);
      if (k === 'sound' && nextVal) {
        updateSetting('effects.ripple.intensity', 0.85);
        updateSetting('effects.babble.intensity', 0.8);
      } else if (k === 'light' && nextVal) {
        updateSetting('effects.glare.intensity', 0.85);
      }
      showQuickSetupScreen({ modeId, onConfirm, onBack, onToggleLang, onNeedCalibration });
    });
  });

  screenRoot.querySelectorAll('[data-bag-item]').forEach((btn) => {
    btn.addEventListener('click', () => {
      toggleItem(btn.dataset.bagItem);
      showQuickSetupScreen({ modeId, onConfirm, onBack, onToggleLang, onNeedCalibration });
    });
  });

  screenRoot.querySelectorAll('[data-skin-tone]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateSetting('skinTone', Number(btn.dataset.skinTone));
      showQuickSetupScreen({ modeId, onConfirm, onBack, onToggleLang, onNeedCalibration });
    });
  });
}

export function showEndingCardScreen({ modeId, scenes, onRetry, onPlayFull, onToggleLang }) {
  if (!screenRoot) screenRoot = document.getElementById('ui-screen-root');
  if (!screenRoot) return;

  const s = getState();
  const ui = getUi();
  const lang = getLang();
  const isMini = getModeConfig(modeId).isMini;

  const title = isMini
    ? ui.miniMode?.miniEndingTitle || t('ending.miniTitle')
    : ui.ending?.homeTitle || t('ending.fullTitle');
  const closing = ui.ending?.homeBody || t('ending.closingLine');
  const disclaimer = ui.common?.everyAutisticPerson || t('disclaimer');

  // Gather unique strategy tags used across the scenes in this run
  const modeSceneIds = new Set((scenes || []).map((sc) => sc.id));
  const usedTags = new Set();
  for (const entry of s.log || []) {
    if (!isMini || modeSceneIds.has(entry.sceneId)) {
      for (const tg of entry.tags || []) usedTags.add(tg);
    }
  }

  // Gather "What people around you can do" items from the played scenes
  const helpItems = [];
  for (const sc of scenes || []) {
    if (sc.helpCard?.items) {
      for (const item of sc.helpCard.items) {
        if (!helpItems.includes(item)) helpItems.push(item);
      }
    }
  }

  const feedbackHtml = CONFIG.feedbackUrl
    ? `<a class="btn btn-lilac btn-block" href="${esc(CONFIG.feedbackUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('ending.feedbackBtn'))}</a>`
    : '';

  screenRoot.innerHTML = `
    <div class="screen-overlay" role="region" aria-label="${esc(title)}">
      <div class="screen-inner">
        <div class="sticker-window">
          <div class="window-bar">
            <span class="window-title">${esc(title)}</span>
            <button type="button" class="btn btn-sm" data-end-lang="1" style="min-height:44px; min-width:44px; padding:4px 12px;">
              ${lang === 'en-GB' ? '中文' : 'EN'}
            </button>
          </div>
          <div class="window-body" style="display:flex; flex-direction:column; gap:14px;">
            <p style="margin:0; font-weight:700;">${esc(closing)}</p>

            <div>
              <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">${esc(t('ending.strategiesTitle'))}</strong>
              ${
                usedTags.size
                  ? `<div class="result-tags">${[...usedTags].map((tg) => `<span class="badge badge-tag">${esc(ui.strategyLabels?.[tg] || t(`tags.${tg}`))}</span>`).join('')}</div>`
                  : `<p style="margin:0; font-size:var(--text-sm); color:var(--ink-soft);">${esc(t('pause.noLogYet'))}</p>`
              }
            </div>

            ${
              helpItems.length
                ? `
              <div>
                <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">${esc(t('ending.helpTitle'))}</strong>
                <ul class="resource-list">
                  ${helpItems.slice(0, 6).map((h) => `<li class="resource-item">${esc(h)}</li>`).join('')}
                </ul>
              </div>
            `
                : ''
            }

            <div class="cta-stack">
              <button type="button" class="btn btn-warm btn-block" data-end-retry="1">↺ ${esc(t('ending.tryAgain'))}</button>
              ${
                isMini
                  ? `<button type="button" class="btn btn-primary btn-block" data-end-full="1">🌟 ${esc(t('ending.playFull'))}</button>`
                  : ''
              }
              ${feedbackHtml}
              <button type="button" class="btn btn-soft btn-block" data-end-guide="1">← ${esc(t('ending.backGuide'))}</button>
            </div>

            <p style="margin:0; font-size:var(--text-xs); color:var(--ink-soft); text-align:center; font-weight:600;">
              ${esc(disclaimer)}<br/>${esc(t('ending.privacyNote'))}
            </p>
          </div>
        </div>
      </div>
    </div>
  `;

  screenRoot.querySelector('[data-end-lang]')?.addEventListener('click', () => onToggleLang?.());
  screenRoot.querySelector('[data-end-retry]')?.addEventListener('click', () => {
    hideScreenOverlay();
    onRetry?.();
  });
  screenRoot.querySelector('[data-end-full]')?.addEventListener('click', () => {
    hideScreenOverlay();
    onPlayFull?.();
  });
  screenRoot.querySelector('[data-end-guide]')?.addEventListener('click', () => {
    notifyParentExit('ending-back');
    hideScreenOverlay();
    onRetry?.();
  });
}

export default {
  hideScreenOverlay,
  showWelcomeScreen,
  showCalibrationScreen,
  showQuickSetupScreen,
  showEndingCardScreen,
};
