// Prints a headset test's trace (battery.js); scripts/trace-report.mjs calls it for a trace of mode 'far-creatures'.
const NAMES = { none: 'nothing', puppet: 'marionette', card: 'still card', mesh: 'real mesh' }
const MOVE_CM = 10, TURN_DEG = 8
const HELD = 0.02 // late frames a state may have and still count as holding the display's rate
const pad = (v, n) => String(v).padStart(n)

export function reportFarCreatures(t) {
  const c = t.context
  console.log(`${t.startedAt}  FAR CREATURES  git ${t.git.commit}${t.git.dirtyFiles ? ` +${t.git.dirtyFiles} dirty` : ''}  ${t.seconds}s${t.aborted ? '  STOPPED EARLY' : ''}`)
  console.log(`xr ${c.xr}  ${c.refreshHz ?? '?'} Hz  fb ${c.fbScale}  fov ${c.foveation}  blend ${c.blend}  ${c.pxPerDeg} px/degree, a 1.1 m creature ${c.swapPx} px tall at the swap  ${c.maxLayers} array layers`)
  if (!c.xr) console.log('NOT A HEADSET RUN: its speeds mean nothing')
  console.log('\nms is the frame, late the share of frames that missed the display\'s rate, cpu the page\'s own work (js + render); calls and tris are both eyes')
  console.log('drawn          crowd   ms r1    r2   late r1   r2     js   rend  calls      tris')
  const of = (how, n) => t.samples.filter((s) => s.how === how && s.n === n)
  const mean = (rows, f) => rows.reduce((s, r) => s + r[f], 0) / rows.length
  const late = (rows) => rows.map((r) => (r?.late == null ? '-' : `${Math.round(r.late * 100)}%`))
  const states = [...new Map(t.samples.map((s) => [`${s.how} ${s.n}`, s])).values()].sort((a, b) => Object.keys(NAMES).indexOf(a.how) - Object.keys(NAMES).indexOf(b.how) || a.n - b.n)
  for (const { how, n } of states) {
    const all = of(how, n), round = [1, 2].map((r) => all.filter((s) => s.round === r)).map((rows) => (rows.length ? { ms: mean(rows, 'ms'), late: rows[0].late === null ? null : mean(rows, 'late') } : undefined))
    const l = late(round)
    console.log(`${NAMES[how].padEnd(13)} ${pad(n, 6)} ${pad(round[0]?.ms.toFixed(1) ?? '-', 7)} ${pad(round[1]?.ms.toFixed(1) ?? '-', 5)} ${pad(l[0], 9)} ${pad(l[1], 4)} ${pad(mean(all, 'jsMs').toFixed(1), 6)} ${pad(mean(all, 'renderMs').toFixed(1), 6)} ${pad(Math.round(mean(all, 'calls')), 6)} ${pad(Math.round(mean(all, 'tris')), 9)}`)
  }
  console.log()
  if (c.refreshHz) for (const how of ['puppet', 'card', 'mesh']) {
    const sizes = states.filter((s) => s.how === how)
    if (!sizes.length) { console.log(`${NAMES[how]}: not measured`); continue }
    const held = sizes.filter((s) => of(how, s.n).every((r) => r.late <= HELD)).map((s) => s.n)
    console.log(`${NAMES[how]}: ${held.length ? `held ${c.refreshHz} Hz with ${Math.max(...held)}` : `did not hold ${c.refreshHz} Hz at any size`}`)
  }
  console.log(`empty scene through the run: ${of('none', 0).map((s) => s.ms.toFixed(1)).join(' -> ')} ms (a rise is the headset slowing as it warms)`)
  for (const s of t.samples) if (s.moveCm > MOVE_CM || s.turnDeg > TURN_DEG) console.log(`${NAMES[s.how]} ${s.n}, round ${s.round}: the head moved ${s.moveCm} cm and turned ${s.turnDeg} degrees, so it saw a different view`)
}
