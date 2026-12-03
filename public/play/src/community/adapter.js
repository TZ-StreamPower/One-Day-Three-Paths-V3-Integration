/**
 * Local-only Community Adapter (WP6: src/community/adapter.js).
 * Uses localStorage wrapped in try/catch; zero network requests, zero PII.
 * Exposes async submitTip / listTips / submitVerification / listVerifications
 * so a real backend can replace this adapter later without changing callers.
 */

const TIPS_KEY = 'ucl_east_fp_community_tips_v1';
const VERIFY_KEY = 'ucl_east_fp_community_verify_v1';

function readJson(key, fallback) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * List locally saved student tips (newest first).
 * @returns {Promise<Array>}
 */
export async function listTips() {
  return readJson(TIPS_KEY, []);
}

/**
 * Save a structured tip for the next student locally.
 * Template: { sceneId, sceneTitle, helpful, line, lang }
 * @returns {Promise<{ ok: boolean, item: object }>}
 */
export async function submitTip({ sceneId = '', sceneTitle = '', helpful = '', line = '', lang = 'en-GB' } = {}) {
  const cleanLine = String(line || '').trim().slice(0, 280);
  const cleanHelpful = String(helpful || '').trim().slice(0, 160);
  const cleanSceneTitle = String(sceneTitle || sceneId || '').trim().slice(0, 80);

  if (!cleanLine && !cleanHelpful) {
    return { ok: false, item: null };
  }

  const item = {
    id: makeId('tip'),
    sceneId: String(sceneId || '').trim(),
    sceneTitle: cleanSceneTitle,
    helpful: cleanHelpful,
    line: cleanLine,
    lang: lang === 'zh-CN' ? 'zh-CN' : 'en-GB',
    createdAt: new Date().toISOString().slice(0, 10),
  };

  const existing = readJson(TIPS_KEY, []);
  const next = [item, ...existing].slice(0, 50);
  const ok = writeJson(TIPS_KEY, next);
  return { ok, item };
}

/**
 * Remove a locally saved tip by id.
 * @returns {Promise<boolean>}
 */
export async function deleteTip(id) {
  const existing = readJson(TIPS_KEY, []);
  const next = existing.filter((t) => t && t.id !== id);
  return writeJson(TIPS_KEY, next);
}

/**
 * List locally saved verification notes for to_verify facts.
 * @returns {Promise<Array>}
 */
export async function listVerifications() {
  return readJson(VERIFY_KEY, []);
}

/**
 * Save a local verification note for a to_verify fact.
 * @returns {Promise<{ ok: boolean, item: object }>}
 */
export async function submitVerification({ factId = '', factTitle = '', note = '', lang = 'en-GB' } = {}) {
  const cleanFactId = String(factId || '').trim();
  const cleanNote = String(note || '').trim().slice(0, 400);
  if (!cleanFactId || !cleanNote) {
    return { ok: false, item: null };
  }

  const item = {
    id: makeId('verify'),
    factId: cleanFactId,
    factTitle: String(factTitle || cleanFactId).trim().slice(0, 120),
    note: cleanNote,
    lang: lang === 'zh-CN' ? 'zh-CN' : 'en-GB',
    createdAt: new Date().toISOString().slice(0, 10),
  };

  const existing = readJson(VERIFY_KEY, []);
  // Replace previous local note for the same factId if present, else prepend
  const filtered = existing.filter((v) => v && v.factId !== cleanFactId);
  const next = [item, ...filtered].slice(0, 60);
  const ok = writeJson(VERIFY_KEY, next);
  return { ok, item };
}

/**
 * Remove a locally saved verification note by factId.
 * @returns {Promise<boolean>}
 */
export async function deleteVerification(factId) {
  const existing = readJson(VERIFY_KEY, []);
  const next = existing.filter((v) => v && v.factId !== factId);
  return writeJson(VERIFY_KEY, next);
}

export default {
  listTips,
  submitTip,
  deleteTip,
  listVerifications,
  submitVerification,
  deleteVerification,
};
