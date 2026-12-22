// The game's composition root (index.html): construct and wire only. Design: design/pocket/systems/v5-client.md §B, §C.
import THREE from '../three-instance.js'
import { TRI_BUDGET, CALL_BUDGET } from '../budget.js'
import { Player, LOCOMOTION } from '../player.js'
import { EyeLevel } from '../v2/eye-level.js'
import { Health, landingHarm } from '../v2/vitals.js'
import { hop } from '../v5/move.js'
import { tileOf } from '../world/format.js'
import { decodeRaster, rasterAt } from '../world/raster.js'
import { createLoop } from './loop.js'
import { createSession } from './xr/session.js'
import { createControllers } from './xr/controllers.js'
import { createDesktop } from './xr/desktop.js'
import { createPointer } from './xr/pointer.js'
import { createHud } from './xr/hud.js'
import { aimLob, createArcLine, fireLob } from './xr/teleport.js'
import { loadSource, createGround } from './world/source.js'
import { mountWorldView } from './world/stream.js'
import { createWalkTiles } from './world/walk-tiles.js'
import { createStage } from './world/stage.js'
import { createWaterShading, mountWater } from './world/water.js'
import { mountPlay } from './play/mount.js'
import { guardRule, sealWalkGround } from './play/guardians.js'
import { localSave, memorySave, openSave } from './play/save.js'
import { createSurvey } from './xr/survey.js'
import { joinRoom } from './net/room.js'
import { createOverlay } from './debug/overlay.js'
import { createDebugPanel } from './debug/panel.js'
import { createFade } from './debug/fade.js'
import { runCardBake } from './debug/bake-cards.js'
import { cardStats, loadBakedCards } from '../props/card-cache.js'

const HUD_EVERY_S = 0.25
const FLY_RING = 4 // walk tiles kept resident round her while surveying; the ring bounds how fast she may fly
const params = new URLSearchParams(location.search)

async function fetchOk(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res
}

async function boot() {
  if (params.has('bakecards')) return runCardBake(params)
  // A production build serves its far cards from the deploy's bake; a missing file throws here, never a silent live bake.
  if (import.meta.env.PROD) await loadBakedCards('/cards.bin')
  window.__cards = { stats: cardStats }
  const source = await loadSource(params.get('pkg'))
  const { ground, bounds, spawn } = createGround(source)

  const { renderer, camera, fbscale } = createSession(document.body, params)
  const scene = new THREE.Scene()
  const stage = createStage(scene, renderer)
  const world = mountWorldView({ scene, source, renderer, lighting: stage.lighting })
  const rig = new THREE.Group()
  camera.rotation.order = 'YXZ'
  rig.add(camera)
  scene.add(rig)
  const pointer = createPointer()

  const shading = source === null ? null : createWaterShading({ scene, renderer, stage, seaY: source.manifest.sea })
  const water = source === null ? null : mountWater({ source, group: shading.group, material: shading.material })
  const walkTiles = source === null ? null : createWalkTiles({ ground, bounds, source, world })
  // Set once the Player exists; mountPlay reads it only from update, which runs after.
  let pose = null
  // ?save=off keeps the save in memory, so a gate's run never meets an earlier one; a save of another world key is archived (save.js openSave).
  const saved = source === null ? null : openSave(params.get('save') === 'off' ? memorySave() : localSave(localStorage), source.world.key)
  const raster = async (name) => decodeRaster(new Uint8Array(await (await fetchOk(`${source.base}${name}`)).arrayBuffer()))
  // ?play=off walks the package without PocketGame: a fixture too small to host it (one town, no elder) still boots.
  const play = source === null || params.get('play') === 'off' ? null : await mountPlay({
    THREE, scene, camera, renderer, lighting: stage.lighting, pointer, source, tiles: source.tiles, loadTile: walkTiles.load,
    bodies: (await (await fetchOk('/creatures/roster/roster.json')).json()).forms,
    cover: ((r) => (x, z) => rasterAt(r, x, z) / 255)(await raster('cover.bin')),
    corrupt: await raster('corrupt.bin'),
    save: saved.store,
    pose: () => pose(),
  })
  // With PocketGame mounted it holds hit points and unlocks; otherwise the shell keeps its own.
  const health = play === null ? new Health() : play.game.health
  const unlocks = play === null ? { swim: false, parasail: false } : null
  const plain = { hop, get ctx() { return play === null ? unlocks : play.game.progress.ctx } }
  // Unbeaten guardians and shut locks seal the ground at their doors (guardians.js, locks.js).
  const rule = play === null ? plain : guardRule(plain)
  if (play !== null) sealWalkGround(ground, play.game)

  const player = new Player(rig, camera, ground, { bounds, rule })
  const start = play === null ? spawn : play.game.player
  // A save can wake her anywhere, not only at the sites mountPlay preloads.
  if (walkTiles !== null) {
    const t = tileOf(start.x, start.z)
    await walkTiles.load(t.i, t.j)
    if (!walkTiles.update(start.x, start.z)) throw new Error(`boot: the tile under ${start.x}, ${start.z} is not resident`)
  }
  player.spawnAt(start.x, start.z, start.y)
  const hurts = []
  const harm = (n) => {
    if (n <= 0) return
    if (play === null) health.harm(n)
    else play.hurt(n)
    hurts.push(n)
  }

  const desktop = createDesktop(renderer.domElement)
  const controllers = createControllers({ renderer, scene, rig, camera, ground, sea: source === null ? null : source.manifest.sea })
  const eye = new EyeLevel()
  renderer.xr.addEventListener('sessionend', () => eye.reset())
  const arcLine = createArcLine(scene)
  const hud = createHud(document.getElementById('hud'))

  // Survey flight, the debug overlay and the boot fade are desktop tools on a baked package; the flat stub has none of them.
  const survey = source === null ? null : createSurvey({ player, ground, sea: source.manifest.sea, game: play === null ? null : play.game })
  const overlay = source === null ? null : createOverlay({ THREE, scene, world: source.world })
  const fade = createFade({ THREE, camera })
  // ?room=NAME joins that relay room (?relay=ws://host:port/ws names the relay; else this host's /ws); without it the game is solo.
  const net = play === null || !params.has('room') ? null : joinRoom({
    game: play.game, camera, scene, ground, lighting: stage.lighting, rig, room: params.get('room'), url: params.get('relay') ?? import.meta.env.VITE_WS_URL ?? undefined,
    presenting: () => renderer.xr.isPresenting, grips: [controllers.nodes.left, controllers.nodes.right],
  })
  const newGame = () => {
    if (saved !== null) saved.store.clear()
    renderer.setAnimationLoop(null)
    location.reload()
  }
  // A room's relay owns its clock and would snap a local skip back, so a connected room asks it.
  const skipHours = (hours) => {
    if (play === null) stage.clock.skip(hours)
    else if (net === null || !net.netplay.sendSkip(hours)) play.game.apply({ type: 'skip-clock', hours })
  }
  const panel = source === null ? null : createDebugPanel({ overlay, newGame, fly: survey, skipHours, terrain: world.terrain })
  // Altitude over the ground and speed since the last read-out.
  const lastFly = { x: 0, y: 0, z: 0, t: 0 }
  const flightText = () => {
    const p = rig.position, dt = loop.time - lastFly.t
    const v = dt > 0 ? Math.hypot(p.x - lastFly.x, p.y - lastFly.y, p.z - lastFly.z) / dt : 0
    Object.assign(lastFly, { x: p.x, y: p.y, z: p.z, t: loop.time })
    return survey.active ? `flying  alt ${(p.y - survey.floorAt(p.x, p.z)).toFixed(0)} m\nspeed ${v.toFixed(0)} m/s` : 'walking'
  }

  let hudIn = 0
  let input ={ move: 0, strafe: 0, lift: 0, turn: 0, unstick: false, instant: true }
  let aiming = false, select = false, hands = []
  let lastAim = null
  // Where PocketGame moved her (a bed, a blackout's wake) until the ground there is resident.
  let moveTo = null
  let spaceOn = false
  const dir = new THREE.Vector3()
  const headPos = new THREE.Vector3()
  const head = { x: 0, y: 0, z: 0, yaw: 0 }
  pose = () => {
    if (moveTo !== null) return { ...moveTo, headY: LOCOMOTION.eyeHeight, standY: LOCOMOTION.eyeHeight }
    camera.getWorldPosition(headPos)
    const p = rig.position
    // Surveying, PocketGame sees her on the ground under her.
    return { x: p.x, y: survey !== null && survey.active ? survey.floorAt(p.x, p.z) : p.y, z: p.z, yaw: Math.PI / 2 - player.headYaw(), headY: headPos.y - p.y, standY: LOCOMOTION.eyeHeight }
  }

  // Heading from the head itself, so a thumbstick walks where she looks.
  const heading = () => {
    camera.getWorldDirection(dir)
    const h = Math.hypot(dir.x, dir.z)
    if (h < 1e-3) return { fx: -Math.sin(rig.rotation.y), fz: -Math.cos(rig.rotation.y) }
    return { fx: dir.x / h, fz: dir.z / h }
  }

  // The lob and the panel ray start at the right hand in the headset and at the eye on desktop, along its -Z.
  const aimNode = () => (renderer.xr.isPresenting ? controllers.rightGrip() : camera)
  const teleport = {
    aim: (origin, d) => aimLob(player, origin, d),
    fire(aim) { harm(fireLob(player, aim)) },
  }

  if (shading !== null) {
    // Grass and ferns cost a capture much and show little at 128 px a face; the rig holds the camera, hands and fade.
    shading.exclude(rig, arcLine.line, overlay.group, ...(play === null ? [] : [play.ui.panel]))
    world.flora.ready.then(() => shading.exclude(scene.getObjectByName('undergrowth'))).catch(fail)
  }
  const loop = createLoop(renderer, [
    ['input', () => {
      const presenting = renderer.xr.isPresenting
      const c = controllers.update()
      const d = presenting ? c : desktop.intent()
      if (!presenting && survey !== null) {
        if (d.space === 'fly') survey.takeoff()
        else if (d.space === 'land') survey.land()
      }
      const flying = !presenting && survey !== null && survey.active
      input = { move: d.move, strafe: d.strafe, lift: flying ? d.lift : 0, turn: presenting ? c.turn : 0, unstick: false, instant: true }
      if (presenting && c.recenter) player.recenterXR(renderer)
      if (!presenting) {
        camera.position.set(0, LOCOMOTION.eyeHeight, 0)
        camera.rotation.set(desktop.pitch, desktop.yaw, 0)
      }
      aiming = d.aim
      select = presenting && c.select
      hands = presenting ? ['left', 'right'].map((id) => ({ id, node: controllers.nodes[id], pressed: c.triggers[id] })) : []
    }],
    ['aim', () => {
      if (aiming) {
        const node = aimNode()
        if (node === null) return
        node.getWorldPosition(headPos)
        dir.set(0, 0, -1).transformDirection(node.matrixWorld)
        lastAim = aimLob(player, headPos, dir)
        arcLine.show(lastAim)
      } else if (lastAim !== null) {
        arcLine.hide()
        if (lastAim.valid) teleport.fire(lastAim)
        lastAim = null
      }
    }],
    ['walk', (dt) => {
      if (moveTo !== null) return
      player.update(dt, input)
      harm(landingHarm(player))
    }],
    ['world', (dt) => {
      // The travelspace is its own small ground (portals.js): she walks it on the model's columns and no real tile streams.
      const inSpace = play !== null && play.game.travel !== null
      if (inSpace !== spaceOn) {
        spaceOn = inSpace
        player.setGround(inSpace ? play.space.ground : ground)
        player.bounds = inSpace ? play.space.bounds : bounds
      }
      const p = moveTo === null ? rig.position : moveTo
      if (spaceOn) {
        if (moveTo !== null) { player.teleportTo(moveTo.x, moveTo.z); moveTo = null }
      } else if (walkTiles !== null && walkTiles.update(p.x, p.z, survey.active ? FLY_RING : undefined) && moveTo !== null) {
        player.teleportTo(moveTo.x, moveTo.z, moveTo.y)
        moveTo = null
      }
      camera.getWorldPosition(headPos)
      world.update(headPos, camera)
      if (water !== null) water.update(headPos)
      stage.update(headPos, dt, play === null ? null : play.game.clock)
    }],
    ['net-in', () => { if (net !== null) net.before() }],
    ['play', (dt) => {
      if (play === null) return
      play.update(dt, { select, aimNode: aimNode(), hands })
      const g = play.game.player, p = rig.position
      if (moveTo === null && (g.x !== p.x || g.z !== p.z)) moveTo = { x: g.x, y: g.y, z: g.z, yaw: g.yaw }
    }],
    ['net-out', (dt) => { if (net !== null) net.after(performance.now(), dt) }],
    ['rig', (dt) => {
      if (!renderer.xr.isPresenting) return
      const pitch = Math.asin(camera.getWorldDirection(dir).y)
      if (eye.update(dt, camera.position.y, pitch)) player.liftXR(renderer, eye.lift)
    }],
    ['hands', (dt) => {
      camera.getWorldPosition(headPos)
      const { fx, fz } = heading()
      Object.assign(head, { x: headPos.x, y: headPos.y, z: headPos.z, yaw: Math.atan2(-fx, -fz) })
      controllers.hands.update(dt, head)
    }],
    ['hud', (dt) => {
      hudIn -= dt
      if (hudIn > 0) return
      hudIn = HUD_EVERY_S
      const r = renderer.info.render, p = rig.position
      hud.set(health.hp, {
        pos: `pos ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}   ${source === null ? 'flat stub ground' : `package ${source.manifest.key}`}${player.swimming ? '   swimming' : ''}`,
        info: `${saved !== null && saved.notice !== null ? `${saved.notice}\n` : ''}tris ${r.triangles}/${TRI_BUDGET}  calls ${r.calls}/${CALL_BUDGET}  fbscale ${fbscale}${hurts.length ? `  last hurt ${hurts.at(-1)}` : ''}`,
        ms: `ms ${Object.entries(loop.laps).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  ')}`,
      })
    }],
    ['water', (dt, time) => { if (shading !== null) shading.capture(headPos, camera, dt, time) }],
    ['render', () => {
      fade.update(world.idle() && loop.frames >= 2, performance.now())
      if (panel !== null) panel.update(flightText())
      renderer.render(scene, camera)
      if (loop.frames >= 1) window.__shot = true
    }],
  ])

  window.__game = { renderer, scene, camera, rig, player, health, unlocks, teleport, desktop, controllers, pointer, loop, world, water, shading, walkTiles, play, source, ground, hurts, survey, overlay, net, fade, panel, notice: saved === null ? null : saved.notice }
  loop.start()
}

// Shows a boot failure, or one from art that finishes loading after boot, then rethrows it.
function fail(e) {
  const box = document.getElementById('error')
  box.style.display = 'block'
  box.textContent = `${e.message}\n\n${e.stack}`
  throw e
}

boot().catch(fail)
