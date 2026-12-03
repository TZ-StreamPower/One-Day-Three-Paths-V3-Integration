/**
 * Anonymous Local Experience JSON Exporter (WP6: src/export.js).
 * Follows MASTER_SPEC §8 & SPEC_PATCH_v2 §G:
 * - Zero personal/identifying data (no name, age, gender, email, or device ID)
 * - Triggered ONLY when the player explicitly clicks Export
 * - Zero network requests (offline Blob download only)
 */

import CONFIG from '../config.js';
import { get as getState } from './core/state.js';
import { getUi } from './core/i18n.js';
import { listTips, listVerifications } from './community/adapter.js';
import { buildPlanCardData } from './plancard.js';

/**
 * Build an anonymous JSON snapshot of the player's experience.
 * Schema aligned with MASTER_SPEC §8:
 * { version, preset, itemsPacked, choices:[{sceneId, optionId, strategyTag}], planCard, tips, verifyNotes }
 */
export async function exportExperience(options = {}) {
  const s = options.state || getState();
  const ui = options.ui || getUi();
  const tips = Array.isArray(options.tips) ? options.tips : await listTips();
  const verifyNotes = Array.isArray(options.verifyNotes)
    ? options.verifyNotes
    : await listVerifications();
  const planCard = options.planCard || buildPlanCardData(s, ui);

  const checklistChecked = Object.entries(s.checklist || {})
    .filter(([, checked]) => Boolean(checked))
    .map(([key]) => key);

  const choices = (s.log || []).map((entry) => ({
    sceneId: entry.sceneId || '',
    optionId: entry.optionId || '',
    strategyTag: Array.isArray(entry.tags) ? [...entry.tags] : [],
  }));

  const payload = {
    version: CONFIG.version || '1.0.0',
    exportedDate: new Date().toISOString().slice(0, 10),
    lang: s.lang || 'en-GB',
    mode: s.mode || 'full',
    audience: s.audience || 'self',
    preset: s.settings?.preset || 'standard',
    departure: s.departure || 'normal',
    checklistCompleted: checklistChecked,
    itemsPacked: Array.isArray(s.items) ? [...s.items] : [],
    choices,
    pledge: s.plan?.pledge || '',
    planCard: {
      primaryRoute: planCard.primaryRoute,
      backupRoute: planCard.backupRoute,
      landmarks: planCard.landmarks,
      communication: planCard.communication,
      contacts: planCard.contacts,
      sensoryTools: planCard.sensoryTools,
      customNote: planCard.customNote,
    },
    tips: tips.map((item) => ({
      sceneId: item.sceneId,
      sceneTitle: item.sceneTitle,
      helpful: item.helpful,
      line: item.line,
      lang: item.lang,
    })),
    verifyNotes: verifyNotes.map((item) => ({
      factId: item.factId,
      factTitle: item.factTitle,
      note: item.note,
      lang: item.lang,
    })),
  };

  return payload;
}

/**
 * Trigger an offline JSON file download. Must only be called from a user click handler.
 */
export async function downloadExperienceJson(options = {}) {
  const payload = await exportExperience(options);
  const jsonText = JSON.stringify(payload, null, 2);
  const filename = `ucl-east-experience-${payload.exportedDate}.json`;

  try {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true, filename, payload };
  } catch {
    return { ok: false, filename, payload };
  }
}

export function init() {
  return { exportExperience, downloadExperienceJson };
}

export default {
  init,
  exportExperience,
  downloadExperienceJson,
};
