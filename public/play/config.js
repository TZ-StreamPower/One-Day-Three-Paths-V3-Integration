/**
 * Global runtime configuration for UCL East First-Person Experience.
 * Keep external URLs empty unless intentionally configured for deployment.
 */
export const CONFIG = {
  version: '2.3.0',

  // Optional external feedback form (SPEC_PATCH_v2 §G).
  // When empty string, the "Tell us what you think (2 min)" button is hidden.
  // When set, it is the ONLY external link in the game and opens in a new tab only on click.
  feedbackUrl: '',

  // Art plane reference coordinates (2:3 portrait)
  artPlane: {
    width: 1024,
    height: 1536,
  },

  // Lazy-loading window: current scene + next N scenes
  preloadAhead: 2,

  // Integrated work-package modules (WP3–WP6).
  // All shipped modules are enabled by default so index.html loads full functionality
  // directly without needing ?modules=all. walkOverlay renders only when ?debug=walk.
  modules: {
    sensory: true,
    effects: true,
    audio: true,
    captions: true,
    settingsView: true,
    entities: true,
    atmosphere: true,
    prologue: true,
    ending: true,
    walkOverlay: true,
    bodyReactions: true,
    voices: true,
    demo: true, // demo.js only mounts when the URL has ?demo=1
  },
};

export default CONFIG;
