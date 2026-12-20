// The layers under a v17 sector's finished ground, each as tiles with the same levels: node scripts/v17-layers.mjs <sector ...>. Writes public/world-v17/layers/s<N>/ (design/pocket/23-terrain-v17.md, The layers).
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { solved } from './v17-solve.mjs'
import { crew } from './v17-crew.mjs'
import { makePlan } from '../src/v17/plan.js'
import { SECTORS } from '../src/v16/world.js'
import { region } from '../src/v17/region.js'
import { distances } from '../src/v17/grid.js'
import { dress } from '../src/v17/field.js'
import { survey } from '../src/v17/paint.js'
import { RES, RIM, OUT, rasterize } from '../src/v17/relief.js'
import { ready, decimate, lighten, trim, weld, SUNK, FIRST, HEAVY } from '../src/v17/simplify.js'
import { LEVELS, CAPS, shade, cut, SIDES } from '../src/v17/tiles.js'
import { hang } from '../src/v17/hems.js'

const SEED = 1, LAP = 20, CHUNK = 128 // how far (m) past the plan a layer runs, as the finished mesh does, and the cells along one chunk
const BARE = 2 // the bare layers are read every so many cells

const shared = (T, from) => { const a = new T(new SharedArrayBuffer(from.length * T.BYTES_PER_ELEMENT)); a.set(from); return a }
await ready
for (const sector of process.argv.slice(2).map(Number)) {
  let t0 = performance.now()
  const J = await solved(SEED, [sector]), { world, G } = J, { w, h, n, x0, z0 } = G, dir = `public/world-v17/layers/s${sector}`
  const away = distances(Uint8Array.from(G.room, (r) => (r === OUT ? 0 : 1)), w, h).d, past = shared(Uint8Array, Uint8Array.from(away, (d) => (d > (LAP / RES) ** 2 ? 1 : 0)))
  const reg = region(world, [sector]), plan = makePlan(SEED, { world, ...region(world, [...Array(SECTORS).keys()]) }) // the solve's own plan, of the whole island

  /** The bare land of one layer over the whole grid. */
  const bare = (layer) => {
    const y = new Float32Array(n).fill(-30)
    world.grain(BARE * RES)
    for (let j = 0; j < h; j += BARE) for (let i = 0; i < w; i += BARE) { const k = j * w + i; if (!past[k]) y[k] = world.T(x0 + i * RES, z0 + j * RES, layer) }
    for (let j = 0; j + BARE < h; j += BARE) for (let i = 0; i + BARE < w; i += BARE) {
      const k = j * w + i, a = y[k], b = y[k + BARE], c = y[k + BARE * w], d = y[k + BARE * w + BARE]
      for (let v = 0; v < BARE; v++) for (let u = 0; u < BARE; u++) y[k + v * w + u] = ((a * (BARE - u) + b * u) * (BARE - v) + (c * (BARE - u) + d * u) * v) / BARE ** 2
    }
    return { y, step: BARE }
  }
  /** A solved or planned grid, drawn as it is: its walls stand plumb. */
  const laid = (g) => ({ y: g.y, step: 1, wl: g.wl, kind: Uint8Array.from(g.room, (r, k) => (r === OUT ? 3 : r < 0 ? 1 : g.slide?.[k] ? 2 : 0)), bio: Uint8Array.from(g.room, (r) => (r >= 0 ? g.biome[r] : 255)) })
  /** The solved ground as its walls' planned contours shape it (profiles.js), unroughened. */
  const contoured = () => ({ D: { ...dress({ ...J, links: [] }), plain: true } })
  const LAYERS = { macro: () => bare('macro'), land: () => bare('land'), coast: () => bare('coast'), planned: () => laid(rasterize(plan, reg)), settled: contoured }

  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
  const index = { levels: LEVELS, layers: {} }
  for (const [name, make] of Object.entries(LAYERS)) {
    const made = make(), { y, step = 1, wl = new Float32Array(n), kind = new Uint8Array(n).fill(3), bio = new Uint8Array(n).fill(255) } = made, none = shared(Int32Array, new Int32Array(n).fill(-1)), Y = made.D ? null : shared(Float32Array, y)
    const D = made.D ? made.D : { w, h, x0, z0, S: G.S, y: Y, wl: shared(Float32Array, wl), kind: shared(Uint8Array, kind), bio: shared(Uint8Array, bio), over: none, under: none, step: none, walls: new Float32Array(0), steps: new Float32Array(0), links: [], bot: Y, top: Y }
    const hands = crew('./v17-layerer.mjs', { D, V: survey(D, { world, plan }, []), past, step }), chunks = []
    if (made.D) { for (let j = RIM; j + CHUNK < h; j += CHUNK) for (let i = RIM; i + CHUNK < w; i += CHUNK) chunks.push(['field', i, j, CHUNK]) }
    else for (let j = 0; j < h - 1; j += CHUNK) for (let i = 0; i < w - 1; i += CHUNK) chunks.push(['chunk', i, j, CHUNK])
    let M = trim(weld((await hands.run(chunks)).filter(Boolean)), (_, top) => top < SUNK)
    M = lighten(decimate(M, FIRST, false), HEAVY.size, HEAVY.cap, HEAVY.errs)
    const cuts = LEVELS.map(({ size, err, cap = Infinity }, l) => { if (l) M = lighten(decimate(M, err, false), size, cap, CAPS.map((c) => c * err)); return cut(shade(M, err, null), size, x0 + RIM * RES, z0 + RIM * RES) })
    hang(cuts, LEVELS.map((L) => L.size), SIDES)
    const tiles = await hands.run(cuts.flatMap((list, l) => list.map((t) => ['tile', t, { l, s: LEVELS[l].size }]))), parts = []
    hands.end()
    let at = 0
    for (const t of tiles) { t.head.at = at; at += t.data.byteLength; parts.push(Buffer.from(t.data)) }
    const gz = gzipSync(Buffer.concat(parts)) // half the disk; not named .gz, which a server would unpack on the way
    writeFileSync(`${dir}/${name}.bin`, gz)
    index.layers[name] = { tiles: tiles.map((t) => t.head) }
    console.log(`s${sector} ${name}: ${((performance.now() - t0) / 1000).toFixed(1)} s, ${(gz.length / 1e6).toFixed(1)} MB, ${LEVELS.map((L, l) => `${(tiles.reduce((a, t) => a + (t.head.l === l ? t.head.ni / 3000 : 0), 0)).toFixed(0)}k`).join(' ')} triangles by level`); t0 = performance.now()
  }
  writeFileSync(`${dir}/index.json`, JSON.stringify(index))
}
