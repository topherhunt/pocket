// Prints the test wood's trace (headset.js); scripts/trace-report.mjs calls it for a trace of mode 'wood'.
const NAMES = { none: 'no trees', cards: 'cards only', near: 'swap at 0.63x', game: 'as the game', far: 'swap at 1.25x', single: 'no clumps', mesh: 'meshes only' }
const pad = (v, n) => String(v).padStart(n)

export function reportWood(t) {
  const c = t.context, mean = (rows, f) => rows.reduce((s, r) => s + r[f], 0) / rows.length
  console.log(`${t.startedAt}  WOOD  git ${t.git.commit}${t.git.dirtyFiles ? ` +${t.git.dirtyFiles} dirty` : ''}  ${t.seconds}s${t.aborted ? '  STOPPED EARLY' : ''}`)
  console.log(`xr ${c.xr}  ${c.refreshHz ?? '?'} Hz  fb ${c.fbScale}  fov ${c.foveation}  ${c.pxPerDeg} px/degree  ${c.biome} wood of ${c.trees} trees  the card pool can hold ${c.maxLayers} pictures here`)
  if (!c.xr) console.log('NOT A HEADSET RUN: its speeds mean nothing')
  console.log('\nms is the frame, late the share of frames that missed the display\'s rate, cpu the page\'s own work (js + render); calls and tris are both eyes')
  console.log('drawn            ms r1    r2   late     js   rend  calls      tris')
  for (const how of Object.keys(NAMES)) {
    const all = t.samples.filter((s) => s.how === how), round = (r) => { const rows = all.filter((s) => s.round === r); return rows.length ? mean(rows, 'ms').toFixed(1) : '-' }
    if (!all.length) { console.log(`${NAMES[how].padEnd(14)} not measured`); continue }
    console.log(`${NAMES[how].padEnd(14)} ${pad(round(1), 7)} ${pad(round(2), 5)} ${pad(c.refreshHz ? `${Math.round(mean(all, 'late') * 100)}%` : '-', 6)} ${pad(mean(all, 'jsMs').toFixed(1), 6)} ${pad(mean(all, 'renderMs').toFixed(1), 6)} ${pad(Math.round(mean(all, 'calls')), 6)} ${pad(Math.round(mean(all, 'tris')), 9)}`)
  }
  for (const s of t.samples) if (s.moveCm > 10 || s.turnDeg > 8) console.log(`${NAMES[s.how]}, round ${s.round}: the head moved ${s.moveCm} cm and turned ${s.turnDeg} degrees, so it saw a different view`)
}
