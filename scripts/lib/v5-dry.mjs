// Walked ground and paths stay above the sea (00-requirements.md, World and rooms): walked counts the room's own pixels whose reached span tops out under y = 0; route counts path route points under it.
export function underSea(f, id, v) {
  let walked = 0, low = Infinity, route = 0, points = 0
  for (let k = 0; k < f.N; k++) {
    if (f.terra.label[k] !== id) continue
    let wet = false
    for (let s = v.spans.start[k]; s < v.spans.start[k + 1]; s++) if (v.reached[s] && v.spans.top[s] < 0) { wet = true; low = Math.min(low, v.spans.top[s]) }
    if (wet) walked++
  }
  for (const L of f.links) if (!L.gap) for (const p of f.route(L)) { points++; if (p[1] < 0) route++ }
  return { walked, low, route, points, text: `${walked} walked px under the sea${walked ? ` (lowest ${low.toFixed(1)} m)` : ''}, ${route} of ${points} path route points` }
}
