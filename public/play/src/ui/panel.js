/**
 * Ultra-clean Layer-1 bottom story panel (src/ui/panel.js).
 *
 * Progressive 2-layer popup rhythm:
 *  - Bottom panel (#ui-panel) stays lightweight Layer 1: shows ONLY 1 concise narration sentence
 *    + progress dots + clean footer buttons (NO inline inner-thought tab, NO stacked choice wall).
 *  - Advancing past the last narration line:
 *      * If scene has `inner` thoughts not yet viewed -> opens standalone "💭 You might notice..." modal
 *        with "Make a choice ›" / "Got it".
 *      * Otherwise -> "Make a choice ›" opens standalone Layer-2 Choices modal (`openChoicesModal`).
 *  - For Scene 00 (home), keeps Dani's clean floating prompt "Tap where you want to look".
 */

import { emit } from '../core/bus.js';
import { get as getState, set as setState, subscribe } from '../core/state.js';
import { t, getUi, getLang } from '../core/i18n.js';
import { showInnerThoughtCard, isModalOpen } from './cards.js';
import { openChoicesModal } from './choices.js';

let panelEl = null;
let hintEl = null;
let currentScene = null;
let lastStepActionAt = -Infinity;
const STEP_GUARD_MS = 300;
let sceneState = {
  narrationIndex: 0,
  innerShown: false,
  collapsed: false,
  preAnswered: false,
  pickedChoice: null,
  showRhythmRule: false,
  isLastScene: false,
  sceneIndex: 0,
  totalScenes: 0,
  nextSceneTitle: '',
};
let callbacks = {};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function canRunPanelStep() {
  const s = getState();
  if (s?.paused || s?.somatic?.emergencyFade) return false;
  if (isModalOpen()) return false;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - lastStepActionAt < STEP_GUARD_MS) return false;
  lastStepActionAt = now;
  return true;
}

function bindGuardedStepButton(el, fn) {
  if (!el) return;
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.repeat) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!canRunPanelStep()) return;
    fn(e);
  });
}

function syncPanelOpenState(open = false) {
  if (getState().panelOpen !== open) {
    setState({ panelOpen: open });
  }
  emit('panel:toggle', { open });
}

function launchChoicesModal() {
  if (!currentScene) return;
  openChoicesModal({
    getScene: () => currentScene,
    getSceneState: () => sceneState,
    onPickPre: () => {
      sceneState.preAnswered = true;
      callbacks.onSceneReResolve?.();
    },
    onPickChoice: (choice) => {
      sceneState.pickedChoice = choice;
      renderPanel();
    },
    onRetryChoice: () => {
      sceneState.pickedChoice = null;
      renderPanel();
    },
    onToggleRhythmRule: () => {
      sceneState.showRhythmRule = !sceneState.showRhythmRule;
    },
    onContinue: (opts) => callbacks.onContinue?.(opts || { fromModal: true }),
    onClose: () => renderPanel(),
  });
}

function launchInnerModal() {
  if (!currentScene) return;
  const innerLines = Array.isArray(currentScene.inner) ? currentScene.inner : [];
  const hasChoices = Boolean(currentScene.pre || (Array.isArray(currentScene.choices) && currentScene.choices.length > 0));
  sceneState.innerShown = true;
  renderPanel();

  showInnerThoughtCard({
    lines: innerLines,
    hasChoices,
    onGoChoices: () => {
      launchChoicesModal();
    },
    onClose: () => {
      renderPanel();
    },
  });
}

export function setPanelScene(
  scene,
  { isLastScene = false, preserveProgress = false, sceneIndex = 0, totalScenes = 0, nextSceneTitle = '' } = {}
) {
  const sameScene = preserveProgress && currentScene && scene && currentScene.id === scene.id;
  currentScene = scene;

  if (!sameScene) {
    sceneState = {
      narrationIndex: 0,
      innerShown: false,
      collapsed: false,
      preAnswered: !scene?.pre,
      pickedChoice: null,
      showRhythmRule: false,
      isLastScene,
      sceneIndex,
      totalScenes,
      nextSceneTitle,
    };
  } else {
    sceneState.isLastScene = isLastScene;
    sceneState.sceneIndex = sceneIndex;
    sceneState.totalScenes = totalScenes;
    sceneState.nextSceneTitle = nextSceneTitle;
    if (sceneState.pickedChoice && Array.isArray(scene?.choices)) {
      const updated = scene.choices.find((c) => c.id === sceneState.pickedChoice.id);
      if (updated) sceneState.pickedChoice = updated;
    }
  }

  syncPanelOpenState(false);
  renderPanel();
}

export function renderPanel() {
  if (!panelEl || !hintEl) return;
  if (!currentScene) {
    panelEl.innerHTML = '';
    hintEl.hidden = true;
    return;
  }

  const ui = getUi();

  // Scene 00 (Dani's bedroom prologue): clean floating prompt, no clutter box (SPEC_PATCH_v2 §C)
  if (currentScene.id === 'home') {
    panelEl.innerHTML = '';
    hintEl.hidden = false;
    hintEl.innerHTML = `
      <div style="display:flex; flex-direction:column; align-items:center; gap:8px;">
        <span>${esc(ui.prologue?.hint || t('panel.tapWhereToLook'))}</span>
        <button type="button" class="btn btn-primary btn-sm" data-home-skip="1">
          ${esc(t('panel.leaveHomeNow'))}
        </button>
      </div>
    `;
    hintEl.querySelector('[data-home-skip]')?.addEventListener('click', () => {
      callbacks.onContinue?.();
    });
    return;
  }

  hintEl.hidden = true;

  const narrationLines = Array.isArray(currentScene.narration) && currentScene.narration.length
    ? currentScene.narration
    : [''];
  const idx = Math.min(sceneState.narrationIndex, narrationLines.length - 1);
  const hasMoreLines = idx < narrationLines.length - 1;
  const innerLines = Array.isArray(currentScene.inner) ? currentScene.inner : [];
  const hasUnseenInner = innerLines.length > 0 && !sceneState.innerShown;
  const hasChoices = Boolean(currentScene.pre || (Array.isArray(currentScene.choices) && currentScene.choices.length > 0));
  const chapterLabel = t(`chapters.${currentScene.chapter ?? 1}`);

  const primaryLabel = sceneState.isLastScene ? t('panel.finish') : t('panel.continue');
  const advanceSceneOne = () => {
    callbacks.onContinue?.({ fromModal: false });
  };

  // Collapsed state: compact sticker bar so player can admire full scene & tap hotspots,
  // while keeping the single primary Continue / Finish button immediately clickable (1 click to exit).
  if (sceneState.collapsed) {
    panelEl.innerHTML = `
      <div class="panel-shell">
        <div class="panel-header">
          <div class="panel-header-left">
            <span class="panel-chapter">${esc(currentScene.title || chapterLabel)}</span>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
            <button type="button" class="panel-toggle-btn" data-toggle-collapse="1">
              ${esc(t('panel.showPanel'))} ▲
            </button>
            <button type="button" class="btn btn-primary btn-sm"
                    data-continue-scene="1"
                    data-primary-advance="1"
                    style="min-height:44px; min-width:44px;">
              ${esc(primaryLabel)}
            </button>
          </div>
        </div>
      </div>
    `;
    panelEl.querySelector('[data-toggle-collapse]')?.addEventListener('click', () => {
      sceneState.collapsed = false;
      renderPanel();
    });
    bindGuardedStepButton(panelEl.querySelector('[data-primary-advance]'), advanceSceneOne);
    return;
  }

  const shell = document.createElement('div');
  shell.className = 'panel-shell';

  const showPredict = getState().settings?.accessibility?.predictabilityBar !== false && sceneState.totalScenes > 1;
  const isZh = getLang() === 'zh-CN';
  const stepText = showPredict
    ? `${sceneState.sceneIndex + 1}/${sceneState.totalScenes}${
        sceneState.nextSceneTitle
          ? isZh
            ? ` · 接下来：${sceneState.nextSceneTitle}`
            : ` · Next: ${sceneState.nextSceneTitle}`
          : isZh
          ? ' · 最后一站'
          : ' · Final stop'
      }`
    : chapterLabel;

  // Compact slim header bar with autism-friendly predictability cue
  const header = document.createElement('div');
  header.className = 'panel-header';
  header.innerHTML = `
    <div class="panel-header-left">
      <span class="panel-chapter" title="${esc(stepText)}">${esc(stepText)}</span>
    </div>
    <button type="button" class="panel-toggle-btn" data-toggle-collapse="1" aria-label="${esc(t('panel.hidePanel'))}">
      ${esc(t('panel.hidePanel'))} ▾
    </button>
  `;
  header.querySelector('[data-toggle-collapse]')?.addEventListener('click', () => {
    sceneState.collapsed = true;
    renderPanel();
  });
  shell.appendChild(header);

  // Layer 1 body: ONLY the current single narration sentence + progress dots
  const scroll = document.createElement('div');
  scroll.className = 'panel-scroll';

  const narBox = document.createElement('div');
  narBox.className = 'narration-box';
  narBox.setAttribute('aria-live', 'polite');
  narBox.innerHTML = `
    <p class="narration-text">${esc(narrationLines[idx])}</p>
    ${
      narrationLines.length > 1
        ? `
      <div class="narration-nav">
        <div class="narration-dots" aria-hidden="true">
          ${narrationLines
            .map((_, i) => `<span class="narration-dot ${i === idx ? 'is-current' : ''}"></span>`)
            .join('')}
        </div>
        ${
          hasMoreLines
            ? `<span style="font-size:var(--text-xs); color:var(--ink-soft); font-weight:700;">${esc(t('panel.tapAdvance'))}</span>`
            : ''
        }
      </div>
    `
        : ''
    }
  `;

  if (hasMoreLines) {
    narBox.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!canRunPanelStep()) return;
      sceneState.narrationIndex = Math.min(narrationLines.length - 1, sceneState.narrationIndex + 1);
      renderPanel();
    });
  }
  scroll.appendChild(narBox);
  shell.appendChild(scroll);

  // Clean lightweight footer action bar:
  // - Right primary button (Continue / Finish) always lets the player advance 1 scene immediately
  //   (preserving 1-click minimum exit; never forces reading extra narration lines first).
  // - Left optional button lets the player read more narration lines, view inner thoughts, or open choices at their own pace.
  const footer = document.createElement('div');
  footer.className = 'panel-footer';

  const leftActions = document.createElement('div');
  leftActions.className = 'panel-footer-actions';

  if (hasMoreLines) {
    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn-warm btn-sm';
    nextBtn.dataset.nextLine = '1';
    nextBtn.textContent = t('panel.nextLine');
    bindGuardedStepButton(nextBtn, () => {
      sceneState.narrationIndex = Math.min(narrationLines.length - 1, sceneState.narrationIndex + 1);
      renderPanel();
    });
    leftActions.appendChild(nextBtn);
  } else if (hasUnseenInner) {
    const innerBtn = document.createElement('button');
    innerBtn.type = 'button';
    innerBtn.className = 'btn btn-warm btn-sm';
    innerBtn.dataset.openInner = '1';
    innerBtn.textContent = t('panel.innerBtn');
    bindGuardedStepButton(innerBtn, () => launchInnerModal());
    leftActions.appendChild(innerBtn);
  } else if (hasChoices) {
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'btn btn-warm btn-sm';
    openBtn.dataset.openChoices = '1';
    openBtn.textContent = sceneState.pickedChoice ? t('panel.viewChoice') : t('panel.openChoices');
    bindGuardedStepButton(openBtn, () => launchChoicesModal());
    leftActions.appendChild(openBtn);
  }

  const continueBtn = document.createElement('button');
  continueBtn.type = 'button';
  continueBtn.className = 'btn btn-primary btn-sm';
  continueBtn.dataset.continueScene = '1';
  continueBtn.dataset.primaryAdvance = '1';
  continueBtn.textContent = primaryLabel;
  bindGuardedStepButton(continueBtn, advanceSceneOne);

  footer.appendChild(leftActions);
  footer.appendChild(continueBtn);
  shell.appendChild(footer);

  panelEl.innerHTML = '';
  panelEl.appendChild(shell);
}

export function initPanel(cbs = {}) {
  callbacks = cbs;
  panelEl = document.getElementById('ui-panel');
  hintEl = document.getElementById('ui-stage-hint');
  subscribe((next, prev) => {
    if (next?.settings?.accessibility?.predictabilityBar !== prev?.settings?.accessibility?.predictabilityBar) {
      renderPanel();
    }
  });
  return { setPanelScene, renderPanel, openChoicesModal: launchChoicesModal };
}

export default { initPanel, setPanelScene, renderPanel };
