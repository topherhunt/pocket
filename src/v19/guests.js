// What a page built on this viewer (src/content/view.js) puts in it: set before view.js is imported.
export const guests = {
  /** Whether the page draws the trees and boulders itself, so the stand-ins are left out. */
  trees: false,
  /** Which bake of the water's reflections it uses (scripts/v19-skyline.mjs). */
  skyline: 'skyline',
  /** Called once a frame before the scene draws, with `{ renderer, scene, camera, packs, owns(pack, x, z), sky, glsl, finished, loading }`. */
  frame: null,
  /** Called twice a second with the point of the ground under the cursor, or null. `sky.uSurvey` and `sky.uSurveyOn` of frame() colour the floors. */
  sees: null,
}
