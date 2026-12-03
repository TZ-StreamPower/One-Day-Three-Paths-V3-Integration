/**
 * Event bus (SPEC_PATCH_v2 §J2)
 * Fixed event names:
 *  - scene:enter       { sceneId, index, chapter, mode }
 *  - scene:exit        { sceneId }
 *  - panel:toggle      { open }
 *  - choice:made       { sceneId, optionId, tags[], load, energy, sets }
 *  - load:changed      { load, band }   band in 'calm'|'busy'|'overload'
 *  - overload:start    {}
 *  - overload:recover  { via }          via in 'headphones'|'quiet'|'pause'
 *  - fx:play           { id, intensity, ms }
 *  - audio:cue         { id, captionKey, caption? }
 *  - settings:changed  { path, value }
 *  - density:changed   { level }        level in 'quiet'|'normal'|'busy'
 *  - item:changed      { items[] }
 */

const listeners = new Map();

export function on(type, handler) {
  if (typeof handler !== 'function') return () => {};
  let set = listeners.get(type);
  if (!set) {
    set = new Set();
    listeners.set(type, set);
  }
  set.add(handler);
  return () => {
    set.delete(handler);
    if (set.size === 0) listeners.delete(type);
  };
}

export function once(type, handler) {
  const off = on(type, (detail) => {
    off();
    handler(detail);
  });
  return off;
}

export function emit(type, detail = {}) {
  const set = listeners.get(type);
  if (!set) return;
  for (const fn of [...set]) {
    try {
      fn(detail);
    } catch (err) {
      console.error(`[bus] Error in listener for "${type}":`, err);
    }
  }
}

export function clearAllListeners() {
  listeners.clear();
}

export default { on, once, emit, clearAllListeners };
