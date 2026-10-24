// Draw-call audit: boots ?world=island in headless Chrome, visits representative spots (towns, each biome's wild core, corruption zones, labyrinth cores, settlements, caves, interiors, the leafkin glade) and counts main-pass GL draws per frame, the worst of four headings (one eye on desktop; shadow-pass and offscreen-target draws are listed but not counted against the limit). Lists the top contributors per spot by object path.
// Slow (boot ~1-2 min on SwiftShader, ~10 s a spot), so it is NOT in check-pocket; run it by hand:
//   node scripts/check-draw-budget.mjs [--limit 25] [--only name,name] [--port 9421] [--vite 5421]
// Run with NODE_TLS_REJECT_UNAUTHORIZED=0 (the dev server's certificate is self-signed). Needs a dev server (npx vite --port 5421) serving the repo's vite.config.js so /world-v3/plan.json exists. Exits non-zero when a spot is over the limit or a baked puppet is live more than 200 m from the camera.
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { loadIslandField } from './lib/island-field.mjs'

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1] }
const LIMIT = Number(arg('limit', 25))
const PORT = Number(arg('port', 9421))
const VITE = Number(arg('vite', 5421))
const ONLY = arg('only', null)?.split(',') ?? null

const plan = (await (await fetch(`https://127.0.0.1:${VITE}/world-v3/plan.json`)).json()).plan

// The wild core of a biome: inland, farthest from every sited thing.
const field = await loadIslandField()
const sited = plan.sites.map((s) => ({ x: s.x, z: s.z, r: s.r ?? 40 }))
const wild = {}
for (const id of ['forest', 'swamp', 'jungle', 'canyon', 'snow', 'desert']) {
  let best = null
  for (let x = -3400; x <= 3400; x += 120) for (let z = -3400; z <= 3400; z += 120) {
    if (field.biome(x, z) !== id || field.coast.at?.(x, z) < 150) continue
    let d = Infinity
    for (const s of sited) d = Math.min(d, Math.hypot(s.x - x, s.z - z) - s.r)
    if (best === null || d > best.d) best = { x, z, d }
  }
  if (best) wild[id] = [Math.round(best.x), Math.round(best.z)]
}

const spots = []
const add = (name, kind, x, z, extra = {}) => spots.push({ name, kind, x, z, ...extra })
for (const [id, [x, z]] of Object.entries(wild)) add(`wild-${id}`, 'ground', x, z)
for (const biome of ['forest', 'canyon', 'swamp', 'jungle', 'snow', 'desert']) {
  const t = plan.towns.find((q) => q.biome === biome)
  if (t) add(`town-${biome}`, 'ground', Math.round(t.x), Math.round(t.z))
}
const seen = new Set()
for (const s of plan.settlements) {
  const k = `${s.people}-${s.biome}`
  if (!seen.has(k)) { seen.add(k); add(`settlement-${k}`, 'ground', Math.round(s.x), Math.round(s.z)) }
}
// A lone hermit hut, and the fork where its path leaves the road.
plan.hermitages.sites.slice(0, 2).forEach((h, i) => {
  add(`hermitage-${i}`, 'ground', Math.round(h.x), Math.round(h.z))
  const fork = plan.hermitages.records.find((r) => r.id === `hermitage${i}`).pts.at(-1)
  add(`hermitage-fork-${i}`, 'ground', Math.round(fork[0]), Math.round(fork[2]))
})
plan.labyrinthPlan.sites.slice(0, 2).forEach((l, i) => add(`labyrinth-${i}`, 'ground', Math.round(l.cx), Math.round(l.cz)))
// A scaffold labyrinth's middle, its nets and plank over her head.
const scaffoldSite = plan.labyrinthPlan.sites.find((l) => l.tower)
if (!scaffoldSite) throw new Error('check-draw-budget: the plan holds no scaffold labyrinth')
add('labyrinth-scaffold', 'ground', Math.round(scaffoldSite.cx), Math.round(scaffoldSite.cz))
add('corruption', 'corruption', 0, 0)
add('cave-0', 'cave', 0, 0, { k: 0 })
// A cave hermit's grove: in by its system's first mouth, then to the hut door's front.
add('cave-grove', 'cave', 0, 0, { grove: true })
const t0 = plan.towns.findIndex((q) => q.biome === 'forest')
for (const kind of ['inn', 'cottage', 'longhouse']) {
  const i = plan.towns[t0].buildings.findIndex((b) => b.kind === kind)
  if (i >= 0) add(`interior-${kind}`, 'house', 0, 0, { t: t0, i })
}
// A nonhuman dwelling: stand by the people's first settlement, then go in at its first door of the kind.
for (const [people, door] of [['windsworn', 'roost'], ['mirefolk', 'longhouse'], ['bonewardens', 'hold'], ['rememberers', 'cell']]) {
  const s = plan.settlements.find((q) => q.people === people)
  if (s) add(`dwelling-${door}`, 'dwelling', Math.round(s.x), Math.round(s.z), { door })
}
// The Vault from its stair, and its hall; a Guardian at its zone's heart, drawn as a scaled red-tinted wild creature.
add('vault-exterior', 'vault', 0, 0)
add('vault-hall', 'dwelling', 0, 0, { door: 'vault', vault: true })
add('guardian', 'guardian', 0, 0)
add('leafkin-glade', 'leafkin', 0, 0)
add('trainer-pack', 'trainer', 0, 0)
const run = spots.filter((s) => ONLY === null || ONLY.includes(s.name))

// renderBufferDirect is the one door every three draw goes through; GL draw entry points give the true count (BatchedMesh multi-draw is one call).
const HOOK = `(() => {
  const c = { n: 0 }; window.__draws = c
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) { const o = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { c.n++; return o.apply(this, a) } }
  const g = WebGL2RenderingContext.prototype.getExtension
  WebGL2RenderingContext.prototype.getExtension = function (n) { const e = g.call(this, n); if (e && n === 'WEBGL_multi_draw' && !e.__w) { for (const k of ['multiDrawElementsWEBGL', 'multiDrawArraysWEBGL', 'multiDrawElementsInstancedWEBGL', 'multiDrawArraysInstancedWEBGL']) { const o = e[k]; e[k] = function (...a) { c.n++; return o.apply(this, a) } } e.__w = 1 } return e }
  // Every BakedPuppet registry set, found by its members, so a puppet that outlives its range can be listed.
  const sets = new Set(); window.__bakedSets = sets
  const add = Set.prototype.add
  Set.prototype.add = function (v) { if (v && v.baked === true && v.vat && v.group) sets.add(this); return add.call(this, v) }
})()`

// Live baked puppets farther than LINGER_M from the camera and under no hidden ancestor: a puppet the owning layer never released, drawn from kilometres away. Underground the overworld's layers are frozen and hidden, so their live puppets draw nothing.
const LINGER_M = 200
const LINGER = `(() => {
  const cam = document.querySelector('a-scene').camera, ep = cam.getWorldPosition(new cam.position.constructor()), far = {}
  for (const set of window.__bakedSets) for (const p of set) {
    if (p.done) continue
    const e = p.group.matrixWorld.elements, d = Math.hypot(e[12] - ep.x, e[13] - ep.y, e[14] - ep.z)
    if (d <= ${LINGER_M}) continue
    const names = []; let shown = true
    for (let o = p.group; o; o = o.parent) { if (!o.visible) shown = false; if (o.name) names.push(o.name) }
    if (!shown) continue
    const k = names.slice(0, 2).reverse().join('/') + ' to=' + p.to
    far[k] = (far[k] || 0) + 1
  }
  return JSON.stringify(far)
})()`

const SAMPLE = `new Promise((res) => {
  const r = document.querySelector('a-scene').renderer
  if (!r.__wrapped) {
    r.__wrapped = true
    const o = r.renderBufferDirect
    window.__tally = null
    r.renderBufferDirect = function (cam, scene, geo, mat, obj, grp) {
      const before = window.__draws.n
      const out = o.apply(this, arguments)
      if (window.__tally) {
        const names = []; for (let p = obj; p; p = p.parent) if (p.name) names.push(p.name)
        const id = names.slice(0, 2).reverse().join('/') || obj.constructor.name + ':' + mat.type + ':' + (geo.attributes.position?.count ?? 0) + 'v'
        const key = (mat.isMeshDepthMaterial || mat.isMeshDistanceMaterial ? 'SHADOW ' : this.getRenderTarget() !== null ? 'OFFSCREEN ' : '') + id
        window.__tally[key] = (window.__tally[key] || 0) + window.__draws.n - before
      }
      return out
    }
  }
  const frames = []
  const step = () => {
    const a = window.__draws.n
    window.__tally = {}
    requestAnimationFrame(() => {
      const main = Object.entries(window.__tally).filter(([k]) => !k.startsWith('SHADOW ') && !k.startsWith('OFFSCREEN ')).reduce((t, [, v]) => t + v, 0)
      frames.push({ n: main, all: window.__draws.n - a, tally: window.__tally })
      if (frames.length < 3) return step()
      window.__tally = null
      frames.sort((x, y) => x.n - y.n)
      res(JSON.stringify({ n: frames[1].n, all: frames[1].all, tally: frames[1].tally, r: r.info.render.calls, tris: r.info.render.triangles }))
    })
  }
  step()
})`

const chrome = launchChrome({ port: PORT, profile: `claude-draw-${PORT}`, lifetimeSec: 3000 })
const rows = []
try {
  const page = await Page.attach(PORT, chrome)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'try { localStorage.clear() } catch {}' })
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: HOOK })
  await page.send('Page.navigate', { url: `https://127.0.0.1:${VITE}/?world=island` })
  const boot = Date.now()
  for (;;) {
    if (Date.now() - boot > 400000) throw new Error(`boot timeout: ${JSON.stringify(page.errors()).slice(0, 3000)}`)
    try { if (await page.evaluate(`!!document.getElementById('boot')?.classList.contains('gone') && !!window.v2wildCreatures`)) break } catch {}
    await sleep(1000)
  }
  const zones = JSON.parse(await page.evaluate(`JSON.stringify(v2goo.plan.zones.map((z) => ({ id: z.id, x: z.seed.x, z: z.seed.z })))`))
  // The worst of four headings: a layer that draws only what is in front still counts when she turns to it.
  const measure = async () => {
    let worst = null
    for (let h = 0; h < 4; h++) {
      if (h > 0) { await page.evaluate('v2player.rig.rotateY(Math.PI / 2); 0'); await sleep(1500) }
      const m = JSON.parse(await page.evaluate(SAMPLE))
      if (worst === null || m.n > worst.n) worst = { ...m, heading: h * 90 }
    }
    return worst
  }
  const settle = async (ms) => { await sleep(ms) }
  const tp = (x, z) => page.evaluate(`v2player.setFlying(true); v2player.rig.position.set(${x}, v2walk.heightAt(${x}, ${z}) + 2, ${z}); 0`)
  for (const s of run) {
    let x = s.x, z = s.z, name = s.name
    if (s.kind === 'vault' || s.vault) {
      const v = JSON.parse(await page.evaluate(`(() => { const o = v2settlements.sites.find((q) => q.id === 'vault'); if (!o) throw new Error('no vault site'); return JSON.stringify({ x: o.x, z: o.z }) })()`))
      x = Math.round(v.x); z = Math.round(v.z)
    }
    if (s.kind === 'guardian') { x = Math.round(zones.at(-1).x + 8); z = Math.round(zones.at(-1).z); name = `guardian-${zones.at(-1).id}` }
    if (s.kind === 'corruption') { x = Math.round(zones[0].x + 20); z = Math.round(zones[0].z); name = `corruption-${zones[0].id}` }
    if (s.kind === 'ground' || s.kind === 'corruption' || s.kind === 'vault' || s.kind === 'guardian') { await tp(x, z); await settle(9000) }
    if (s.kind === 'trainer') {
      // The trainer with the biggest party, 5 m beside it; its schedule walks it on, so the second hop lands where it has got to.
      const at = async () => JSON.parse(await page.evaluate(`(() => { const T = v2trainers; if (!T) throw new Error('no v2trainers'); const t = T.roster.reduce((a, b) => (b.party.length > a.party.length ? b : a)); const p = T.at(t); return JSON.stringify({ id: t.id, x: p.x, z: p.z, party: t.party.length }) })()`))
      let tr = await at()
      await tp(tr.x + 5, tr.z); await settle(9000)
      tr = await at()
      await tp(tr.x + 5, tr.z); await settle(4000)
      name = `trainer-pack(${tr.party})`
    }
    if (s.kind === 'cave') {
      const k = s.grove ? await page.evaluate(`v2caves().sites.systems[v2caves().sites.hermits[0].system].mouths[0]`) : s.k
      await page.evaluate(`v2cave(${k}); 0`)
      await settle(9000)
      if (s.grove) { await page.evaluate(`(() => { const d = v2caves().build.plan.doors.at(-1); v2player.teleportTo(d.x, d.z, d.y - 2000); v2player.rig.rotateY(Math.atan2(-d.dx, -d.dz) - v2player.headYaw()); 0 })()`); await settle(4000) }
    }
    if (s.kind === 'house') { await page.evaluate(`v2house(${s.t}, ${s.i}); 0`); await settle(9000) }
    if (s.kind === 'dwelling') { await tp(x, z); for (let i = 0; i < 60 && !(await page.evaluate(`v2settlements.doors.some((d) => d.kind === '${s.door}')`)); i++) await sleep(1000); await settle(4000); await page.evaluate(`v2dwelling(v2settlements.doors.find((d) => d.kind === '${s.door}').id); 0`); await settle(9000) }
    if (s.kind === 'leafkin') { await page.evaluate(`v2enter(); 0`); await settle(12000) }
    const m = await measure()
    const top = Object.entries(m.tally).filter(([k, v]) => v > 0 && !k.startsWith('OFFSCREEN ')).sort((a, b) => b[1] - a[1]).slice(0, 40)
    const lingering = JSON.parse(await page.evaluate(LINGER))
    rows.push({ name, n: m.n, all: m.all, tris: m.tris, top, lingering })
    console.log(`${m.n <= LIMIT ? 'ok  ' : 'OVER'} ${name.padEnd(28)} ${String(m.n).padStart(3)} main (${m.all} all) ${m.tris} tris  heading ${m.heading}`)
    console.log(`       ${top.map(([k, v]) => `${k}=${v}`).join('\n       ')}`)
    if (Object.keys(lingering).length) console.log(`LINGER ${name}: ${JSON.stringify(lingering)}`)
    if (s.kind === 'cave') await page.evaluate(`v2cave(null); 0`).catch(() => {})
    if (s.kind === 'house') await page.evaluate(`v2house(null); 0`).catch(() => {})
    if (s.kind === 'dwelling') await page.evaluate(`v2dwelling(null); 0`).catch(() => {})
    if (s.kind === 'leafkin') await page.evaluate(`v2enter(null); 0`).catch(() => {})
    if (['cave', 'house', 'leafkin', 'dwelling'].includes(s.kind)) await settle(6000)
  }
  const errs = page.errors()
  if (errs.length) console.log('page errors:', JSON.stringify(errs).slice(0, 600))
} finally { chrome.kill() }
const over = rows.filter((r) => r.n > LIMIT)
const lingered = rows.filter((r) => Object.keys(r.lingering).length)
console.log(`${rows.length - over.length}/${rows.length} spots within ${LIMIT} draws`)
if (lingered.length) console.log(`FAIL ${lingered.length} spots keep baked puppets past ${LINGER_M} m: ${lingered.map((r) => `${r.name}=${JSON.stringify(r.lingering)}`).join(', ')}`)
if (over.length) console.log(`FAIL ${over.length} spots over ${LIMIT}: ${over.map((r) => `${r.name}=${r.n}`).join(', ')}`)
if (over.length || lingered.length) process.exit(1)
