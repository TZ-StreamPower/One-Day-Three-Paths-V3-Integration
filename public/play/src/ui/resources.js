/**
 * Always-available Resources & Support Library modal (src/ui/resources.js).
 * Reads verbatim guide data from WP1's ui.json when loaded, with full fallback.
 */

import { t, getUi } from '../core/i18n.js';
import { openWindowCard } from './cards.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openResourcesModal(initialTab = 'contacts') {
  let activeTab = initialTab;

  const renderContent = (container) => {
    const ui = getUi();
    const res = ui.resources || {};
    const endRes = ui.ending?.resources || {};
    const tips = ui.ending?.tenTips?.items || res.tips || [];
    const words = endRes.wordsList || (res.glossary || []).map((g) => ({ word: g.term, meaning: g.def }));
    const contacts = res.contacts || [];
    const places = res.places || [];
    const crisisTitle = endRes.crisisTitle || t('resources.crisisTitle');
    const crisisBody = endRes.crisisText || t('resources.crisisBody');

    let tabBody = '';
    if (activeTab === 'contacts') {
      tabBody = `
        <div class="crisis-card" style="margin-bottom:12px;">
          <strong style="display:block; margin-bottom:4px;">${esc(crisisTitle)}</strong>
          <p style="margin:0; font-size:var(--text-sm); font-weight:700;">${esc(crisisBody)}</p>
        </div>
        <ul class="resource-list">
          ${contacts
            .map(
              (c) => `
            <li class="resource-item">
              <strong>${esc(c.name)}</strong>
              <span>${esc(c.detail)}</span>
              ${
                c.toVerify
                  ? `<div style="margin-top:6px;"><span class="badge badge-verify">${esc(c.toVerify)}</span></div>`
                  : ''
              }
            </li>
          `
            )
            .join('')}
        </ul>
      `;
    } else if (activeTab === 'places') {
      tabBody = `
        <ul class="resource-list">
          ${places
            .map(
              (p) => `
            <li class="resource-item">
              <strong>${esc(p.name)}</strong>
              <span>${esc(p.detail)}</span>
              ${
                p.toVerify
                  ? `<div style="margin-top:6px;"><span class="badge badge-verify">${esc(t('panel.stillChecking'))}</span></div>`
                  : ''
              }
            </li>
          `
            )
            .join('')}
        </ul>
      `;
    } else if (activeTab === 'tips') {
      tabBody = `
        <ol class="resource-list" style="counter-reset:tip;">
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
      `;
    } else if (activeTab === 'glossary') {
      tabBody = `
        <ul class="resource-list">
          ${words
            .map(
              (w) => `
            <li class="resource-item">
              <strong>${esc(w.word)}</strong>
              <span>${esc(w.meaning)}</span>
            </li>
          `
            )
            .join('')}
        </ul>
      `;
    }

    container.innerHTML = `
      <div class="tab-row" role="tablist">
        <button type="button" class="tab-btn" role="tab" data-res-tab="contacts" aria-selected="${activeTab === 'contacts'}">${esc(t('resources.tabContacts'))}</button>
        <button type="button" class="tab-btn" role="tab" data-res-tab="places" aria-selected="${activeTab === 'places'}">${esc(t('resources.tabPlaces'))}</button>
        <button type="button" class="tab-btn" role="tab" data-res-tab="tips" aria-selected="${activeTab === 'tips'}">${esc(t('resources.tabTips'))}</button>
        <button type="button" class="tab-btn" role="tab" data-res-tab="glossary" aria-selected="${activeTab === 'glossary'}">${esc(t('resources.tabGlossary'))}</button>
      </div>
      <div style="margin-bottom:14px;">${tabBody}</div>
      <button type="button" class="btn btn-primary btn-block" data-close-card="1">${esc(t('panel.close'))}</button>
    `;

    container.querySelectorAll('[data-res-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.resTab;
        renderContent(container);
      });
    });
    container.querySelector('[data-close-card]')?.addEventListener('click', () => {
      container.closest('.sticker-window')?.querySelector('[data-modal-close]')?.click();
    });
  };

  openWindowCard({
    title: t('resources.title'),
    bodyHtml: `<div data-res-root="1"></div>`,
    onMount: (body) => renderContent(body.querySelector('[data-res-root]')),
  });
}

export default { openResourcesModal };
