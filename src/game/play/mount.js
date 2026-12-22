// mountPlay: runs PocketGame in the browser (design/pocket/systems/v5-client.md §C). Wild creatures and guardians draw as roster meshes (world/creatures.js), the towns, wrecks, settlements, people and the Vault and portals as meshes; talk, the services where she stands (beds, the town, the swim quest, the Vault) and the fight's buttons share one panel that the pointer ray (or the keys E and 1-9) drives. All game state changes go through PocketGame.apply.
//
// ctx (every field required):
//   THREE        the three namespace (src/three-instance.js)
//   scene        the Scene; the bodies and the panel are added to it
//   camera       the PerspectiveCamera; the panel opens in front of it
//   renderer     the WebGLRenderer (the far cards are photographed with it)
//   lighting     the stage's WorldLighting; the self-lit props take its torch slots
//   pointer      src/game/xr/pointer.js's { panels, cast(node) }
//   source       the loaded package { base, manifest, world } (world/source.js loadSource)
//   tiles        Map of tile name -> decoded WalkTile that the integrator's ground also reads; mountPlay never writes it
//   loadTile     (i, j) -> Promise: fetches and decodes one walk tile into `tiles`
//   bodies       public/creatures/roster/roster.json's `forms`
//   cover        (x, z) -> tree cover 0..1, or null
//   corrupt      the decoded corrupt.bin raster
//   save         { read() -> string | null, write(string) }
//   pose         () -> { x, y, z, yaw, headY, standY }: her feet, facing, head height above her feet now and standing
// `await mountPlay(ctx)` first loads the tiles under the towns and quest sites (about 270 of 869 walk tiles, 10 MB). Returned: { game, update(dt, { select, aimNode, hands }), hurt(n), dispose(), ui } with ui = { panel, canvas, rows(), size } for tests. `update` is called once per frame after the walker moved; `select` is the trigger (or click) held, `aimNode` the Object3D whose -Z is the ray (controller grip or camera), `hands` what world/chests.js takes ([] out of a headset). Landing harm goes through `hurt`, so hit points live in one place (game.health).

import { WorldClock, daynessOfElev } from '../../clock.js'
import * as rule from '../../v5/move.js'
import { tileName, tileOf } from '../../world/format.js'
import { PocketGame, TALK_M } from './game.js'
import { siteTiles, worldGround } from './adapter.js'
import { bedAt, settlementBed, settlementBeds } from './rest.js'
import { careOffers } from './care.js'
import { Notices } from './notices.js'
import { swimRefusal } from './swim.js'
import { PICK_REACH_M } from './shop.js'
import { openStall, stallPress, stallView } from './stall.js'
import { elderOf, innBed, townOffers } from './town.js'
import { APEXES, doorLit, doorTouchers, installVault } from './vault.js'
import { hutLayout } from '../../v2/layers/hut.js'
import { BED_REACH_M } from '../../v2/vitals.js'
import { mountCreatures } from '../world/creatures.js'
import { tickCards } from '../world/card-pool.js'
import { buildBedrolls, buildTownMesh } from '../world/buildings.js'
import { layTownProps } from '../world/town-props.js'
import { Wrecks } from '../world/wrecks.js'
import { ForageMarks } from '../world/forage-marks.js'
import { ChestMeshes } from '../world/chests.js'
import { ITEMS } from '../../pocket/items/index.js'
import { Settlements } from '../world/settlements.js'
import { mountPeople } from '../world/people.js'
import { mountLandmarks } from '../world/landmarks.js'
import { mountTravelspace } from '../world/travelspace.js'
import { buildModel, modelGround } from '../world/travel-model.js'
import { decodeMesh, dequantize } from '../../world/mesh.js'
import { LAND_M, TRAVEL_REACH_M, casters, nearPortal, sealOf, toSpace } from './portals.js'
import { SELECT } from '../world/select.js'
import { riteHermit } from './rite.js'
import { WILD as SPAWN } from '../../pocket/wild-world.js'
import { WILD } from '../../v5/wild.js'

// WildWorld asks for every cell whose nearest point is within its radius, and wild-source computes every room whose box touches such a cell, so a room must be in once its box is within radius + a cell diagonal.
const PREFETCH_M = SPAWN.radius + WILD.cell * Math.SQRT2 + 1
const SAVE_EVERY_S = 30
/** Guardian bodies and portals draw within the resident terrain's radius; past it only far.mesh stands, and each would be a draw call of a few pixels. */
const DRAW_M = SELECT.radius
const LOAD_BATCH = 16
/** A town's buildings draw within this many metres of its centre beyond its disc. */
const TOWN_DRAW_M = 450
const PANEL = { w: 0.9, h: 0.72, px: 640, ahead: 1.1, rowPx: 44 }
const LEAVE = '__leave'
/** Seconds the line of what she gathered stays up. */
const GATHERED_S = 2.5
const HAIL = '__hail'
const CARE = '__care'
const GOOD = '__good'
const JOIN = '__join'

export async function mountPlay(ctx) {
  const { THREE, scene, camera, renderer, lighting, pointer, source, tiles, loadTile, bodies, cover, corrupt, save, pose } = ctx
  // Construction lays the towns on the ground, so the tiles under them are in first (adapter.js siteTiles).
  const first = siteTiles(source.world, source.manifest).filter((t) => !tiles.has(tileName(t.i, t.j)))
  for (let k = 0; k < first.length; k += LOAD_BATCH) await Promise.all(first.slice(k, k + LOAD_BATCH).map((t) => loadTile(t.i, t.j)))
  const ground = worldGround({ world: source.world, manifest: source.manifest, tiles })
  const game = new PocketGame({ world: { ...source.world, seed: source.world.seed }, ground, rule, clock: new WorldClock({ anchorMs: 0 }), save, bodies, cover, corrupt })
  const vault = installVault(game)
  const creatures = await mountCreatures({ THREE, scene, renderer, game, drawM: DRAW_M })
  const { places } = game.world
  const towns = places.towns.map((t) => ({ t, mesh: buildTownMesh(THREE, t) }))
  for (const { mesh } of towns) scene.add(mesh)
  scene.add(buildBedrolls(THREE, places.settlements.flatMap((s) => settlementBeds(game.world, s)), (x, z) => Math.max(ground.surface(x, z), ground.waterLevel(x, z))))
  const wrecks = await Wrecks.create(scene, { opening: places.wreck, sites: game.world.wrecks, ground, renderer })
  const townProps = await Wrecks.groups(scene, { ground, renderer, groups: places.towns.map(layTownProps), name: 'town-props' })
  const settleReady = (s) => [[0, 0], [s.r, 0], [-s.r, 0], [0, s.r], [0, -s.r]].every(([dx, dz]) => { const o = tileOf(s.x + dx, s.z + dz); return tiles.has(tileName(o.i, o.j)) })
  const settlements = new Settlements(scene, { sites: [...places.settlements, places.hut, ...places.hermitages, ...places.forts, ...places.labyrinths], ground, ready: settleReady })
  const people = await mountPeople({ scene, camera, world: game.world, ground, trainers: [...game.trainers.cast, ...game.guardians.keepers(), ...game.questGates.keepers()], whereabouts: () => game.trainers.whereabouts(), movers: () => game.trainers.movers() })
  const cardLayer = (form) => {
    const layer = creatures.wc.pictures.get(form.toLowerCase())
    if (layer === undefined) throw new Error(`mount: no far card for ${form}`)
    return layer
  }
  const landmarks = mountLandmarks({ THREE, scene, world: game.world, open: { vault: vault.vaultOpen, portal: (id) => game.progress.portals.has(id) }, door: { plates: APEXES.map((a) => ({ biome: a.biome, layer: cardLayer(a.form) })), pics: creatures.wc.cards.texture, touched: () => game.progress.touched }, drawM: DRAW_M })
  const farRes = await fetch(`${source.base}far.mesh`)
  if (!farRes.ok) throw new Error(`mountPlay: ${source.base}far.mesh: HTTP ${farRes.status}`)
  const far = decodeMesh(new Uint8Array(await farRes.arrayBuffer()))
  const model = buildModel({ ...dequantize(far), index: far.index }, source.manifest.bounds)
  const spaceGround = modelGround(model)
  const space = mountTravelspace({ THREE, scene, world: game.world, model, opened: () => game.progress.portals })
  const asked = new Set()
  const notices = new Notices()
  let warmed = false, saveIn = SAVE_EVERY_S, wasSelect = false, talk = null, care = false, drawClock = 0 // `care`: the C key or the Your creatures row shows the creature rows (feed, talk, lead, release, the enchanter's retune); drawClock: seconds of frames drawn, animation phase and notice timing, never game state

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
  const marks = new ForageMarks(scene, game)
  const chests = await ChestMeshes.create(scene, { game, ground })
  let stall = null // stall.js's state, with the x, z she opened it at
  let shown = ''

  const elder = elderOf(game)
  const speakers = () => {
    const out = [{ id: 'survivor', name: 'the survivor', ...game.host.survivorPlace() }, { id: elder.id, name: elder.name, x: elder.x, z: elder.z, elder: true }]
    for (const s of game.host.facts.settlements) out.push({ id: s.id, name: s.id, x: s.x, z: s.z })
    for (const s of game.host.scenes()) out.push({ id: s.id, name: s.name, x: s.x, z: s.z })
    for (const s of [...game.questGates.speakers(), ...game.medals.speakers()]) out.push({ id: s.id, name: s.name, x: s.x, z: s.z })
    for (const t of game.trainers.roster) out.push({ id: t.id, name: t.name, x: t.x, z: t.z, trainer: true })
    if (game.progress.unlocks.swim && !game.progress.unlocks.rite) { const h = riteHermit(game.world); out.push({ id: 'rite', name: 'the swamp hermit', rite: true, x: h.x, z: h.z }) }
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

  // The tiles `landingBeside` reads round a portal: she can step out beside it only once they are in.
  const landTiles = (p) => {
    const out = new Map()
    for (const [dx, dz] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const o = tileOf(p.x + dx * (LAND_M + 2), p.z + dz * (LAND_M + 2))
      if (source.manifest.tiles.some((t) => t.i === o.i && t.j === o.j)) out.set(tileName(o.i, o.j), o)
    }
    return [...out.values()]
  }
  const landReady = (p) => landTiles(p).every((t) => tiles.has(tileName(t.i, t.j)))
  const portalName = (p) => `the ${p.biome} portal`

  // At a door: cast at a shut seal or enter an open one. In the travelspace: travel to an opened portal within reach, or back the way she came.
  const portalOffers = (out) => {
    const { portals } = game.progress
    if (game.travel !== null) {
      const { x, z } = game.player
      for (const p of game.world.places.portals) {
        const at = toSpace(p.x, p.z)
        if (!portals.has(p.id) || Math.hypot(at.x - x, at.z - z) > TRAVEL_REACH_M) continue
        out.set(`portal-travel:${p.id}`, { label: `Travel to ${portalName(p)}`, detail: `room ${p.room}`, enabled: landReady(p), run: () => (game.apply({ type: 'portal-travel', to: p.id }), { name: 'The travelspace', text: `You step out beside ${portalName(p)}.` }) })
      }
      const home = game.world.places.portals.find((p) => p.id === game.travel.from)
      if (!out.has(`portal-travel:${home.id}`)) out.set(`portal-travel:${home.id}`, { label: `Go back through ${portalName(home)}`, detail: '', enabled: landReady(home), run: () => (game.apply({ type: 'portal-travel', to: home.id }), { name: 'The travelspace', text: `You step out beside ${portalName(home)}.` }) })
      return
    }
    const p = nearPortal(game)
    if (p === null) return
    if (portals.has(p.id)) { out.set('portal-enter', { label: 'Enter the portal', detail: '', enabled: true, run: () => (game.apply({ type: 'portal-enter', id: p.id }), { name: 'The portal', text: 'The doorway takes you into the travelspace.' }) }); return }
    const seal = sealOf(p), asks = `${seal.element} ${seal.type}`
    const who = casters(game, p)
    if (who.length === 0) out.set('portal-rune', { label: `The seal asks for ${asks}`, detail: 'no creature of yours knows such a move', enabled: false })
    for (const c of who) out.set(`portal-cast:${c.id}`, { label: `${game.party.get(c.id).form} casts ${c.move}`, detail: asks, enabled: true, run: () => (game.apply({ type: 'portal-cast', id: p.id, creature: c.id, move: c.move }), { name: 'The portal', text: `Both symbols flare: ${asks}. The door is open to you, for good.` }) })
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
    const roll = settlementBed(game.world, game.player)
    if (near(bedAt(game.world, roll), BED_REACH_M)) out.set('bed:settlement', { label: 'Sleep', detail: '', enabled: true, run: () => slept(game.sleep(roll)) })
    const offers = townOffers(game)
    const afford = (fee) => game.purse.coins >= fee
    if (offers.reach.potions) out.set('stall:alchemist', { label: 'The alchemist', detail: 'potions and the brewing stand', enabled: true, stall: 'alchemist' })
    if (offers.reach.trader) out.set('stall:trader', { label: 'The trading post', detail: '', enabled: true, stall: 'trader' })
    if (offers.reach.handler) out.set('stall:handler', { label: 'The handler\'s shelves', detail: '', enabled: true, stall: 'handler' })
    if (offers.reach.enchanter) out.set('buy-slot', { label: 'Buy a Pocket slot', detail: `${offers.slot.fee} coins and a builder relic`, enabled: offers.slot.relic && afford(offers.slot.fee), run: () => ({ name: 'The enchanter', text: `Your Pocket holds ${game.apply({ type: 'buy-slot' })} now.` }) })
    if (offers.reach.handler) out.set('tend', { label: 'Tend my creatures', detail: `${offers.tend.fee} coins`, enabled: afford(offers.tend.fee), run: () => (game.apply({ type: 'tend' }), { name: 'The handler', text: 'Your creatures are tended and well.' }) })
    const swim = swimRefusal(game)
    const swimNeeds = { creature: 'a Water creature out', guardians: 'more guardians beaten' }
    if (swim !== 'done' && swim !== 'room') out.set('swimquest', { label: 'Learn to swim', detail: swim === null ? '' : `needs ${swimNeeds[swim]}`, enabled: swim === null, run: () => (game.apply({ type: 'swimquest' }), { name: 'The swamp', text: 'You can swim now.' }) })
    if (vault.nearVault() && !vault.vaultOpen()) {
      for (const id of doorTouchers(game)) out.set(`door-touch:${id}`, { label: `${game.party.get(id).form} touches the door`, detail: '', enabled: true, run: () => (game.apply({ type: 'door-touch', id }), { name: 'The Vault', text: `Its plate wakes, green under the black stone.` }) })
      out.set('vault-open', { label: 'Open the Vault door', detail: `${game.progress.touched.size} of 6 lit`, enabled: doorLit(game), run: () => (game.apply({ type: 'vault-open' }), { name: 'The Vault', text: 'The door sinks open: the parasail is yours.' }) })
    }
    portalOffers(out)
    return out
  }

  // What the panel says now: { title, lines, options: [{ id, label, detail, enabled }] }. A talk closes once she walks TALK_M from where it opened.
  const content = () => {
    if (game.fight.on) {
      const v = game.fight.session.view()
      return { title: v.title, lines: [...v.lines.map((l) => l.text), ...v.notes], options: v.buttons, fight: true }
    }
    if (talk !== null && (Math.hypot(talk.x - game.player.x, talk.z - game.player.z) > TALK_M || (talk.until !== undefined && drawClock > talk.until))) talk = null
    if (stall !== null && Math.hypot(stall.x - game.player.x, stall.z - game.player.z) > TALK_M) stall = null
    if (stall !== null) return stallView(game, stall)
    if (talk !== null) return { title: talk.name, lines: [talk.text], options: [...talk.options.map((o) => ({ ...o, detail: '', enabled: true })), ...(talk.forced ? [] : [{ id: LEAVE, label: 'Leave', detail: '', enabled: true }])] }
    const notice = notices.current(drawClock)
    if (notice !== null) return { title: 'Your creatures', lines: [notice], options: [{ id: GOOD, label: 'Good', detail: '', enabled: true }] }
    offered = services()
    if (care) for (const o of careOffers(game)) offered.set(o.id, { label: o.label, detail: o.detail, enabled: o.enabled, run: () => ({ name: 'Your creatures', text: o.say(game.apply(o.event)) }) })
    const s = nearest()
    const invite = game.fight.share === null ? null : game.fight.share.invitation(game.player)
    const options = [...(invite === null ? [] : [{ id: JOIN, label: 'Join the fight', detail: `${invite.present.length} in it`, enabled: true }]), ...(s === null ? [] : [{ id: HAIL, label: 'Talk', detail: '', enabled: true }]), ...[...offered].map(([id, o]) => ({ id, label: o.label, detail: o.detail, enabled: o.enabled }))]
    if (options.length === 0 && !care) return null
    options.push({ id: CARE, label: care ? 'Close creatures' : 'Your creatures', detail: '', enabled: true })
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
      if (s.trainer) talk = { ...here, id: s.id, trainer: true, ...game.apply({ type: 'trainer-talk', id: s.id }) }
      else if (s.rite) talk = { ...here, id: s.id, ...game.apply({ type: 'rite' }), options: [] }
      else talk = s.elder ? { ...here, id: s.id, ...game.apply({ type: 'town-talk', id: s.id }), options: [] } : { ...here, id: s.id, ...game.speak(s.id) }
    } else if (id === LEAVE) talk = null
    else if (id === CARE) care = !care
    else if (id === GOOD) notices.dismiss()
    else if (id === JOIN) game.apply({ type: 'join-fight', id: game.fight.share.invitation(game.player).id })
    else if (game.fight.on) game.press(id)
    else if (stall !== null) { if (!stallPress(game, stall, id)) stall = null }
    else if (offered.get(id)?.stall !== undefined) stall = { ...openStall(offered.get(id).stall), ...here }
    else if (offered.has(id)) talk = { ...here, id, ...offered.get(id).run(), options: [] }
    else if (talk.trainer) {
      const said = game.apply({ type: 'trainer-choose', id: talk.id, option: id })
      talk = game.fight.on ? null : { ...talk, forced: false, ...said }
    } else {
      const said = game.choose(talk.id, id)
      talk = game.fight.on ? null : { ...talk, ...said }
    }
    shown = ''
  }

  // The panel says what she got, or what lies in the chest she opened, and goes by itself.
  const say = (name, found) => {
    const { x, z } = game.player
    talk = { x, z, id: 'forage', name, text: found.map((f) => `${f.n} ${f.item === 'coin' ? 'coin' : ITEMS[f.item].name}`).join(', '), options: [], until: drawClock + GATHERED_S }
    shown = ''
  }
  // She picks the nearest spot in reach, or works the chest (`key` alone: in a headset her hands do that) if it is nearer.
  const gather = (key) => {
    const { x, z } = game.player
    const spot = game.trade.spots(x, z, PICK_REACH_M)[0]
    const chest = key ? chests.offer() : null
    if (chest !== null && (spot === undefined || chest <= Math.hypot(spot.x - x, spot.z - z))) {
      const { opened, got } = chests.press()
      if (opened === undefined) say('Gathered', [got])
      else say('A treasure chest', opened)
    } else if (spot !== undefined) say('Gathered', game.apply({ type: 'forage', key: spot.key }))
  }

  const pick = (k) => {
    const row = rows[k]
    if (row !== undefined && row.enabled) choose(row.id)
  }
  const onKey = (e) => {
    if (e.repeat) return
    if (e.key === 'c' || e.key === 'C') { if (!game.fight.on) care = !care; return }
    const passing = talk !== null && talk.until !== undefined // a line of what she got: E gathers on through it
    if (!panel.visible || passing) { if ((e.key === 'e' || e.key === 'E') && !game.fight.on) gather(true); return }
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
  function update(dt, { select, aimNode, hands }) {
    if (!Number.isFinite(dt) || dt < 0) throw new Error(`mountPlay: dt ${dt}`)
    drawClock += dt
    for (const n of game.takeNotices()) notices.add(n)
    const p = pose()
    const at = game.player
    if (p.x !== at.x || p.y !== at.y || p.z !== at.z || p.yaw !== at.yaw) game.apply({ type: 'move', x: p.x, y: p.y, z: p.z, yaw: p.yaw })
    if (p.headY !== game.pose.headY || p.standY !== game.pose.standY) game.apply({ type: 'pose', headY: p.headY, standY: p.standY })

    space.update(game.travel !== null)
    if (game.travel !== null) for (const p of game.world.places.portals) if (game.progress.portals.has(p.id)) prefetch(landTiles(p))
    const want = missing()
    if (want.length > 0) {
      prefetch(want)
      return
    }
    if (!warmed) { game.warm(); warmed = true }
    game.update(dt)
    const due = game.guardians.due()
    if (due !== null) game.challenge(due)
    const calling = game.trainers.due()
    if (calling !== null) {
      const said = game.apply({ type: 'trainer-hail', id: calling })
      if (!game.fight.busy) talk = { x: at.x, z: at.z, id: calling, trainer: true, ...said }
    }
    if (talk !== null && talk.forced === true && game.trainers.challenged === null) talk = null // she walked off: that was her answer
    if (talk === null && game.trainers.challenged !== null) talk = { x: at.x, z: at.z, id: game.trainers.challenged.id, trainer: true, forced: true, ...game.trainers.hailPanel(game.trainers.challenged) }
    landmarks.update(dt, at.x, at.z)
    for (const { t, mesh } of towns) mesh.visible = Math.hypot(t.x - at.x, t.z - at.z) < t.disc.r + TOWN_DRAW_M
    wrecks.update(at.x, at.z)
    marks.update()
    const { used, got } = chests.update(dt, at.x, at.z, hands)
    if (got.length > 0 && (talk === null || talk.until !== undefined)) say('Gathered', got) // no pick-up breaks into a conversation
    townProps.update(at.x, at.z)
    lighting.setTorches(townProps.glow(drawClock, daynessOfElev(game.clock.sun.elevDeg), at.x, at.z))
    settlements.update(at.x, at.z)
    people.update(at.x, at.z, drawClock, dt)
    saveIn -= dt
    if (saveIn <= 0 && !game.fight.busy && !game.surveying) { saveIn = SAVE_EVERY_S; game.save() }

    refreshPanel()
    if (used.has('right')) { /* that press closed on a chest */ } else if (select && !wasSelect && panel.visible && aimNode !== null) {
      const r = rowHit(aimNode)
      if (r !== null) { choose(r.id); refreshPanel() }
    } else if (select && !wasSelect && !panel.visible && !game.fight.on) gather(false)
    wasSelect = select
    tickCards(drawClock)
    creatures.update(dt, { x: at.x, z: at.z, yaw: at.yaw }, camera)
  }

  function dispose() {
    window.removeEventListener('keydown', onKey)
    pointer.panels.delete(panel)
    scene.remove(panel)
    creatures.dispose()
    landmarks.dispose()
    space.dispose()
    for (const { mesh } of towns) scene.remove(mesh)
    wrecks.dispose()
    marks.dispose()
    chests.dispose()
    townProps.dispose()
    settlements.dispose()
    people.dispose()
    texture.dispose()
    panel.geometry.dispose()
    panel.material.dispose()
  }

  return { game, update, space: { ground: spaceGround.walk, bounds: spaceGround.bounds }, ui: { panel, canvas, rows: () => rows.map((r) => ({ ...r })), size: { w: PANEL.w, h: PANEL.h } }, hurt: (n) => game.apply({ type: 'hurt', n }), dispose }
}
