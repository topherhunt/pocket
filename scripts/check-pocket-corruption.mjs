// Gate for the corruption zones (src/pocket/corruption.js, design/pocket/systems/corruption.md) on the baked island.
//
//   node scripts/check-pocket-corruption.mjs     (after npm run bake:v3)

import { SEED, WORLD_HALF } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { CORRUPTION, caveGoo, corruptionAt, planCavernZones, planIslandCorruption } from '../src/pocket/corruption.js'
import { groupSystems, siteCellars, caveEntries, siteCaveHermits } from '../src/v2/caves/sites.js'
import { planCave } from '../src/v2/caves/build.js'
import { BiomeQuery } from '../src/v3/query.js'
import { CavernQuery } from '../src/v3/caverns.js'
import { HABITATS, SURFACE } from '../src/pocket/habitat.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const { island, heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const surface = (x, z) => field.heightAt(x, z)
const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const towns = plan.townPlan.towns, opening = plan.spawn
const wet = (x, z) => { const level = layers.waterLevelAt(x, z); return level !== null && surface(x, z) < level + 0.3 }
const args = { seed: SEED, biome, coast, field, layers, towns, opening, half: WORLD_HALF }

const t0 = performance.now()
const { zones, grid, used } = planIslandCorruption(args)
const ms = performance.now() - t0
check(ms < 4000, 'the zones plan in under 4 s', `${ms.toFixed(0)} ms`)
const { n, cell, zone, depth } = grid
const at = (i) => -WORLD_HALF + (i + 0.5) * cell

// --- bible §4: about five zones a biome, holding about a seventh of it ---
const [least, most] = CORRUPTION.zones
const land = SURFACE.map(() => 0), held = SURFACE.map(() => 0)
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const x = at(i), z = at(j)
  if (coast.at(x, z) < 0) continue
  const b = SURFACE.indexOf(biome(x, z))
  land[b]++
  if (zone[j * n + i]) held[b]++
}
const per = SURFACE.map((b) => zones.filter((z) => z.biome === b).length)
check(per.every((k) => k >= least && k <= most), `every biome holds ${least} to ${most} zones`, SURFACE.map((b, i) => `${b} ${per[i]}`).join(', '))
const shares = held.map((h, b) => h / land[b])
// --- a zone bleeds over its biome's border, suppressed, not stopped ---
{
  const out = zones.map(() => 0)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = zone[j * n + i]
    if (v && biome(at(i), at(j)) !== zones[v - 1].biome) out[v - 1]++
  }
  const total = out.reduce((a, b) => a + b, 0) / zones.reduce((a, z) => a + z.cells, 0)
  const worst = Math.max(...out.map((o, i) => o / zones[i].cells))
  check(total > 0.01 && total < 0.1 && worst < 0.5, 'the goo bleeds past biome borders, 1-10% of it, and every zone lies mostly in its own biome', `${(total * 100).toFixed(1)}% of the goo, worst zone ${(worst * 100).toFixed(0)}%`)
}
check(shares.every((s) => s > 0.12 && s < 0.18), 'the goo holds 12-18% of each biome\'s land', SURFACE.map((b, i) => `${b} ${(shares[i] * 100).toFixed(0)}%`).join(', '))

// --- seeds: dry, inland, flat, in their own biome, at the deepest of their zone ---
const S = CORRUPTION.seed
const slope = (x, z) => Math.hypot(surface(x + S.flat, z) - surface(x - S.flat, z), surface(x, z + S.flat) - surface(x, z - S.flat)) / (2 * S.flat)
const badSeed = zones.filter(({ seed: { x, z }, biome: b }) => biome(x, z) !== b || coast.at(x, z) < S.coast || wet(x, z) || slope(x, z) > S.slope)
check(badSeed.length === 0, `every seed sits in its biome, ${S.coast} m inland, dry, under ${S.slope} slope`, badSeed.map((z) => z.id).join(', '))
const heart = zones.filter((z) => { const c = corruptionAt(grid, z.seed.x, z.seed.z); return c === null || c.zone !== z.index || c.depth !== 1 })
check(heart.length === 0, 'every seed is its own zone\'s deepest cell', heart.map((z) => z.id).join(', '))

// --- each zone is one piece: every cell reaches its seed through its own zone ---
{
  const seen = new Uint8Array(n * n), broken = []
  for (const z of zones) {
    const start = Math.floor((z.seed.z + WORLD_HALF) / cell) * n + Math.floor((z.seed.x + WORLD_HALF) / cell)
    const stack = [start]; seen[start] = 1
    let count = 0
    while (stack.length) {
      const k = stack.pop(); count++
      const i = k % n, j = (k / n) | 0
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj, q = jj * n + ii
        if (ii < 0 || jj < 0 || ii >= n || jj >= n || seen[q] || zone[q] !== z.index + 1) continue
        seen[q] = 1; stack.push(q)
      }
    }
    if (count !== z.cells) broken.push(`${z.id} ${count}/${z.cells}`)
  }
  check(broken.length === 0, 'every zone is one connected piece round its seed', broken.join(', '))
}

// --- the goo stays off towns and the opening ---
{
  let inTown = 0, nearOpening = 0
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (!zone[j * n + i]) continue
    const x = at(i), z = at(j)
    if (towns.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius + CORRUPTION.clear.town)) inTown++
    if (Math.hypot(x - opening.x, z - opening.z) < CORRUPTION.clear.opening) nearOpening++
  }
  check(inTown === 0, `no goo within ${CORRUPTION.clear.town} m of a town`, `${inTown} cells`)
  check(nearOpening === 0, `no goo within ${CORRUPTION.clear.opening} m of the opening cove`, `${nearOpening} cells`)
}

// --- Guardians: a warped native, never an apex, none twice on the island ---
{
  const bad = zones.filter(({ biome: b, guardian: { family, form } }) => {
    const H = HABITATS[family]
    return !H || !H.biomes.includes(b) || !(form in H.forms) || H.forms[form] === 'A'
  })
  check(bad.length === 0, 'every Guardian is a non-apex form of a family native to its biome', bad.map((z) => z.id).join(', '))
  check(new Set(zones.map((z) => z.guardian.family)).size === zones.length, 'no family guards two zones')
}

// --- the caverns: the deepest systems, none under a town, each seed the deepest node of its cave ---
const cellars = siteCellars(towns, SEED)
const systems = groupSystems(plan.mouths, SEED, cellars)
const cavern = new CavernQuery(new BiomeQuery(island.ground, island.n, island.cell), coast)
for (const sys of systems) sys.ground = cavern.at(sys.cx, sys.cz)
siteCaveHermits(systems, plan.mouths, SEED)
const caves = planCavernZones({ seed: SEED, systems, mouths: plan.mouths, opening, used })
check(caves.length >= least && caves.length <= most, `the caverns hold ${least} to ${most} corrupted systems`, `${caves.length}`)
{
  const sys = caves.map((c) => systems[c.system])
  const open = systems.filter((s) => s.mouths.length && !s.cellars.length).map((s) => s.ground.deep).sort((a, b) => a - b)
  const median = open[open.length >> 1]
  check(sys.every((s) => s.cellars.length === 0 && s.hermits.length === 0 && s.ground.deep > median), 'every corrupted system is deeper than the median and has no town cellar or hermit', sys.map((s) => s.ground.deep.toFixed(2)).join(', '))
  const bad = caves.filter(({ guardian: { family } }) => !HABITATS[family].ground.every((g) => g === 'cave' || g === 'depths'))
  check(bad.length === 0 && new Set([...zones, ...caves].map((z) => z.guardian.family)).size === zones.length + caves.length, 'every cavern Guardian is a cave family, none shared with another zone')
  const s0 = sys[0], built = planCave({ seed: s0.seed, entries: caveEntries(s0, plan.mouths, cellars), ground: s0.ground })
  const goo = caveGoo(built.graph), nodes = built.graph.nodes, mouthsIn = nodes.filter((q) => q.kind === 'mouth')
  const far = Math.min(...mouthsIn.map((m) => Math.hypot(m.x - nodes[goo.seed].x, m.z - nodes[goo.seed].z)))
  check(goo.depth[goo.seed] === 1 && mouthsIn.every((m) => goo.depth[m.i] === 0) && far > 40, `${caves[0].id}'s seed lies deepest in its cave, 1 there and 0 at the mouths`, `${far.toFixed(0)} m from the nearest mouth, ${nodes.length} nodes`)
}

// --- deterministic ---
{
  const again = planIslandCorruption(args)
  const same = again.zones.length === zones.length && again.zones.every((z, i) => z.seed.x === zones[i].seed.x && z.seed.z === zones[i].seed.z && z.guardian.family === zones[i].guardian.family) && again.grid.zone.every((v, k) => v === zone[k]) && again.grid.depth.every((v, k) => v === depth[k])
  check(same, 'the same SEED plans the same zones')
}

// --- what the goo swallows (report) ---
const swallowed = (pts) => pts.filter(([x, z]) => corruptionAt(grid, x, z) !== null).length
console.log(`\n  ${zones.length} surface zones, ${caves.length} cavern zones:`)
for (const z of caves) console.log(`    ${z.id.padEnd(8)} system ${systems[z.system].id} deep ${systems[z.system].ground.deep.toFixed(2)}  ${z.guardian.form} (${z.guardian.family})`)
for (const z of zones) console.log(`    ${z.id.padEnd(8)} (${z.seed.x.toFixed(0)}, ${z.seed.z.toFixed(0)})  ${z.km2.toFixed(2)} km2  ${z.guardian.form} (${z.guardian.family})`)
console.log(`  swallowed: ${swallowed(plan.mouths.map((m) => [m.x, m.z]))}/${plan.mouths.length} cave mouths, ${swallowed(plan.labyrinthPlan.sites.map((s) => [s.cx, s.cz]))}/${plan.labyrinthPlan.sites.length} labyrinths`)

console.log(failures ? `\n${failures} FAILED` : '\nall ok')
process.exit(failures ? 1 : 0)
