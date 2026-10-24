// Two real game pages on one private relay, wandering apart and together, then one walking up to the other's fight (design/pocket/systems/netplay.md, "The wander harness").
//
//   node scripts/check-netplay-wander.mjs [outdir]
//
// Starts a private relay and Vite (tmp/vite-wander.config.mjs), launches two headless Chromes through tmp/headless-chrome.mjs on ports 9531 and 9532, and runs: far apart (neither draws the other), walking together (each draws the other where it stands), parting, then A's fight with B walking in from beyond the streamed area. Asserts on both pages' live state; screenshots land in the out dir (default tmp/wandershot).
// Slow (two software-GL boots, several minutes) and memory hungry, so it is not part of check-pocket; run it by hand.

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const RELAY_PORT = Number(process.env.WANDER_RELAY_PORT ?? 3531)
const VITE_PORT = Number(process.env.WANDER_VITE_PORT ?? 5531)
const PORTS = [9531, 9532]
const ROOM = `wander-${Date.now().toString(36)}`
const out = process.argv[2] ?? 'tmp/wandershot'
mkdirSync(out, { recursive: true })
const POS_TOL_M = 1.5
const FOE_TOL_M = 0.3

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const children = []
const run = (cmd, args, env) => {
  const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let text = ''
  child.stdout.on('data', (b) => { text += b })
  child.stderr.on('data', (b) => { text += b })
  Object.defineProperty(child, 'text', { get: () => text })
  children.push(child)
  return child
}
const cleanup = () => { for (const c of children) c.kill() }
process.on('exit', cleanup)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const waitFor = async (what, fn, ms) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await fn()) return; await sleep(500) }
  throw new Error(`timed out waiting for ${what}`)
}
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }
const snap = async (page, file) => writeFileSync(file, Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
// A wide shot, then a zoomed one (the creatures are 0.3-0.5 m tall).
const shot = async (page, name) => {
  await snap(page, `${out}/${name}.png`)
  const fov = await page.evaluate('v2player.camera.fov')
  await page.evaluate('(() => { const c = v2player.camera; c.fov = 22; c.updateProjectionMatrix(); 0 })()')
  await sleep(1200)
  await snap(page, `${out}/${name}-zoom.png`)
  await page.evaluate(`(() => { const c = v2player.camera; c.fov = ${fov}; c.updateProjectionMatrix(); 0 })()`)
}

async function boot(port, profile) {
  const chrome = launchChrome({ port, profile, lifetimeSec: 2400 })
  children.push(chrome)
  const page = await Page.attach(port, chrome)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false })
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'try { localStorage.clear() } catch {}' })
  await page.send('Page.navigate', { url: `http://127.0.0.1:${VITE_PORT}/?world=island&room=${ROOM}` })
  try {
    await waitFor('the game to boot', () => page.evaluate(`!!document.getElementById('boot')?.classList.contains('gone') && !!window.v2wildCreatures && !!window.v2party && !!window.v2peerAvatars`).catch(() => false), 300000)
  } catch (e) {
    console.log(page.events.filter((v) => v.method === 'Runtime.consoleAPICalled' || v.method === 'Runtime.exceptionThrown').slice(-15).map((v) => JSON.stringify(v.params).slice(0, 300)).join('\n'))
    throw e
  }
  await waitFor('the relay to welcome it', () => page.evaluate('v2party.ctl.net !== null && v2party.ctl.net.n !== null'), 30000)
  return page
}

const head = (page) => page.evaluate('(() => { const e = v2player.camera.matrixWorld.elements; return JSON.stringify({ x: e[12], z: e[14] }) })()').then(JSON.parse)
const teleport = (page, x, z) => page.evaluate(`(() => { const p = v2player; p.setFlying(false); p.teleportTo(${x}, ${z}, v2walk.heightAt(${x}, ${z})); 0 })()`)
const fly = (page, x, z) => page.evaluate(`(() => { const p = v2player; p.setFlying(true); p.rig.position.set(${x}, v2walk.heightAt(${x}, ${z}) + 2.5, ${z}); 0 })()`)
/** Walks `page`'s player in a straight line to (x, z) in 0.3 s hops of `mps` metres per second, flying so the line need not be dry. */
async function walkTo(page, x, z, mps = 60) {
  for (;;) {
    const me = await page.evaluate('JSON.stringify({ x: v2player.rig.position.x, z: v2player.rig.position.z })').then(JSON.parse)
    const d = Math.hypot(x - me.x, z - me.z)
    const k = Math.min(1, (mps * 0.3) / Math.max(d, 1e-6))
    await fly(page, me.x + (x - me.x) * k, me.z + (z - me.z) * k)
    if (d <= mps * 0.3) return
    await sleep(300)
  }
}
const face = (page, x, z) => page.evaluate(`(() => { const p = v2player, cam = p.camera, v = new cam.position.constructor(); cam.getWorldDirection(v); const me = p.originPosition(); const t = Math.atan2(-(${z} - me.z), ${x} - me.x) - Math.atan2(-v.z, v.x); p.rig.rotateY(t); 0 })()`)

/** What `page` draws of every other player: { id, drawn, from, atX, atZ, headX, headZ } with `from` the metres to its head and `at` where the body stands. */
const peersSeen = (page) => page.evaluate(`(async () => {
  const { LOD_RUNGS } = await import('/src/v2/render/critters.js')
  const net = v2creatureNet.netplay, pa = v2peerAvatars, me = v2player.camera.matrixWorld.elements
  return JSON.stringify([...net.peers.values()].map((p) => {
    const av = pa.peers.get(p.id)
    const drawn = !!av && av.body !== null && av.puppet !== null && !av.puppet.done && av.tier >= 0 && av.tier < LOD_RUNGS
    const m = av && av.puppet ? av.puppet.group.matrix.elements : null
    return { id: p.id, drawn, tier: av ? av.tier : null, from: Math.hypot(p.pose[0] - me[12], p.pose[2] - me[14]), headX: p.pose[0], headZ: p.pose[2], atX: m ? m[12] : null, atZ: m ? m[14] : null }
  }))
})()`).then(JSON.parse)

/** A shot from 5 m up and 8 m off the foe, looking down at the face-off at a narrow fov, then the player back where she was. */
async function overview(page, foe, name) {
  const saved = await page.evaluate('JSON.stringify({ p: v2player.rig.position.toArray(), r: v2player.rig.rotation.toArray(), c: v2player.camera.rotation.toArray(), f: v2player.flying, fov: v2player.camera.fov })')
  const x = foe.x - 6, z = foe.z + 6, y = (await page.evaluate(`v2walk.heightAt(${x}, ${z})`)) + 5
  await page.evaluate(`(() => { const p = v2player; p.setFlying(true); p.rig.position.set(${x}, ${y}, ${z}); p.rig.rotation.set(0, 0, 0); const gx = ${foe.x} - 3, dx = gx - ${x}, dz = ${foe.z} - ${z}; p.camera.rotation.set(-0.5, Math.atan2(-dx, -dz), 0, 'YXZ'); p.camera.fov = 40; p.camera.updateProjectionMatrix(); 0 })()`)
  await sleep(2500)
  await snap(page, `${out}/${name}.png`)
  await page.evaluate(`(() => { const p = v2player, o = ${saved}; p.rig.position.fromArray(o.p); p.rig.rotation.set(o.r[0], o.r[1], o.r[2]); p.camera.fov = o.fov; p.camera.updateProjectionMatrix(); p.camera.rotation.set(o.c[0], o.c[1], o.c[2], 'YXZ'); p.setFlying(o.f); 0 })()`)
}
const logHash = (page) => page.evaluate(`(() => { const sf = [...v2party.ctl.net.fights.values()][0]; if (!sf) return null; const s = JSON.stringify(sf.fight.log); let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h + ':' + sf.fight.log.length + ':' + sf.fight.round + ':' + [...sf.fight.creatures.values()].map((c) => c.id + '=' + c.hp).join(',') })()`)
const state = (page) => page.evaluate(`(() => {
  const c = v2party.ctl, W = v2wildCreatures
  const sfs = [...c.net.fights.values()]
  return JSON.stringify({
    session: c.session && { mode: c.session.mode, round: c.session.fight.round }, watching: c.watching.size, invite: c.invite !== null, panel: c.panel.open,
    fights: sfs.map((sf) => ({ id: sf.id, round: sf.fight.round, present: sf.present, over: sf.over, scene: sf.scene() })),
    wild: sfs.flatMap((sf) => [...sf.wild.keys()]).map((id) => { const w = W.world.byId.get(id); return w ? { id, mode: w.mode, anim: w.anim, pinned: W.world.pins.has(id), x: w.x, z: w.z, dying: w.dying, drawn: W.live.has(id) } : { id, absent: true } }),
    actors: [...W.actors.values()].map((a) => ({ id: a.id, x: a.x, z: a.z, anim: a.anim })),
  })
})()`).then(JSON.parse)
const playRound = (page) => page.evaluate(`(() => {
  const s = v2party.ctl.session
  if (s === null) return 'no session'
  let n = 0
  while (s.mode !== 'wait' && s.mode !== 'done' && s.mode !== 'over' && n++ < 20) {
    const b = s.view().buttons.find((x) => x.enabled && (x.id.startsWith('tgt:') || x.id.startsWith('move:')))
    if (!b) { const o = s.view().buttons.find((x) => x.enabled && (x.id === 'hold' || x.id === 'brace' || x.id === 'fill' || x.id === 'done')); if (!o) return 'stuck ' + s.mode; s.press(o.id); continue }
    s.press(b.id)
  }
  return s.mode
})()`)

const pages = []
try {
  if (await up(`http://127.0.0.1:${VITE_PORT}/`) || await up(`http://127.0.0.1:${RELAY_PORT}/`)) throw new Error(`port ${VITE_PORT} or ${RELAY_PORT} is in use; set WANDER_VITE_PORT and WANDER_RELAY_PORT`)
  const relay = run('node', ['server/src/main.js'], { PORT: String(RELAY_PORT) })
  run('npx', ['vite', '--config', 'tmp/vite-wander.config.mjs'], { POCKET_HTTP: '1', WANDER_RELAY_PORT: String(RELAY_PORT), WANDER_VITE_PORT: String(VITE_PORT) })
  await waitFor('the relay', () => /listening/.test(relay.text), 20000)
  await waitFor('vite', () => up(`http://127.0.0.1:${VITE_PORT}/`), 60000)

  const A = await boot(PORTS[0], 'claude-wander-a'); pages.push(A)
  console.log('A booted')
  const B = await boot(PORTS[1], 'claude-wander-b'); pages.push(B)
  console.log('B booted')
  const idA = await A.evaluate('v2creatureNet.netplay.id'), idB = await B.evaluate('v2creatureNet.netplay.id')
  check(idA !== idB, 'the two pages are two clients of the relay')

  // A finds a tier-H creature; its meeting spot M is 80 m west of it.
  const spawnB = await head(B)
  let foe = null
  for (const [sx, sz] of [[404, 1104], [-896, -96], [-496, 2204], [1404, -2196]]) {
    await fly(A, sx, sz)
    await sleep(5000)
    foe = JSON.parse(await A.evaluate(`(() => { const l = v2wildCreatures.world.creatures.filter((c) => c.tier === 'H' && Math.hypot(c.x - ${sx}, c.z - ${sz}) < 120).map((c) => ({ id: c.id, form: c.form, tier: c.tier, level: c.level, x: c.x, z: c.z })); return JSON.stringify(l[0] || null) })()`))
    if (foe) break
  }
  if (foe === null) throw new Error('no tier-H creature found')
  const M = { x: foe.x - 80, z: foe.z }
  console.log('foe', JSON.stringify(foe), 'meeting spot', JSON.stringify(M), 'B spawned', JSON.stringify(spawnB))
  await fly(A, M.x, M.z)
  // At the spawn's density a stalker can reach either player before the scripted fight does; only the foe stays round the meeting spot.
  const calm = (page, x, z) => page.evaluate(`(() => { const w = v2wildCreatures.world; w.remove(w.nearby(${x}, ${z}, 150).map((c) => c.id).filter((id) => id !== ${JSON.stringify(foe.id)}), { faint: false }); 0 })()`)
  await sleep(3000)
  await calm(A, M.x, M.z)

  // 1. Far apart: each knows the other is in the room and neither draws it.
  await waitFor('each to hear of the other', async () => (await peersSeen(A)).length === 1 && (await peersSeen(B)).length === 1, 30000)
  await sleep(3000)
  for (const [label, page] of [['A', A], ['B', B]]) {
    const [p] = await peersSeen(page)
    check(p.from > 1000 && !p.drawn, `${label} draws nothing of the other player ${Math.round(p.from)} m away`, `tier ${p.tier}`)
  }

  // 2. Together: B walks in; at 60 m it draws A, at 6 m both draw each other where they stand.
  await walkTo(B, M.x - 100, M.z)
  await sleep(3000)
  await calm(B, M.x, M.z)
  await walkTo(B, M.x - 60, M.z)
  await sleep(4000)
  const mid = (await peersSeen(B))[0]
  check(mid.drawn && mid.from < 70, 'B draws A from 60 m away', JSON.stringify({ from: Math.round(mid.from), tier: mid.tier }))
  await walkTo(B, M.x - 6, M.z, 12)
  await sleep(5000)
  for (const [label, page] of [['A', A], ['B', B]]) {
    const [p] = await peersSeen(page)
    const off = p.atX === null ? Infinity : Math.hypot(p.atX - p.headX, p.atZ - p.headZ)
    check(p.drawn && p.from < 8, `${label} draws the other player beside it`, JSON.stringify({ from: +p.from.toFixed(1), tier: p.tier }))
    check(off < POS_TOL_M, `${label}'s copy of the other stands under the head the other sent`, `${off.toFixed(2)} m off`)
  }
  const a0 = await head(A), b0 = await head(B)
  const [pa] = await peersSeen(A), [pb] = await peersSeen(B)
  check(Math.hypot(pa.headX - b0.x, pa.headZ - b0.z) < POS_TOL_M && Math.hypot(pb.headX - a0.x, pb.headZ - a0.z) < POS_TOL_M, 'each sees the other\'s head within 1.5 m of where it really is')
  await face(A, b0.x, b0.z); await face(B, a0.x, a0.z); await sleep(1200)
  await shot(A, 'a-together'); await shot(B, 'b-together')

  // 3. Parting: B walks 700 m back west; neither draws the other.
  await walkTo(B, M.x - 700, M.z)
  await sleep(4000)
  for (const [label, page] of [['A', A], ['B', B]]) {
    const [p] = await peersSeen(page)
    check(!p.drawn && p.from > 600, `${label} draws nothing of the other once they have parted`, `${Math.round(p.from)} m, tier ${p.tier}`)
  }
  check(await B.evaluate(`!v2wildCreatures.world.byId.has(${JSON.stringify(foe.id)})`), 'the foe is outside B\'s streamed area')

  // 4. A starts the fight (and steps 3 m aside once it has begun); B walks in from 700 m.
  await teleport(A, foe.x - 9, foe.z)
  await calm(A, foe.x, foe.z)
  await sleep(3000)
  await A.evaluate(`(() => { const c = ${JSON.stringify(foe)}; v2party.ctl.begin({ id: c.id, family: c.form, form: c.form, tier: c.tier, level: c.level, danger: 0, roadM: 100, rewardMul: 1, reaction: 'attack', x: c.x, z: c.z, pack: [{ id: c.id, form: c.form, tier: c.tier, level: c.level }] }); 0 })()`)
  await waitFor('A to be in a shared fight', async () => (await state(A)).session !== null, 15000)
  await sleep(3000)
  await teleport(A, foe.x - 9, foe.z + 4)
  await sleep(3000)
  await waitFor('B to hear of it', async () => (await state(B)).fights.length === 1, 15000)
  const sb0 = await state(B)
  check(sb0.watching === 1 && sb0.wild[0].absent === true, 'B knows the fight before its foe is in B\'s world')
  await walkTo(B, foe.x - 9, foe.z + 40, 40)
  await teleport(B, foe.x - 9, foe.z + 10)
  await waitFor('the foe to stream into B', async () => !(await state(B)).wild[0].absent, 60000)
  await sleep(6000)
  const [sa, sb] = await Promise.all([state(A), state(B)])
  const fa = sa.wild[0], fb = sb.wild[0]
  console.log('A foe', JSON.stringify(fa)); console.log('B foe', JSON.stringify(fb))
  for (const [label, f] of [['A', fa], ['B', fb]]) check(f.mode === 'engaged' && f.pinned && !f.dying && (f.anim === 'alert' || f.anim === 'attack'), `${label} draws the foe fighting, not wandering or asleep`, `mode ${f.mode} anim ${f.anim} pinned ${f.pinned}`)
    check(Math.hypot(fa.x - fb.x, fa.z - fb.z) < FOE_TOL_M, 'the foe stands in the same place on both', `${Math.hypot(fa.x - fb.x, fa.z - fb.z).toFixed(2)} m apart`)
  check(await logHash(A) === await logHash(B), 'both hold the same fight log and HP', `${await logHash(A)} vs ${await logHash(B)}`)
  check(JSON.stringify(sa.fights[0].scene) === JSON.stringify(sb.fights[0].scene), 'both hold the same scene (foes standing, creatures out with their HP)')
  const mineA = sa.actors.filter((x) => x.id.startsWith('p')), seenOnB = sb.actors
  check(mineA.length > 0 && mineA.every((x) => seenOnB.some((y) => y.id === x.id && Math.hypot(x.x - y.x, x.z - y.z) < POS_TOL_M)), 'B draws each of A\'s creatures where A does', JSON.stringify({ A: sa.actors.map((x) => [x.id, +x.x.toFixed(1), +x.z.toFixed(1)]), B: sb.actors.map((x) => [x.id, +x.x.toFixed(1), +x.z.toFixed(1)]) }))
  const peerB = (await peersSeen(B))[0]
  check(peerB.drawn && peerB.from < 40, 'B draws A\'s avatar at the fight', JSON.stringify({ from: Math.round(peerB.from), tier: peerB.tier }))
  check(sb.invite && sb.panel, 'B is shown the invitation')
  await face(B, foe.x, foe.z); await face(A, foe.x, foe.z); await sleep(1500)
  const [la, lb] = await Promise.all([state(A), state(B)])
  for (const [label, f] of [['A', la.wild[0]], ['B', lb.wild[0]]]) check(f.drawn === true, `${label} has the foe in its batch, visible, with the camera on it`)
  await shot(A, 'a-fight'); await shot(B, 'b-invited')
  await overview(A, foe, 'a-overview'); await overview(B, foe, 'b-overview')

  // 5. B joins; both play to the end with equal logs.
  await B.evaluate('v2party.ctl.invite.press("join"); 0')
  await waitFor('B to be seated', async () => (await state(B)).session !== null, 15000)
  await sleep(4000)
  const [ja, jb] = await Promise.all([state(A), state(B)])
  check(ja.fights[0].present.length === 2, 'both players are in the fight')
  const bodies = ja.actors.filter((x) => x.id.includes('/'))
  check(bodies.length >= 2 && bodies.every((x, i) => bodies.every((y, j) => i === j || Math.hypot(x.x - y.x, x.z - y.z) > 0.8)), 'the two players\' creatures stand apart, not on one spot', JSON.stringify(bodies.map((x) => [x.id, +x.x.toFixed(1), +x.z.toFixed(1)])))
  check(jb.wild.every((f) => f.mode === 'engaged' && f.pinned), 'B\'s foes are still held after it joined')
  await shot(B, 'b-joined')
  for (let r = 0; r < 3; r++) {
    const [a, b] = await Promise.all([state(A), state(B)])
    if (!a.fights.length || !b.fights.length) break
    const before = a.fights[0].round
    console.log(`round ${r + 1}:`, await playRound(A), await playRound(B))
    try { await waitFor('the round to resolve', async () => { const [x, y] = await Promise.all([state(A), state(B)]); return !x.fights.length || !y.fights.length || (x.fights[0].round > before && y.fights[0].round > before) }, 30000) } catch { check(false, `round ${r + 1} resolves on both clients`); break }
    await sleep(1500)
    const [ha, hb] = await Promise.all([logHash(A), logHash(B)])
    if (ha !== null && hb !== null) check(ha === hb, `after round ${r + 1} both hold the same fight log`, `${ha} vs ${hb}`)
    if (r === 0) { await shot(A, 'a-round1'); await shot(B, 'b-round1'); await overview(A, foe, 'a-overview-round1'); await overview(B, foe, 'b-overview-round1') }
  }
  // Both flee and walk off; the fight closes on both and the foe goes back to its day.
  for (const page of [A, B]) await page.evaluate('v2party.ctl.session.press("flee"); 0')
  await Promise.all([walkTo(A, foe.x - 90, foe.z, 20), walkTo(B, foe.x - 90, foe.z + 10, 20)])
  await waitFor('both to leave the fight', async () => (await state(A)).fights.length === 0 && (await state(B)).fights.length === 0, 60000).catch(() => {})
  const [ea, eb] = await Promise.all([state(A), state(B)])
  check(ea.fights.length === 0 && eb.fights.length === 0, 'the fight ended on both clients', JSON.stringify({ A: ea.session, B: eb.session }))
  for (const page of [A, B]) await page.evaluate('(() => { const s = v2party.ctl.session; if (s !== null && s.mode === "over") s.press("done"); 0 })()')
  await sleep(2000)
  check(await A.evaluate(`v2wildCreatures.world.pins.size === 0`) && await B.evaluate(`v2wildCreatures.world.pins.size === 0`), 'no foe is held once the fight is over, on either client')
  await shot(A, 'a-final'); await shot(B, 'b-final')
  for (const [label, page] of [['A', A], ['B', B]]) { const errs = page.errors(); check(errs.length === 0, `${label} threw nothing`, errs.slice(0, 2).join(' | ')) }
} catch (err) {
  for (const p of pages) for (const e of p.errors()) console.log(`  page error: ${e}`)
  console.log(` FAIL  ${err.stack ?? err}`)
  failures++
}
cleanup()
console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
