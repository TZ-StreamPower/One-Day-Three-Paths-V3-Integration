/**
 * 7 Play Modes & URL routing (SPEC_PATCH_v2 §B & §H).
 * Supports:
 *  ?play=full|route|cafe|matchday|lecture|seminar|app
 *  ?lang=en-GB|zh-CN
 *  ?debug=walk
 *  ?scene=<sceneId>
 *  ?modules=all
 */

export const MODES = {
  full: {
    id: 'full',
    isMini: false,
    sceneIds: null, // All 30 scenes (00 home -> 01..29)
    targetMinutes: '20–25',
  },
  route: {
    id: 'route',
    isMini: true,
    sceneIds: [
      'station',
      'station-stairs',
      'station-subway-entry',
      'station-subway-corridor',
      'station-ticket-hall',
      'construction-dog',
      'aquatics',
      'visit-3189',
      'visit-3191',
      'visit-3192',
      'visit-3193',
      'visit-3194',
    ],
    targetMinutes: '≤5',
  },
  cafe: {
    id: 'cafe',
    isMini: true,
    sceneIds: ['visit-3199', 'visit-3200'],
    targetMinutes: '≤4',
  },
  matchday: {
    id: 'matchday',
    isMini: true,
    sceneIds: ['visit-3206', 'visit-3207', 'aquatics-matchday', 'westfield'],
    targetMinutes: '≤5',
  },
  lecture: {
    id: 'lecture',
    isMini: true,
    sceneIds: ['visit-3210'],
    targetMinutes: '≤3',
  },
  seminar: {
    id: 'seminar',
    isMini: true,
    sceneIds: ['visit-3188'],
    targetMinutes: '≤3',
  },
  app: {
    id: 'app',
    isMini: true,
    sceneIds: ['visit-3205'],
    targetMinutes: '≤3',
  },
};

export const MODE_ORDER = ['full', 'route', 'cafe', 'matchday', 'lecture', 'seminar', 'app'];

export function parseUrlParams() {
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const rawPlay = (params.get('play') || 'full').trim().toLowerCase();
  const mode = MODES[rawPlay] ? rawPlay : 'full';
  const rawLang = params.get('lang');
  const lang = rawLang === 'en-GB' || rawLang === 'zh-CN' ? rawLang : null;
  const debugWalk = params.get('debug') === 'walk';
  const jumpScene = params.get('scene') || null;
  const loadAllModules = params.get('modules') === 'all';
  const demo = params.get('demo') === '1';
  const rawPreset = (params.get('preset') || '').trim().toLowerCase();
  const preset = ['calm', 'light', 'standard', 'dramatic'].includes(rawPreset) ? rawPreset : null;
  const seed = params.get('seed') || null;
  return { mode, lang, debugWalk, jumpScene, loadAllModules, demo, preset, seed };
}

export function getModeConfig(modeId) {
  return MODES[modeId] || MODES.full;
}

export function getModeSceneList(modeId, allScenes) {
  const cfg = getModeConfig(modeId);
  if (!cfg.sceneIds) {
    return [...allScenes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  const byId = new Map(allScenes.map((s) => [s.id, s]));
  return cfg.sceneIds.map((id) => byId.get(id)).filter(Boolean);
}

/**
 * V3 Final Integration: URL of a screen in the combined app that hosts this game.
 * The game is served from /play/, so the app's routes live one level up ("../guide").
 */
export function hubUrl(path = '') {
  try {
    return new URL(`../${String(path).replace(/^\/+/, '')}`, window.location.href).toString();
  } catch {
    return `/${path}`;
  }
}

/**
 * Notify host Neuro Nook app (or iframe parent) when exiting or completing a run.
 * V3 Final Integration: when the game runs as a page of the combined app (not in an
 * iframe), "Return to guide" now opens the app's Guide instead of doing nothing.
 */
export function notifyParentExit(reason = 'exit') {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'ucl-game:exit', reason }, '*');
      return;
    }
  } catch {
    // ignore cross-origin postMessage errors
  }
  try {
    window.location.assign(hubUrl('guide'));
  } catch {
    // ignore
  }
}

export default {
  MODES,
  MODE_ORDER,
  parseUrlParams,
  getModeConfig,
  getModeSceneList,
  notifyParentExit,
  hubUrl,
};
