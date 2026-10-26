// Node-side gate for the oak lab generator (src/oak-lab, design/pocket/flora/oak-lab.md).
//
//   node scripts/check-oak-lab.mjs

import { buildOakSkeleton, buildOakWood } from '../src/oak-lab/oak.js'
import { STRATEGIES } from '../src/oak-lab/foliage.js'

let failed = 0
const check = (ok, msg) => { if (!ok) { failed++; console.log(`  FAIL ${msg}`) } }
const finite = (geo) => Object.values(geo.attributes).every((a) => a.array.every(Number.isFinite))
const triCount = (geo) => geo.index.count / 3
const hash = (geo) => geo.attributes.position.array.reduce((s, x) => (s * 31 + Math.round(x * 1000)) | 0, 7)

const seeds = [1, 2, 3, 4, 5, 6]
const woodHashes = new Set()
for (const seed of seeds) {
  const skel = buildOakSkeleton({ seed })
  const wood = buildOakWood(skel)
  check(finite(wood), `seed ${seed}: wood has non-finite attributes`)
  check(triCount(wood) < 2200, `seed ${seed}: wood is ${triCount(wood)} tris, budget 2200`)
  wood.computeBoundingBox()
  check(Math.abs(wood.boundingBox.max.y - 10) < 3, `seed ${seed}: crown top ${wood.boundingBox.max.y.toFixed(1)} m is far from the 10 m height`)
  check(hash(buildOakWood(buildOakSkeleton({ seed }))) === hash(wood), `seed ${seed}: generator is not deterministic`)
  woodHashes.add(hash(wood))

  // Root flare: roots and flare push the base well past the 0.5 m trunk radius.
  const p = wood.attributes.position
  const spread = (lo, hi) => {
    let m = 0
    for (let i = 0; i < p.count; i++) if (p.getY(i) >= lo && p.getY(i) < hi) m = Math.max(m, Math.hypot(p.getX(i), p.getZ(i)))
    return m
  }
  check(spread(0, 0.5) > 1.0,`seed ${seed}: ground radius ${spread(0, 0.5).toFixed(2)} m shows no root flare over a 0.5 m trunk`)

  for (const st of STRATEGIES) {
    const { geometry, opaque } = st.build(skel, seed)
    check(finite(geometry) && (!opaque || finite(opaque)), `seed ${seed} strategy ${st.id}: non-finite attributes`)
    const total = triCount(geometry) + triCount(wood) + (opaque ? triCount(opaque) : 0)
    check(triCount(geometry) > 50 && total < 4000, `seed ${seed} strategy ${st.id}: ${total} total tris out of range`)
  }
}
check(woodHashes.size === seeds.length, 'different seeds produced identical trees')

console.log(failed ? `check-oak-lab: ${failed} failed` : 'check-oak-lab: ok')
process.exit(failed ? 1 : 0)
