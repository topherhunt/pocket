// mountPlay: runs PocketGame in the browser (design/pocket/systems/v5-client.md §C). Wild creatures draw as placeholder boxes, guardians as bodies at their doors, the first town and the Vault and portals as meshes; talk, the services where she stands (beds, the town, the swim quest, the Vault) and the fight's buttons share one panel that the pointer ray (or the keys E and 1-9) drives. All game state changes go through PocketGame.apply.
//
// ctx (every field required):
//   THREE        the three namespace (src/three-instance.js)
//   scene        the Scene; the bodies and the panel are added to it
//   camera       the PerspectiveCamera; the panel opens in front of it
//   pointer      src/game/xr/pointer.js's { panels, cast(node) }
//   source       the loaded package { base, manifest, world } (world/source.js loadSource)
//   tiles        Map of tile name -> decoded WalkTile that the integrator's ground also reads; mountPlay never writes it
//   loadTile     (i, j) -> Promise: fetches and decodes one walk tile into `tiles`
//   bodies       public/creatures/roster/roster.json's `forms`
//   cover        (x, z) -> tree cover 0..1, or null
//   corrupt      the decoded corrupt.bin raster
//   save         { read() -> string | null, write(string) }
//   pose         () -> { x, y, z, yaw, headY, standY }: her feet, facing, head height above her feet now and standing
// `await mountPlay(ctx)` first loads the tiles under the towns and quest sites (about 270 of 869 walk tiles, 10 MB). Returned: { game, update(dt, { select, aimNode }), hurt(n), dispose(), ui } with ui = { panel, canvas, rows(), size } for tests. `update` is called once per frame after the walker moved; `select` is the trigger (or click) held, `aimNode` the Object3D whose -Z is the ray (controller grip or camera). Landing harm goes through `hurt`, so hit points live in one place (game.health).

import { WorldClock } from '../../clock.js'
import * as rule from '../../v5/move.js'
import { tileName, tileOf } from '../../world/format.js'
import { PocketGame, TALK_M } from './game.js'
import { siteTiles, worldGround } from './adapter.js'
import { bedAt } from './rest.js'
import { swimRefusal } from './swim.js'
import { elderOf, innBed, townOffers } from './town.js'
import { installVault } from './vault.js'
import { hutLayout } from '../../v2/layers/hut.js'
import { BED_REACH_M } from '../../v2/vitals.js'
import { createBodies, mountGuardianBodies } from '../world/bodies.js'
import { buildTownMesh, firstTownOf } from '../world/buildings.js'
import { mountLandmarks } from '../world/landmarks.js'
import { SELECT } from '../world/select.js'
import { WILD as SPAWN } from '../../pocket/wild-world.js'
import { WILD } from '../../v5/wild.js'

// WildWorld asks for every cell whose nearest point is within its radius, and wild-source computes every room whose box touches such a cell, so a room must be in once its box is within radius + a cell diagonal.
const PREFETCH_M = SPAWN.radius + WILD.cell * Math.SQRT2 + 1
const SAVE_EVERY_S = 30
/** Guardian bodies and portals draw within the resident terrain's radius; past it only far.mesh stands, and each would be a draw call of a few pixels. */
const DRAW_M = SELECT.radius
const LOAD_BATCH = 16
const PANEL = { w: 0.9, h: 0.72, px: 640, ahead: 1.1, rowPx: 44 }
const LEAVE = '__leave'
const HAIL = '__hail'

export async function mountPlay(ctx) {
  const { THREE, scene, camera, pointer, source, tiles, loadTile, bodies, cover, corrupt, save, pose } = ctx
  // Construction lays the towns on the ground, so the tiles under them are in first (adapter.js siteTiles).
  const first = siteTiles(source.world, source.manifest).filter((t) => !tiles.has(tileName(t.i, t.j)))
  for (let k = 0; k < first.length; k += LOAD_BATCH) await Promise.all(first.slice(k, k + LOAD_BATCH).map((t) => loadTile(t.i, t.j)))
  const ground = worldGround({ world: source.world, manifest: source.manifest, tiles })
  const game = new PocketGame({ world: { ...source.world, seed: source.world.seed }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save, bodies, cover, corrupt })
  const vault = installVault(game, { key: game.vaultKey })
  const guardBodies = createBodies(THREE)
  const guardView = mountGuardianBodies({ scene, bodies: guardBodies, roster: game.guardians.roster, beaten: (id) => game.guardians.beaten(id), drawM: DRAW_M })
  const town = buildTownMesh(THREE, firstTownOf(game.world))
  scene.add(town)
  const landmarks = mountLandmarks({ THREE, scene, world: game.world, open: { vault: vault.vaultOpen, portals: vault.portalsOpen }, drawM: DRAW_M })
  const asked = new Set()
  let warmed = false, saveIn = SAVE_EVERY_S, wasSelect = false, talk = null

  // ---- tile residency: the player's room and the rooms round her must be fully in before the game steps
  const missing = () => {
    const { x, z } = game.player
    const own = tileOf(x, z)
    if (!tiles.has(tileName(own.i, own.j)) && source.manifest.tiles.some((t) => t.i === own.i && t.j === own.j)) return [own]
    const out = []
    const ids = new Set(ground.roomsNear(x, z, PREFETCH_M))
    const here = ground.roomAt(x, z)
    if (here !== null) ids.add(here)
    for (const id of ids) for (const t of ground.tilesOf(id)) if (!tiles.has(tileName(t.i, t.j))) out.push(t)
    return out
  }
  const prefetch = (want) => {
    for (const t of want) {
      const name = tileName(t.i, t.j)
      if (asked.has(name)) continue
      asked.add(name)
      loadTile(t.i, t.j).catch((e) => { throw new Error(`mountPlay: tile ${name}: ${e.message}`) })
    }
  }

  // ---- wild bodies: one box per live creature, keyed by id
  const boxGeo = new THREE.BoxGeometry(0.5, 0.45, 1)
  const meshes = new Map()
  const tint = (tier) => new THREE.Color().setHSL((tier.charCodeAt(0) * 0.137) % 1, 0.55, 0.5)
  const drawWild = () => {
    const seen = new Set()
    for (const c of game.wild.creatures) {
      if (c.mode === 'gone' || c.dying !== null) continue
      seen.add(c.id)
      let m = meshes.get(c.id)
      if (m === undefined) {
        m = new THREE.Mesh(boxGeo, new THREE.MeshLambertMaterial({ color: tint(c.tier) }))
        m.scale.setScalar(c.size)
        meshes.set(c.id, m)
        scene.add(m)
      }
      m.position.set(c.x, c.y + 0.225 * c.size, c.z)
      m.rotation.y = c.heading
    }
    for (const [id, m] of meshes) if (!seen.has(id)) { scene.remove(m); m.material.dispose(); meshes.delete(id) }
  }

  // ---- the panel: a canvas plane holding the talk or the fight's buttons
  const canvas = document.createElement('canvas')
  canvas.width = PANEL.px
  canvas.height = Math.round(PANEL.px * PANEL.h / PANEL.w)
  const g2 = canvas.getContext('2d')
  const texture = new THREE.CanvasTexture(canvas)
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), new THREE.MeshBasicMaterial({ map: texture, transparent: true }))
  panel.visible = false
  panel.name = 'qa-play-panel'
  scene.add(panel)
  let rows = [] // [{ id, y0, y1, enabled }] in canvas pixels
  let shown = ''

  const elder = elderOf(game)
  const speakers = () => {
    const out = [{ id: 'survivor', name: 'the survivor', ...game.host.survivorPlace() }, { id: elder.id, name: elder.name, x: elder.x, z: elder.z, elder: true }]
    for (const s of game.host.facts.settlements) out.push({ id: s.id, name: s.id, x: s.x, z: s.z })
    return out
  }
  const nearest = () => {
    const { x, z } = game.player
    let best = null, bd = TALK_M
    for (const s of speakers()) {
      const d = Math.hypot(s.x - x, s.z - z)
      if (d <= bd) { best = s; bd = d }
    }
    return best
  }

  // What she can do where she stands besides talking: id -> { label, detail, enabled, run() -> { name, text } }.
  let offered = new Map()
  const services = () => {
    const out = new Map()
    const { x, z } = game.player
    const near = (p, m) => Math.hypot(p.x - x, p.z - z) <= m
    const slept = (hours) => ({ name: 'Rest', text: `You sleep ${hours.toFixed(0)} hours and wake healed. The game is saved.` })
    hutLayout(game.world.places.hut).beds.forEach((b, i) => { if (near(b, BED_REACH_M)) out.set(`bed:hut:${i}`, { label: 'Sleep', detail: '', enabled: true, run: () => slept(game.sleep(i)) }) })
    const inn = innBed(game)
    if (near(bedAt(game.world, inn), BED_REACH_M)) out.set('bed:inn', { label: 'Sleep at the inn', detail: '', enabled: true, run: () => slept(game.sleep(inn)) })
    const offers = townOffers(game)
    const afford = (fee) => game.purse.coins >= fee
    if (offers.reach.enchanter) out.set('buy-slot', { label: 'Buy a Pocket slot', detail: `${offers.slot.fee} coins`, enabled: offers.slot.left && afford(offers.slot.fee), run: () => ({ name: 'The enchanter', text: `Your Pocket holds ${game.apply({ type: 'buy-slot' })} now.` }) })
    if (offers.reach.handler) out.set('tend', { label: 'Tend my creatures', detail: `${offers.tend.fee} coins`, enabled: afford(offers.tend.fee), run: () => (game.apply({ type: 'tend' }), { name: 'The handler', text: 'Your creatures are tended and well.' }) })
    const swim = swimRefusal(game)
    const swimNeeds = { creature: 'a Water creature out', guardians: 'more guardians beaten' }
    if (swim !== 'done' && swim !== 'room') out.set('swimquest', { label: 'Learn to swim', detail: swim === null ? '' : `needs ${swimNeeds[swim]}`, enabled: swim === null, run: () => (game.apply({ type: 'swimquest' }), { name: 'The swamp', text: 'You can swim now.' }) })
    if (vault.nearVault() && !vault.vaultOpen()) out.set('vault-open', { label: 'Open the Vault door', detail: '', enabled: game.vaultKey(game), run: () => (game.apply({ type: 'vault-open' }), { name: 'The Vault', text: 'The door sinks open: the parasail and the portals are yours.' }) })
    const portal = vault.portalsOpen() ? vault.nearPortal() : null
    if (portal !== null) out.set('portal-enter', { label: 'Enter the portal', detail: '', enabled: true, run: () => ({ name: 'The portal', text: `Beyond it: ${vault.tryEnter().why}.` }) })
    return out
  }

  // What the panel says now: { title, lines, options: [{ id, label, detail, enabled }] }. A talk closes once she walks TALK_M from where it opened.
  const content = () => {
    if (game.fight.on) {
      const v = game.fight.session.view()
      return { title: v.title, lines: [...v.lines.map((l) => l.text), ...v.notes], options: v.buttons, fight: true }
    }
    if (talk !== null && Math.hypot(talk.x - game.player.x, talk.z - game.player.z) > TALK_M) talk = null
    if (talk !== null) return { title: talk.name, lines: [talk.text], options: [...talk.options.map((o) => ({ ...o, detail: '', enabled: true })), { id: LEAVE, label: 'Leave', detail: '', enabled: true }] }
    offered = services()
    const s = nearest()
    const options = [...(s === null ? [] : [{ id: HAIL, label: 'Talk', detail: '', enabled: true }]), ...[...offered].map(([id, o]) => ({ id, label: o.label, detail: o.detail, enabled: o.enabled }))]
    if (options.length === 0) return null
    return { title: s === null ? 'Here' : s.name, lines: [], options, who: s === null ? null : s.id }
  }

  const wrap = (text, width) => {
    const out = []
    for (const para of text.split('\n')) {
      let line = ''
      for (const w of para.split(' ')) {
        if (line !== '' && g2.measureText(`${line} ${w}`).width > width) { out.push(line); line = w } else line = line === '' ? w : `${line} ${w}`
      }
      out.push(line)
    }
    return out
  }

  const paint = (c) => {
    const W = canvas.width, H = canvas.height
    g2.clearRect(0, 0, W, H)
    g2.fillStyle = 'rgba(16, 20, 28, 0.88)'
    g2.fillRect(0, 0, W, H)
    g2.fillStyle = '#f2e8cf'
    g2.font = 'bold 30px sans-serif'
    g2.fillText(c.title, 24, 44)
    g2.font = '22px sans-serif'
    let y = 80
    for (const l of c.lines.flatMap((t) => wrap(t, W - 48))) { g2.fillText(l, 24, y); y += 28 }
    y = Math.max(y + 8, H - 12 - c.options.length * PANEL.rowPx)
    rows = []
    c.options.forEach((o, k) => {
      g2.fillStyle = o.enabled ? 'rgba(90, 120, 160, 0.9)' : 'rgba(70, 70, 70, 0.7)'
      g2.fillRect(16, y, W - 32, PANEL.rowPx - 6)
      g2.fillStyle = o.enabled ? '#ffffff' : '#9a9a9a'
      g2.fillText(`${k + 1}  ${o.label}${o.detail === '' ? '' : `   ${o.detail}`}`, 28, y + 28)
      rows.push({ id: o.id, y0: y, y1: y + PANEL.rowPx - 6, enabled: o.enabled })
      y += PANEL.rowPx
    })
    texture.needsUpdate = true
  }

  // Opens the panel in front of her at the height of her eyes, once per opening; it stays put while it is up.
  const place = () => {
    const d = new THREE.Vector3()
    camera.getWorldPosition(panel.position)
    camera.getWorldDirection(d)
    d.y = 0
    d.normalize()
    panel.position.addScaledVector(d, PANEL.ahead)
    panel.lookAt(camera.getWorldPosition(new THREE.Vector3()))
  }

  const choose = (id) => {
    const here = { x: game.player.x, z: game.player.z }
    if (id === HAIL) {
      const s = nearest()
      if (s === null) throw new Error('mountPlay: nothing in earshot to talk to')
      talk = s.elder ? { ...here, id: s.id, ...game.apply({ type: 'town-talk', id: s.id }), options: [] } : { ...here, id: s.id, ...game.speak(s.id) }
    } else if (id === LEAVE) talk = null
    else if (game.fight.on) game.press(id)
    else if (offered.has(id)) talk = { ...here, id, ...offered.get(id).run(), options: [] }
    else talk = { ...talk, ...game.choose(talk.id, id) }
    shown = ''
  }

  const pick = (k) => {
    const row = rows[k]
    if (row !== undefined && row.enabled) choose(row.id)
  }
  const onKey = (e) => {
    if (e.repeat || !panel.visible) return
    if (e.key === 'e' || e.key === 'E') pick(0)
    else if (e.key >= '1' && e.key <= '9') pick(Number(e.key) - 1)
  }
  window.addEventListener('keydown', onKey)

  // The row under the ray, by the hit's uv.
  const rowHit = (aimNode) => {
    const hit = pointer.cast(aimNode)
    if (hit === null || hit.object !== panel) return null
    const py = (1 - hit.uv.y) * canvas.height
    return rows.find((r) => py >= r.y0 && py <= r.y1 && r.enabled) ?? null
  }

  const refreshPanel = () => {
    const c = content()
    if (c === null) {
      panel.visible = false
      pointer.panels.delete(panel)
      talk = null
      shown = ''
      return
    }
    const key = JSON.stringify(c)
    if (key === shown) return
    if (!panel.visible) place()
    panel.visible = true
    pointer.panels.add(panel)
    shown = key
    paint(c)
  }

  // ---- the frame
  function update(dt, { select, aimNode }) {
    if (!Number.isFinite(dt) || dt < 0) throw new Error(`mountPlay: dt ${dt}`)
    const p = pose()
    const at = game.player
    if (p.x !== at.x || p.y !== at.y || p.z !== at.z || p.yaw !== at.yaw) game.apply({ type: 'move', x: p.x, y: p.y, z: p.z, yaw: p.yaw })
    if (p.headY !== game.pose.headY || p.standY !== game.pose.standY) game.apply({ type: 'pose', headY: p.headY, standY: p.standY })

    const want = missing()
    if (want.length > 0) {
      prefetch(want)
      return
    }
    if (!warmed) { game.warm(); warmed = true }
    game.update(dt)
    const due = game.guardians.due()
    if (due !== null) game.challenge(due)
    guardView.sync(at.x, at.z)
    landmarks.update(dt, at.x, at.z)
    saveIn -= dt
    if (saveIn <= 0 && !game.fight.on) { saveIn = SAVE_EVERY_S; game.save() }

    refreshPanel()
    if (select && !wasSelect && panel.visible && aimNode !== null) {
      const r = rowHit(aimNode)
      if (r !== null) { choose(r.id); refreshPanel() }
    }
    wasSelect = select
    drawWild()
  }

  function dispose() {
    window.removeEventListener('keydown', onKey)
    pointer.panels.delete(panel)
    scene.remove(panel)
    for (const m of meshes.values()) { scene.remove(m); m.material.dispose() }
    meshes.clear()
    boxGeo.dispose()
    guardView.dispose()
    guardBodies.dispose()
    landmarks.dispose()
    scene.remove(town)
    texture.dispose()
    panel.geometry.dispose()
    panel.material.dispose()
  }

  return { game, update, ui: { panel, canvas, rows: () => rows.map((r) => ({ ...r })), size: { w: PANEL.w, h: PANEL.h } }, hurt: (n) => game.apply({ type: 'hurt', n }), dispose }
}
