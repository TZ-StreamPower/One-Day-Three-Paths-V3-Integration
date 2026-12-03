/**
 * Full-Day Ending & Mini-Game Ending Screen (WP6: src/ending.js).
 * Implements:
 *  - Home closing reflection + gentle tiredness note (zero scores / rankings)
 *  - My Day strategy log by scene with tap-to-replay any scene
 *  - Personal Plan Card editor + 1080x1620 PNG & plain-text export (via plancard.js)
 *  - How Others Can Help (3 guide tabs: Teaching / Café·Reception·IT / Fellow Students) + Pledge card
 *  - 10 Tips for First Weeks + Full Resources Library (crisis 0800 073 0066 / 999 + glossary)
 *  - Community placeholder (3 cards: Leave a tip, Help verify to_verify facts, Walk together) + Anonymous JSON export
 *  - Optional feedback button (hidden when CONFIG.feedbackUrl is empty)
 */

import CONFIG from '../config.js';
import { get as getState, set as setState } from './core/state.js';
import { getUi, getFacts, getLang, t } from './core/i18n.js';
import { getModeConfig, notifyParentExit, hubUrl } from './modes.js';
import { hideScreenOverlay } from './ui/welcome.js';
import { renderPlanCardEditor } from './plancard.js';
import { downloadExperienceJson } from './export.js';
import {
  listTips,
  submitTip,
  deleteTip,
  listVerifications,
  submitVerification,
} from './community/adapter.js';

let ctx = null;
let activeMainTab = 'home'; // 'home' | 'plan' | 'help' | 'resources' | 'community'
let activeHelpTab = 'teaching'; // 'teaching' | 'staff' | 'student'
let lastShowArgs = null;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ensureEndingStyles() {
  if (document.getElementById('wp6-ending-styles')) return;
  const style = document.createElement('style');
  style.id = 'wp6-ending-styles';
  style.textContent = `
    .wp6-section-stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .wp6-closing-box {
      padding: 13px 15px;
      border-radius: var(--radius-sm);
      border: 2.2px solid var(--ink);
      background: #E8F6EE;
      box-shadow: var(--shadow-sticker-sm);
    }
    .wp6-energy-note {
      padding: 10px 13px;
      border-radius: var(--radius-sm);
      border: 2px solid var(--ink);
      background: #FFF4DC;
      font-size: var(--text-sm);
      font-weight: 600;
    }
    .wp6-scene-log-card {
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      border: 2px solid var(--ink);
      background: var(--paper);
      box-shadow: var(--shadow-sticker-sm);
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .wp6-scene-log-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .wp6-field-group {
      display: flex;
      flex-direction: column;
      gap: 5px;
      margin-bottom: 10px;
    }
    .wp6-label {
      font-size: var(--text-xs);
      font-weight: 800;
      color: var(--ink);
    }
    .wp6-input,
    .wp6-select,
    .wp6-textarea {
      width: 100%;
      padding: 9px 11px;
      border-radius: 12px;
      border: 2px solid var(--ink);
      background: #FFFDF8;
      font-size: var(--text-sm);
      line-height: 1.5;
      color: var(--ink);
      resize: vertical;
    }
    .wp6-btn-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .wp6-status-msg {
      min-height: 20px;
      margin-top: 6px;
      font-size: var(--text-xs);
      font-weight: 800;
      color: var(--teal-btn);
    }
    .wp6-png-preview-wrap {
      margin-top: 12px;
      padding: 10px;
      border-radius: var(--radius-sm);
      border: 2px dashed var(--ink);
      background: var(--paper-alt);
      text-align: center;
    }
    .wp6-png-preview {
      width: 100%;
      max-width: 280px;
      height: auto;
      border-radius: 12px;
      border: 2px solid var(--ink);
      box-shadow: var(--shadow-sticker-sm);
    }
    .wp6-pledge-card {
      padding: 12px 14px;
      border-radius: var(--radius-sm);
      border: 2.2px solid var(--ink);
      background: #E8F6EE;
      box-shadow: var(--shadow-sticker-sm);
    }
    .wp6-community-card {
      padding: 13px 14px;
      border-radius: var(--radius-sm);
      border: 2.2px solid var(--ink);
      background: var(--paper);
      box-shadow: var(--shadow-sticker-sm);
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .wp6-privacy-banner {
      padding: 10px 12px;
      border-radius: var(--radius-sm);
      border: 2px solid var(--ink);
      background: var(--lilac-soft);
      font-size: var(--text-xs);
      font-weight: 700;
    }
    .wp6-verify-item {
      padding: 10px 11px;
      border-radius: 12px;
      border: 2px dashed var(--ink);
      background: #FFF2E5;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .wp6-tip-saved {
      padding: 9px 11px;
      border-radius: 12px;
      border: 2px solid var(--ink);
      background: var(--paper-alt);
      font-size: var(--text-xs);
    }
    .wp6-help-pick {
      width: 100%;
      text-align: left;
      padding: 10px 12px;
      border-radius: 12px;
      border: 2px solid var(--ink);
      background: var(--paper-alt);
      font-size: var(--text-sm);
      font-weight: 600;
      min-height: 44px;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
    }
    .wp6-help-pick:hover {
      background: #FFF3D4;
    }
  `;
  document.head.appendChild(style);
}

function getGentleEnergyNote(s, isZh) {
  const energy = Number(s.energy || 0);
  const usedRest = (s.log || []).some((e) => (e.tags || []).includes('rest'));
  const hadSnack = (s.items || []).includes('snack');

  if (usedRest || hadSnack) {
    return isZh
      ? '你今天记得给自己留出休息或补充能量的时刻。适应新环境很耗精力，回家后也请好好放松。'
      : 'You remembered to pause or recharge along the way. Starting somewhere new takes energy — take time to rest now you are home.';
  }
  if (energy >= 6) {
    return isZh
      ? '今天经历了不少声音、光线和变化，感到疲惫是很自然的。回家后给自己安排一段安静、不被打扰的恢复时间吧。'
      : 'Today had a lot of sound, light, and change, so feeling tired is completely natural. Plan some quiet time to recharge.';
  }
  return isZh
    ? '适应新校园需要一步一步来。不必在第一天就把所有事情都弄懂。'
    : 'Settling into a new campus happens one step at a time. You do not need to figure everything out on day one.';
}

function getAllToVerifyFacts() {
  const factsMap = getFacts() || {};
  return Object.values(factsMap).filter((f) => f && f.status === 'to_verify');
}

/* ==========================================================================
   Mini-Game Ending (for ?play=route|cafe|matchday|lecture|seminar|app)
   ========================================================================== */

function renderMiniEnding(screenRoot, { modeId, scenes, onRetry, onPlayFull, onToggleLang }) {
  const s = getState();
  const ui = getUi();
  const lang = getLang();
  const isZh = lang === 'zh-CN';
  const modeTitle = t(`modes.${modeId}.name`);

  const title = ui.miniMode?.miniEndingTitle || t('ending.miniTitle');
  const closing = ui.ending?.homeBody || t('ending.closingLine');
  const disclaimer = ui.common?.everyAutisticPerson || t('disclaimer');
  const privacyNote = ui.ending?.community?.privacyNote || t('ending.privacyNote');

  const modeSceneIds = new Set((scenes || []).map((sc) => sc.id));
  const usedTags = new Set();
  for (const entry of s.log || []) {
    if (modeSceneIds.has(entry.sceneId)) {
      for (const tg of entry.tags || []) usedTags.add(tg);
    }
  }

  const helpItems = [];
  for (const sc of scenes || []) {
    if (sc.helpCard?.items) {
      for (const item of sc.helpCard.items) {
        if (!helpItems.includes(item)) helpItems.push(item);
      }
    }
  }

  const isExperience = s.audience === 'experience';
  const savedPledge = s.plan?.pledge || '';

  const feedbackHtml = CONFIG.feedbackUrl
    ? `<a class="btn btn-lilac btn-block" href="${esc(CONFIG.feedbackUrl)}" target="_blank" rel="noopener noreferrer">${esc(ui.ending?.feedbackBtn || t('ending.feedbackBtn'))}</a>`
    : '';

  screenRoot.innerHTML = `
    <div class="screen-overlay" role="region" aria-label="${esc(title)}">
      <div class="screen-inner">
        <div class="sticker-window">
          <div class="window-bar">
            <span class="window-title">${esc(title)} · ${esc(modeTitle)}</span>
            <button type="button" class="btn btn-sm" data-end-lang="1" style="min-height:44px; min-width:44px; padding:4px 12px;">
              ${lang === 'en-GB' ? '中文' : 'EN'}
            </button>
          </div>
          <div class="window-body wp6-section-stack">
            <div class="wp6-closing-box">
              <p style="margin:0; font-weight:700;">${esc(closing)}</p>
            </div>

            <div>
              <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">
                ${esc(ui.miniMode?.miniEndingStrategies || t('ending.strategiesTitle'))}
              </strong>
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
                <strong style="display:block; margin-bottom:6px; font-size:var(--text-sm);">
                  ${esc(t('ending.helpTitle'))}
                </strong>
                <ul class="resource-list">
                  ${helpItems.slice(0, 6).map((h) => `<li class="resource-item">${esc(h)}</li>`).join('')}
                </ul>
              </div>
            `
                : ''
            }

            ${
              isExperience
                ? `
              <div class="wp6-community-card">
                <strong style="font-size:var(--text-sm);">
                  ${esc(ui.ending?.howOthersHelp?.pledgeTitle || (isZh ? '写下一件你愿意做的事' : 'Name one thing you could do to help'))}
                </strong>
                <textarea class="wp6-textarea" rows="2" data-mini-pledge="1" placeholder="${esc(isZh ? '例如：课程开始时说明可以随时离开去洗手间……' : 'e.g. State clearly at the start of class that students can step out anytime...')}">${esc(savedPledge)}</textarea>
                <button type="button" class="btn btn-lilac btn-sm" data-save-mini-pledge="1">
                  ${esc(ui.ending?.howOthersHelp?.pledgeBtn || (isZh ? '保存到本地' : 'Save locally'))}
                </button>
                <div class="wp6-status-msg" data-mini-pledge-status="1" aria-live="polite"></div>
              </div>
            `
                : ''
            }

            <div class="cta-stack">
              <button type="button" class="btn btn-warm btn-block" data-end-retry="1">↺ ${esc(ui.miniMode?.miniEndingRetry || t('ending.tryAgain'))}</button>
              <button type="button" class="btn btn-primary btn-block" data-end-full="1">🌟 ${esc(ui.miniMode?.miniEndingPlayFull || t('ending.playFull'))}</button>
              ${feedbackHtml}
              <button type="button" class="btn btn-soft btn-block" data-end-guide="1">← ${esc(ui.miniMode?.miniEndingBackToGuide || t('ending.backGuide'))}</button>
            </div>

            <div class="wp6-privacy-banner" style="text-align:center;">
              ${esc(disclaimer)}<br />${esc(privacyNote)}
            </div>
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
    notifyParentExit('mini-ending-back');
    hideScreenOverlay();
    onRetry?.();
  });
  screenRoot.querySelector('[data-save-mini-pledge]')?.addEventListener('click', () => {
    const val = screenRoot.querySelector('[data-mini-pledge]')?.value?.trim() || '';
    setState({ plan: { ...(getState().plan || {}), pledge: val } });
    const st = screenRoot.querySelector('[data-mini-pledge-status]');
    if (st) st.textContent = ui.ending?.howOthersHelp?.pledgeSaved || (isZh ? '已保存到本地' : 'Saved locally');
  });
}

/* ==========================================================================
   Full-Day Ending Tabs
   ========================================================================== */

function renderHomeAndMyDayTab(container, { scenes }) {
  const s = getState();
  const ui = getUi();
  const isZh = getLang() === 'zh-CN';
  const closing = ui.ending?.homeBody || t('ending.closingLine');
  const energyNote = getGentleEnergyNote(s, isZh);

  // Group log entries by sceneId (preserving scene order, no scores/rankings)
  const sceneMap = new Map();
  for (const sc of scenes || []) sceneMap.set(sc.id, sc);

  const byScene = new Map();
  for (const entry of s.log || []) {
    if (!entry?.sceneId) continue;
    if (!byScene.has(entry.sceneId)) byScene.set(entry.sceneId, new Set());
    for (const tg of entry.tags || []) byScene.get(entry.sceneId).add(tg);
  }

  const loggedSceneCards = [...byScene.entries()]
    .map(([sceneId, tagSet]) => {
      const sc = sceneMap.get(sceneId);
      const title = sc ? `${String(sc.order ?? '').padStart(2, '0')} · ${sc.title}` : sceneId;
      const tagsHtml = [...tagSet]
        .map((tg) => `<span class="badge badge-tag">${esc(ui.strategyLabels?.[tg] || t(`tags.${tg}`))}</span>`)
        .join('');
      return `
        <div class="wp6-scene-log-card">
          <div class="wp6-scene-log-head">
            <strong style="font-size:var(--text-sm);">${esc(title)}</strong>
            <button type="button" class="btn btn-sm btn-soft" data-replay-scene="${esc(sceneId)}">
              ↺ ${esc(isZh ? '重玩' : 'Replay')}
            </button>
          </div>
          ${tagsHtml ? `<div class="result-tags">${tagsHtml}</div>` : ''}
        </div>
      `;
    })
    .join('');

  // Quick scene jump select so player can replay any scene even if log is empty
  const playableScenes = (scenes || []).filter((sc) => sc.id !== 'home');

  container.innerHTML = `
    <div class="wp6-section-stack">
      <div class="wp6-closing-box">
        <strong style="display:block; margin-bottom:4px; font-size:var(--text-base);">
          🏠 ${esc(ui.ending?.homeTitle || t('ending.fullTitle'))}
        </strong>
        <p style="margin:0; font-weight:600;">${esc(closing)}</p>
      </div>

      <div class="wp6-energy-note">
        🌿 ${esc(energyNote)}
      </div>

      <div>
        <strong style="display:block; margin-bottom:6px; font-size:var(--text-base);">
          ${esc(ui.ending?.myDayTitle || (isZh ? '我的一天' : 'My day'))}
        </strong>
        <p style="margin:0 0 8px; font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">
          ${esc(isZh ? '这里只回顾你尝试过的做法，没有分数或排名。点按任意场景都可以再试一次。' : 'A record of strategies you tried — no scores or rankings. Tap any scene to replay it.')}
        </p>
        ${
          loggedSceneCards
            ? `<div class="wp6-section-stack">${loggedSceneCards}</div>`
            : `<p style="margin:0 0 10px; font-size:var(--text-sm); color:var(--ink-soft);">${esc(ui.ending?.myDayEmpty || t('pause.noLogYet'))}</p>`
        }
      </div>

      ${
        playableScenes.length
          ? `
        <div class="wp6-community-card">
          <label class="wp6-label" for="wp6-jump-scene">
            ${esc(ui.ending?.actions?.chooseScene || (isZh ? '选择任意场景重玩' : 'Choose any scene to replay'))}
          </label>
          <div style="display:flex; gap:8px;">
            <select id="wp6-jump-scene" class="wp6-select" style="flex:1;">
              ${playableScenes
                .map((sc) => `<option value="${esc(sc.id)}">${esc(String(sc.order ?? '').padStart(2, '0'))} · ${esc(sc.title)}</option>`)
                .join('')}
            </select>
            <button type="button" class="btn btn-warm btn-sm" data-jump-go="1">${esc(isZh ? '前往' : 'Go')}</button>
          </div>
        </div>
      `
          : ''
      }
    </div>
  `;

  container.querySelectorAll('[data-replay-scene]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.replayScene;
      hideScreenOverlay();
      ctx?.engine?.enterSceneById?.(id);
    });
  });

  container.querySelector('[data-jump-go]')?.addEventListener('click', () => {
    const sel = container.querySelector('#wp6-jump-scene');
    if (sel?.value) {
      hideScreenOverlay();
      ctx?.engine?.enterSceneById?.(sel.value);
    }
  });
}

function renderHowOthersHelpTab(container) {
  const s = getState();
  const ui = getUi();
  const isZh = getLang() === 'zh-CN';
  const hoh = ui.ending?.howOthersHelp || {};
  const tabs = hoh.tabs || {};
  const tabKeys = ['teaching', 'staff', 'student'];
  const currentTab = tabs[activeHelpTab] || tabs.teaching || { label: '', items: [] };
  const savedPledge = s.plan?.pledge || '';

  container.innerHTML = `
    <div class="wp6-section-stack">
      <div>
        <strong style="display:block; margin-bottom:4px; font-size:var(--text-base);">
          🤝 ${esc(hoh.title || (isZh ? '给身边人的小事' : 'How people around you can help'))}
        </strong>
        <p style="margin:0; font-size:var(--text-sm); color:var(--ink-soft); font-weight:600;">
          ${esc(hoh.intro || '')}
        </p>
      </div>

      <div class="tab-row" role="tablist">
        ${tabKeys
          .map(
            (k) => `
          <button type="button" class="tab-btn" role="tab" data-help-tab="${k}" aria-selected="${activeHelpTab === k}">
            ${esc(tabs[k]?.label || k)}
          </button>
        `
          )
          .join('')}
      </div>

      <div class="wp6-section-stack">
        ${(currentTab.items || [])
          .map(
            (item) => `
          <button type="button" class="wp6-help-pick" data-pick-pledge="${esc(item)}">
            <span>${esc(item)}</span>
            <span class="badge badge-confirmed" style="flex-shrink:0;">${esc(isZh ? '选用' : 'Pick')}</span>
          </button>
        `
          )
          .join('')}
      </div>

      <div class="wp6-community-card">
        <label class="wp6-label" for="wp6-pledge-input">
          ${esc(hoh.pledgeTitle || (isZh ? '写下一件你愿意做的事' : 'Name one thing you could do to help'))}
        </label>
        <textarea id="wp6-pledge-input" class="wp6-textarea" rows="2" placeholder="${esc(isZh ? '点选上方任一条，或写下你自己的承诺……' : 'Tap any item above, or write your own pledge...')}">${esc(savedPledge)}</textarea>
        <button type="button" class="btn btn-primary btn-sm" data-save-pledge="1">
          ✨ ${esc(hoh.pledgeBtn || (isZh ? '生成我的承诺小卡' : 'Save my pledge card'))}
        </button>
        <div class="wp6-status-msg" data-pledge-status="1" aria-live="polite"></div>
      </div>

      ${
        savedPledge
          ? `
        <div class="wp6-pledge-card">
          <div style="font-size:var(--text-xs); font-weight:800; color:var(--teal-btn); margin-bottom:4px;">
            💛 ${esc(isZh ? '我的承诺小卡（已保存在本机）' : 'My pledge card (saved locally)')}
          </div>
          <p style="margin:0; font-weight:700;">${esc(savedPledge)}</p>
        </div>
      `
          : ''
      }
    </div>
  `;

  container.querySelectorAll('[data-help-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeHelpTab = btn.dataset.helpTab;
      renderHowOthersHelpTab(container);
    });
  });

  container.querySelectorAll('[data-pick-pledge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = container.querySelector('#wp6-pledge-input');
      if (input) {
        input.value = btn.dataset.pickPledge || '';
        input.focus();
      }
    });
  });

  container.querySelector('[data-save-pledge]')?.addEventListener('click', () => {
    const val = container.querySelector('#wp6-pledge-input')?.value?.trim() || '';
    setState({ plan: { ...(getState().plan || {}), pledge: val } });
    renderHowOthersHelpTab(container);
    const st = container.querySelector('[data-pledge-status]');
    if (st) st.textContent = hoh.pledgeSaved || (isZh ? '已保存到本地' : 'Saved to your local card');
  });
}

function renderTipsAndResourcesTab(container) {
  const ui = getUi();
  const isZh = getLang() === 'zh-CN';
  const tips = ui.ending?.tenTips?.items || ui.resources?.tips || [];
  const res = ui.resources || {};
  const endRes = ui.ending?.resources || {};
  const words = endRes.wordsList || (res.glossary || []).map((g) => ({ word: g.term, meaning: g.def }));

  container.innerHTML = `
    <div class="wp6-section-stack">
      <div class="crisis-card">
        <strong style="display:block; margin-bottom:4px;">🆘 ${esc(endRes.crisisTitle || res.crisisTitle || (isZh ? '如果你正处于危机中' : 'If you are in crisis'))}</strong>
        <div style="font-size:var(--text-sm); font-weight:700;">
          ${esc(endRes.crisisText || res.crisisBody || 'Newham Mental Health Crisis Line (24h): 0800 073 0066 · Emergency: 999')}
        </div>
      </div>

      <div>
        <strong style="display:block; margin-bottom:8px; font-size:var(--text-base);">
          💡 ${esc(ui.ending?.tenTips?.title || (isZh ? '入学头几周的 10 条建议' : '10 tips for your first weeks'))}
        </strong>
        <ol class="resource-list" style="list-style:none;">
          ${tips
            .map(
              (tip, i) => `
            <li class="resource-item">
              <strong>${i + 1}.</strong> ${esc(tip)}
            </li>
          `
            )
            .join('')}
        </ol>
      </div>

      <div>
        <strong style="display:block; margin-bottom:8px; font-size:var(--text-base);">
          📞 ${esc(endRes.whosWhoTitle || res.tabContacts || (isZh ? '联系人' : 'Contacts'))}
        </strong>
        <ul class="resource-list">
          ${(res.contacts || [])
            .map(
              (c) => `
            <li class="resource-item">
              <strong>${esc(c.name)}</strong>
              <div>${esc(c.detail)}</div>
              ${c.toVerify ? `<span class="badge badge-verify" style="margin-top:5px;">${esc(c.toVerify)}</span>` : ''}
            </li>
          `
            )
            .join('')}
        </ul>
      </div>

      <div>
        <strong style="display:block; margin-bottom:8px; font-size:var(--text-base);">
          🏛️ ${esc(endRes.placesTitle || res.tabPlaces || (isZh ? 'UCL East 的地点' : 'Places at UCL East'))}
        </strong>
        <ul class="resource-list">
          ${(res.places || [])
            .map(
              (p) => `
            <li class="resource-item">
              <strong>${esc(p.name)}</strong>
              <div>${esc(p.detail)}</div>
              ${p.toVerify ? `<span class="badge badge-verify" style="margin-top:5px;">${esc(t('panel.stillChecking'))}</span>` : ''}
            </li>
          `
            )
            .join('')}
        </ul>
      </div>

      <div>
        <strong style="display:block; margin-bottom:8px; font-size:var(--text-base);">
          📖 ${esc(endRes.wordsTitle || res.tabGlossary || (isZh ? '词语释义' : 'Words explained'))}
        </strong>
        <ul class="resource-list">
          ${words
            .map(
              (w) => `
            <li class="resource-item">
              <strong>${esc(w.word)}</strong>
              <div>${esc(w.meaning)}</div>
            </li>
          `
            )
            .join('')}
        </ul>
      </div>
    </div>
  `;
}

async function renderCommunityTab(container, { scenes }) {
  const ui = getUi();
  const lang = getLang();
  const isZh = lang === 'zh-CN';
  const comm = ui.ending?.community || {};
  const leaveTipUi = comm.leaveTip || {};
  const verifyUi = comm.helpVerify || {};
  const walkUi = comm.walkTogether || {};

  const [savedTips, savedVerifies] = await Promise.all([listTips(), listVerifications()]);
  const verifyById = new Map(savedVerifies.map((v) => [v.factId, v]));
  const toVerifyFacts = getAllToVerifyFacts();
  const sceneOptions = (scenes || []).filter((sc) => sc.id !== 'home');

  container.innerHTML = `
    <div class="wp6-section-stack">
      <div class="wp6-privacy-banner">
        🔒 ${esc(comm.privacyNote || (isZh ? '你的感官设置和选择可能反映个人情况，只保存在这台设备上。' : 'Your sensory settings and choices may reflect personal information and are saved only on this device.'))}
      </div>

      <!-- V3 Final Integration: the shared Community forum and Sensory Map in the same app -->
      <div class="wp6-community-card" data-community-card="forum">
        <strong style="font-size:var(--text-base);">💬 ${esc(isZh ? '社区论坛与感官地图' : 'Community forum & Sensory Map')}</strong>
        <p style="margin:0; font-size:var(--text-sm); font-weight:600;">
          ${esc(isZh ? '你在下面保存的小贴士也会出现在社区论坛中（仅限这台设备）。在论坛里提问、回复，或在感官地图上查看更安静的地点与路线。' : 'Tips you save below also appear in the Community forum (on this device only). Ask and reply there, or find calmer places and routes on the Sensory Map.')}
        </p>
        <div class="wp6-btn-row" style="display:flex; gap:8px; flex-wrap:wrap;">
          <a class="btn btn-primary" style="flex:1; min-width:140px;" href="${esc(hubUrl('community'))}">💬 ${esc(isZh ? '打开社区' : 'Open Community')}</a>
          <a class="btn btn-lilac" style="flex:1; min-width:140px;" href="${esc(hubUrl('map'))}">🗺️ ${esc(isZh ? '打开感官地图' : 'Open Sensory Map')}</a>
        </div>
      </div>

      <!-- Card 1: Leave a tip for the next student -->
      <div class="wp6-community-card" data-community-card="tip">
        <strong style="font-size:var(--text-base);">1. 💌 ${esc(leaveTipUi.title || (isZh ? '给下一位同学留一张小贴士' : 'Leave a tip for the next student'))}</strong>
        <div class="wp6-field-group" style="margin-bottom:2px;">
          <label class="wp6-label" for="wp6-tip-scene">${esc(leaveTipUi.sceneLabel || (isZh ? '场景或情境' : 'Scene or situation'))}</label>
          <select id="wp6-tip-scene" class="wp6-select">
            <option value="general">${esc(isZh ? '通用 / 整个校园' : 'General / Campus-wide')}</option>
            ${sceneOptions
              .map((sc) => `<option value="${esc(sc.id)}">${esc(String(sc.order ?? '').padStart(2, '0'))} · ${esc(sc.title)}</option>`)
              .join('')}
          </select>
        </div>
        <div class="wp6-field-group" style="margin-bottom:2px;">
          <label class="wp6-label" for="wp6-tip-helpful">${esc(leaveTipUi.helpfulLabel || (isZh ? '我发现有用的做法' : 'What helped me'))}</label>
          <input id="wp6-tip-helpful" type="text" class="wp6-input" placeholder="${esc(isZh ? '例如：9:00 前先走一遍 / 在咖啡馆直接指菜单' : 'e.g. Walking before 9:00 / pointing at the café menu')}" />
        </div>
        <div class="wp6-field-group" style="margin-bottom:2px;">
          <label class="wp6-label" for="wp6-tip-line">${esc(leaveTipUi.lineLabel || (isZh ? '一句话分享' : 'One short line'))}</label>
          <textarea id="wp6-tip-line" class="wp6-textarea" rows="2" placeholder="${esc(isZh ? '写一句想告诉下一位同学的话……' : 'One short line for the next student...')}"></textarea>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-submit-tip="1">
          ${esc(leaveTipUi.submit || (isZh ? '本地保存小贴士' : 'Save tip locally'))}
        </button>
        <div class="wp6-status-msg" data-tip-status="1" aria-live="polite"></div>

        ${
          savedTips.length
            ? `
          <div class="wp6-section-stack" style="gap:6px;">
            <strong style="font-size:var(--text-xs); color:var(--ink-soft);">
              ${esc(isZh ? `已保存在本机的小贴士（${savedTips.length}）` : `Saved locally (${savedTips.length})`)}
            </strong>
            ${savedTips
              .map(
                (tip) => `
              <div class="wp6-tip-saved">
                <div style="display:flex; justify-content:space-between; gap:6px; align-items:center;">
                  <strong>${esc(tip.sceneTitle || tip.sceneId)}</strong>
                  <button type="button" class="btn btn-sm btn-soft" style="min-height:44px; min-width:44px; padding:2px 10px;" data-del-tip="${esc(tip.id)}">×</button>
                </div>
                ${tip.helpful ? `<div>${esc(tip.helpful)}</div>` : ''}
                ${tip.line ? `<div style="font-weight:700; margin-top:2px;">${esc(tip.line)}</div>` : ''}
              </div>
            `
              )
              .join('')}
          </div>
        `
            : ''
        }
      </div>

      <!-- Card 2: Help verify unconfirmed facts -->
      <div class="wp6-community-card" data-community-card="verify">
        <strong style="font-size:var(--text-base);">2. 🔍 ${esc(verifyUi.title || (isZh ? '帮我们确认还没确认的事' : 'Help us check what is still unconfirmed'))}</strong>
        <p style="margin:0; font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">
          ${esc(verifyUi.subtitle || (isZh ? '以下条目目前还在确认中。如果你知道答案，可以在本地保存补充。' : 'These items from the guide are still being checked. Save a local note if you know the answer.'))}
        </p>
        <div class="wp6-section-stack" style="gap:8px;">
          ${toVerifyFacts
            .map((fact) => {
              const existing = verifyById.get(fact.id);
              return `
                <div class="wp6-verify-item" data-verify-fact="${esc(fact.id)}">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap;">
                    <strong style="font-size:var(--text-xs);">${esc(fact.title || fact.id)}</strong>
                    <span class="badge badge-verify">${esc(t('panel.stillChecking'))}</span>
                  </div>
                  <div style="font-size:var(--text-xs);">${esc(fact.text)}</div>
                  <div style="display:flex; gap:6px;">
                    <input type="text" class="wp6-input" style="flex:1; padding:7px 9px;" data-verify-input="${esc(fact.id)}" value="${esc(existing?.note || '')}" placeholder="${esc(verifyUi.placeholder || (isZh ? '我知道答案，本地记录……' : 'Write what you found...'))}" />
                    <button type="button" class="btn btn-sm btn-warm" data-verify-save="${esc(fact.id)}" data-verify-title="${esc(fact.title || fact.id)}">
                      ${esc(isZh ? '保存' : 'Save')}
                    </button>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
        <div class="wp6-status-msg" data-verify-status="1" aria-live="polite"></div>
      </div>

      <!-- Card 3: Walk together -->
      <div class="wp6-community-card" data-community-card="walk">
        <strong style="font-size:var(--text-base);">3. 🚶 ${esc(walkUi.title || (isZh ? '一起走' : 'Walk together'))}</strong>
        <div class="fact-block is-to-verify" style="margin-top:0;">
          <span class="badge badge-verify">${esc(t('panel.stillChecking'))}</span>
          <p style="margin:6px 0 0; font-size:var(--text-sm); font-weight:600;">
            ${esc(walkUi.buddy || (isZh ? '伙伴或同伴支持计划：UCL 是否为自闭症学生提供伙伴计划——还在确认中。' : 'Buddy or peer support scheme: Whether UCL has a buddy scheme for autistic students — Still being checked.'))}
          </p>
        </div>
        <div class="fact-block is-to-verify" style="margin-top:0;">
          <span class="badge badge-verify">${esc(t('panel.stillChecking'))}</span>
          <p style="margin:6px 0 0; font-size:var(--text-sm); font-weight:600;">
            ${esc(walkUi.neuroconnect || (isZh ? 'Neuroconnect@UCL：由学生组织、面向 UCL 神经多样性学生的社群。如何加入：还在确认中。' : 'Neuroconnect@UCL: a student-led community for neurodivergent students at UCL. How to join: Still being checked.'))}
          </p>
        </div>
      </div>

      <!-- Anonymous JSON Export (click-only) -->
      <div class="wp6-community-card">
        <strong style="font-size:var(--text-sm);">📦 ${esc(comm.exportJson || (isZh ? '导出匿名体验数据（JSON）' : 'Export anonymous experience (JSON)'))}</strong>
        <p style="margin:0; font-size:var(--text-xs); color:var(--ink-soft); font-weight:600;">
          ${esc(isZh ? '仅在你点击下方按钮时在本地生成匿名 JSON 文件（不含姓名、年龄、邮箱等任何个人信息），不会联网发送。' : 'Generates an anonymous JSON file locally only when you tap below (no name, age, email, or personal info). Never sent over the network.')}
        </p>
        <button type="button" class="btn btn-lilac btn-block" data-export-json="1">
          ⬇️ ${esc(comm.exportJson || (isZh ? '导出匿名 JSON' : 'Export anonymous JSON'))}
        </button>
        <div class="wp6-status-msg" data-export-status="1" aria-live="polite"></div>
      </div>
    </div>
  `;

  container.querySelector('[data-submit-tip]')?.addEventListener('click', async () => {
    const sel = container.querySelector('#wp6-tip-scene');
    const helpful = container.querySelector('#wp6-tip-helpful')?.value || '';
    const line = container.querySelector('#wp6-tip-line')?.value || '';
    const sceneId = sel?.value || 'general';
    const sceneTitle = sel?.options?.[sel.selectedIndex]?.text || sceneId;
    const res = await submitTip({ sceneId, sceneTitle, helpful, line, lang });
    if (res.ok) {
      await renderCommunityTab(container, { scenes });
      const st = container.querySelector('[data-tip-status]');
      if (st) st.textContent = isZh ? '已保存到本机！' : 'Saved locally!';
    } else {
      const st = container.querySelector('[data-tip-status]');
      if (st) st.textContent = isZh ? '请先写下有用的做法或一句话。' : 'Please write what helped or one short line first.';
    }
  });

  container.querySelectorAll('[data-del-tip]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await deleteTip(btn.dataset.delTip);
      await renderCommunityTab(container, { scenes });
    });
  });

  container.querySelectorAll('[data-verify-save]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const factId = btn.dataset.verifySave;
      const factTitle = btn.dataset.verifyTitle;
      const input = container.querySelector(`[data-verify-input="${CSS.escape(factId)}"]`);
      const note = input?.value || '';
      const res = await submitVerification({ factId, factTitle, note, lang });
      const st = container.querySelector('[data-verify-status]');
      if (st) {
        st.textContent = res.ok
          ? isZh
            ? `已本地保存「${factTitle}」的补充记录。`
            : `Saved local note for "${factTitle}".`
          : isZh
          ? '请先输入补充内容。'
          : 'Please write a note first.';
      }
    });
  });

  container.querySelector('[data-export-json]')?.addEventListener('click', async () => {
    const res = await downloadExperienceJson();
    const st = container.querySelector('[data-export-status]');
    if (st) {
      st.textContent = res.ok
        ? isZh
          ? `已导出匿名 JSON（${res.filename}）`
          : `Exported anonymous JSON (${res.filename})`
        : isZh
        ? '导出失败，请重试。'
        : 'Could not export JSON.';
    }
  });
}

/* ==========================================================================
   Full-Day Ending Shell
   ========================================================================== */

function renderFullEnding(screenRoot, args) {
  const { scenes, onRetry, onToggleLang } = args;
  const ui = getUi();
  const lang = getLang();
  const isZh = lang === 'zh-CN';
  const title = ui.ending?.homeTitle || t('ending.fullTitle');
  const disclaimer = ui.common?.everyAutisticPerson || t('disclaimer');
  const privacyNote = ui.ending?.community?.privacyNote || t('ending.privacyNote');

  const tabs = [
    { id: 'home', label: isZh ? '🏠 我的一天' : '🏠 My Day' },
    { id: 'plan', label: isZh ? '🗂️ 个人计划卡' : '🗂️ Plan Card' },
    { id: 'help', label: isZh ? '🤝 给身边人' : '🤝 Help Others' },
    { id: 'resources', label: isZh ? '📚 建议与资源' : '📚 Tips & Info' },
    { id: 'community', label: isZh ? '🌱 社区与导出' : '🌱 Community' },
  ];

  const feedbackHtml = CONFIG.feedbackUrl
    ? `<a class="btn btn-lilac btn-block" href="${esc(CONFIG.feedbackUrl)}" target="_blank" rel="noopener noreferrer">${esc(ui.ending?.feedbackBtn || t('ending.feedbackBtn'))}</a>`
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
          <div class="window-body wp6-section-stack">
            <div class="tab-row" role="tablist" style="margin-bottom:2px;">
              ${tabs
                .map(
                  (tb) => `
                <button type="button" class="tab-btn" role="tab" data-ending-tab="${tb.id}" aria-selected="${activeMainTab === tb.id}">
                  ${esc(tb.label)}
                </button>
              `
                )
                .join('')}
            </div>

            <div data-ending-tab-body="1"></div>

            <hr style="border:none; border-top:2px dashed var(--ink); opacity:0.25; margin:4px 0;" />

            <div class="cta-stack">
              ${feedbackHtml}
              <div class="wp6-btn-row">
                <button type="button" class="btn btn-warm" style="flex:1;" data-end-retry="1">
                  ↺ ${esc(ui.ending?.actions?.playAgain || t('ending.tryAgain'))}
                </button>
                <button type="button" class="btn btn-soft" style="flex:1;" data-end-guide="1">
                  ← ${esc(t('ending.backGuide'))}
                </button>
              </div>
            </div>

            <p style="margin:0; font-size:var(--text-xs); color:var(--ink-soft); text-align:center; font-weight:700;">
              ${esc(disclaimer)}<br />${esc(privacyNote)}
            </p>
          </div>
        </div>
      </div>
    </div>
  `;

  const tabBody = screenRoot.querySelector('[data-ending-tab-body]');
  const renderActiveTab = () => {
    if (!tabBody) return;
    if (activeMainTab === 'home') {
      renderHomeAndMyDayTab(tabBody, { scenes });
    } else if (activeMainTab === 'plan') {
      renderPlanCardEditor(tabBody, { stateSnap: getState(), ui: getUi() });
    } else if (activeMainTab === 'help') {
      renderHowOthersHelpTab(tabBody);
    } else if (activeMainTab === 'resources') {
      renderTipsAndResourcesTab(tabBody);
    } else if (activeMainTab === 'community') {
      renderCommunityTab(tabBody, { scenes });
    }
  };

  renderActiveTab();

  screenRoot.querySelectorAll('[data-ending-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeMainTab = btn.dataset.endingTab;
      screenRoot.querySelectorAll('[data-ending-tab]').forEach((b) => {
        b.setAttribute('aria-selected', String(b.dataset.endingTab === activeMainTab));
      });
      renderActiveTab();
    });
  });

  screenRoot.querySelector('[data-end-lang]')?.addEventListener('click', () => onToggleLang?.());
  screenRoot.querySelector('[data-end-retry]')?.addEventListener('click', () => {
    hideScreenOverlay();
    onRetry?.();
  });
  screenRoot.querySelector('[data-end-guide]')?.addEventListener('click', () => {
    notifyParentExit('full-ending-back');
    hideScreenOverlay();
    onRetry?.();
  });
}

/**
 * Show full-day or mini-game ending screen.
 * Called by engine.js: plugins.ending.show({ modeId, scenes, onRetry, onPlayFull, onToggleLang })
 */
export function show(args = {}) {
  ensureEndingStyles();
  lastShowArgs = args;
  const screenRoot = document.getElementById('ui-screen-root');
  if (!screenRoot) return;

  const modeCfg = getModeConfig(args.modeId || getState().mode || 'full');
  if (modeCfg.isMini) {
    renderMiniEnding(screenRoot, args);
  } else {
    renderFullEnding(screenRoot, args);
  }
}

export function setTab(tabId) {
  if (['home', 'plan', 'help', 'resources', 'community'].includes(tabId)) {
    activeMainTab = tabId;
    if (lastShowArgs) show(lastShowArgs);
  }
}

export function init(context = {}) {
  ctx = context;
  ensureEndingStyles();
  return { show, setTab };
}

export default {
  init,
  show,
  setTab,
};
