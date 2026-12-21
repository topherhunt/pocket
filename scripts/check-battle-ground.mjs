// Checks the battle's ground (src/battle/ground.js): pathable sight, what blocks it, the way walked, and where the ring is laid. Run: node scripts/check-battle-ground.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apart, createGround, layOut, ringRadius } from '../src/battle/ground.js'

let failed = 0
const test = (name, f) => { try { f(); console.log(`  ok    ${name}`) } catch (e) { failed++; console.log(`  FAIL  ${name}\n        ${e.message}`) } }

const N = 121, grid = { x0: 0, z0: 0, n: N, res: 0.5 }
const made = (h, trunks) => { const cm = new Int16Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) cm[j * N + i] = Math.round(h(i / 2, j / 2) * 100); return createGround(grid, cm, trunks) }

test('on open ground the way is about as long as the straight line', () => {
  const r = made(() => 0).reach(30, 30, 53)
  for (const [x, z] of [[40, 30], [40, 40], [35, 50]]) { const d = Math.hypot(x - 30, z - 30); assert.ok(r.at(x, z) >= d - 1e-3 && r.at(x, z) <= d * 1.09, `${r.at(x, z)} for ${d}`) }
})
test('a wall with a gap is gone round, and the way round is what counts', () => {
  const g = made((x, z) => (x > 34 && x < 36 && z > 6 ? 5 : 0)), r = g.reach(30, 30, 53)
  assert.ok(r.at(40, 30) > 45, `through the wall: ${r.at(40, 30)}`)
  assert.equal(g.reach(30, 30, 20).at(40, 30), Infinity)
})
test('a creature on a ledge sees you below it, and one below doesn\'t see you up on it', () => {
  const g = made((x) => (x > 35 ? 6 : 0))
  assert.ok(g.reach(30, 30, 53).at(40, 30) < 11)
  assert.equal(g.reach(40, 30, 53).at(30, 30), Infinity)
})
test('trunks stand in the way of a step and of the flood', () => {
  const g = made(() => 0, [{ x: 35, z: 30, r: 1 }])
  assert.equal(g.steps(33.5, 30, 34.5, 30), false)
  assert.ok(g.reach(30, 30, 53).at(40, 30) > 10.5)
})
test('following next() from anywhere seen arrives, without a climb', () => {
  const g = made((x, z) => (x > 34 && x < 36 && z > 6 ? 5 : 0)), r = g.reach(30, 30, 53)
  let p = { x: 40, z: 30 }, steps = 0
  while (r.at(p.x, p.z) > 0) { const q = r.next(p.x, p.z); assert.ok(g.heightAt(q.x, q.z) - g.heightAt(p.x, p.z) <= 1.5); p = q; assert.ok(++steps < 80) }
  assert.ok(Math.hypot(p.x - 30, p.z - 30) < 0.8)
})
test('the ring is 10 m across for small creatures and 20 m for the largest', () => {
  assert.equal(ringRadius(0.5, 1.5) * 2, 10)
  assert.equal(ringRadius(0.5, 4.2) * 2, 20)
  assert.ok(ringRadius(1, 2.4) > 5 && ringRadius(1, 2.4) < 10)
  assert.equal(apart(0.4, 0.4), 3)
})
test('on open ground the ring is laid ahead with the player inside it', () => {
  const a = layOut(made(() => 0), { x: 30, z: 30 }, { x: 1, z: 0 }, 0.5, 0.5)
  assert.ok(Math.hypot(a.x - 30, a.z - 30) < a.r - 1)
  assert.ok(a.foe.x > a.own.x + 2.5 && a.own.z > 30.5, 'the foe is ahead, hers nearer and to the right')
})
test('beside a wall the ring turns to clear ground', () => {
  const g = made((x) => (x > 33 ? 6 : 0)), a = layOut(g, { x: 30, z: 30 }, { x: 1, z: 0 }, 0.5, 0.5)
  assert.ok(a.clear > 0.95 && a.x < 29, JSON.stringify(a))
})

const dir = 'public/battle/slice', meta = JSON.parse(readFileSync(`${dir}/slice.json`)), b = readFileSync(`${dir}/ground.bin`)
const slice = createGround(meta.grid, new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)))
test('most of the slice has room for a ring', () => {
  const { x, z, size } = meta.square
  let good = 0, all = 0
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { all++; if (layOut(slice, { x: x + size * i / 12, z: z + size * j / 12 }, { x: 1, z: 0 }, 0.5, 0.9).clear > 0.9) good++ }
  assert.ok(good / all > 0.8, `${good} of ${all}`)
})
test('one flood over the slice to 53 m takes under 40 ms', () => {
  const { x, z, size } = meta.square, t = performance.now()
  for (let i = 0; i < 10; i++) slice.reach(x + size / 2 + i, z + size / 2, 53)
  assert.ok((performance.now() - t) / 10 < 40, `${((performance.now() - t) / 10).toFixed(1)} ms`)
})
console.log(failed ? `${failed} failed` : 'all ok')
process.exit(failed ? 1 : 0)
