// The picked trees as the game draws them, on the test wood's page in a real browser: each species' far card is as bright as its mesh, averaged over the day and all round the sun, and walking through each biome's wood leaves every tree drawn exactly once, or not at all past its last distance, and its clumps keep their snow and moss where they should.
//
//   node scripts/check-tree-cards-browser.mjs        (ASSETS_BASE=http://localhost:6271 to use a running dev server)
import { spawn } from 'node:child_process'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const VITE_PORT = 5497, CDP_PORT = 9497, BASE = process.env.ASSETS_BASE ?? `http://127.0.0.1:${VITE_PORT}`
const OFF = 0.05
let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const children = []
process.on('exit', () => { for (const c of children) c.kill() })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }
const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(250) } return false }

if (!process.env.ASSETS_BASE) {
  if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use`)
  children.push(spawn('npx', ['vite', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } }))
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
}

/** In the page: `{ id: card brightness / mesh brightness }`, each tree alone at its swap distance, over what it covers. */
function brightness() {
  const { renderer, scene, camera, rig, stage, art, trees: t } = window.__wood, gl = renderer.getContext(), W = renderer.domElement.width, H = renderer.domElement.height, sums = {}
  const grab = () => { renderer.render(scene, camera); const p = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p); return p }
  const show = (on) => { t.group.visible = t.photos.cards.group.visible = on }
  const over = (base, p) => { let n = 0, s = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - base[i]) + Math.abs(p[i + 1] - base[i + 1]) + Math.abs(p[i + 2] - base[i + 2]) > 12) { n++; s += 0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2] } return s / n }
  const hud = camera.children.map((c) => [c, c.visible])
  for (const [c] of hud) c.visible = false
  for (const hour of [8, 13]) for (let face = 0; face < 4; face++) {
    const a = (face * Math.PI) / 2, head = { x: 0, y: 1.6, z: 0, yaw: -a }
    stage.clock.pin(hour)
    rig.position.set(0, 0, 0); rig.rotation.y = a; scene.updateMatrixWorld(true)
    for (let k = 0; k < 3; k++) stage.update(head, 0.05, stage.clock)
    show(false)
    const base = grab()
    show(true)
    for (const s of art.species.values()) {
      const d = 24 * Math.sqrt(s.crown / 6), sum = (sums[s.id] ??= [0, 0])
      for (const yaw of [a, a + 2.1]) [Infinity, 0].forEach((reach, k) => {
        t.reach = reach
        t.plant([{ id: s.id, biome: '', x: -Math.sin(a) * d, y: 0, z: -Math.cos(a) * d, yaw, scale: 1, moss: 0 }])
        t.update(head)
        sum[k] += over(base, grab())
      })
    }
  }
  for (const [c, v] of hud) c.visible = v
  return Object.fromEntries(Object.entries(sums).map(([id, [mesh, card]]) => [id, card / mesh]))
}

/** In the page: runs through the wood on its own clock, then says which settled trees are not drawn exactly once. */
async function walk() {
  const w = window.__wood, t = w.trees, frame = () => new Promise((r) => requestAnimationFrame(r))
  w.rig.rotation.y = 0
  let dissolved = 0, clumped = 0
  for (let z = 0; z > -60; z -= 0.6) { w.rig.position.set(0, 0, z); await frame(); dissolved = Math.max(dissolved, t.stats.dissolving); clumped = Math.max(clumped, t.stats.clumps) }
  await new Promise((r) => setTimeout(r, 800))
  await frame()
  const n = t.trees.length, holder = new Map(t.clumps.flatMap((c) => c.members.map((m) => [m, c]))), over = (m) => { const c = holder.get(m); return c ? t.far.getVisibleAt(c.id) + over(n + t.clumps.indexOf(c)) : 0 }
  const wrong = t.trees.flatMap((_, i) => { const k = t.near.getVisibleAt(i) + t.far.getVisibleAt(i) + over(i); return k === 1 ? [] : [`${i}: ${k} times`] })
  return { trees: t.trees.length, dissolved, clumped, left: t.stats.dissolving, wrong: wrong.slice(0, 5) }
}

/** In the page: the share of near-white texels in the snowy pines' own cards and in their clumps', and of moss-coloured ones in the claw's four states and in the clumps it leads in the swamp and the desert (the first view of each). */
function worn() {
  const { cards, picture, clumps } = window.__wood.trees.photos, { data, width } = cards.texture.image, size = width * width * 4, layer = (l) => cards.layerOf ? cards.layerOf(l) : l
  const share = (l, is) => { let n = 0, w = 0; for (let i = layer(l) * size; i < (layer(l) + 1) * size; i += 4) if (data[i + 3] > 127) { n++; if (is(data[i], data[i + 1], data[i + 2])) w++ } return w / n }
  const white = (l) => share(l, (r, g, b) => Math.min(r, g, b) > 150), mossy = (l) => share(l, (r, g, b) => r > 110 && g > r && b < 0.75 * g), claw = 'dead-claw-mossy'
  const pines = window.__wood.biomes.snow
  return { alone: pines.map((id) => white(picture(id, 0))), clumps: [...pines.flatMap((id) => clumps(0, 'snow', id)), ...clumps(1, 'snow')].map((p) => white(p.layer)), pictures: cards.pictures, moss: { states: [0, 1, 2, 3].map((k) => mossy(picture(claw, k))), swamp: clumps(0, 'swamp', claw).map((p) => mossy(p.layer)), desert: clumps(0, 'desert', claw).map((p) => mossy(p.layer)) } }
}

try {
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-tree-cards-profile', lifetimeSec: 300 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome), js = (f) => page.evaluate(`(${f})()`)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 560, height: 480, deviceScaleFactor: 1, mobile: false })
  await page.send('Page.navigate', { url: `${BASE}/tools/trees/wood/headset.html` })
  if (!(await waitFor(() => js('() => window.__shot === true').catch(() => false), 90000))) throw new Error('the wood page did not come up')
  const ratios = await js(brightness)
  for (const [id, r] of Object.entries(ratios)) id.endsWith('-white') ? console.log(`       ${id}: card ${r.toFixed(2)}x its mesh, the snow it shows more of`) : check(Math.abs(r - 1) <= OFF, `${id}: its card is as bright as its mesh`, `${r.toFixed(3)}x`)
  for (const biome of await js('() => Object.keys(window.__wood.biomes)')) {
    await js(`() => window.__wood.show('${biome}')`)
    const w = await js(walk)
    check(w.wrong.length === 0 && w.left === 0 && w.dissolved > 0, `${biome}: after a walk through ${w.trees} trees each is drawn exactly once`, w.wrong.join(', ') || `${w.dissolved} dissolving at once, ${w.clumped} clumps`)
    if (['forest', 'snow'].includes(biome)) check(w.clumped > 0, `${biome}: clumps far off`)
  }
  const snow = await js(worn), least = Math.min(...snow.alone)
  check(least > 0.1 && snow.clumps.every((w) => w > least * 0.7), 'the snow is on the clumps\' boughs as on the single pines\'', `${snow.alone.map((w) => w.toFixed(2)).join(', ')} alone; ${snow.clumps.map((w) => w.toFixed(2)).join(', ')} in clumps; ${snow.pictures} pictures in the pool`)
  const { states, swamp, desert } = snow.moss, said = (l) => l.map((v) => v.toFixed(2)).join(', ')
  check(Math.max(...desert) < 0.02 && Math.min(...swamp) > 0.04 && states[0] > 0.1 && states[3] < 0.02, 'the claws have moss in the swamp\'s clumps and none in the desert\'s', `${said(states)} by state; ${said(swamp)} in the swamp, ${said(desert)} in the desert`)
  const problems = page.events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')).map((e) => e.params.exceptionDetails?.exception?.description ?? e.params.args?.map((a) => a.value ?? a.description).join(' '))
  check(problems.length === 0, 'no errors on the way', [...new Set(problems)].slice(0, 4).join(' | ').slice(0, 600))
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\ncheck-tree-cards-browser: all ok' : `\ncheck-tree-cards-browser: ${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
