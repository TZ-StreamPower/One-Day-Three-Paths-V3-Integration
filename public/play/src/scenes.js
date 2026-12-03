/**
 * Scene data loader & variant/conditional resolver.
 * Automatically loads WP1's content/<lang>/scenes.json; includes a spec-accurate
 * fallback so WP2 can always boot standalone even if JSON files are absent.
 */

import CONFIG from '../config.js';

const FALLBACK_SCENES = [
  {
    id: 'home', order: 0, file: '00_home_tea.webp', chapter: 0, clock: '08:30', title: 'At home',
    senses: { S: 0, L: 0, C: 0, O: 0, T: 0, U: 0 }, entities: 'off',
    narration: ['You have a warm mug of tea nearby. Check your laptop, pack your bag, and decide when to leave.'],
    inner: ['Taking a few minutes to plan ahead can make the first day feel steadier.'],
    hotspots: [
      { id: 'laptop', n: 1, x: 220, y: 620, label: 'Laptop · Before you arrive checklist', text: 'Check your before-arrival checklist.', action: 'openChecklist' },
      { id: 'backpack', n: 2, x: 795, y: 560, label: 'Backpack · Pack your bag', text: 'Pick up to 4 helpful items to bring.', action: 'openPack' },
      { id: 'door', n: 3, x: 940, y: 460, label: 'Coat · Departure time', text: 'Choose when to leave for campus.', action: 'openDeparture' },
    ],
    choices: [
      { id: 'head-out', label: 'Head out to Stratford Station', result: 'You pick up your bag and head out.', tags: ['prepare'], load: 0, energy: 0 },
    ],
    factIds: [],
  },
  {
    id: 'station', order: 1, file: '01_station.webp', chapter: 1, clock: '11:00', title: 'Station',
    senses: { S: 2, L: 2, C: 2, O: 0, T: 1, U: 1 }, entities: 'normal',
    narration: ['You are at Stratford Station. Look for signs to the exit marked "Olympic Park". There is step-free access with a lift.'],
    inner: ['Lights are bright and the floor reflects them. Footsteps and suitcase wheels mix together.'],
    hotspots: [
      { id: 'signs', n: 1, x: 420, y: 290, label: 'Overhead signs', text: 'Follow signs to "Olympic Park", then take the lift or escalator up to Level 1.', factId: 'station-route' },
      { id: 'clock', n: 2, x: 500, y: 530, label: 'Station clock', text: 'There is no countdown here. You can take your time.' },
    ],
    choices: [
      { id: 'ucl-route', label: 'Follow Olympic Park signs (UCL 20-minute route)', result: 'You follow the signs towards the Olympic Park exit.', tags: ['map', 'landmark'], load: 0, energy: 1, sets: { landmark: 'churros' } },
      { id: 'pause-side', label: 'Step to the side and let the rush pass', result: 'People walk past you. You do not need to match their pace.', tags: ['wait', 'quiet'], load: -1, energy: 0 },
    ],
    factIds: ['station-route'],
    miniModes: ['route'],
  },
  {
    id: 'visit-3199', order: 12, file: '12_visit-3199.webp', chapter: 3, clock: '12:15', title: 'Café counter',
    senses: { S: 3, L: 2, C: 3, O: 2, T: 0, U: 1 }, entities: 'normal',
    narration: ['This is Marshgate Café on the ground floor. 12:00 to 14:00 is usually busiest.'],
    inner: ['Many people talk at once and trays clatter nearby.'],
    hotspots: [
      { id: 'menu', n: 1, x: 540, y: 420, label: 'Menu screens', text: 'Looking at the menu ahead of time helps you choose without pressure.', factId: 'cafe-public' },
      { id: 'hours', n: 2, x: 760, y: 760, label: 'Opening hours', text: 'Term-time hours and app ordering: Still being checked.', factId: 'cafe-hours' },
    ],
    dialogue: { speaker: 'Café staff', line: 'Hi there, what can I get for you?' },
    choices: [
      { id: 'phrase', label: 'Say: "Can I have the pasta, please?"', result: 'Staff: "Sure, one pasta coming right up."', tags: ['phrase'], load: 0, energy: 1, sets: { phrase: 'pasta' } },
      { id: 'point', label: 'Point to the item on the menu', result: 'Staff: "That one? No problem."', tags: ['point'], load: -1, energy: 0 },
    ],
    helpCard: { title: 'What people around you can do', items: ['Be patient. Give people time to answer.', 'Accept pointing, written notes or phone screens.'] },
    whatIf: { label: 'Try a different environment', narration: 'Staff keep the pace unhurried.', dialogue: 'Café staff: "No rush — you can point or show me on your phone."' },
    factIds: ['cafe-public', 'cafe-hours'],
    miniModes: ['cafe'],
  },
];

const sceneCache = new Map();
let manifestCache = null;
const preloadedUrls = new Set();

export async function loadManifest() {
  if (manifestCache) return manifestCache;
  try {
    const res = await fetch('./assets/scenes/manifest.json', { cache: 'no-cache' });
    if (res.ok) {
      manifestCache = await res.json();
      return manifestCache;
    }
  } catch {
    // ignore
  }
  manifestCache = { webpSupported: false, scenes: {} };
  return manifestCache;
}

export function normalizeSceneFile(file) {
  if (!file) return '01_station.webp';
  if (file === '00a_home_tea.png' || file === '00_home_tea.webp') {
    return '00_home_tea.webp';
  }
  return file;
}

export function getSceneImageUrl(scene) {
  const file = normalizeSceneFile(typeof scene === 'string' ? scene : scene?.file);
  if (manifestCache && manifestCache.scenes && manifestCache.scenes[file]?.webp) {
    return `./assets/scenes/${manifestCache.scenes[file].webp}`;
  }
  return `./assets/scenes/${file}`;
}

export async function loadScenes(lang) {
  const safeLang = lang === 'zh-CN' ? 'zh-CN' : 'en-GB';
  await loadManifest();

  if (sceneCache.has(safeLang)) {
    return sceneCache.get(safeLang);
  }

  try {
    const res = await fetch(`./content/${safeLang}/scenes.json`, { cache: 'no-cache' });
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.scenes || [];
      if (list.length > 0) {
        const sorted = [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        sceneCache.set(safeLang, sorted);
        return sorted;
      }
    }
  } catch {
    // fall through to built-in fallback
  }

  sceneCache.set(safeLang, FALLBACK_SCENES);
  return FALLBACK_SCENES;
}

export function getLoadedScenes(lang) {
  return sceneCache.get(lang) || FALLBACK_SCENES;
}

export function preloadUpcomingScenes(sceneList, currentIndex) {
  const ahead = CONFIG.preloadAhead ?? 2;
  for (let i = currentIndex; i <= Math.min(sceneList.length - 1, currentIndex + ahead); i++) {
    const url = getSceneImageUrl(sceneList[i]);
    if (!preloadedUrls.has(url)) {
      preloadedUrls.add(url);
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
    }
  }
}

/**
 * Resolve dynamic variants (based on state.flags) and conditional choice overrides
 * (based on state.checklist or state.flags) for a scene without mutating the source data.
 */
export function resolveScene(scene, stateSnap) {
  if (!scene) return null;
  let senses = { ...(scene.senses || { S: 1, L: 1, C: 1, O: 0, T: 0, U: 0 }) };
  let clock = scene.clock || '';
  let narration = Array.isArray(scene.narration) ? [...scene.narration] : [];

  if (Array.isArray(scene.variants)) {
    for (const v of scene.variants) {
      if (matchesCondition(v.when, stateSnap)) {
        if (v.senses) senses = { ...senses, ...v.senses };
        if (v.clock) clock = v.clock;
        if (Array.isArray(v.narration)) narration = [...v.narration];
      }
    }
  }

  let choices = Array.isArray(scene.choices) ? scene.choices.map((c) => ({ ...c })) : [];
  if (Array.isArray(scene.conditional)) {
    for (const cond of scene.conditional) {
      if (!matchesCondition(cond.when, stateSnap)) continue;
      const ov = cond.override;
      if (!ov) continue;
      if (ov.choiceId) {
        const idx = choices.findIndex((c) => c.id === ov.choiceId);
        if (idx >= 0) {
          choices[idx] = { ...choices[idx], ...ov, id: choices[idx].id };
        }
      }
      if (ov.narration && Array.isArray(ov.narration)) {
        narration = [...ov.narration];
      }
      if (ov.addChoice) {
        if (!choices.some((c) => c.id === ov.addChoice.id)) {
          choices.push({ ...ov.addChoice });
        }
      }
    }
  }

  return {
    ...scene,
    clock,
    senses,
    narration,
    choices,
  };
}

export function matchesCondition(when, stateSnap) {
  if (!when || typeof when !== 'object') return false;
  if (when.flag && !stateSnap.flags?.[when.flag]) return false;
  if (when.checklist && !stateSnap.checklist?.[when.checklist]) return false;
  if (when.item && !stateSnap.items?.includes(when.item)) return false;
  if (when.departure && stateSnap.departure !== when.departure) return false;
  return true;
}

export default {
  loadScenes,
  getLoadedScenes,
  getSceneImageUrl,
  normalizeSceneFile,
  preloadUpcomingScenes,
  resolveScene,
  matchesCondition,
};
