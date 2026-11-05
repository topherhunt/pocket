// One main-line bot playthrough, recorded for Topher to read (design/pocket/systems/playtest-sim.md, "Playthrough viewer").
//
//   node scripts/sim-run.mjs [--max-ticks 3000000] [--pkg <dir>] [--out-dir tmp/runs] [--run-id <id>] [--refresh-s 60]
//
// Writes <out-dir>/<run-id>/run.log (one plain-words line per event, flushed as it goes: `tail -f` it), trace.json (the structured record) and viewer.html (open it in a browser; regenerated every --refresh-s of wall time and at the end, also after the bot throws). The game and bot are only observed: game.apply, game.fight.begin and game.fight.done are wrapped here, nothing under src/ is touched.

import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { Bot } from '../src/game/bot/bot.js'
import { FORMS } from '../src/pocket/stats.js'
import { baseMap } from './lib/sim-basemap.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const arg = (name, dflt) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? dflt : process.argv[i + 1] }
const MAX_TICKS = Number(arg('max-ticks', 3_000_000))
const REFRESH_S = Number(arg('refresh-s', 60))
const OUT = resolve(ROOT, arg('out-dir', 'tmp/runs'))

/** Played minutes between trail samples; between "who is near" and party samples. */
const POS_EVERY_MIN = 0.25
const NEAR_EVERY_MIN = 1
const NEAR_M = 45
const NEAR_MAX = 8
const JUMP_M = 60
/** Events whose `id` is the actor of a turn; a batch holding one is a turn of the fight. */
const ACT = new Set(['hit', 'miss', 'fizzle', 'effect', 'status', 'stage', 'hold', 'swap', 'item', 'disobey', 'asleep', 'tamed', 'tame-failed', 'tame-missed', 'tame-refused', 'dot', 'sleep', 'resist', 'player-fled'])

const pkg = readPackage(arg('pkg', null))
const { world } = pkg
const ground = worldGround(pkg)
const cover = (x, z) => rasterAt(pkg.cover, x, z) / 255
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const bodies = JSON.parse(readFileSync(resolve(ROOT, 'public/creatures/roster/roster.json'), 'utf8')).forms
let saved = null
const game = new PocketGame({ world, ground, rule, clock: new WorldClock(), save: { read: () => saved, write: (s) => { saved = s } }, bodies, cover, corrupt })
const bot = new Bot(game, ground, { maxTicks: MAX_TICKS })

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-')
const runId = arg('run-id', `${stamp}-${world.key.slice(0, 6)}`)
const dir = resolve(OUT, runId)
mkdirSync(dir, { recursive: true })
const LOG = resolve(dir, 'run.log'), TRACE = resolve(dir, 'trace.json'), VIEWER = resolve(dir, 'viewer.html')
writeFileSync(LOG, `# run ${runId}  package ${world.key}  max-ticks ${MAX_TICKS}\n`)
console.log(`run.log      ${LOG}\nviewer.html  ${VIEWER}`)

const t0 = performance.now()
const wall = () => (performance.now() - t0) / 1000
const roomInfo = new Map(world.graph.rooms.map((r) => [r.id, { ...r, ...world.content.rooms[r.id] }]))
const rooms = world.graph.rooms.map((r) => {
  const c = world.content.rooms[r.id], [x0, z0, x1, z1] = ground.bounds(r.id)
  return { id: r.id, biome: r.biome, tier: r.tier, lo: c.level.lo, hi: c.level.hi, box: [x0, z0, x1, z1], hard: !!c.hard, corrupt: !!c.corrupt, safe: !!c.safe, apex: c.apex.length > 0 }
})
const { places } = world
const trace = {
  format: 1, runId, key: world.key, status: 'running', error: null, minutes: 0, wall: 0, ticks: 0, maxTicks: MAX_TICKS,
  map: null, rooms,
  places: {
    spawn: [places.spawn.x, places.spawn.z], hut: [places.hut.x, places.hut.z], vault: [places.vault.x, places.vault.z, places.vault.r],
    towns: places.towns.map((t) => ({ id: t.id, x: t.x, z: t.z, room: t.room, first: !!t.first })),
    portals: places.portals.map((p) => ({ id: p.id, x: p.x, z: p.z })),
    guardians: places.guardians.map((g) => ({ id: g.id, x: g.x, z: g.z, level: g.level, tier: g.tier, room: g.room, beyond: g.beyond, corrupt: !!g.corrupt })),
  },
  roads: world.roads.map((r) => r.pts.filter((_, i) => i % 6 === 0).map((p) => [Math.round(p[0]), Math.round(p[2])])),
  forms: {}, pos: [], near: [], party: [], events: [],
}

// ---- Log

const roomName = (r) => (r === null || r === undefined ? 'open water' : `room ${r} ${roomInfo.get(r).biome}`)
const here = () => ground.roomAt(game.player.x, game.player.z)
const fmtMin = () => bot.minutes.toFixed(1)
function log(text) { appendFileSync(LOG, `min ${fmtMin()} ${roomName(here())}: ${text}\n`) }
function emit(ev, text) {
  const e = { t: +bot.minutes.toFixed(2), room: here(), x: Math.round(game.player.x), z: Math.round(game.player.z), ...ev, text }
  trace.events.push(e)
  log(text)
  return e
}
const title = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase())
const noteForm = (f) => { if (trace.forms[f] === undefined) trace.forms[f] = { el: FORMS[f].elements, tier: FORMS[f].tier } }
const partyNow = () => [...game.party.creatures.values()].map((c) => { noteForm(c.form); return { form: c.form, level: c.level, hp: c.hp, max: c.maxHp } })
const partyText = () => partyNow().map((c) => `${c.form} L${c.level}`).join(', ')

// ---- Fights

let cur = null

/** One event of the fight as [side, text]; side p is hers, w the wild, n neither. */
function say(e, who) {
  const n = (id) => who(id).form
  const s = (id) => who(id).side
  const mv = (m) => (m === null || m === undefined ? '' : title(m))
  switch (e.type) {
    case 'hit': return [s(e.id), `${n(e.id)} uses ${mv(e.move)} on ${n(e.target)}: ${e.damage}${e.crit ? ' (crit)' : ''}${e.x > 1 ? ' (strong)' : e.x < 1 ? ' (weak)' : ''}`]
    case 'miss': return [s(e.id), `${n(e.id)} misses${e.move ? ` with ${mv(e.move)}` : ''}`]
    case 'fizzle': return [s(e.id), `${n(e.id)}'s ${mv(e.move)} fizzles`]
    case 'effect': return [s(e.id), `${n(e.id)} uses ${mv(e.move)} (${e.effect})`]
    case 'status': return [s(e.id), `${n(e.target)} is ${e.status}${e.stacks > 1 ? ` x${e.stacks}` : ''}`]
    case 'stage': return [s(e.id), `${n(e.id)}'s ${mv(e.move)} moves ${n(e.target)}'s ${e.stat} ${e.from} to ${e.to}`]
    case 'dot': return [s(e.id), `${n(e.id)} suffers ${e.status}: ${e.damage}`]
    case 'fan': return [s(e.id), `${n(e.id)} fans the flames on ${n(e.target)}: ${e.damage}`]
    case 'reflect': return [s(e.id), `${n(e.id)} turns the blow back on ${n(e.target)}: ${e.damage}`]
    case 'shatter': case 'douse': case 'exposed': case 'dread': return [s(e.id), `${n(e.id)}: ${e.type} (${n(e.target)})`]
    case 'sleep': return [s(e.id), `${n(e.target)} falls asleep`]
    case 'resist': return [s(e.id), `${n(e.target)} shrugs off ${mv(e.move)}`]
    case 'asleep': return [s(e.id), `${n(e.id)} sleeps on`]
    case 'wake': return [s(e.id), `${n(e.id)} wakes`]
    case 'hold': return [s(e.id), `${n(e.id)} holds back`]
    case 'swap': return [s(e.id), `${n(e.in)} steps in for ${n(e.id)}`]
    case 'item': return [s(e.id), `${e.item} used on ${n(e.target)}`]
    case 'disobey': return [s(e.id), `${n(e.id)} ignores her`]
    case 'spent': return [s(e.id), `${n(e.id)} is spent`]
    case 'fled': return [s(e.id), `${n(e.id)} runs off`]
    case 'feared': return [s(e.id), `${n(e.id)} is too frightened to fight`]
    case 'tamed': return ['p', `${n(e.id)} is tamed (${Math.round(e.chance * 100)}%)`]
    case 'tame-failed': return ['w', `${n(e.id)} breaks free (${Math.round(e.chance * 100)}%)`]
    case 'tame-missed': return ['n', 'the tame slips away']
    case 'tame-refused': return ['n', `tame refused (${e.why})`]
    case 'hit-player': case 'hit-you': return ['w', `${n(e.id)} strikes her: ${e.damage}`]
    case 'blackout': return ['n', 'she blacks out']
    case 'player-fled': return ['n', 'she runs']
    case 'escaped': return ['n', `${n(e.id)} loses her`]
    case 'over': return ['n', e.winner === 'players' ? 'the fight is won' : 'the fight is lost']
    default: return ['n', e.type]
  }
}

function fightStart(enc, session) {
  const creatures = session.fight.creatures
  cur = { session, enc, t: +bot.minutes.toFixed(2), x: Math.round(enc.x ?? game.player.x), z: Math.round(enc.z ?? game.player.z), room: here(), party0: partyNow(), hp0: game.health.hp, turns: [], moves: new Map(), dealt: 0, taken: 0, hurt: 0, lastArr: null, idx: 0, creatures }
  const pack = new Map()
  for (const p of enc.pack) { noteForm(p.form); const k = `${p.form} L${p.level}`; pack.set(k, (pack.get(k) ?? 0) + 1) }
  cur.packText = [...pack].map(([k, c]) => (c > 1 ? `${c} ${k}` : `1 ${k}`)).join(' + ')
  const what = enc.guardian !== undefined ? `guardian ${enc.guardian} challenges her: ${cur.packText}` : `met ${cur.packText}${enc.corrupt ? ' (corrupted)' : ''}`
  log(`${what}; her party ${partyText()}, hp ${game.health.hp}`)
}

function who(id) {
  const c = cur.creatures.get(id)
  return c === undefined ? { form: id, side: 'n' } : { form: c.form, side: c.side === 'wild' ? 'w' : 'p' }
}

/** Takes the fight events added since the last call as one turn. */
function collect() {
  if (cur === null) return
  const arr = game.fight.events
  if (cur.lastArr !== arr) { cur.lastArr = arr; cur.idx = 0 }
  if (arr.length === cur.idx) return
  const batch = arr.slice(cur.idx)
  cur.idx = arr.length
  const used = new Set()
  const lines = []
  for (const e of batch) {
    lines.push(say(e, who))
    if (e.move && (e.type === 'hit' || e.type === 'miss' || e.type === 'fizzle' || e.type === 'effect' || e.type === 'stage' || (e.type === 'status' && e.move))) {
      const key = `${e.id}|${e.move}`
      if (!used.has(key)) {
        used.add(key)
        const form = who(e.id).form, m = cur.moves.get(form) ?? new Map()
        m.set(e.move, (m.get(e.move) ?? 0) + 1)
        cur.moves.set(form, m)
      }
    }
    const dmg = e.damage ?? 0
    if (e.type === 'hit' || e.type === 'fan' || e.type === 'reflect') { if (who(e.target).side === 'w') cur.dealt += dmg; else cur.taken += dmg }
    else if (e.type === 'dot') { if (who(e.id).side === 'w') cur.dealt += dmg; else cur.taken += dmg }
    else if (e.type === 'hit-player' || e.type === 'hit-you') cur.hurt += dmg
  }
  const isTurn = batch.some((e) => ACT.has(e.type))
  if (cur.turns.length < 400) cur.turns.push({ n: cur.turns.filter((q) => q.turn).length + (isTurn ? 1 : 0), turn: isTurn, lines })
}

function fightEnd(result, enc) {
  collect()
  const f = cur
  cur = null
  const outcome = result.blackout ? 'blackout' : result.fled ? 'fled' : result.tamed !== null ? 'tamed' : result.winner === 'players' ? 'won' : 'lost'
  const turns = f.turns.filter((q) => q.turn).length
  const moves = [...f.moves].map(([form, m]) => `${form}: ${[...m].map(([k, c]) => `${title(k)} x${c}`).join(', ')}`).join('; ')
  const tamed = result.tamed === null ? null : game.party.get(result.tamed).form
  const levels = result.levels.map((l) => { const c = game.party.get(l.id); return `${c.form} L${l.to}` })
  const verb = { won: 'fight won', lost: 'fight lost', fled: 'she fled', tamed: `tamed ${tamed}`, blackout: 'BLACKOUT, she wakes at her bed' }[outcome]
  const text = `${verb} in ${turns} turn${turns === 1 ? '' : 's'} (${moves || 'no moves'}); dealt ${f.dealt}, took ${f.taken}, she lost ${f.hurt} hp${result.coins ? `; +${result.coins} coin` : ''}${levels.length ? `; level up ${levels.join(', ')}` : ''}`
  const ev = {
    k: 'fight', outcome, t: f.t, t1: +bot.minutes.toFixed(2), room: f.room, x: f.x, z: f.z, guardian: enc.guardian ?? null, corrupt: !!enc.corrupt,
    pack: enc.pack.map((p) => ({ form: p.form, level: p.level })), party0: f.party0, turns: f.turns, turnCount: turns, dealt: f.dealt, taken: f.taken, hurt: f.hurt, hp0: f.hp0,
    tamed, coins: result.coins, levels, party1: null, text,
  }
  // The blackout wake (game.js #wake) runs after this callback; the party is read once it has.
  pendingEnd = { ev, outcome }
}

let pendingEnd = null
function settleEnd() {
  if (pendingEnd === null) return
  const { ev } = pendingEnd
  pendingEnd = null
  ev.party1 = partyNow()
  ev.hp1 = game.health.hp
  trace.events.push(ev)
  log(ev.text)
  samplePos(true)
  sampleParty(true)
}

// ---- Sampling

let lastPos = -1, lastNear = -1, lastRoom = null, partyKey = ''
const visited = new Set()
const r1 = (v) => Math.round(v * 10) / 10

function samplePos(force = false) {
  const m = bot.minutes
  if (!force && m - lastPos < POS_EVERY_MIN) return
  lastPos = m
  trace.pos.push([+m.toFixed(2), r1(game.player.x), r1(game.player.z), here() ?? -1])
  if (force || m - lastNear >= NEAR_EVERY_MIN) { lastNear = m; sampleNear(); sampleParty(false) }
}

function sampleNear() {
  const { x, z } = game.player
  const list = []
  for (const c of game.wild.byId.values()) {
    const d = Math.hypot(c.x - x, c.z - z)
    if (d <= NEAR_M) { noteForm(c.form); list.push([d, c]) }
  }
  list.sort((a, b) => a[0] - b[0])
  trace.near.push([+bot.minutes.toFixed(2), list.slice(0, NEAR_MAX).map(([, c]) => [c.form, c.level, Math.round(c.x), Math.round(c.z), c.reaction])])
}

function sampleParty(force) {
  const p = { t: +bot.minutes.toFixed(2), hp: game.health.hp, coins: game.purse.coins, creatures: partyNow() }
  const key = JSON.stringify([p.hp, p.coins, p.creatures])
  if (!force && key === partyKey) return
  partyKey = key
  trace.party.push(p)
}

function roomEntered(room) {
  const first = !visited.has(room)
  visited.add(room)
  if (room === null) return emit({ k: 'room', to: null }, 'she is in open water')
  const r = roomInfo.get(room)
  emit({ k: 'room', to: room, first }, `${first ? 'explores' : 'returns to'} room ${room}: ${r.biome} tier ${r.tier}, levels ${r.level.lo}-${r.level.hi}${r.hard ? ', hard' : ''}${r.corrupt ? ', corrupted' : ''}`)
}

// ---- Observation

const apply = game.apply.bind(game)
const beginFight = game.fight.begin.bind(game.fight)
const doneFight = game.fight.done
game.fight.begin = (enc, you) => { const s = beginFight(enc, you); fightStart(enc, s); return s }
game.fight.done = (result, enc) => { fightEnd(result, enc); return doneFight(result, enc) }
let calls = 0, lastWrite = 0, lastHeartbeat = 0

game.apply = (ev) => {
  const r = apply(ev)
  collect()
  settleEnd()
  switch (ev.type) {
    case 'tick':
      if (bot.minutes - lastHeartbeat >= 50) {
        lastHeartbeat = bot.minutes
        log(`-- progress: ${bot.ticks} ticks, wall ${wall().toFixed(0)} s, party ${partyText()}, ${game.progress.guardians.size} guardians beaten, hp ${game.health.hp}, coins ${game.purse.coins}, fights ${JSON.stringify(bot.fights)}`)
      }
      break
    case 'move': {
      const room = here()
      if (room !== lastRoom) { lastRoom = room; roomEntered(room) }
      samplePos()
      break
    }
    case 'sleep': {
      const where = ev.bed.place === 'hut' ? 'the hut bed' : `an inn bed in ${ev.bed.place}`
      emit({ k: 'rest', hours: r }, `rests in ${where}, ${r.toFixed ? r.toFixed(1) : r} h; hp ${game.health.hp}, party healed: ${partyText()}`)
      lastRoom = here()
      samplePos(true)
      break
    }
    case 'town-talk': emit({ k: 'town' }, `talks to the town elder: ${r.name ?? JSON.stringify(r)}`); break
    case 'buy-slot': emit({ k: 'town' }, `buys a Pocket slot at the enchanter (${game.party.pocket.slots} slots, ${game.purse.coins} coin left)`); break
    case 'tend': emit({ k: 'town' }, 'has her creatures tended'); break
    case 'swimquest': emit({ k: 'beat', beat: 'swimquest' }, 'swims the swim quest: swimming unlocked'); break
    case 'door-touch': emit({ k: 'beat', beat: 'door-touch' }, `an apex touches the door (${game.progress.touched.size} of 6 lit)`); break
    case 'vault-open': emit({ k: 'beat', beat: 'vault-open' }, 'opens the Vault'); break
    case 'portal-cast': emit({ k: 'beat', beat: 'portal-cast' }, `opens portal ${ev.id} with ${ev.move}`); break
    case 'portal-enter': emit({ k: 'beat', beat: 'portal-enter' }, `steps into portal ${ev.id}`); break
    case 'portal-travel': emit({ k: 'beat', beat: 'portal-travel' }, `travels to portal ${ev.to}`); break
    case 'hurt': emit({ k: 'hurt', n: ev.n }, `falls hard: ${ev.n} hp`); break
    default:
  }
  if ((++calls & 4095) === 0 && wall() - lastWrite >= REFRESH_S) writeAll('running')
  return r
}

function writeAll(status) {
  lastWrite = wall()
  trace.status = status
  trace.minutes = +bot.minutes.toFixed(2)
  trace.spent = bot.spent
  trace.ticks = bot.ticks
  trace.wall = +wall().toFixed(1)
  trace.fights = { ...bot.fights }
  trace.applied = game.log.reduce((n, ev) => { n[ev.type] = (n[ev.type] ?? 0) + 1; return n }, {})
  trace.beaten = [...game.progress.guardians]
  trace.generated = new Date().toISOString()
  if (trace.map === null) {
    const m = baseMap(pkg, ground, resolve(OUT, '_cache'))
    trace.map = { x0: m.x0, z0: m.z0, w: m.w, h: m.h, m: m.m, png: `data:image/png;base64,${m.png.toString('base64')}` }
  }
  const json = JSON.stringify(trace)
  const atomic = (file, text) => { writeFileSync(`${file}.tmp`, text); renameSync(`${file}.tmp`, file) }
  atomic(TRACE, json)
  const template = readFileSync(resolve(import.meta.dirname, 'lib/sim-viewer.html'), 'utf8')
  atomic(VIEWER, template.replace('/*TRACE*/null', () => json.replaceAll('</', '<\\/')))
}

// ---- Run

let err = null
try {
  for (const b of bot.steps()) {
    collect(); settleEnd()
    emit({ k: 'beat', beat: b.name, detail: b.detail }, `BEAT ${b.name}${b.detail ? `: ${b.detail}` : ''}`)
  }
} catch (e) {
  err = e
  collect(); settleEnd()
}
samplePos(true)
if (err !== null) {
  trace.error = err.message
  emit({ k: 'error' }, `RUN ENDED WITH AN ERROR: ${err.stack}`)
}
writeAll(err === null ? 'done' : 'error')
log(`-- ${err === null ? 'finished' : 'stopped'}: ${bot.minutes.toFixed(0)} played minutes, wall ${wall().toFixed(0)} s, fights ${JSON.stringify(bot.fights)}`)
console.log(`${err === null ? 'finished' : 'stopped with an error'} after ${bot.minutes.toFixed(0)} played minutes (${wall().toFixed(0)} s wall); ${trace.events.length} events\n${err === null ? '' : `${err.message}\n`}viewer.html  ${VIEWER}`)
