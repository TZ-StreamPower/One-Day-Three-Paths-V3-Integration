/**
 * Local-only storage helper. All calls wrapped in try/catch (MASTER_SPEC §4.8).
 * Never sends data over the network.
 */

const STORAGE_KEY = 'ucl_east_fp_state_v1';

export function getItem(key, fallback = null) {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setItem(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeItem(key) {
  try {
    window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function loadSavedState() {
  return getItem(STORAGE_KEY, null);
}

export function saveStateSnapshot(snapshot) {
  const toSave = {
    lang: snapshot.lang,
    audience: snapshot.audience,
    settings: snapshot.settings,
    checklist: snapshot.checklist,
    items: snapshot.items,
    equipped: snapshot.equipped,
    departure: snapshot.departure,
    log: snapshot.log,
    landmarks: snapshot.landmarks,
    phrases: snapshot.phrases,
    whatIf: snapshot.whatIf,
    plan: snapshot.plan,
    flags: snapshot.flags,
    visitedHotspots: snapshot.visitedHotspots,
  };
  return setItem(STORAGE_KEY, toSave);
}

export function clearSavedState() {
  return removeItem(STORAGE_KEY);
}

export default {
  getItem,
  setItem,
  removeItem,
  loadSavedState,
  saveStateSnapshot,
  clearSavedState,
};
