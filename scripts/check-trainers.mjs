// Gate for the travelling trainers (design/pocket/systems/trainers.md): the roster, their walks, tips, fights and trades.
//
//   node scripts/check-trainers.mjs

import { TRAINERS, TEMPERS, afterWin, chatOf, counterOf, encounterOf, has, pointAt, rosterOf, spoilsOf, tipOf, walkAt } from '../src/pocket/trainers.js'
import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { WildCreatures } from '../src/v2/render/wild-creatures.js'
import { shippedMarionettes } from './lib/shipped-marionettes.mjs'
import { Trainers, TrainerScreen } from '../src/v2/trainers.js'
import { TIER_ORDER } from '../src/pocket/habitat.js'
import { openShop } from '../src/v2/shops/economy.js'
import { ITEMS } from '../src/pocket/items/index.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => { try { fn(); return false } catch { return true } }

// Four towns on a plus, joined by long bent roads; danger climbs eastward.
const towns = [0, 1, 2, 3].map((i) => ({ name: `Town${i}`, biome: 'forest' }))
const mk = (a, b) => {
  const pts = [[a * 1000, 0], [a * 1000 + 400, 300], [b * 1000, 0]]
  const s = [0]
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
  return { to: b, pts, s, length: s.at(-1) }
}
const routes = [[mk(0, 1), mk(0, 2)], [mk(1, 0), mk(1, 3)], [mk(2, 0)], [mk(3, 1)]]
const regionAt = (x) => ({ biome: 'forest', danger: Math.min(1, Math.max(0, x / 4000)) })

// --- roster ---
const roster = rosterOf(7, { routes, towns, regionAt })
check(roster.length > 0, 'a world with roads has trainers', `${roster.length}`)
check(JSON.stringify(roster) === JSON.stringify(rosterOf(7, { routes, towns, regionAt })), 'the roster is the same for the same seed')
check(JSON.stringify(roster) !== JSON.stringify(rosterOf(8, { routes, towns, regionAt })), 'another seed has another roster')
check(roster.length <= TRAINERS.max, 'the roster stays under the world cap')
check(new Set(roster.map((t) => t.id)).size === roster.length, 'every trainer has its own id')
check(roster.every((t) => t.tempers.length >= 1 && t.tempers.length <= 2 && t.tempers.every((m) => TEMPERS.includes(m))), 'every trainer has one or two known temperaments')
check(roster.every((t) => t.party.length === (t.danger < TRAINERS.sizeAt[0] ? 1 : t.danger < TRAINERS.sizeAt[1] ? 2 : 3)), 'party size follows the road danger')
check(roster.every((t) => t.party.every((p) => p.level >= 1 && TIER_ORDER.indexOf(p.tier) <= TIER_ORDER.indexOf(t.topTier))), 'no party member outranks the trainer\'s top tier')
const hi = roster.filter((t) => t.danger > 0.4), lo = roster.filter((t) => t.danger < 0.3)
const mean = (ts) => ts.reduce((a, t) => a + t.party.reduce((b, p) => b + p.level, 0) / t.party.length, 0) / ts.length
check(hi.length > 0 && lo.length > 0 && mean(hi) > mean(lo), 'parties on dangerous roads are higher level', `${hi.length ? mean(hi).toFixed(1) : '-'} vs ${lo.length ? mean(lo).toFixed(1) : '-'}`)

// --- walking ---
const a = {}, b = {}
const t0 = roster[0]
walkAt(t0, 12345, a)
walkAt(t0, 12345, b)
check(a.x === b.x && a.z === b.z, 'a trainer is in the same place at the same world time')
let off = 0
const probe = {}
for (let s = 0; s < 4000; s += 7) {
  walkAt(t0, s, a)
  // Distance from the road polyline.
  let best = Infinity
  for (let i = 1; i < t0.road.pts.length; i++) {
    const [x0, z0] = t0.road.pts[i - 1], [x1, z1] = t0.road.pts[i]
    const dx = x1 - x0, dz = z1 - z0
    const u = Math.max(0, Math.min(1, ((a.x - x0) * dx + (a.z - z0) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(a.x - (x0 + u * dx), a.z - (z0 + u * dz)))
  }
  off = Math.max(off, best)
}
check(off < 0.5, 'a trainer never leaves its road', `${off.toFixed(3)} m`)
walkAt(t0, 0, a)
walkAt(t0, 5000, b)
check(Math.hypot(a.x - b.x, a.z - b.z) > 1, 'a trainer walks along its road over time')
pointAt(t0.road, 0, probe)
check(Math.hypot(probe.x - t0.road.pts[0][0], probe.z - t0.road.pts[0][1]) < 1e-6, 'the road starts at its first point')

// --- tips and chats ---
const ctx = { towns, nestsNear: () => [{ form: 'Wolf', tier: 1, x: 10, z: -450 }] }
const sample = (fn) => Array.from({ length: 12 }, (_, n) => fn(n))
const tips = sample((n) => tipOf(7, t0, 3, n, ctx))
check(JSON.stringify(tips) === JSON.stringify(sample((n) => tipOf(7, t0, 3, n, ctx))), 'tips are the same for the same seed and day')
check(JSON.stringify(tips) !== JSON.stringify(sample((n) => tipOf(7, t0, 4, n, ctx))), 'tips change with the day')
check(tips.every((t) => ['danger', 'recipe', 'nest'].includes(t.kind) && t.text.length > 0), 'every tip is a danger, recipe or nest tip with text')
const nestTip = tips.find((t) => t.kind === 'nest')
check(nestTip !== undefined && nestTip.text.includes('Wolf') && nestTip.text.includes('north'), 'a nest tip names the nest the world holds and where it lies', nestTip && nestTip.text)
const bare = sample((n) => tipOf(7, t0, 3, n, { towns, nestsNear: () => [] }))
check(bare.every((t) => t.kind !== 'nest'), 'with no nest near, no tip invents one')
const chats = sample((n) => chatOf(7, t0, 3, n, ctx))
check(JSON.stringify(chats) === JSON.stringify(sample((n) => chatOf(7, t0, 3, n, ctx))) && chats.every((c) => c.length > 0), 'chats are fixed by seed and day')

// --- fights ---
const enc = encounterOf(t0, 5, 6)
check(enc.id.startsWith('lp:') && enc.pack.every((p) => p.id.startsWith('lp:')), 'a trainer fight uses ids the wild world never releases')
check(enc.trainer === t0.id && enc.pack.length === t0.party.length, 'the encounter carries its trainer and the whole party')
const sp = spoilsOf(7, t0, 3)
check(JSON.stringify(sp) === JSON.stringify(spoilsOf(7, t0, 3)) && sp.every((s) => ITEMS[s.item] !== undefined && s.n >= 1), 'spoils are fixed by seed, trainer and day and are real items')
check(afterWin(50, 'noble') > 50 && afterWin(50, 'ruthless') < 50, 'a noble win raises her standing and a ruthless one lowers it')
check(afterWin(98, 'noble') === 100 && afterWin(5, 'ruthless') === 0, 'standing stays within 0-100')
check(throws(() => afterWin(50, 'meek')), 'an unknown stance is refused')

// --- trades ---
const trader = roster.find((t) => has(t, 'trader'))
check(trader !== undefined, 'the roster has a trader')
const counter = counterOf(7, trader, 3, 10, 20, { x: 13, z: 24 })
const shop = openShop(counter.role, { seed: counter.seed, day: counter.day, trust: 50, biome: counter.biome })
check(shop.stock.length > 0, 'a trader counter opens a shop with stock', `${shop.stock.length} lines`)
check(Math.abs(Math.hypot(counter.toward.x, counter.toward.z) - 1) < 1e-9 && counter.key === `trainer:${trader.id}`, 'the counter faces her and keys on its trainer')

// --- the runtime ---
const world = () => {
  const log = { opened: [], closed: 0, fights: [], received: [] }
  const h = { shown: null, busy: false, day: 3 }
  const host = {
    day: () => h.day,
    busy: () => h.busy,
    fight: (e) => log.fights.push(e),
    open: (s) => { h.shown = s; log.opened.push(s) },
    close: () => { h.shown = null; log.closed++ },
    screen: () => h.shown,
    receive: (f) => log.received.push(f),
  }
  return { log, h, host }
}
const challenger = roster.find((t) => has(t, 'challenger'))
check(challenger !== undefined, 'the roster has a challenger')
const at = (t, s) => { const o = {}; walkAt(t, s, o); return o }
{
  const { log, host } = world()
  const tr = new Trainers({ seed: 7, roster, ctx, host })
  const p = at(challenger, 100)
  tr.update({ x: p.x + 40, z: p.z }, 100, 0.016)
  check(log.opened.length === 0, 'no panel opens while she is far from a trainer')
  tr.update({ x: p.x + 1, z: p.z }, 100, 0.016)
  check(log.opened.length === 1 && log.opened[0].t.id === challenger.id, 'walking up to a trainer opens its panel')
  const view = log.opened[0].view()
  check(view.buttons.some((x) => x.id === 'fight') && view.buttons.some((x) => x.id === 'leave'), 'a challenger offers Fight and Leave')
  log.opened[0].press('fight')
  check(log.fights.length === 1 && log.fights[0].trainer === challenger.id, 'Fight starts the trainer fight')
  tr.fightDone({ winner: 'players', fled: false, stance: 'noble' }, log.fights[0])
  check(tr.beaten(challenger) && tr.standing(challenger.id) === afterWin(50, 'noble'), 'a win is remembered and moves her standing')
  check(log.received.length === 1 && JSON.stringify(log.received[0]) === JSON.stringify(spoilsOf(7, challenger, 3)), 'a win pays the spoils')
  const saved = JSON.parse(JSON.stringify(tr.save()))
  const again = new Trainers({ seed: 7, roster, ctx, state: saved, host: world().host })
  check(again.beaten(challenger) && again.standing(challenger.id) === tr.standing(challenger.id), 'a beaten trainer and her standing survive a save')
  check(!new TrainerScreen(again, challenger).view().buttons.some((x) => x.id === 'fight'), 'a beaten challenger no longer offers a fight')
  check(throws(() => new Trainers({ seed: 7, roster, ctx, state: { beaten: { 'tr:nope:0': 1 }, standing: {} }, host: world().host })), 'a save naming a trainer the world lacks is refused')
  check(again.trust(`trainer:${challenger.id}`) === afterWin(50, 'noble') && again.trust('town:1') === 0, 'trust follows her standing with a trainer and is 0 for a town shop')
}
{
  const { log, host } = world()
  const tr = new Trainers({ seed: 7, roster, ctx, host })
  const p = at(challenger, 100)
  tr.update({ x: p.x + 1, z: p.z }, 100, 0.016)
  log.opened[0].press('leave')
  tr.update({ x: p.x + 1, z: p.z }, 101, 0.016)
  check(log.opened.length === 1, 'a refused trainer does not stop her again at once')
  tr.update({ x: p.x + 1, z: p.z }, 100 + TRAINERS.coolS + 1, 0.016)
  const q = at(challenger, 100 + TRAINERS.coolS + 1)
  tr.update({ x: q.x + 1, z: q.z }, 100 + TRAINERS.coolS + 2, 0.016)
  check(log.opened.length === 2, 'it offers again once the cooldown has passed')
}
{
  const { log, host } = world()
  const tr = new Trainers({ seed: 7, roster, ctx, host })
  const p = at(trader, 100)
  tr.update({ x: p.x + 1, z: p.z }, 100, 0.016)
  const screen = log.opened[0]
  check(screen.view().buttons.some((x) => x.id === 'trade'), 'a trader offers Trade')
  screen.press('trade')
  const c = tr.counter()
  check(c !== null && c.role === 'trader' && c.key === `trainer:${trader.id}`, 'Trade hands the shop host a trader counter')
  tr.update({ x: p.x + 60, z: p.z }, 101, 0.016)
  check(tr.counter() === null, 'walking away ends the trade')
}
{
  const { log, host, h } = world()
  const tr = new Trainers({ seed: 7, roster, ctx, host })
  const p = at(challenger, 100)
  tr.update({ x: p.x + 1, z: p.z }, 100, 0.016)
  h.busy = true
  tr.update({ x: p.x + 1, z: p.z }, 100.1, 0.016)
  check(log.closed === 1, 'the panel closes when a cave, house or fight takes her')
}
{
  const { host } = world()
  const tr = new Trainers({ seed: 7, roster, ctx, host })
  const p = at(challenger, 100)
  tr.update({ x: p.x + 20, z: p.z }, 100, 0.016)
  const listed = tr.list([])
  check(listed.length >= challenger.party.length && listed.every((e) => e.id.length > 0 && e.state !== undefined), 'a trainer near her lists its whole party for the wild-creature renderer')
  check(tr.guests([]).some((g) => g.id === challenger.id), 'a trainer near her is a townsfolk guest')
  tr.update({ x: 99999, z: 99999 }, 100, 0.016)
  check(tr.list([]).length === 0 && tr.guests([]).length === 0, 'a far trainer is neither listed nor drawn')
}

// --- the renderer: a trainer's party drawn, held for a fight, and clipped ---
{
  const dir = new URL('../public/creatures/roster/', import.meta.url)
  const buf = (f) => { const b = readFileSync(new URL(f, dir)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }
  const flat = { creatures: [], byId: new Map(), height: () => 0, update() {} }
  const { host } = world()
  const tr = new Trainers({ seed: 7, roster, ctx, host })
  const wc = new WildCreatures(new THREE.Scene(), flat, { roster: JSON.parse(readFileSync(new URL('roster.json', dir), 'utf8')), geo: buf('geo.bin'), anim: buf('anim.bin'), atlas: new THREE.DataTexture(new Uint8Array(4), 1, 1) }, { extras: [tr], marionettes: shippedMarionettes() })
  const p = at(challenger, 100)
  const you = { x: p.x + 20, z: p.z, yaw: 0 }
  tr.update(you, 100, 0.016)
  wc.update(you, { day: 2, hour: 10, seconds: 100 }, 0.016)
  const ids = challenger.party.map((_, i) => `lp:${challenger.id}:${i}`)
  check(ids.every((id) => wc.pseudo.has(id)) && wc.stats.drawn >= ids.length, 'a trainer\'s whole party is drawn as wild creatures', `${wc.stats.drawn} drawn`)
  wc.pinPseudo(ids[0], 5, 6, 1.5, 'alert', 101)
  tr.update(you, 102, 0.016)
  wc.update(you, { day: 2, hour: 10, seconds: 102 }, 0.016)
  const a = wc.pseudo.get(ids[0])
  check(a.x === 5 && a.z === 6 && a.heading === 1.5 && a.anim === 'alert', 'a pinned party member stays where the fight put it while its trainer walks on')
  wc.playPseudo(ids[0], 'hit', 103)
  check(['hit', ...(wc.bodies[a.key].pools.hit ?? [])].includes(a.oneShot) && a.oneShotAt === 103, 'a hit clip plays on a party member', a.oneShot)
  wc.pinPseudo(ids[0], 5, 6, 1.5, 'knockdown', 104)
  check(a.anim === 'knockdown' && a.lieS === Infinity, 'a beaten party member stays knocked down')
  wc.unpinPseudo(ids[0])
  tr.update(you, 105, 0.016)
  wc.update(you, { day: 2, hour: 10, seconds: 105 }, 0.016)
  check(!(a.x === 5 && a.z === 6) && a.anim !== 'knockdown', 'after the fight the party rejoins its trainer')
}

console.log(failures === 0 ? 'check-trainers: all ok' : `check-trainers: ${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
