// What a page built on this viewer (src/content/view.js) puts in it: set before view.js is imported.
export const guests = {
  /** Whether the page draws the trees itself, so the stand-ins are left out. Boulders stay. */
  trees: false,
  /** Called once a frame before the scene draws, with `{ renderer, scene, camera, packs, owns(pack, x, z), sky, glsl, finished, loading }`. */
  frame: null,
}
