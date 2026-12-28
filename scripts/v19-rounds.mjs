// Judges a bake's rounds of mending by its log: node scripts/v19-rounds.mjs <log ...>
// More than CHURN rounds are to be looked into, unless every fault met after them is of a cause already looked into and accepted, and there are MOST rounds at most. It never fails a bake: the gates judge that. (design/pocket/26-terrain-v19.md, Mending the mesh)
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const CHURN = 3, MOST = 8 // CHURN is v19-form.mjs's
const NEAR = 32 // metres: a chunk's side, so as far as a mend may upset what is beside it
const SHAPE = /^(trap|thin sheet|steep slope|waist|unknown ground)/, SPILL = /^slide .* a fall of/
// The causes accepted. Add one only once its faults have been looked into and cannot be had for fewer rounds; never one for a fault that is `new elsewhere`, which means a mend was not local.
export const ACCEPTED = [
  { why: "a fall off a slide's side, whose walls are pressed flat twice before they are taken away, as they may be what keeps a body on it", of: (f) => SPILL.test(f.what) && (f.how === 'standing' || (f.how === 'back' && f.far <= NEAR)) },
  { why: 'a shape mended in steps, each taking more of the rock than the last', of: (f) => SHAPE.test(f.what) && f.how === 'standing' },
  { why: 'a shape that came back beside a mend', of: (f) => SHAPE.test(f.what) && f.how === 'back' && f.far <= NEAR },
  { why: 'a shape or a fall in rock the last mend made anew', of: (f) => (SHAPE.test(f.what) || SPILL.test(f.what)) && f.how === 'new in rebuilt ground' },
]

/** A bake's log -> null if it took CHURN rounds or fewer, or its mesh was kept; else { rounds, ok, said }. */
export function judge(log) {
  const sum = log.match(/LOOK INTO: (\d+) rounds of mending; of the faults after round \d+, (.*)/)
  if (!sum) return null
  const rounds = Number(sum[1]), faults = []
  for (const [, i, list] of log.matchAll(/ round (\d+): (.*)/g)) for (const one of list.split(/; (?=(?:standing|back|new in rebuilt ground|new elsewhere), )/)) {
    const m = one.match(/^(standing|back|new in rebuilt ground|new elsewhere), (\d+) m from the last mended, (.*) at (-?\d+,-?\d+,-?\d+)$/)
    if (!m) throw new Error(`v19-rounds: cannot read "${one}"`)
    faults.push({ round: Number(i), how: m[1], far: Number(m[2]), what: m[3], at: m[4] })
  }
  const told = [...sum[2].matchAll(/(\d+) (?:standing|back|new)/g)].reduce((n, m) => n + Number(m[1]), 0)
  if (told !== faults.length) throw new Error(`v19-rounds: the log sums up ${told} late faults and names ${faults.length}`)
  const by = ACCEPTED.map(({ why, of }) => ({ why, n: faults.filter(of).length })).filter((c) => c.n), odd = faults.filter((f) => !ACCEPTED.some((c) => c.of(f)))
  const wrong = [...(rounds > MOST ? [`more than ${MOST} rounds`] : []), ...odd.map((f) => `round ${f.round}, ${f.how}, ${f.far} m from the last mended: ${f.what} at ${f.at}`)]
  return { rounds, ok: !wrong.length, said: wrong.length ? `LOOK INTO its ${rounds} rounds of mending: ${wrong.join('; ')}` : `${rounds} rounds of mending, accepted: ${by.map((c) => `${c.n} of ${c.why}`).join('; ')}` }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) for (const f of process.argv.slice(2)) console.log(`${f}: ${judge(readFileSync(f, 'utf8'))?.said ?? `${CHURN} rounds of mending or fewer, or a kept mesh`}`)
