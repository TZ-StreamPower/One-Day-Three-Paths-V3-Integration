/**
 * Standalone Layer-2 Choices Modal, Pre-scene decisions, Dialogue,
 * Seminar Rhythm Bar, Result card, and Layer-2 Help/What-if sub-modals (src/ui/choices.js).
 */

import { emit } from '../core/bus.js';
import { get as getState, set as setState, toggleEquipped } from '../core/state.js';
import { t, getUi } from '../core/i18n.js';
import { openWindowCard, closeModal, showHelpCard, showWhatIfCard } from './cards.js';
import { setPhoneOverlay } from '../hands.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getStrategyLabel(tag) {
  const ui = getUi();
  return ui.strategyLabels?.[tag] || t(`tags.${tag}`) || tag;
}

export function renderSeminarRhythmHtml(showRule) {
  const ui = getUi();
  const chips = t('panel.rhythmSpeaking');
  const list = Array.isArray(chips)
    ? chips
    : ['"...I agree"', '"...in the reading"', 'Pause — gap to speak', '"...maybe check"', '"...page 12"', 'Pause — gap to speak'];
  const doubled = [...list, ...list];

  return `
    <div class="rhythm-bar">
      <div class="rhythm-head">
        <span class="rhythm-title">💬 ${esc(ui.hud?.discussionRhythmTitle || t('panel.rhythmTitle'))}</span>
        <button type="button" class="btn btn-sm ${showRule ? 'btn-warm' : ''}" data-rhythm-rule="1">
          ${esc(showRule ? t('panel.rhythmRuleHide') : ui.hud?.showUnwrittenRule || t('panel.rhythmRuleShow'))}
        </button>
      </div>
      <div class="rhythm-track" aria-hidden="true">
        <div class="rhythm-stream">
          ${doubled
            .map((label) => {
              const isPause = /pause|停顿/i.test(label);
              return `<span class="rhythm-chip ${isPause ? 'is-pause' : ''}">${esc(label)}</span>`;
            })
            .join('')}
        </div>
      </div>
      ${
        showRule
          ? `<div class="rhythm-rule-box">${esc(ui.hud?.unwrittenRuleText || t('panel.rhythmRuleText'))}</div>`
          : ''
      }
    </div>
  `;
}

export function applyChoiceEffects(scene, choice) {
  const s = getState();
  const deltaLoad = typeof choice.load === 'number' ? choice.load : 0;
  const deltaEnergy = typeof choice.energy === 'number' ? choice.energy : 0;
  const nextLoad = Math.max(0, Math.min(10, (s.load ?? 1) + deltaLoad));
  const nextEnergy = Math.max(0, (s.energy ?? 0) + deltaEnergy);

  const logEntry = {
    sceneId: scene.id,
    optionId: choice.id,
    tags: Array.isArray(choice.tags) ? [...choice.tags] : [],
    t: Date.now(),
  };

  const patch = {
    load: nextLoad,
    energy: nextEnergy,
    log: [...s.log, logEntry],
  };

  if (choice.sets) {
    if (choice.sets.flag) {
      patch.flags = { ...s.flags, [choice.sets.flag]: true };
    }
    if (choice.sets.landmark && !s.landmarks.includes(choice.sets.landmark)) {
      patch.landmarks = [...s.landmarks, choice.sets.landmark];
    }
    if (choice.sets.phrase && !s.phrases.includes(choice.sets.phrase)) {
      patch.phrases = [...s.phrases, choice.sets.phrase];
    }
    if (choice.sets.item && !s.items.includes(choice.sets.item) && s.items.length < 4) {
      patch.items = [...s.items, choice.sets.item];
    }
  }

  setState(patch);

  // Equip gear immediately and surface the topbar "Off / 摘下" toggle pill
  const tags = choice.tags || [];
  if (tags.includes('headphones') && !getState().equipped?.headphones) {
    toggleEquipped('headphones');
  }
  if (tags.includes('sunglasses') && !getState().equipped?.sunglasses) {
    toggleEquipped('sunglasses');
  }
  if (tags.includes('map') && (scene.id === 'visit-3189' || scene.id === 'visit-3193' || scene.id === 'visit-3203')) {
    setPhoneOverlay(scene.id === 'visit-3189' ? 'map' : 'timetable');
  }

  emit('choice:made', {
    sceneId: scene.id,
    optionId: choice.id,
    tags: logEntry.tags,
    load: deltaLoad,
    energy: deltaEnergy,
    sets: choice.sets || null,
  });
}

/**
 * Opens the clean standalone Layer-2 Choices / Result modal window.
 * Keeps each modal light:
 *  - Pre-scene prompt (if applicable) -> transitions cleanly to Choices
 *  - Dialogue + optional Seminar Rhythm Bar + Choices -> transitions cleanly to Result Card
 *  - Result Card -> separate sub-modals for "What people around you can do" and "What-if",
 *    each with "← Back" returning right back to this Result Card.
 */
export function openChoicesModal(opts) {
  const {
    getScene,
    getSceneState,
    onPickPre,
    onPickChoice,
    onRetryChoice,
    onToggleRhythmRule,
    onContinue,
    onClose,
  } = opts;

  const scene = getScene();
  const st = getSceneState();
  if (!scene) return;

  const s = getState();
  const ui = getUi();

  const modalTitle = st.pickedChoice
    ? t('panel.resultTitle')
    : scene.title || t('panel.choicesTitle');

  const reopenSelf = () => openChoicesModal(opts);

  openWindowCard({
    title: modalTitle,
    bodyHtml: `<div data-choices-modal-body="1" style="display:flex; flex-direction:column; gap:12px;"></div>`,
    onMount: (body) => {
      const root = body.querySelector('[data-choices-modal-body]');
      if (!root) return;

      // 1. Pre-scene decision (e.g. Scene 12: Go now vs Wait until after 14:00)
      if (scene.pre && !st.preAnswered) {
        root.innerHTML = `
          <p class="choices-prompt" style="margin:0;">${esc(scene.pre.prompt)}</p>
          <div class="choice-list">
            ${scene.pre.options
              .map(
                (opt) => `
              <button type="button" class="choice-btn" data-pre-id="${esc(opt.id)}">
                <span>${esc(opt.label)}</span>
              </button>
            `
              )
              .join('')}
          </div>
        `;
        root.querySelectorAll('[data-pre-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const opt = scene.pre.options.find((o) => o.id === btn.dataset.preId);
            if (!opt) return;
            if (opt.sets?.flag) {
              const flags = { ...getState().flags, [opt.sets.flag]: true };
              const patch = { flags };
              if (opt.sets.flag === 'waitedCafe') patch.density = 'quiet';
              setState(patch);
            }
            onPickPre?.(opt);
            reopenSelf();
          });
        });
        return;
      }

      // 2. Result Card view (after picking a choice)
      if (st.pickedChoice) {
        const picked = st.pickedChoice;
        const tags = Array.isArray(picked.tags) ? picked.tags : [];
        const helpLabel = ui.hud?.helpCardTitle
          ? `${ui.hud.helpCardTitle} ›`
          : t('panel.helpBtn');
        const whatIfLabel = scene.whatIf?.label
          ? `${scene.whatIf.label} ›`
          : t('panel.whatIfOff');

        root.innerHTML = `
          <div class="result-card">
            <p class="result-text">${esc(picked.result || '')}</p>
            ${
              tags.length
                ? `<div class="result-tags">${tags.map((tg) => `<span class="badge badge-tag">${esc(getStrategyLabel(tg))}</span>`).join('')}</div>`
                : ''
            }
            <p class="result-ask">${esc(ui.hud?.doesThisWork || t('panel.resultAsk'))}</p>
          </div>

          <div class="cta-stack">
            ${
              scene.helpCard
                ? `<button type="button" class="btn btn-lilac btn-block" data-open-help="1">👥 ${esc(helpLabel)}</button>`
                : ''
            }
            ${
              scene.whatIf
                ? `<button type="button" class="btn btn-warm btn-block" data-toggle-whatif="1">🔄 ${esc(whatIfLabel)}</button>`
                : ''
            }
            <div style="display:flex; gap:8px; margin-top:2px;">
              <button type="button" class="btn btn-sm btn-soft" style="flex:1; white-space:nowrap;" data-retry-choice="1">${esc(t('panel.tryAnother'))}</button>
              <button type="button" class="btn btn-sm btn-primary" style="flex:1; white-space:nowrap;" data-modal-continue="1">${esc(st.isLastScene ? t('panel.finish') : t('panel.continue'))}</button>
            </div>
          </div>
        `;

        root.querySelector('[data-open-help]')?.addEventListener('click', () => {
          showHelpCard(scene.helpCard, { onBack: reopenSelf });
        });

        root.querySelector('[data-toggle-whatif]')?.addEventListener('click', () => {
          const cur = getState();
          setState({ whatIf: { ...cur.whatIf, [scene.id]: true } });
          showWhatIfCard(scene.whatIf, { onBack: reopenSelf });
        });

        root.querySelector('[data-retry-choice]')?.addEventListener('click', () => {
          onRetryChoice?.();
          reopenSelf();
        });

        const modalContinueBtn = root.querySelector('[data-modal-continue]');
        if (modalContinueBtn) {
          let continueHandled = false;
          modalContinueBtn.addEventListener('keydown', (e) => {
            if ((e.key === 'Enter' || e.key === ' ') && e.repeat) {
              e.preventDefault();
              e.stopPropagation();
            }
          });
          modalContinueBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (continueHandled) return;
            const cur = getState();
            if (cur?.paused || cur?.somatic?.emergencyFade) return;
            continueHandled = true;
            closeModal();
            onContinue?.({ fromModal: true });
          });
        }
        return;
      }

      // 3. Dialogue + Seminar Rhythm Bar + Choice Buttons
      if (scene.dialogue) {
        const dlg = document.createElement('div');
        dlg.className = 'dialogue-box';
        dlg.innerHTML = `
          <span class="dialogue-speaker">${esc(scene.dialogue.speaker)}</span>
          <p class="dialogue-line">${esc(scene.dialogue.line)}</p>
          ${
            scene.dialogue.isExampleDirections
              ? `<div class="dialogue-disclaimer">${esc(ui.common?.exampleDirections || t('panel.exampleDisclaimer'))}</div>`
              : ''
          }
        `;
        root.appendChild(dlg);
      }

      if (scene.discussionRhythm || scene.id === 'visit-3188') {
        const rWrap = document.createElement('div');
        rWrap.innerHTML = renderSeminarRhythmHtml(st.showRhythmRule);
        rWrap.querySelector('[data-rhythm-rule]')?.addEventListener('click', () => {
          onToggleRhythmRule?.();
          reopenSelf();
        });
        root.appendChild(rWrap);
      }

      if (Array.isArray(scene.choices) && scene.choices.length > 0) {
        const prompt = document.createElement('p');
        prompt.className = 'choices-prompt';
        prompt.textContent = ui.hud?.choicesTitle || t('panel.choosePrompt');
        root.appendChild(prompt);

        const listEl = document.createElement('div');
        listEl.className = 'choice-list';

        const availableChoices = scene.choices.filter((c) => {
          if (!c.requires) return true;
          if (c.requires.item && !s.items.includes(c.requires.item)) return false;
          if (c.requires.checklist && !s.checklist?.[c.requires.checklist]) return false;
          return true;
        });

        const displayList = availableChoices.length > 0 ? availableChoices : scene.choices;

        displayList.forEach((choice) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'choice-btn';
          btn.dataset.choiceId = choice.id;
          const firstTag = Array.isArray(choice.tags) && choice.tags[0] ? getStrategyLabel(choice.tags[0]) : '';
          btn.innerHTML = `
            <span>${esc(choice.label)}</span>
            ${firstTag ? `<span class="choice-meta">${esc(firstTag)}</span>` : ''}
          `;

          btn.addEventListener('keydown', (e) => {
            if ((e.key === 'Enter' || e.key === ' ') && e.repeat) {
              e.preventDefault();
              e.stopPropagation();
            }
          });
          btn.addEventListener('click', () => {
            const cur = getState();
            if (cur?.paused || cur?.somatic?.emergencyFade) return;
            applyChoiceEffects(scene, choice);
            onPickChoice?.(choice);
            reopenSelf();
          });

          listEl.appendChild(btn);
        });

        root.appendChild(listEl);
      }
    },
    onClose,
  });
}

export default { openChoicesModal, renderSeminarRhythmHtml, applyChoiceEffects };
