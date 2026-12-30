// models.html in a real browser: the batch filter shows the newest batch alone, each of its tiles is a still the page drew and the dev
// server kept, the type filter keeps each type apart and the discarded plants out of sight until asked for, the list comes back where it was left, and the detail page of a building,
// a creature and a person lays its views beside a details sidebar and switches between LOD0, far card and source mesh with their triangle
// counts, a creature or person between those and its moving marionette, and pans on a shift-drag. The wheel zooms a page's only cell, and among several only the one clicked last, a clip other creatures play carries a badge that lists them, each a link once it is clicked, no view holds a still pose between plays, and a creature that glows does so in every clip. A move with several versions is one bordered cell, which opens the page of them. A comment on an asset or a clip copies out as JSON and is cleared only on a yes.
//
//   node scripts/check-assets-browser.mjs        (ASSETS_BASE=http://localhost:6271 to use a running dev server)
//
// Otherwise starts its own Vite on ASSETS_VITE_PORT and a headless Chrome on ASSETS_CDP_PORT, and kills both.

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { readBatches } from '../tools/assets/batch.mjs'
import { assetIndex } from '../tools/assets/index.mjs'
import { glbJson } from '../tools/mesh/adaptive/stamp.mjs'

const VITE_PORT = Number(process.env.ASSETS_VITE_PORT ?? 5491)
const CDP_PORT = Number(process.env.ASSETS_CDP_PORT ?? 9491)
const BASE = process.env.ASSETS_BASE ?? `http://127.0.0.1:${VITE_PORT}`

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const children = []
process.on('exit', () => { for (const c of children) c.kill() })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }
const waitFor = async (fn, ms) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(250) }
  return false
}

const batches = readBatches()
const latest = batches.at(-1)
const assets = assetIndex(process.cwd())
const pick = (test, what) => { const a = assets.find(test); if (!a) throw new Error(`check-assets-browser: no ${what} to open`); return a }
const building = pick((a) => a.kind === 'building' && a.view && a.dense && a.front, 'meshed building')
const creature = pick((a) => a.view?.vat, 'roster creature')
const plant = pick((a) => a.id === 'joshua-proc', 'Joshua tree')
const person = pick((a) => a.card === 'front', 'person')

if (!process.env.ASSETS_BASE) {
  if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set ASSETS_VITE_PORT`)
  children.push(spawn('npx', ['vite', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } }))
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
}
try {
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-assets-profile', lifetimeSec: 600 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Network.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
  const js = (expr) => page.evaluate(expr)
  const until = (expr, ms = 60000) => waitFor(() => js(expr).catch(() => false), ms)

  await page.send('Page.navigate', { url: `${BASE}/models.html?batch=${latest.n}` })
  check(await until('!!window.__assets'), 'the page loads its index')
  const options = await js(`[...document.querySelectorAll('.qa-batch option')].map((o) => o.textContent)`)
  check(options[1]?.startsWith(`Batch ${latest.n} (latest)`), 'the batch filter lists the newest batch first', options.slice(0, 3).join(' | '))
  const visible = await js(`[...document.querySelectorAll('.qa-tile')].filter((t) => t.style.display !== 'none').map((t) => t.dataset.id).sort().join()`)
  check(visible === [...latest.ids].sort().join(), `?batch=${latest.n} shows that batch alone`, visible)
  // A still loads, or is drawn, only as its tile nears the screen: bring each in turn.
  const bare = []
  for (const id of visible.split(',')) {
    const at = `document.querySelector('.qa-tile[data-id="${id}"]')`
    await js(`${at}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
    if (!await until(`${at}.querySelector('.qa-still')?.naturalWidth > 0`, 20000)) bare.push(id)
  }
  check(bare.length === 0, 'every tile of the batch shows a still', bare.join(', '))
  const index = await (await fetch(`${BASE}/__assets`)).json()
  const kept = index.assets.filter((a) => latest.ids.includes(a.id) && a.view && !a.thumb).map((a) => a.id)
  check(kept.length === 0, 'the dev server keeps each still it was handed', kept.join(', '))
  const still = index.assets.find((a) => a.id === latest.ids[0]).thumb
  const head = still && await fetch(`${BASE}${still}`)
  check(head?.ok && head.headers.get('content-type') === 'image/webp', 'a kept still is served as WebP', still ?? 'none')

  const pickIn = (key, value) => js(`(() => { const s = document.querySelector('.qa-${key}'); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change')) })()`)
  const shownIds = () => js(`[...document.querySelectorAll('.qa-tile')].filter((t) => t.style.display !== 'none').map((t) => t.dataset.id).sort().join()`)
  await pickIn('batch', '')
  const kinds = await js(`[...document.querySelectorAll('.qa-kind option')].map((o) => o.value).filter(Boolean).join()`)
  check(kinds === 'building,creature,discarded,item,nature,tree,npc,prop', 'the type filter lists every type by name, the two kinds of Nature together', kinds)
  for (const kind of ['building', 'item', 'nature', 'tree', 'discarded']) {
    await pickIn('kind', kind)
    check(await shownIds() === assets.filter((a) => a.kind === kind).map((a) => a.id).sort().join(), `the ${kind} type shows its own alone`)
  }
  await pickIn('kind', '')
  check(await shownIds() === assets.filter((a) => a.kind !== 'discarded').map((a) => a.id).sort().join(), 'with no type chosen the discarded plants are hidden')

  const filters = await js(`[...document.querySelectorAll('body > .bar select')].map((s) => s.dataset.key).join()`)
  check(filters === 'kind,biome,plan,stage,batch', 'the filters are type, biome, body plan, stage and batch', filters)

  // Every tile says what still waits for a choice, and nothing else does; its second line is one line with no batch number.
  const labels = await js(`Object.fromEntries([...document.querySelectorAll('.qa-tile')].map((t) => [t.dataset.id, t.querySelector('.qa-undecided')?.textContent ?? null]))`)
  const wrong = assets.filter((a) => a.kind !== 'discarded' && labels[a.id] !== (a.oh ? 'candidate animations' : a.view && !['shipped', 'picked'].includes(a.stage) ? 'candidate mesh' : null)).map((a) => a.id)
  const labelled = (label) => Object.values(labels).filter((l) => l === label).length
  check(wrong.length === 0 && labelled('candidate animations') > 0 && labelled('candidate mesh') > 0, 'an asset with candidate animations or a candidate mesh is labelled so, and no other is', `${labelled('candidate animations')} animations, ${labelled('candidate mesh')} meshes ${wrong.join(', ')}`)
  const sublines = await js(`[...document.querySelectorAll('.qa-tile')].filter((t) => t.style.display !== 'none').map((t) => t.querySelector('.qa-subline')).map((d) => [d.textContent, d.getClientRects().length && d.offsetHeight])`)
  check(new Set(sublines.map(([, tall]) => tall)).size === 1 && !sublines.some(([text]) => /batch/.test(text)), 'the line under each name never wraps and gives no batch number', `${sublines[0][0]}, ${sublines[0][1]} px`)

  // Back to the list lands where the list was left, and on the asset seen last when Prev/Next moved off it.
  const ids = await js(`[...document.querySelectorAll('.qa-tile')].filter((t) => t.style.display !== 'none').map((t) => t.dataset.id)`)
  const tile = (id) => `document.querySelector('.qa-tile[data-id="${id}"]')`
  const mid = ids[Math.floor(ids.length / 2)]
  await js(`${tile(mid)}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
  const y0 = await js('scrollY')
  await js(`${tile(mid)}.click()`)
  await until(`document.querySelector('#detail.open .qa-head h2')`)
  await js(`document.querySelector('.qa-back').click()`)
  await sleep(200)
  const y1 = await js('scrollY')
  check(y0 > 0 && Math.abs(y1 - y0) < 2, 'Back to all returns the list to where it was scrolled', `${y0} -> ${y1}`)
  await js(`${tile(mid)}.click()`)
  await until(`document.querySelector('#detail.open .qa-head h2')`)
  for (let i = 0; i < 20; i++) { await js(`document.querySelector('.qa-next').click()`); await sleep(30) }
  const seen = await js('decodeURIComponent(location.hash.slice(1))')
  await js(`document.querySelector('.qa-back').click()`)
  await sleep(200)
  const r = await js(`JSON.stringify(${tile(seen)}.getBoundingClientRect())`).then(JSON.parse)
  const barH = await js(`document.querySelector('body > .bar').offsetHeight`)
  check(seen !== mid && r.top >= barH && r.bottom <= 900, 'after Next, Back to all brings the asset seen last into view', `${seen} at ${Math.round(r.top)}..${Math.round(r.bottom)}`)

  // One asset's detail in `mode`: its stats line once its view is up.
  const open = async (a, mode) => {
    await js(`location.hash = ''`)
    await sleep(100)
    await js(`location.hash = ${JSON.stringify(a.id)}`)
    await until(`window.__assets.detailViews.length > 0`)
    // The page keeps the chosen LOD from one asset to the next, so pick it every time.
    await js(`document.querySelector('.qa-lod-${mode}').click()`)
    await until(`window.__assets.mode === ${JSON.stringify(mode)} && window.__assets.detailViews.length > 0`)
    await sleep(300)
    return js(`document.querySelector('.qa-stats').textContent`)
  }
  const lods = async (a) => { await open(a, 'lod0'); return js(`[...document.querySelectorAll('.qa-lods button')].map((b) => b.className.match(/qa-lod-(\\w+)/)[1]).join()`) }

  const FLOOR = `(() => { const { scene, body } = window.__assets.detailViews[0], find = (n) => scene.getObjectByName(n), g = find('sheet') ?? find('grid'); g.geometry.computeBoundingBox(); const { min, max } = g.geometry.boundingBox; return { sheet: Boolean(find('sheet')), grid: Boolean(find('grid')), y: g.position.y, thick: max.y - min.y, foot: body.root.children[0]?.geometry?.boundingBox?.min.y } })()`
  for (const mode of ['lod0', 'card']) {
    await open(assets.find((a) => a.id === 'dead-claw-mossy'), mode)
    const f = await js(FLOOR)
    check(f.sheet && !f.grid && f.y === 0 && f.thick < 1e-6 && (mode === 'card' || f.foot < -1), `a tree's ${mode} stands in the sheet at ground level${mode === 'lod0' ? ', its foot running on below' : ''}`, JSON.stringify(f))
  }
  for (const [a, mode] of [[building, 'lod0'], [creature, 'lod0'], [creature, 'marionette'], [assets.find((a) => a.id === 'boulder'), 'lod0'], [assets.find((a) => a.id === 'dead-cypress'), 'lod0']]) {
    await open(a, mode)
    const f = await js(FLOOR)
    check(f.grid && !f.sheet && f.thick < 1e-6 && Number.isFinite(f.y), `${a.id}'s ${mode} stands on gridlines, no sheet`, JSON.stringify(f))
  }

  check(await lods(building) === 'lod0,card,dense', `${building.id} offers LOD0, far card and source mesh`)
  const lod0 = await open(building, 'lod0')
  check(/^LOD0: [\d,]+ triangles · texture \d+×\d+/.test(lod0), `${building.id}'s LOD0 gives its triangles and texture size`, lod0)
  const card = await open(building, 'card')
  check(/^far card, spun, front [+-][xz] and left walls: 2 triangles · picture 128×128$/.test(card), `${building.id}'s far card is a 2-triangle spun card of its front and left walls`, card)
  const dense = await open(building, 'dense')
  const n = (s) => Number(s.match(/([\d,]+) triangles/)[1].replace(/,/g, ''))
  check(n(dense) > n(lod0), `${building.id}'s source mesh has more triangles than its LOD0`, dense)

  await open(building, 'lod0')
  const rect = (sel) => js(`JSON.stringify(document.querySelector('${sel}').getBoundingClientRect())`).then(JSON.parse)
  const box = await rect('.qa-clip'), side = await rect('.qa-head')
  check(box.top < 120 && box.width > 700 && box.height > 600 && side.left >= box.right, `${building.id}'s one view fills the top, its details in a sidebar on the right`, `view ${Math.round(box.width)}×${Math.round(box.height)} at ${Math.round(box.top)}, sidebar from x ${Math.round(side.left)}`)
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const before = await js(`window.__assets.orbit.panX`)
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1, modifiers: 8 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + 60, y: at.y, button: 'left', buttons: 1, modifiers: 8 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x + 60, y: at.y, button: 'left', buttons: 0, clickCount: 1, modifiers: 8 })
  const theta = await js(`window.__assets.orbit.theta`)
  const after = await js(`window.__assets.orbit.panX`)
  check(after > before && Math.abs(theta - 0.75) < 1e-9, 'a shift-drag pans the view without turning it', `panX ${before} -> ${after}, theta ${theta}`)
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + 40, y: at.y + 20, button: 'left', buttons: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x + 40, y: at.y + 20, button: 'left', buttons: 0, clickCount: 1 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: 0, deltaY: -300 })
  await until(`window.__assets.orbit.zoom < 1`, 5000)
  const orbit = () => js(`JSON.stringify(window.__assets.orbit)`)
  const [held, from] = [await orbit(), await js('location.hash')]
  for (const way of ['next', 'prev']) {
    await js(`document.querySelector('.qa-${way}').click()`)
    await sleep(100)
    await until(`document.querySelector('#detail.open .qa-head h2')`)
    check(await orbit() === held && (await js('location.hash') === from) === (way === 'prev'), `${way === 'next' ? 'Next' : 'Prev'} keeps the turn, pan and zoom`, await orbit())
  }
  await js(`document.querySelector('.qa-back').click()`)
  await sleep(100)
  await open(building, 'lod0')
  check(JSON.parse(await orbit()).zoom === 1, 'opening an asset from the list starts at the plain view')
  await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: 0, deltaY: -300 })
  await sleep(300)
  check(JSON.parse(await orbit()).zoom < 1, 'the wheel zooms the only cell on a page without a click first', await orbit())
  await js(`document.querySelector('.qa-wire').click()`)
  check(await js(`window.__assets.detailViews.some((v) => { let w = false; v.body.root.traverse((o) => { w ||= !!o.userData.wire }); return w })`), '"show triangles" lays the wireframe over a static mesh')
  await js(`document.querySelector('.qa-wire').click()`)

  // A tree's overlay is its own material, over leaves cut out of the texture: the picture itself has to change.
  const pine = assets.find((a) => a.id === 'pine-ragged')
  const frames = 'new Promise((done) => { let left = 4; const step = () => (left-- ? requestAnimationFrame(step) : done(true)); step() })'
  const shot = async () => { const { x, y, width, height } = await rect('.qa-clip'); await js(frames); return (await page.send('Page.captureScreenshot', { format: 'png', clip: { x: x + 20, y: y + 20 + await js('scrollY'), width: width - 120, height: height - 120, scale: 1 } })).data }
  for (const mode of ['lod0', 'lod2']) {
    await open(pine, mode)
    const [bare, again] = [await shot(), await shot()]
    await js(`document.querySelector('.qa-wire').click()`)
    const lined = await shot()
    await js(`document.querySelector('.qa-wire').click()`)
    check(bare === again && lined !== bare, `"show triangles" draws lines over a tree's ${mode}`, `steady without: ${bare === again}, changed with: ${lined !== bare}`)
  }
  check(await lods(pine) === 'lod0,lod1,lod2,card', 'an imported pine offers its three meshes and its far card', await lods(pine))
  const rungs = []
  for (const mode of ['lod0', 'lod1', 'lod2', 'card']) rungs.push(n(await open(pine, mode)))
  check(rungs.every((t, i) => !i || t < rungs[i - 1]), 'each of its rungs has fewer triangles than the last', rungs.join(' > '))
  await open(pine, 'lod2')
  const yawOf = async () => { await js(frames); return js(`window.__assets.detailViews[0].body.root.getObjectByName('spin').rotation.y`) }
  const yawWas = await yawOf()
  await js(`window.__assets.detailViews[0].orbit.theta += 1`)
  const yawIs = await yawOf()
  check(Math.abs(Math.abs(yawIs - yawWas) - 1) < 0.02, 'its LOD2 turns to face the camera', `${yawWas} -> ${yawIs}`)

  const creatureCard = await open(creature, 'card')
  check(/^far card, heading: 2 triangles/.test(creatureCard), `${creature.id}'s far card is its heading card`, creatureCard)
  for (const a of [creature, person]) {
    check(/^lod0,marionette,card/.test(await lods(a)), `${a.id} offers LOD0, marionette and far card`)
    const puppet = await open(a, 'marionette')
    check(/^marionette: \d+ parts on \d+ of the shared mesh's 32 quads/.test(puppet), `${a.id}'s marionette gives its parts and quads`, puppet)
    const [one, two] = [await shot(), (await sleep(400), await shot())]
    check(one !== two, `${a.id}'s marionette moves`)
  }
  const creatureLod = await open(creature, 'lod0')
  check(/^LOD0: [\d,]+ triangles · texture: a 256 px tile/.test(creatureLod), `${creature.id}'s LOD0 gives its triangles and its atlas tile`, creatureLod)
  await until(`document.querySelectorAll('.qa-clip').length > 3`, 20000)
  const cols = await js(`getComputedStyle(document.querySelector('.qa-clips')).gridTemplateColumns.split(' ').length`)
  const clipsBox = await rect('.qa-clips'), creatureSide = await rect('.qa-head')
  check(cols === 3 && creatureSide.left >= clipsBox.right, `${creature.id}'s clips run three to a row beside the sidebar`, `${cols} columns`)
  // The wheel scrolls the page until a cell is clicked, then zooms over that cell alone.
  const cellAt = async (i) => { const r = await js(`JSON.stringify(document.querySelectorAll('.qa-clip')[${i}].getBoundingClientRect())`).then(JSON.parse); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }
  const wheel = async (i) => { await page.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...(await cellAt(i)), deltaX: 0, deltaY: 100 }); await sleep(300); return { y: await js(`document.querySelector('#detail').scrollTop`), zoom: await js('window.__assets.orbit.zoom') } }
  await js(`document.querySelector('#detail').scrollTo({ top: 0, behavior: 'instant' })`)
  const plain = await wheel(0)
  await js(`document.querySelector('#detail').scrollTo({ top: 0, behavior: 'instant' })`)
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...(await cellAt(1)), button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 })
  const lit = await js(`[...document.querySelectorAll('#clips .cell')].map((c) => getComputedStyle(c).outlineStyle).join()`)
  const zoomed = await wheel(1), beside = await wheel(0)
  check(plain.y > 0 && plain.zoom === 1 && zoomed.y === 0 && zoomed.zoom !== 1 && beside.y > 0 && beside.zoom === zoomed.zoom, 'the wheel zooms over the cell clicked last and scrolls the page over any other', JSON.stringify({ plain, zoomed, beside }))
  check(lit.split(',').filter((s) => s === 'solid').length === 1 && lit.split(',')[1] === 'solid', 'only the cell clicked last is outlined', lit)

  // A clip several creatures play says so, and names them on a hover.
  const walker = pick((a) => a.oh && !a.oh.only && a.shared?.oh_walk?.with.length > 5, 'creature with a shared walk'), { name: common, with: others } = walker.shared.oh_walk
  await open(walker, 'lod0')
  await js(`location.hash = '${walker.id}/walk'`)
  const badge = `document.querySelector('.qa-cell-oh_walk .qa-shared')`
  await until(`!!${badge}`, 20000)
  await js(`${badge}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
  const b = await js(`JSON.stringify([${badge}, ${badge}.parentElement].map((e) => e.getBoundingClientRect()))`).then(JSON.parse)
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: b[0].x + b[0].width / 2, y: b[0].y + b[0].height / 2 })
  await sleep(100)
  const tip = await js(`document.querySelector('.qa-tip')?.textContent`)
  const named = others.map((o) => assets.find((a) => a.id === o).name)
  check(b[1].right - b[0].right < 12 && b[0].top - b[1].top < 12 && tip?.startsWith(common) && named.every((o) => tip.includes(o)), `${walker.id}'s shared walk has a badge top right that names the clip and its ${others.length} other creatures`, tip)
  const onTop = await js(`(() => {
    const t = document.querySelector('.qa-tip'), r = t.getBoundingClientRect()
    t.style.pointerEvents = 'auto'
    const seen = t.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    t.style.pointerEvents = ''
    return seen
  })()`)
  check(onTop && await js(`!${badge}.title`), 'and it is drawn over the detail view, not behind it, with no browser tooltip')
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 })
  await sleep(100)
  check(await js(`document.querySelector('.qa-tip') === null`), 'and the list goes when the mouse leaves')
  // A click on the badge drops links to those creatures.
  const clickOn = async (sel) => {
    const at = await js(`(() => { const r = ${sel}.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }) })()`).then(JSON.parse)
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 })
    await sleep(100)
  }
  const list = `document.querySelector('.qa-shared-list')`, hash = () => js('location.hash')
  const start = await hash()
  await clickOn(badge)
  const links = JSON.parse(await js(`JSON.stringify([...${list}.children].map((l) => [l.textContent, l.getAttribute('href')]))`))
  const inside = await js(`(() => { const r = ${list}.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })()`)
  check(inside && await hash() === start && JSON.stringify(links) === JSON.stringify(others.map((o, i) => [named[i], `#${o}`])), 'a click on the badge drops a list linking each of those creatures, all on screen', links.map((l) => l[0]).join(', '))
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape' })
  const escaped = await js(`${list} === null`) && await hash() === start
  await clickOn(badge)
  await clickOn(`document.querySelector('.qa-head')`)
  check(escaped && await js(`${list} === null`), 'Escape or a click elsewhere closes the list and stays on the page')
  await clickOn(badge)
  await clickOn(`document.querySelector('.qa-shared-to-${others[0]}')`)
  check(await until(`location.hash === '#${others[0]}' && document.querySelector('.qa-head').textContent.includes(${JSON.stringify(named[0])})`, 20000) && await js(`${list} === null`), `and a click on ${named[0]} opens its page`)
  // Every view keeps moving: a one-shot idles until its next play, in the game's bodies, the candidates' and the marionettes'.
  const stiff = () => js(`JSON.stringify(window.__assets.detailViews.flatMap((v) => v.takes).filter(({ body }) => body.turn).map(({ body }) => {
    const pose = () => { const out = []; body.root.traverse((o) => { if (o.isBone) out.push(...o.quaternion, ...o.position); for (const n of ['aInstA', 'aInstB']) if (o.geometry?.attributes[n]) out.push(...o.geometry.attributes[n].array) }); return out.map((x) => x.toFixed(5)).join() }
    body.restart?.()
    let last = null, still = 0
    for (let t = 0; t < body.turn; t += 0.1) { body.tick(t, 0.1); const now = pose(); if (now === last) still++; last = now }
    return still
  }))`).then(JSON.parse)
  for (const [what, where, lod] of [['shipped clips', walker.id, 'lod0'], ['candidate clips', `${walker.id}/hit`, 'lod0'], ['marionette', walker.id, 'marionette']]) {
    await open(walker, lod)
    await js(`location.hash = '${where}'`)
    await until(`window.__assets.detailViews.some((v) => v.takes.some((k) => k.body.turn))`, 20000)
    await sleep(1000)
    const held = await stiff()
    check(held.length > 0 && held.every((n) => n === 0), `${walker.id}'s ${what} never hold a pose between plays`, `${held.length} views`)
  }
  const mixed = pick((a) => a.id === 'abyssweaver', 'abyssweaver')
  await open(mixed, 'lod0')
  await until(`document.querySelectorAll('.qa-clip').length > 3`, 20000)
  const cells = JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('#clips .cell')].map((c) => [[...c.classList].find((n) => n.startsWith('qa-cell-')).slice(8), !!c.querySelector('.qa-shared')]))`))
  const stacked = await js(`[...document.querySelectorAll('.qa-versions')].map((c) => [...c.classList].find((n) => n.startsWith('qa-cell-')).slice(8))`)
  const plainCells = cells.filter(([c, on]) => !on && !stacked.includes(c)).map(([c]) => c)
  check(plainCells.length > 0 && plainCells.length < cells.length && cells.every(([c, on]) => stacked.includes(c) || on === c in mixed.shared), `${mixed.id}'s own clips carry no badge, its shared ones do`, `own: ${plainCells.join(', ')}`)
  const allNew = pick((a) => a.id === 'aurorawing', 'aurorawing')
  await open(allNew, 'lod0')
  await until(`document.querySelectorAll('.qa-clip').length > 3`, 20000)
  const flow = JSON.parse(await js(`JSON.stringify({ width: document.querySelector('#clips').clientWidth, cells: [...document.querySelectorAll('#clips .cell')].map((c) => { const r = c.getBoundingClientRect(); return [r.left, r.top, r.width].map(Math.round) }) })`))
  const lines = Object.values(Object.groupBy(flow.cells, ([, top]) => top)).map((l) => l.length)
  check(flow.cells.every(([, , w]) => w <= flow.width / 3) && lines.slice(0, -1).every((n) => n === 3), `${allNew.id}'s clips flow into one grid, three to a line with no gaps`, `${lines.join(', ')} cells a line; widths ${[...new Set(flow.cells.map((c) => c[2]))].join(', ')} of ${flow.width}`)
  // A candidate clip glows as the current ones do.
  for (const id of ['chimeworm', 'wispmother']) {
    await open(pick((a) => a.id === id, id), 'lod0')
    await until(`document.querySelectorAll('.qa-clip').length > 3`, 20000)
    const lit = JSON.parse(await js(`JSON.stringify(window.__assets.detailViews.map((v) => { const keys = []; v.scene.traverse((o) => { if (o.isMesh && o.geometry.attributes._glow) keys.push(o.material.customProgramCacheKey()) }); return keys }))`))
    check(lit.length > 3 && lit.every((keys) => keys.some((k) => k.includes('glow-'))), `every clip of ${id} glows, current and candidate`, `${lit.filter((k) => k.some((x) => x.includes('glow-'))).length} of ${lit.length} views`)
  }
  // Every candidate clip has a place on the page, or on the page of its slot's versions.
  const candidates = (a) => a.oh.only ?? glbJson(`tools/creatures/work/${a.id}/oh.glb`).animations.map((c) => c.name)
  const names = () => js(`[...document.querySelectorAll('#clips .cell')].map((c) => [...c.classList].find((n) => n.startsWith('qa-cell-')).slice(8))`)
  const slotPages = () => js(`[...document.querySelectorAll('.qa-open-versions')].map((a) => [a.getAttribute('href').slice(1), parseInt(a.textContent.split(': ')[1])])`)
  const settled = () => until(`document.querySelector('.qa-stats')?.textContent && window.__assets.settled`, 20000)
  const bySlot = new Map()
  for (const a of assets.filter((x) => x.oh)) for (const name of candidates(a)) bySlot.set(name.replace(/\d+$/, ''), a)
  check(bySlot.has('oh_swim') && bySlot.has('oh_swimidle'), 'some creature under review has swimming candidates', [...bySlot.keys()].join(', '))
  for (const a of new Set(bySlot.values())) {
    await open(a, 'lod0')
    await settled()
    const have = await names()
    for (const [href, count] of await slotPages()) {
      await js(`location.hash = '${href}'`)
      await settled()
      const versions = await names()
      if (versions.length !== count) check(false, `${href} lists the ${count} versions its cell promises`, versions.join(', '))
      have.push(...versions)
    }
    const want = candidates(a)
    check(want.every((c) => have.includes(c)), `${a.id}'s page shows every candidate it has`, `missing ${want.filter((c) => !have.includes(c)).join(', ') || 'none'}`)
  }
  // A slot with several versions: one cell with a border of its own, whose click opens the page of them, and back.
  const choosing = pick((a) => a.oh && !a.oh.only && a.view?.vat && a.stage === 'shipped' && JSON.parse(readFileSync('public/creatures/roster/roster.json')).forms[a.id].clips.attack.src === 'attack', 'creature with an attack in the game and candidates for it')
  const move = 'attack', waiting = candidates(choosing).filter((c) => /^oh_attack\d*$/.test(c))
  await open(choosing, 'lod0')
  await settled()
  const [stack, plainCell] = [`document.querySelector('.qa-cell-${move}.qa-versions')`, `document.querySelector('#clips .cell:not(.qa-versions)')`]
  const [edge, usual] = await js(`[${stack}, ${plainCell}].map((c) => getComputedStyle(c).borderTopColor)`)
  check(edge !== usual, `${choosing.id}'s ${move} has several versions, so its border is another colour`, `${edge} against ${usual}`)
  await js(`${stack}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
  const was = await js(`document.querySelector('#detail').scrollTop`)
  const press = async (dx) => {
    const r = JSON.parse(await js(`JSON.stringify(${stack}.querySelector('.view').getBoundingClientRect())`)), x = r.x + r.width / 2, y = r.y + r.height / 2
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 })
    if (dx) await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + dx, y, button: 'left', buttons: 1 })
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y, button: 'left', buttons: 0, clickCount: 1 })
    await sleep(200)
  }
  await press(40)
  check(await js('location.hash') === `#${choosing.id}`, 'a drag over it turns the view and stays on the page')
  await press(0)
  await settled()
  const versions = await names()
  check(await js('location.hash') === `#${choosing.id}/${move}` && waiting.every((c) => versions.includes(c)) && versions.every((c) => c.replace(/^oh_|\d+$/g, '') === move) && await js(`!document.querySelector('.qa-versions')`), 'a click on it opens a page of that move\'s versions alone', versions.join(', '))
  const standing = await js(`[...document.querySelectorAll('.qa-standing')].map((s) => s.textContent)`)
  check(versions.every((c, i) => standing[i] === (waiting.includes(c) ? 'candidate' : 'in the game')), 'each says whether it is in the game or a candidate', standing.join(', '))
  await js(`document.querySelector('.qa-back').click()`)
  await sleep(200)
  await settled()
  check(await js('location.hash') === `#${choosing.id}` && await js(`document.querySelector('#detail').scrollTop`) === was, 'Back returns to the creature, scrolled where it was')
  const flier = pick((a) => a.id === 'ashwing', 'ashwing')
  await open(flier, 'lod0')
  await until(`document.querySelectorAll('.qa-clip').length > 3`, 20000)
  const shown = JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('#clips .cell')].map((c) => [...c.classList].find((n) => n.startsWith('qa-cell-')).slice(8)))`))
  check(shown.includes('fly') && !shown.includes('run') && !shown.includes('oh_run'), `${flier.id} flies when asked to run, so its page shows fly and no run`, shown.join(', '))
  const stance = async () => {
    if (!await until(`!!document.querySelector('.qa-stance')`, 20000)) return {}
    return JSON.parse(await js(`JSON.stringify({ says: document.querySelector('.qa-stance').textContent, below: document.querySelector('.qa-stance').getBoundingClientRect().top >= document.querySelector('.qa-stats').getBoundingClientRect().bottom })`))
  }
  const stands = await stance()
  await open(pick((a) => a.id === 'glintbeak', 'glintbeak'), 'lod0')
  const hovering = await stance()
  check(stands.says === 'stands' && hovering.says === 'hovers' && stands.below && hovering.below, 'a creature\'s page says below its triangles and texture whether it fights standing (ashwing) or hovering (glintbeak)', JSON.stringify([stands, hovering]))
  const plantLod = await open(plant, 'lod0')
  check(/^LOD0: 1,572 triangles · 128 px tiles/.test(plantLod), `${plant.id}'s LOD0 gives its triangles`, plantLod)
  const plantCard = await open(plant, 'card')
  check(/^far card, spun: 2 triangles/.test(plantCard), `${plant.id}'s far card is its spun card`, plantCard)
  const personCard = await open(person, 'card')
  check(/^far card, spun front/.test(personCard), `${person.id}'s far card is its spun front`, personCard)
  await js(`location.hash = ${JSON.stringify(person.id)}`)
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'l', code: 'KeyL', text: 'l' })
  check(await until(`window.__assets.mode === 'dense'`, 10000), 'L steps to the next LOD')

  // The old page still answers until the reload commits.
  const reload = async () => { await js('window.__old = true'); await page.send('Page.reload'); if (!await until('!window.__old && !!window.__assets')) throw new Error('models.html did not reload') }
  // Comments: one on a tile, one on a clip, typed with real keys, reopened to edit, through the copy and both answers to its question.
  await js(`localStorage.setItem('pocket-model-comments', JSON.stringify({ 'a||': { asset: 'a', text: 'one' }, 'a||source mesh': { asset: 'a', lod: 'source mesh', text: 'two' } })); location.hash = ''`)
  await reload()
  check(await js(`localStorage.getItem('pocket-model-comments')`) === JSON.stringify({ 'a|': { asset: 'a', text: 'one\n\ntwo' } }), 'comments kept per LOD join their asset\'s one comment')
  await js(`localStorage.removeItem('pocket-model-comments')`)
  await reload()
  await js(`window.__copied = null; window.__asked = []; window.__answer = false; navigator.clipboard.writeText = async (t) => { window.__copied = t }; window.confirm = (q) => { window.__asked.push(q); return window.__answer }`)
  const clickAt = async (expr) => {
    await js(`${expr}.scrollIntoView({ block: 'center', behavior: 'instant' })`)
    const b = await js(`JSON.stringify(${expr}.getBoundingClientRect())`).then(JSON.parse)
    const p = { x: b.x + b.width / 2, y: b.y + b.height / 2, button: 'left', clickCount: 1 }
    await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, buttons: 1 })
    await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, buttons: 0 })
    await sleep(100)
  }
  const copyIn = (bar) => `document.querySelector('${bar} .qa-copy-comments')`
  check(await js(`${copyIn('body > .bar')}.disabled`), 'with no comments there is nothing to copy')
  await clickAt(`${tile(building.id)}.querySelector('.qa-comment')`)
  await page.send('Input.insertText', { text: 'Roof too flat' })
  check(await js(`location.hash === '' && !document.querySelector('#detail.open')`), 'commenting on a tile does not open the asset')
  await clickAt(`${tile(building.id)}.querySelector('.qa-comment-done')`)
  const typed = () => js(`document.querySelector('.qa-comment-text')?.value`)
  await clickAt(`${tile(building.id)}.querySelector('.has-comment')`)
  check(await typed() === 'Roof too flat', 'a commented tile\'s button opens its comment to edit', await typed())
  await clickAt(`${tile(building.id)}.querySelector('.qa-comment-done')`)
  await open(building, 'dense')
  await clickAt(`document.querySelector('.qa-clip .has-comment')`)
  await page.send('Input.insertText', { text: ', too dark' })
  check(await typed() === 'Roof too flat, too dark', 'the source mesh shows the asset\'s one comment, and typing adds to it', await typed())
  await open(creature, 'lod0')
  await until(`document.querySelectorAll('.qa-clip').length > 3`, 20000)
  const single = `document.querySelector('#clips .cell:not(.qa-versions)')`
  const clip = await js(`${single}.querySelector('.qa-name').textContent`)
  check(await js(`[...document.querySelectorAll('#clips .cell')].every((c) => { const [box, view, label] = [c, c.querySelector('.view'), c.querySelector('.label')].map((e) => e.getBoundingClientRect()); return label.top >= view.bottom && label.bottom <= box.bottom })`), 'each clip\'s name sits under its view, inside the same border')
  const turned = await js('window.__assets.orbit.theta')
  await clickAt(`${single}.querySelector('.qa-comment')`)
  await page.send('Input.insertText', { text: 'Steps too short' })
  check(await js(`document.elementFromPoint(...(() => { const r = document.querySelector('.qa-comment-text').getBoundingClientRect(); return [r.x + 20, r.y + 20] })()).className === 'qa-comment-text' && window.__assets.orbit.theta === ${turned}`), 'a clip\'s comment opens over its view without turning it')
  await clickAt(`document.querySelector('.qa-comment-done')`)
  await clickAt(`${single}.querySelector('.qa-comment')`)
  check(await typed() === 'Steps too short', 'a commented clip\'s button opens its comment to edit', await typed())
  const marks = (asset) => js(`(({ classList: c }) => c.contains('has-comment') + ',' + c.contains('has-inner'))(${tile(asset)}.querySelector('.qa-comment'))`)
  check(await marks(creature.id) === 'false,true' && await marks(building.id) === 'true,false', 'a tile\'s button is half filled when only a clip inside has a comment, and filled when the asset itself has one', `${await marks(creature.id)} and ${await marks(building.id)}`)
  await clickAt(copyIn('#detail .bar'))
  const copied = JSON.parse(await js('window.__copied') ?? '[]').map(({ at, ...c }) => c)
  check(JSON.stringify(copied) === JSON.stringify([{ asset: building.id, text: 'Roof too flat, too dark' }, { asset: creature.id, clip, text: 'Steps too short' }]), 'Copy comments copies every comment as JSON, with its asset and clip', JSON.stringify(copied))
  const count = () => js(`Object.keys(JSON.parse(localStorage.getItem('pocket-model-comments') ?? '{}')).length`)
  check(await js('window.__asked.length') === 1 && await count() === 2, 'it asks whether to clear them, and a no keeps them', await js('window.__asked[0]'))
  await js(`window.__answer = true`)
  await clickAt(copyIn('#detail .bar'))
  check(await count() === 0 && await js(`document.querySelectorAll('.has-comment, .has-inner, .comment-panel').length`) === 0, 'a yes clears them')

  const problems = []
  for (const e of page.events) {
    if (e.method === 'Runtime.exceptionThrown') problems.push(`threw: ${e.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' ') ?? e.params.exceptionDetails.text}`)
    else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') problems.push(`console.error: ${e.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`)
    else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !e.params.response.url.endsWith('/favicon.ico')) problems.push(`${e.params.response.status} ${e.params.response.url}`)
  }
  check(problems.length === 0, 'no errors on the way', [...new Set(problems)].slice(0, 6).join(' | '))
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\ncheck-assets-browser: all ok' : `\ncheck-assets-browser: ${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
