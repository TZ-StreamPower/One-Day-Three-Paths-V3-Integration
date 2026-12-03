/**
 * Full Sensory, Body Reactions, Audio & Accessibility Settings View v2 (src/ui/settings-view.js).
 *
 * Implements MASTER_SPEC_codex_prompt_v2.md §4.3, §4.5, §4.9:
 *  - Audience toggle ("My own settings" -> Standard / "Experience mode" -> Dramatic)
 *  - 3 Preference Cards ("Which of these feels closest to you?")
 *  - 5 Presets: Calm / Light / Standard / Dramatic / Custom (legacy 'strong' -> 'dramatic')
 *  - 11 individual effect toggles + 0-100% sliders + Press-and-Hold "Try it" previews
 *    (ripple, babble, glare, vignette, sway, startle, doubleVision, jostle, haze, haptics, density)
 *  - Dedicated Body Reactions section (P2b framed as "one possible physical feeling"):
 *    individual toggles for eyes, head, ears, body, fatigue, captions + "Try it" preview
 *  - Volume sliders (Master 50% default, Ambient, Events, Body sounds) + Construction (OFF by default)
 *  - "Re-run sound calibration" button
 *  - Text scale + Clear Text toggle + Hand skin tone swatches
 *  - Exports init(ctx) and open() matching WP2 engine.js plugin contract
 */

import defaultState from '../core/state.js';
import defaultI18n from '../core/i18n.js';
import defaultBus from '../core/bus.js';
import defaultHands from '../hands.js';
import { normalizePreset } from '../effects.config.js';
import { openWindowCard, closeModal } from './cards.js';
import { openResourcesModal } from './resources.js';
import * as effectsMod from '../effects.js';
import * as audioMod from '../audio.js';
import * as captionsMod from '../captions.js';

let stateApi = defaultState;
let i18nApi = defaultI18n;
let busApi = defaultBus;
let handsApi = defaultHands;
let engineApi = null;
let initialized = false;

const EFFECT_KEYS = [
  'ripple',
  'babble',
  'glare',
  'vignette',
  'sway',
  'startle',
  'doubleVision',
  'jostle',
  'haze',
  'haptics',
  'density',
];

const BODY_REACTION_KEYS = [
  'eyes',
  'head',
  'ears',
  'body',
  'fatigue',
  'captions',
];

const PRESET_KEYS = ['calm', 'light', 'standard', 'dramatic', 'custom'];

const DEFAULT_EFFECT_FALLBACKS = {
  ripple: { on: true, intensity: 0.65 },
  babble: { on: true, intensity: 0.6 },
  glare: { on: true, intensity: 0.6 },
  vignette: { on: true, intensity: 0.55 },
  sway: { on: true, intensity: 0.6 },
  startle: { on: true, intensity: 0.65 },
  doubleVision: { on: true, intensity: 0.55 },
  jostle: { on: true, intensity: 0.5 },
  haze: { on: true, intensity: 0.6 },
  haptics: { on: false, intensity: 0 },
  density: { on: true, intensity: 0.7 },
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectStyles() {
  if (typeof document === 'undefined' || document.getElementById('wp3-settings-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp3-settings-styles';
  style.textContent = `
    .wp3-settings-wrap {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .wp3-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .wp3-section-title {
      font-size: var(--text-sm, 15px);
      font-weight: 800;
      color: var(--ink, #2E2433);
      margin: 0;
    }
    .wp3-section-note {
      margin: 0;
      font-size: var(--text-xs, 13.5px);
      color: var(--ink-soft, #594B63);
      font-weight: 600;
      line-height: 1.45;
    }
    .wp3-preset-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 7px;
    }
    .wp3-effect-card {
      padding: 10px 12px;
      border-radius: 14px;
      border: 2px solid var(--ink, #2E2433);
      background: var(--paper-alt, #F4EAD6);
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .wp3-effect-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .wp3-effect-label {
      font-size: var(--text-sm, 15px);
      font-weight: 700;
      line-height: 1.35;
      flex: 1;
    }
    .wp3-effect-controls {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .wp3-range-wrap {
      flex: 1;
      min-width: 135px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .wp3-range {
      flex: 1;
      min-height: 36px;
      accent-color: var(--teal-btn, #22736E);
      cursor: pointer;
    }
    .wp3-pct {
      min-width: 40px;
      text-align: right;
      font-size: var(--text-xs, 13.5px);
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
    .wp3-toggle-pill {
      min-width: 58px;
      min-height: 44px;
      padding: 4px 10px;
      border-radius: 12px;
      border: 2px solid var(--ink, #2E2433);
      background: var(--paper, #FFF8EC);
      font-size: var(--text-xs, 13.5px);
      font-weight: 800;
      box-shadow: 0 2px 0 var(--ink, #2E2433);
    }
    .wp3-toggle-pill[aria-pressed="true"] {
      background: var(--calm, #9FC9B5);
    }
    .wp3-try-btn {
      min-height: 44px;
      padding: 6px 12px;
      border-radius: 12px;
      border: 2px solid var(--ink, #2E2433);
      background: var(--lilac, #D9D0F0);
      font-size: var(--text-xs, 13.5px);
      font-weight: 800;
      box-shadow: 0 2px 0 var(--ink, #2E2433);
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
    }
    .wp3-try-btn.is-holding {
      background: var(--marker, #F6CE2E);
      transform: translateY(1px);
    }
    .modal-backdrop.wp3-is-previewing {
      background: rgba(36, 28, 42, 0.06) !important;
      transition: background-color 0.2s ease;
    }
    .modal-backdrop.wp3-is-previewing .sticker-window {
      opacity: 0.18;
      transition: opacity 0.2s ease;
    }
  `;
  document.head.appendChild(style);
}

function getLabels() {
  const ui = i18nApi.getUi?.() || {};
  const isZh = i18nApi.getLang?.() === 'zh-CN';
  const s = ui.settings || {};
  const w = ui.welcome || {};
  return {
    isZh,
    title: s.title || (isZh ? '感官与显示设置' : 'Sensory & display settings'),
    calmNotice:
      s.calmNotice ||
      (isZh
        ? '如果你容易晕动或对闪光敏感，请选择「平静」或随时点顶部的「我不舒服」。'
        : 'If you are prone to motion sickness or sensitive to bright lights, choose Calm or tap "I\'m uncomfortable" at any time.'),
    audienceLabel: w.audienceLabel || (isZh ? '谁在游玩？' : 'Who is playing?'),
    audiences: {
      self: {
        title: w.audiences?.self?.title || (isZh ? '我自己的设置' : 'My own settings'),
        desc: w.audiences?.self?.desc || (isZh ? '默认标准档，按你自己的感受调整' : 'Defaults to Standard — adjust to suit your sensory needs'),
      },
      experience: {
        title: w.audiences?.experience?.title || (isZh ? '体验模式' : 'Experience mode'),
        desc: w.audiences?.experience?.desc || (isZh ? '默认夸张档，进入前可校准声音' : 'Defaults to Dramatic after sound calibration'),
      },
    },
    prefPrompt:
      w.preferencePrompt ||
      (isZh ? '哪一项最接近你的感受？（可选）' : 'Which of these feels closest to you? (Optional)'),
    prefs: {
      sound: w.preferences?.sound || (isZh ? '声音容易让我分心或感到吃力' : 'Sounds distract or overwhelm me'),
      light: w.preferences?.light || (isZh ? '强光和反光容易让我疲惫' : 'Bright lights and reflections tire me out'),
      change: w.preferences?.change || (isZh ? '突然的变化最难应对' : 'Sudden changes are the hardest part'),
    },
    presetsLabel: s.presetsLabel || (isZh ? '感官强度预设' : 'Presets'),
    presets: {
      calm: s.presets?.calm || (isZh ? '平静' : 'Calm'),
      light: s.presets?.light || (isZh ? '轻' : 'Light'),
      standard: s.presets?.standard || (isZh ? '标准' : 'Standard'),
      dramatic: s.presets?.dramatic || (isZh ? '夸张' : 'Dramatic'),
      custom: s.presets?.custom || (isZh ? '自定义' : 'Custom'),
    },
    effectsLabel: s.effectsLabel || (isZh ? '画面与动态效果' : 'Visual & motion effects'),
    effects: {
      ripple: s.effects?.ripple || (isZh ? '屏幕边缘声波涟漪' : 'Sound ripples at screen edge'),
      babble: s.effects?.babble || (isZh ? '重叠杂音气泡与轻度台词模糊' : 'Overlapping speech bubbles & mild line blur'),
      glare: s.effects?.glare || (isZh ? '高光溢出与玻璃反光' : 'Light bloom & glass reflections'),
      vignette: s.effects?.vignette || (isZh ? '高负荷暗角与外围模糊' : 'High-load vignette & edge blur'),
      sway: s.effects?.sway || (isZh ? '世界摇晃（标准 ≤6s / 夸张 ≤10s）' : 'World sway (Standard ≤6s / Dramatic ≤10s)'),
      startle: s.effects?.startle || (isZh ? '受惊抖动（突发声单次阻尼）' : 'Startle jolt (single damped impulse)'),
      doubleVision: s.effects?.doubleVision || (isZh ? '重影与色散偏移' : 'Double vision & colour shift'),
      jostle: s.effects?.jostle || (isZh ? '擦肩轻度位移' : 'Crowd brush nudge'),
      haze: s.effects?.haze || (isZh ? '暖色气味薄雾与图标' : 'Warm smell haze & icon'),
      haptics: s.effects?.haptics || (isZh ? '轻度触觉振动（默认关闭）' : 'Gentle vibration (off by default)'),
      density: s.effects?.density || (isZh ? '行人密度' : 'Crowd density'),
    },
    bodyReactionsLabel:
      s.bodyReactionsLabel ||
      (isZh ? '身体反应层（一种可能的身体感受）' : 'Body reactions (one possible physical feeling)'),
    bodyReactionsNote:
      s.bodyReactionsNote ||
      (isZh
        ? '这些画面是设计演绎，不代表每位自闭症学生，也不作医学判断。'
        : 'These visuals are a design interpretation — not every autistic person feels them, and they are not medical statements.'),
    bodyReactions: {
      eyes: s.bodyReactions?.eyes || (isZh ? '眼睛：眯眼、眨眼、血丝、余像' : 'Eyes: squinting, blinking, redness, afterimage'),
      head: s.bodyReactions?.head || (isZh ? '头部：太阳穴跳动、脑雾' : 'Head: temple throbbing, brain fog'),
      ears: s.bodyReactions?.ears || (isZh ? '耳朵：耳鸣涟漪与声音' : 'Ears: tinnitus ripples & tone'),
      body: s.bodyReactions?.body || (isZh ? '身体：心跳、呼吸、手抖、缩手' : 'Body: heartbeat, breathing, hand tremor, recoil'),
      fatigue: s.bodyReactions?.fatigue || (isZh ? '疲惫：眼皮沉重、视线略沉' : 'Fatigue: heavy eyelids, slight droop'),
      captions: s.bodyReactions?.captions || (isZh ? '显示身体感受文字' : 'Show physical-feeling captions'),
    },
    volumeLabel: s.volumeLabel || (isZh ? '声音' : 'Sound'),
    volume: {
      master: s.volume?.master || (isZh ? '总音量' : 'Master volume'),
      ambient: s.volume?.ambient || (isZh ? '环境声与失去过滤' : 'Ambient & crowd sound'),
      events: s.volume?.events || (isZh ? '事件提示音' : 'Sound cues'),
      body: s.volume?.body || (isZh ? '身体声音（心跳/呼吸/耳鸣）' : 'Body sounds (heartbeat/breathing/tinnitus)'),
      voices: s.volume?.voices || (isZh ? '说话人音量' : 'Speaker volume'),
      construction: s.volume?.construction || (isZh ? '重型施工声（默认关闭）' : 'Heavy construction sounds (off by default)'),
    },
    voicesLabel: s.voicesLabel || s.voices?.title || (isZh ? '环境人声（听到的对话与提示）' : 'Ambient voices (overheard speech)'),
    voicesNote:
      s.voicesNote ||
      s.voices?.note ||
      (isZh
        ? '「平静」预设保持人声清晰稀疏、不做拼接；关闭字幕仍可在「听到的话」查看文字记录。'
        : 'Calm preset keeps voices sparse and clear with no overlap; turning subtitles off still keeps full text in "What I heard".'),
    voices: {
      toggle: s.voices?.toggle || (isZh ? '环境人声' : 'Ambient voices'),
      densityLabel: s.voices?.densityLabel || (isZh ? '人声密度' : 'Voice density'),
      density: {
        low: s.voices?.density?.low || (isZh ? '低' : 'Low'),
        standard: s.voices?.density?.standard || (isZh ? '标准' : 'Standard'),
        high: s.voices?.density?.high || (isZh ? '高' : 'High'),
      },
      subtitleLabel: s.voices?.subtitleLabel || (isZh ? '声音字幕模式' : 'Voice subtitle mode'),
      subtitle: {
        en: s.voices?.subtitle?.en || (isZh ? '仅英文' : 'English only'),
        bilingual: s.voices?.subtitle?.bilingual || (isZh ? '英文+中文' : 'EN + 中文'),
        zh: s.voices?.subtitle?.zh || (isZh ? '仅中文' : '中文 only'),
        off: s.voices?.subtitle?.off || (isZh ? '关' : 'Off'),
      },
      showHeardEntry: s.voices?.showHeardEntry || (isZh ? '显示「听到的话」快捷入口' : 'Show "What I heard" entry button'),
      showUnwrittenNotes: s.voices?.showUnwrittenNotes || (isZh ? '显示不成文规则与俚语注释' : 'Show unwritten-rule & slang notes'),
      openHeardLog: s.voices?.openHeardLog || (isZh ? '打开听到的话记录' : 'Open What I Heard log'),
    },
    recalibrateBtn: s.recalibrateBtn || (isZh ? '声音校准' : 'Sound calibration'),
    contentNoticeBtn: isZh ? '内容与安全提示' : 'Content & safety notice',
    quickToolsLabel: isZh ? '快捷功能（原开场页）' : 'Quick tools',
    bagLabel: isZh ? '随身物品（最多带 4 件）' : 'Pack your bag (up to 4)',
    items: {
      headphones: ui.prologue?.items?.headphones?.name || ui.items?.headphones?.name || (isZh ? '耳机 / 耳塞' : 'Headphones / earplugs'),
      sunglasses: ui.prologue?.items?.sunglasses?.name || ui.items?.sunglasses?.name || (isZh ? '太阳镜' : 'Sunglasses'),
      snack: ui.prologue?.items?.snack?.name || ui.items?.snack?.name || (isZh ? '水和零食' : 'Water & snack'),
      note: ui.prologue?.items?.note?.name || ui.items?.note?.name || (isZh ? '纸条 / 手机屏幕' : 'Note / phone screen'),
    },
    textLabel: s.textLabel || (isZh ? '文本与可读性' : 'Text & readability'),
    textSize: s.text?.scale || (isZh ? '字体大小' : 'Text size'),
    textClear: s.text?.clear || (isZh ? '始终保持文字清晰' : 'Always keep text clear'),
    skinLabel: s.skinToneLabel || (isZh ? '第一人称手部与袖口肤色' : 'Hand & sleeve tone'),
    tryBtn: s.previewBtn || (isZh ? '试一下' : 'Try it'),
    onLabel: isZh ? '开' : 'On',
    offLabel: isZh ? '关' : 'Off',
    mutedLabel: isZh ? '已静音' : 'Muted',
    soundOnLabel: isZh ? '声音已开' : 'Sound on',
    disclaimer: ui.common?.everyAutisticPerson || (isZh ? '每位自闭症人士都不相同。请把这当作参考。' : 'Every autistic person is different. Use this as a guide.'),
    closeLabel: ui.common?.close || (isZh ? '关闭' : 'Close'),
    reducedMotionNote: isZh
      ? '已开启平静模式或系统减弱动态：摇晃、抖动与脉冲效果已暂停，改用静态提示。'
      : 'Calm or reduced-motion is active: sway, startle, and motion pulses stay off.',
  };
}

function applyPreferenceWeight(prefKey, enabled) {
  stateApi.updateSetting(`preferences.${prefKey}`, enabled);
  if (!enabled) return;
  const cur = stateApi.get();
  if (normalizePreset(cur.settings?.preset) === 'calm') return;
  if (prefKey === 'sound') {
    stateApi.updateSetting('effects.ripple', { on: true, intensity: 0.85 });
    stateApi.updateSetting('effects.babble', { on: true, intensity: 0.8 });
    stateApi.updateSetting('effects.startle', { on: true, intensity: 0.8 });
  } else if (prefKey === 'light') {
    stateApi.updateSetting('effects.glare', { on: true, intensity: 0.85 });
    stateApi.updateSetting('effects.doubleVision', { on: true, intensity: 0.75 });
  } else if (prefKey === 'change') {
    stateApi.updateSetting('effects.vignette', { on: true, intensity: 0.75 });
  }
}

function renderSettingsBody(container) {
  const s = stateApi.get();
  const L = getLabels();
  const normPreset = normalizePreset(s.settings?.preset);
  const prefs = s.settings?.preferences || {};
  const effects = s.settings?.effects || {};
  const bodyRx = s.settings?.bodyReactions || {
    eyes: true,
    head: true,
    ears: true,
    body: true,
    fatigue: true,
    captions: true,
  };
  const vol = s.settings?.volume || {};
  const voicesCfg = {
    on: s.settings?.voices?.on !== false,
    density: s.settings?.voices?.density || 'standard',
    subtitleMode: L.isZh
      ? (s.settings?.voices?.subtitleMode || 'bilingual')
      : (s.settings?.voices?.subtitleMode === 'off' ? 'off' : 'en'),
    showHeardEntry: s.settings?.voices?.showHeardEntry !== false,
    showUnwrittenNotes: s.settings?.voices?.showUnwrittenNotes !== false,
  };
  const voicesVolPct = Math.round((vol.voices ?? 0.75) * 100);
  const textCfg = s.settings?.text || {};
  const a11y = {
    lowStim: Boolean(s.settings?.accessibility?.lowStim),
    wideSpacing: Boolean(s.settings?.accessibility?.wideSpacing),
    predictabilityBar: s.settings?.accessibility?.predictabilityBar !== false,
    minimalUi: Boolean(s.settings?.accessibility?.minimalUi),
  };
  const isCalm = normPreset === 'calm';
  const isZh = L.isZh;
  const tones = handsApi.SKIN_TONES || defaultHands.SKIN_TONES;

  container.innerHTML = `
    <div class="wp3-settings-wrap">
      <div class="notice-box">
        <strong>🌿 ${esc(L.calmNotice)}</strong>
      </div>

      <div class="wp3-section" data-section="quick-tools">
        <p class="wp3-section-title">${esc(L.quickToolsLabel)}</p>
        <div class="segment-row" style="flex-wrap:wrap; gap:6px;">
          <button type="button" class="btn btn-sm ${isCalm ? 'btn-primary' : 'btn-soft'}" data-sv-quick-calm="1" aria-pressed="${isCalm}" style="flex:1; min-width:96px; min-height:44px;">
            🌿 ${isZh ? (isCalm ? '平静已开' : '平静模式') : (isCalm ? 'Calm On' : 'Calm')}
          </button>
          <button type="button" class="btn btn-sm ${textCfg.clear ? 'btn-warm' : 'btn-soft'}" data-sv-clear="1" aria-pressed="${Boolean(textCfg.clear)}" style="flex:1; min-width:96px; min-height:44px;">
            Aa ${isZh ? '清晰文本' : 'Clear text'}
          </button>
          <button type="button" class="btn btn-sm btn-soft" data-sv-lang="1" style="min-width:64px; min-height:44px;">
            🌐 ${isZh ? 'EN' : '中文'}
          </button>
        </div>
        <div class="segment-row" style="flex-wrap:wrap; gap:6px;">
          <button type="button" class="btn btn-sm btn-lilac" data-sv-recalibrate="1" style="flex:1; min-height:44px;">
            🎚 ${esc(L.recalibrateBtn)}
          </button>
          <button type="button" class="btn btn-sm btn-warm" data-sv-notice="1" style="flex:1; min-height:44px;">
            🔔 ${esc(L.contentNoticeBtn)}
          </button>
          <button type="button" class="btn btn-sm btn-soft" data-sv-resources="1" style="min-width:86px; min-height:44px;">
            ℹ️ ${isZh ? '支持资源' : 'Support'}
          </button>
        </div>
      </div>

      <div class="wp3-section" data-section="accessibility">
        <p class="wp3-section-title">♿ ${isZh ? '自闭症友好与无障碍辅助' : 'Autism-friendly accessibility'}</p>
        <p class="wp3-section-note">${
          isZh
            ? '减少界面干扰、柔化视觉对比并提供下一步路线预告。键盘快捷键：Esc 暂停 · C 平静 · M 静音 · H 听到的话 · U 我不舒服。'
            : 'Reduce visual noise, soften palette contrast, and preview what comes next. Keys: Esc pause · C calm · M mute · H heard · U uncomfortable.'
        }</p>
        <div class="pref-grid">
          <button type="button" class="pref-card" data-sv-a11y="lowStim" aria-pressed="${a11y.lowStim}">
            <span>🌿 ${isZh ? '柔光低刺激护眼界面' : 'Low-stimulation soft palette'}</span>
            <span style="font-weight:900;">${a11y.lowStim ? esc(L.onLabel) : esc(L.offLabel)}</span>
          </button>
          <button type="button" class="pref-card" data-sv-a11y="wideSpacing" aria-pressed="${a11y.wideSpacing}">
            <span>📖 ${isZh ? '宽松字距与舒适行距（防视觉拥挤）' : 'Wide letter & line spacing'}</span>
            <span style="font-weight:900;">${a11y.wideSpacing ? esc(L.onLabel) : esc(L.offLabel)}</span>
          </button>
          <button type="button" class="pref-card" data-sv-a11y="predictabilityBar" aria-pressed="${a11y.predictabilityBar}">
            <span>🗺 ${isZh ? '显示进度与「接下来」路线预告' : 'Show progress & "Next stop" cue'}</span>
            <span style="font-weight:900;">${a11y.predictabilityBar ? esc(L.onLabel) : esc(L.offLabel)}</span>
          </button>
          <button type="button" class="pref-card" data-sv-a11y="minimalUi" aria-pressed="${a11y.minimalUi}">
            <span>✨ ${isZh ? '极简专注界面（隐藏非必要浮标）' : 'Minimal focus UI (hide extra chips)'}</span>
            <span style="font-weight:900;">${a11y.minimalUi ? esc(L.onLabel) : esc(L.offLabel)}</span>
          </button>
        </div>
      </div>

      <div class="wp3-section">
        <p class="wp3-section-title">${esc(L.audienceLabel)}</p>
        <div class="segment-row">
          <button type="button" class="pref-card" data-sv-audience="self" aria-pressed="${s.audience === 'self'}" style="flex-direction:column; align-items:flex-start; gap:3px;">
            <strong>${esc(L.audiences.self.title)}</strong>
            <span style="font-size:12px; color:var(--ink-soft); font-weight:600;">${esc(L.audiences.self.desc)}</span>
          </button>
          <button type="button" class="pref-card" data-sv-audience="experience" aria-pressed="${s.audience === 'experience'}" style="flex-direction:column; align-items:flex-start; gap:3px;">
            <strong>${esc(L.audiences.experience.title)}</strong>
            <span style="font-size:12px; color:var(--ink-soft); font-weight:600;">${esc(L.audiences.experience.desc)}</span>
          </button>
        </div>
      </div>

      <div class="wp3-section">
        <p class="wp3-section-title">${esc(L.prefPrompt)}</p>
        <div class="pref-grid">
          <button type="button" class="pref-card" data-sv-pref="sound" aria-pressed="${Boolean(prefs.sound)}">
            <span>🔊 ${esc(L.prefs.sound)}</span>
            <span>${prefs.sound ? '✓' : ''}</span>
          </button>
          <button type="button" class="pref-card" data-sv-pref="light" aria-pressed="${Boolean(prefs.light)}">
            <span>☀️ ${esc(L.prefs.light)}</span>
            <span>${prefs.light ? '✓' : ''}</span>
          </button>
          <button type="button" class="pref-card" data-sv-pref="change" aria-pressed="${Boolean(prefs.change)}">
            <span>🔀 ${esc(L.prefs.change)}</span>
            <span>${prefs.change ? '✓' : ''}</span>
          </button>
        </div>
      </div>

      <div class="wp3-section">
        <p class="wp3-section-title">${esc(L.presetsLabel)}</p>
        <div class="wp3-preset-grid">
          ${PRESET_KEYS.map(
            (p) => `
            <button type="button" class="preset-btn" data-sv-preset="${p}" aria-pressed="${normPreset === p}">
              ${esc(L.presets[p] || p)}
            </button>
          `
          ).join('')}
        </div>
      </div>

      <div class="wp3-section">
        <p class="wp3-section-title">${esc(L.effectsLabel)}</p>
        ${EFFECT_KEYS.map((key) => {
          const item = effects[key] || DEFAULT_EFFECT_FALLBACKS[key] || { on: false, intensity: 0 };
          const pct = Math.round((item.intensity ?? 0) * 100);
          return `
            <div class="wp3-effect-card" data-effect-row="${key}">
              <div class="wp3-effect-head">
                <span class="wp3-effect-label">${esc(L.effects[key])}</span>
                <button type="button" class="wp3-toggle-pill" data-sv-toggle="${key}" aria-pressed="${Boolean(item.on)}">
                  ${item.on ? esc(L.onLabel) : esc(L.offLabel)}
                </button>
              </div>
              <div class="wp3-effect-controls">
                <div class="wp3-range-wrap">
                  <input type="range" class="wp3-range" min="0" max="100" step="5" value="${pct}"
                         data-sv-range="${key}" aria-label="${esc(L.effects[key])}" />
                  <span class="wp3-pct" data-sv-pct="${key}">${pct}%</span>
                </div>
                <button type="button" class="wp3-try-btn" data-sv-try="${key}">
                  ${esc(L.tryBtn)}
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div class="wp3-section" data-section="body-reactions">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
          <p class="wp3-section-title">${esc(L.bodyReactionsLabel)}</p>
          <button type="button" class="wp3-try-btn" data-sv-try-body="all">${esc(L.tryBtn)}</button>
        </div>
        <p class="wp3-section-note">${esc(L.bodyReactionsNote)}</p>
        <div class="pref-grid">
          ${BODY_REACTION_KEYS.map((bKey) => {
            const on = bodyRx[bKey] !== false;
            return `
              <button type="button" class="pref-card" data-sv-body="${bKey}" aria-pressed="${on}">
                <span>${esc(L.bodyReactions[bKey])}</span>
                <span style="font-weight:900;">${on ? esc(L.onLabel) : esc(L.offLabel)}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <div class="wp3-section">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <p class="wp3-section-title">${esc(L.volumeLabel)}</p>
          <div style="display:flex; gap:6px;">
            <button type="button" class="btn btn-sm btn-lilac" data-sv-recalibrate="1">
              🎚 ${esc(L.recalibrateBtn)}
            </button>
            <button type="button" class="wp3-toggle-pill" data-sv-mute="1" aria-pressed="${!vol.muted}">
              ${vol.muted ? `🔇 ${esc(L.mutedLabel)}` : `🔊 ${esc(L.soundOnLabel)}`}
            </button>
          </div>
        </div>

        ${['master', 'ambient', 'events', 'body'].map((vKey) => {
          const defaultVal = vKey === 'master' ? 0.5 : vKey === 'ambient' ? 0.65 : 0.7;
          const pct = Math.round((vol[vKey] ?? defaultVal) * 100);
          return `
            <div class="wp3-effect-card">
              <div class="wp3-effect-head">
                <span class="wp3-effect-label">${esc(L.volume[vKey])}</span>
                <span class="wp3-pct" data-sv-vpct="${vKey}">${pct}%</span>
              </div>
              <div class="wp3-effect-controls">
                <div class="wp3-range-wrap">
                  <input type="range" class="wp3-range" min="0" max="100" step="5" value="${pct}"
                         data-sv-vol="${vKey}" aria-label="${esc(L.volume[vKey])}" />
                </div>
                ${
                  vKey === 'events'
                    ? `<button type="button" class="wp3-try-btn" data-sv-try-audio="gateBeep">${esc(L.tryBtn)}</button>`
                    : vKey === 'body'
                    ? `<button type="button" class="wp3-try-btn" data-sv-try-audio="heartbeat">${esc(L.tryBtn)}</button>`
                    : ''
                }
              </div>
            </div>
          `;
        }).join('')}

        <div class="wp3-effect-card">
          <div class="wp3-effect-head">
            <span class="wp3-effect-label">${esc(L.volume.construction)}</span>
            <button type="button" class="wp3-toggle-pill" data-sv-construction="1" aria-pressed="${Boolean(vol.construction)}">
              ${vol.construction ? esc(L.onLabel) : esc(L.offLabel)}
            </button>
          </div>
          <div class="wp3-effect-controls" style="justify-content:flex-end;">
            <button type="button" class="wp3-try-btn" data-sv-try-audio="construction">${esc(L.tryBtn)}</button>
          </div>
        </div>
      </div>

      <div class="wp3-section" data-section="ambient-voices">
        <p class="wp3-section-title">💬 ${esc(L.voicesLabel)}</p>
        <p class="wp3-section-note">${esc(L.voicesNote)}</p>

        <div class="wp3-effect-card">
          <div class="wp3-effect-head">
            <span class="wp3-effect-label">${esc(L.voices.toggle)}</span>
            <button type="button" class="wp3-toggle-pill" data-sv-voices-on="1" aria-pressed="${voicesCfg.on}">
              ${voicesCfg.on ? esc(L.onLabel) : esc(L.offLabel)}
            </button>
          </div>
        </div>

        <div class="wp3-effect-card">
          <div class="wp3-effect-head">
            <span class="wp3-effect-label">${esc(L.volume.voices)}</span>
            <span class="wp3-pct" data-sv-vpct="voices">${voicesVolPct}%</span>
          </div>
          <div class="wp3-effect-controls">
            <div class="wp3-range-wrap">
              <input type="range" class="wp3-range" min="0" max="100" step="5" value="${voicesVolPct}"
                     data-sv-vol="voices" aria-label="${esc(L.volume.voices)}" />
            </div>
          </div>
        </div>

        <div class="wp3-effect-card">
          <div class="wp3-effect-head">
            <span class="wp3-effect-label">${esc(L.voices.densityLabel)}</span>
          </div>
          <div class="wp3-preset-grid">
            ${['low', 'standard', 'high']
              .map(
                (dKey) => `
              <button type="button" class="preset-btn" data-sv-voices-density="${dKey}" aria-pressed="${voicesCfg.density === dKey}" style="min-height:44px;">
                ${esc(L.voices.density[dKey])}
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="wp3-effect-card">
          <div class="wp3-effect-head">
            <span class="wp3-effect-label">${esc(L.voices.subtitleLabel)}</span>
          </div>
          <div class="wp3-preset-grid">
            ${(L.isZh ? ['bilingual', 'zh', 'en', 'off'] : ['en', 'off'])
              .map(
                (sKey) => `
              <button type="button" class="preset-btn" data-sv-voices-sub="${sKey}" aria-pressed="${voicesCfg.subtitleMode === sKey}" style="min-height:44px; padding:6px 4px; font-size:13px; white-space:nowrap;">
                ${esc(L.voices.subtitle[sKey])}
              </button>
            `
              )
              .join('')}
          </div>
        </div>

        <div class="pref-grid">
          <button type="button" class="pref-card" data-sv-voices-heard-entry="1" aria-pressed="${voicesCfg.showHeardEntry}" style="min-height:44px;">
            <span>${esc(L.voices.showHeardEntry)}</span>
            <span style="font-weight:900;">${voicesCfg.showHeardEntry ? esc(L.onLabel) : esc(L.offLabel)}</span>
          </button>
          <button type="button" class="pref-card" data-sv-voices-unwritten="1" aria-pressed="${voicesCfg.showUnwrittenNotes}" style="min-height:44px;">
            <span>${esc(L.voices.showUnwrittenNotes)}</span>
            <span style="font-weight:900;">${voicesCfg.showUnwrittenNotes ? esc(L.onLabel) : esc(L.offLabel)}</span>
          </button>
        </div>

        <button type="button" class="btn btn-sm btn-lilac btn-block" data-sv-open-heard="1" style="min-height:44px;">
          💬 ${esc(L.voices.openHeardLog)}
        </button>
      </div>

      <div class="wp3-section">
        <p class="wp3-section-title">${esc(L.textLabel)}</p>
        <button type="button" class="pref-card" data-sv-clear="1" aria-pressed="${Boolean(textCfg.clear)}">
          <span>Aa · ${esc(L.textClear)}</span>
          <span>${textCfg.clear ? '✓' : ''}</span>
        </button>
        <div class="resource-item" style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
          <span style="font-weight:700;">${esc(L.textSize)}</span>
          <div style="display:flex; gap:6px;">
            ${[0.95, 1, 1.15]
              .map(
                (sc, idx) => `
              <button type="button" class="btn btn-sm ${Math.abs((textCfg.scale || 1) - sc) < 0.03 ? 'btn-warm' : ''}" data-sv-scale="${sc}">
                ${['A', 'A+', 'A++'][idx]}
              </button>
            `
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="wp3-section" data-section="bag-items">
        <p class="wp3-section-title">🎒 ${esc(L.bagLabel)}</p>
        <div class="pref-grid">
          ${[
            { id: 'headphones', icon: '🎧' },
            { id: 'sunglasses', icon: '🕶️' },
            { id: 'snack', icon: '🥤' },
            { id: 'note', icon: '📝' },
          ]
            .map(({ id, icon }) => {
              const active = Array.isArray(s.items) && s.items.includes(id);
              return `
                <button type="button" class="pref-card" data-sv-bag="${id}" aria-pressed="${active}">
                  <span>${icon} ${esc(L.items[id])}</span>
                  <span style="font-weight:900;">${active ? '✓' : '+'}</span>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="wp3-section">
        <p class="wp3-section-title">${esc(L.skinLabel)}</p>
        <div class="swatch-row">
          ${tones
            .map(
              (tone) => `
            <button type="button" class="swatch-btn" data-sv-skin="${tone.id}"
                    style="background:${tone.base};"
                    aria-label="${esc(tone.name)}"
                    aria-pressed="${(s.settings?.skinTone ?? 1) === tone.id}"></button>
          `
            )
            .join('')}
        </div>
      </div>

      <p style="margin:0; font-size:var(--text-xs); color:var(--ink-soft); font-weight:700; text-align:center;">
        ${esc(L.disclaimer)}
      </p>

      <button type="button" class="btn btn-primary btn-block" data-sv-close="1">${esc(L.closeLabel)}</button>
    </div>
  `;

  bindEvents(container);
}

function bindEvents(container) {
  const L = getLabels();

  container.querySelectorAll('[data-sv-audience]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const aud = btn.dataset.svAudience;
      stateApi.set({ audience: aud });
      if (aud === 'experience') {
        stateApi.applyPreset('dramatic');
      } else {
        stateApi.applyPreset('standard');
      }
      renderSettingsBody(container);
    });
  });

  container.querySelectorAll('[data-sv-pref]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.svPref;
      const next = !stateApi.get().settings?.preferences?.[key];
      applyPreferenceWeight(key, next);
      renderSettingsBody(container);
    });
  });

  container.querySelectorAll('[data-sv-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.svPreset;
      if (p === 'custom') {
        stateApi.updateSetting('preset', 'custom');
      } else {
        stateApi.applyPreset(p);
      }
      renderSettingsBody(container);
    });
  });

  container.querySelectorAll('[data-sv-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.svToggle;
      const cur = stateApi.get().settings?.effects?.[key] || DEFAULT_EFFECT_FALLBACKS[key] || { on: false, intensity: 0.5 };
      const nextOn = !cur.on;
      const nextInt = nextOn && cur.intensity === 0 ? 0.5 : cur.intensity;
      stateApi.updateSetting(`effects.${key}`, { on: nextOn, intensity: nextInt });
      renderSettingsBody(container);
    });
  });

  container.querySelectorAll('[data-sv-range]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.svRange;
      const val = Math.max(0, Math.min(1, Number(input.value) / 100));
      const pctEl = container.querySelector(`[data-sv-pct="${key}"]`);
      if (pctEl) pctEl.textContent = `${Math.round(val * 100)}%`;
      stateApi.updateSetting(`effects.${key}`, { on: val > 0, intensity: val });
      const toggleBtn = container.querySelector(`[data-sv-toggle="${key}"]`);
      if (toggleBtn) {
        toggleBtn.setAttribute('aria-pressed', String(val > 0));
        toggleBtn.textContent = val > 0 ? L.onLabel : L.offLabel;
      }
      container.querySelectorAll('[data-sv-preset]').forEach((pb) => {
        pb.setAttribute('aria-pressed', String(pb.dataset.svPreset === 'custom'));
      });
    });
  });

  // Body Reaction toggles (eyes, head, ears, body, fatigue, captions)
  container.querySelectorAll('[data-sv-body]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bKey = btn.dataset.svBody;
      const cur = stateApi.get().settings?.bodyReactions || {};
      const nextVal = cur[bKey] === false;
      stateApi.updateSetting(`bodyReactions.${bKey}`, nextVal);
      renderSettingsBody(container);
    });
  });

  // Press-and-hold "Try it" for Body Reactions
  const tryBodyBtn = container.querySelector('[data-sv-try-body]');
  if (tryBodyBtn) {
    let downAt = 0;
    let tapTimer = null;
    const startBodyPreview = () => {
      clearTimeout(tapTimer);
      downAt = Date.now();
      tryBodyBtn.classList.add('is-holding');
      document.querySelector('.modal-backdrop')?.classList.add('wp3-is-previewing');
      busApi.emit('fx:glare-flash', { intensity: 0.85 });
      busApi.emit('fx:startle', { source: 'preview', intensity: 0.75 });
      audioMod.playCue('heartbeat', { emitCaption: false, forcePreview: true });
      effectsMod.previewEffect('vignette', true);
    };
    const stopBodyPreview = () => {
      if (!tryBodyBtn.classList.contains('is-holding')) return;
      const held = Date.now() - downAt;
      const finish = () => {
        tryBodyBtn.classList.remove('is-holding');
        document.querySelector('.modal-backdrop')?.classList.remove('wp3-is-previewing');
        effectsMod.previewEffect('vignette', false);
      };
      if (held < 240) {
        tapTimer = setTimeout(finish, 1600);
      } else {
        finish();
      }
    };
    tryBodyBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      startBodyPreview();
    });
    tryBodyBtn.addEventListener('pointerup', stopBodyPreview);
    tryBodyBtn.addEventListener('pointercancel', stopBodyPreview);
    tryBodyBtn.addEventListener('pointerleave', stopBodyPreview);
  }

  // Press-and-hold "Try it" for visual & motion effects
  container.querySelectorAll('[data-sv-try]').forEach((btn) => {
    const key = btn.dataset.svTry;
    let downAt = 0;
    let tapReleaseTimer = null;

    const startPreview = () => {
      clearTimeout(tapReleaseTimer);
      downAt = Date.now();
      btn.classList.add('is-holding');
      document.querySelector('.modal-backdrop')?.classList.add('wp3-is-previewing');

      const cur = stateApi.get();
      const reduced =
        normalizePreset(cur.settings?.preset) === 'calm' ||
        (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

      if ((key === 'sway' || key === 'jostle' || key === 'startle') && reduced) {
        captionsMod.showCaption(L.reducedMotionNote, { id: 'calm-preview', icon: '🌿', durationMs: 3200 });
      }
      if (key === 'ripple' || key === 'babble' || key === 'startle') {
        const cue = key === 'ripple' ? 'gateBeep' : key === 'startle' ? 'trayClatter' : 'crowdMurmur';
        audioMod.playCue(cue, { emitCaption: true, forcePreview: false });
      }
      if (key === 'density') {
        audioMod.playCue('crowdMurmur', { emitCaption: true, forcePreview: false });
        effectsMod.previewEffect('babble', true);
        return;
      }
      effectsMod.previewEffect(key, true);
    };

    const stopPreview = () => {
      if (!btn.classList.contains('is-holding')) return;
      const heldMs = Date.now() - downAt;
      const finish = () => {
        btn.classList.remove('is-holding');
        document.querySelector('.modal-backdrop')?.classList.remove('wp3-is-previewing');
        effectsMod.previewEffect(key === 'density' ? 'babble' : key, false);
      };
      if (heldMs < 240) {
        tapReleaseTimer = setTimeout(finish, 1500);
      } else {
        finish();
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      startPreview();
    });
    btn.addEventListener('pointerup', stopPreview);
    btn.addEventListener('pointercancel', stopPreview);
    btn.addEventListener('pointerleave', stopPreview);
    btn.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        startPreview();
      }
    });
    btn.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') stopPreview();
    });
  });

  // Sound calibration buttons (top quick tools & sound section)
  container.querySelectorAll('[data-sv-recalibrate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (engineApi && typeof engineApi.openCalibration === 'function') {
        closeModal();
        engineApi.openCalibration();
      } else {
        audioMod.playCalibration('pink');
        setTimeout(() => audioMod.playCalibration('peak'), 1600);
      }
    });
  });

  // Content & safety notice button (former welcome/intro card)
  container.querySelector('[data-sv-notice]')?.addEventListener('click', () => {
    if (engineApi && typeof engineApi.openWelcomeNotice === 'function') {
      closeModal();
      engineApi.openWelcomeNotice();
    }
  });

  // Topbar-streamlined quick actions inside Settings
  container.querySelector('[data-sv-quick-calm]')?.addEventListener('click', () => {
    const cur = normalizePreset(stateApi.get().settings?.preset);
    stateApi.applyPreset(cur === 'calm' ? 'standard' : 'calm');
    renderSettingsBody(container);
  });

  container.querySelector('[data-sv-lang]')?.addEventListener('click', () => {
    if (engineApi && typeof engineApi.toggleLanguage === 'function') {
      closeModal();
      engineApi.toggleLanguage();
    }
  });

  container.querySelector('[data-sv-resources]')?.addEventListener('click', () => {
    closeModal();
    openResourcesModal('contacts');
  });

  // Autism-friendly accessibility toggles
  container.querySelectorAll('[data-sv-a11y]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.svA11y;
      const cur = stateApi.get().settings?.accessibility || {};
      const curVal = key === 'predictabilityBar' ? cur[key] !== false : Boolean(cur[key]);
      stateApi.updateSetting(`accessibility.${key}`, !curVal);
      renderSettingsBody(container);
    });
  });

  // Pack bag items directly from Settings
  container.querySelectorAll('[data-sv-bag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (typeof stateApi.toggleItem === 'function') {
        stateApi.toggleItem(btn.dataset.svBag);
        renderSettingsBody(container);
      }
    });
  });

  // Volume sliders & audio previews
  container.querySelector('[data-sv-mute]')?.addEventListener('click', () => {
    const nextMuted = !stateApi.get().settings?.volume?.muted;
    stateApi.updateSetting('volume.muted', nextMuted);
    renderSettingsBody(container);
  });

  container.querySelectorAll('[data-sv-vol]').forEach((input) => {
    input.addEventListener('input', () => {
      const vKey = input.dataset.svVol;
      const val = Math.max(0, Math.min(1, Number(input.value) / 100));
      const pctEl = container.querySelector(`[data-sv-vpct="${vKey}"]`);
      if (pctEl) pctEl.textContent = `${Math.round(val * 100)}%`;
      stateApi.updateSetting(`volume.${vKey}`, val);
    });
  });

  container.querySelector('[data-sv-construction]')?.addEventListener('click', () => {
    const next = !stateApi.get().settings?.volume?.construction;
    stateApi.updateSetting('volume.construction', next);
    renderSettingsBody(container);
  });

  // Ambient Voices (v2.1) controls
  container.querySelector('[data-sv-voices-on]')?.addEventListener('click', () => {
    const cur = stateApi.get().settings?.voices?.on !== false;
    stateApi.updateSetting('voices.on', !cur);
    renderSettingsBody(container);
  });

  container.querySelectorAll('[data-sv-voices-density]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stateApi.updateSetting('voices.density', btn.dataset.svVoicesDensity);
      renderSettingsBody(container);
    });
  });

  container.querySelectorAll('[data-sv-voices-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stateApi.updateSetting('voices.subtitleMode', btn.dataset.svVoicesSub);
      renderSettingsBody(container);
    });
  });

  container.querySelector('[data-sv-voices-heard-entry]')?.addEventListener('click', () => {
    const cur = stateApi.get().settings?.voices?.showHeardEntry !== false;
    stateApi.updateSetting('voices.showHeardEntry', !cur);
    renderSettingsBody(container);
  });

  container.querySelector('[data-sv-voices-unwritten]')?.addEventListener('click', () => {
    const cur = stateApi.get().settings?.voices?.showUnwrittenNotes !== false;
    stateApi.updateSetting('voices.showUnwrittenNotes', !cur);
    renderSettingsBody(container);
  });

  container.querySelector('[data-sv-open-heard]')?.addEventListener('click', () => {
    closeModal();
    if (engineApi && typeof engineApi.openHeardLog === 'function') {
      engineApi.openHeardLog();
    } else {
      busApi.emit?.('voices:open-log', {});
    }
  });

  container.querySelectorAll('[data-sv-try-audio]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cueId = btn.dataset.svTryAudio;
      audioMod.playCue(cueId, { emitCaption: true, forcePreview: true });
    });
  });

  container.querySelectorAll('[data-sv-clear]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stateApi.updateSetting('text.clear', !stateApi.get().settings?.text?.clear);
      renderSettingsBody(container);
    });
  });

  container.querySelectorAll('[data-sv-scale]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stateApi.updateSetting('text.scale', Number(btn.dataset.svScale));
      renderSettingsBody(container);
    });
  });

  container.querySelectorAll('[data-sv-skin]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stateApi.updateSetting('skinTone', Number(btn.dataset.svSkin));
      renderSettingsBody(container);
    });
  });

  container.querySelector('[data-sv-close]')?.addEventListener('click', () => {
    closeModal();
  });
}

export function open() {
  injectStyles();
  const L = getLabels();
  openWindowCard({
    title: L.title,
    closeLabel: L.closeLabel,
    bodyHtml: `<div data-wp3-settings="1"></div>`,
    onMount: (body) => {
      const target = body.querySelector('[data-wp3-settings]');
      if (target) renderSettingsBody(target);
    },
    onClose: () => {
      effectsMod.previewEffect(null, false);
      audioMod.stopCalibrationAudio();
      busApi.emit?.('settings:closed', {});
    },
  });
}

export function init({ bus, state, i18n, hands, engine } = {}) {
  if (initialized) return { open };
  initialized = true;
  if (bus) busApi = bus;
  if (state) stateApi = state;
  if (i18n) i18nApi = i18n;
  if (hands) handsApi = hands;
  if (engine) engineApi = engine;
  injectStyles();
  return { init, open };
}

export default {
  init,
  open,
};
