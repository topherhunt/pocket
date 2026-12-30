// What a page built on this viewer (src/content/view.js) puts in it: set before view.js is imported.
export const guests = {
  /** Whether the page draws the trees and boulders itself, so the stand-ins are left out. */
  trees: false,
  /** Whether it draws the bridges and ladders itself. */
  crossings: false,
  /** Which bake of the water's reflections it uses (scripts/v19-skyline.mjs). */
  skyline: 'skyline',
  /** The page's roads: `{ lines, tile(t) }`: their middles as line segments for the paths' overlay, and the baked tile that stands in for tile t where a road crosses it (src/content/road-ground.js), or null; null for none. */
  roads: null,
  /** Called once a frame before the scene draws, with `{ renderer, scene, camera, packs, owns(pack, x, z), sky, glsl, wood, finished, loading }`, `wood` being the material of crossings.js's pieces. */
  frame: null,
  /** What the page draws, `[[name, object], …]`, for the count of triangles and draw calls; null for none. */
  parts: null,
  /** Called twice a second with the point of the ground under the cursor, or null. `sky.uSurvey` and `sky.uSurveyOn` of frame() colour the floors. */
  sees: null,
}
