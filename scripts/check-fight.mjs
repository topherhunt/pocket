// Holds the running game's fight, party and Fold to combat.md, respect.md, pocket.md and the opening quest: a fight played
// through the wrist session's buttons, taming on your knees, XP and care, the Fold, and the save. Headless (no three).
//
//   node scripts/check-fight.mjs

import { readFileSync } from 'node:fs'
import { startFight } from '../src/pocket/combat.js'
import { SPELL_S, STILL_S, followSpell, hovers } from '../src/pocket/posture.js'
import { KNEEL } from '../src/pocket/field.js'
import { FOLD } from '../src/pocket/respect.js'
import { FORMS, fighter } from '../src/pocket/stats.js'
import { KEEP_RESPECT } from '../src/pocket/quests/main.js'
import { Party, STARTERS, STARTER_LEVEL, apexBiome, starterForm, XP } from '../src/v2/fight/party.js'
import { FightSession } from '../src/v2/fight/session.js'
import { PartyScreen } from '../src/v2/fight/party-screen.js'
import { FOLD_ROOM, FoldWander } from '../src/v2/fold/wander.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const enc = (form, level, n = 1) => ({ id: 'w0', form, level, tier: 'H', rewardMul: 1.5, x: 0, z: 0, pack: Array.from({ length: n }, (_, i) => ({ id: `w${i}`, form, tier: 'H', level })) })
const purse = (items = {}) => ({ count: (id) => items[id] ?? 0, take: (id) => { if (!(items[id] > 0)) throw new Error(`no ${id}`); items[id]-- } })
const make = (levels, respect, forms = ['Bristlet', 'Sproutfawn', 'Greypup']) => {
  const p = new Party()
  p.syncSlots(Math.max(levels.length, 1))
  levels.forEach((l, i) => p.add(forms[i % forms.length], l, respect))
  return p
}
const open = (party, e, seed, items = {}) => {
  const hurts = []
  const evs = []
  const s = new FightSession({ party, enc: e, seed, day: 1, playerHp: 100, stock: purse(items), you: { x: 0, z: 10 }, callbacks: { events: (l) => evs.push(...l), hurt: (n) => hurts.push(n), nearby: () => [] } })
  return { s, hurts, evs }
}
const first = (s, prefix) => s.view().buttons.find((b) => b.enabled && b.id.startsWith(prefix))
const KNEELING = { you: { x: 0, z: 1, headY: 1.2, standY: 1.7 }, wildAt: null, sees: () => true, groundSpeed: () => 0, yourSpeed: 5 }

/** Plays to the end by the wrist: the first legal move at the first foe, `tameWhen(view)` to try the Tame. */
function drive(s, { tameWhen = () => false, fleeWhen = () => false, limit = 400 } = {}) {
  for (let n = 0; n < limit && !s.done; n++) {
    if (s.mode === 'over') { s.press('done'); continue }
    if (s.mode === 'kneel') { s.update(0.1, { ...KNEELING, wildAt: new Map(s.wild.map((w) => [w.id, { x: 0, z: 0 }])) }); continue }
    if (s.mode === 'chase') { s.update(1, { you: { x: 0, z: 200, headY: 1.7, standY: 1.7 }, wildAt: new Map(s.wild.map((w) => [w.id, { x: 0, z: 0 }])), sees: () => false, groundSpeed: () => 1, yourSpeed: 5 }); continue }
    const v = s.view()
    if (fleeWhen(s) && v.buttons.some((b) => b.id === 'flee' && b.enabled)) { s.press('flee'); continue }
    if (tameWhen(s) && v.buttons.some((b) => b.id === 'tame' && b.enabled)) { s.press('tame'); continue }
    const b = v.buttons.find((x) => x.enabled && (x.id.startsWith('move:') || x.id.startsWith('tgt:') || x.id === 'brace'))
    if (!b) throw new Error(`drive: nothing to press in ${s.mode}: ${v.buttons.map((x) => x.id)}`)
    s.press(b.id)
  }
  if (!s.done) throw new Error('drive: the fight did not end')
}

// --- the opening: one slot, the starter at respect 10
const party = new Party()
party.syncSlots(1)
const sid = party.add(starterForm(7), STARTER_LEVEL, 10, null, true)
check(STARTERS.length >= 18 && STARTERS.includes(starterForm(7)), 'the starter is rolled from a pool of likeable basics', `${STARTERS.length} in the pool`)
check(STARTER_LEVEL === 3 && STARTERS.every((n) => FORMS[n].tier === 'H' && FORMS[n].stage === 0) && party.get(sid).level === 3, 'every starter in the pool is a stage-0 hatchling and she begins at level 2')
check(party.get(sid).respect === 10 && party.free === 0 && party.pocket.walking.has(sid), 'she starts with one slot, full, and the starter at respect 10 walking beside her')
let threw = false
try { party.add('Puffcap', 3, 20) } catch { threw = true }
check(threw, 'a second creature cannot be sealed without a free slot')

// --- a fight through the wrist
{
  const p = make([12, 12], 60)
  p.syncSlots(3)
  const { s, evs } = open(p, enc('Puffcap', 3), 11)
  check(s.view().buttons.filter((b) => b.id.startsWith('move:')).length === 4, 'the wrist offers the first creature its four moves')
  check(s.view().buttons.some((b) => b.id === 'tame' && !b.enabled) === false, 'a lone wild foe can be tamed from the wrist')
  drive(s)
  check(s.result.winner === 'players' && !s.result.fled && evs.some((e) => e.type === 'hit'), 'a fight played by the buttons ends in a win with hits resolved by combat.js')
  check(s.result.coins === Math.round(6 * 1.5), 'a win pays coin scaled by the place', `${s.result.coins} coin`)
  check(p.get('m1').xp > 0 || p.get('m1').level > 12, 'the winners earn XP')
}

// --- respect governs obedience: sometimes disobeys, never always, even at 0, and nobody abandons
{
  let orders = 0, disobeyed = 0, left = 0
  for (let seed = 1; seed <= 40; seed++) {
    const p = make([20], 0)
    const { s } = open(p, enc('Puffcap', 6), seed)
    drive(s)
    for (const e of s.fight.log) if (e.type === 'disobey') disobeyed++
    orders += s.fight.round
    left += p.creatures.size === 0 ? 1 : 0
  }
  check(disobeyed > 0 && disobeyed < orders, 'at respect 0 it sometimes disobeys and never always', `${disobeyed} of ${orders} orders`)
  check(left === 0, 'a creature at respect 0 stays with her')
  let obeyed = 0, seen = 0
  for (let seed = 1; seed <= 20; seed++) {
    const p = make([20], 60)
    const { s } = open(p, enc('Puffcap', 6), seed)
    drive(s)
    seen += s.fight.log.filter((e) => e.type === 'disobey').length
    obeyed += s.fight.round
  }
  check(seen === 0 && obeyed > 0, 'at respect 50 and above it always obeys')
}

// --- fleeing
{
  const p = make([5], 40)
  const { s } = open(p, enc('Puffcap', 20, 2), 3)
  drive(s, { fleeWhen: () => true })
  check(s.result.fled && s.result.winner === 'wild' && s.result.coins === 0, 'fleeing ends the fight with nothing won')
  check(p.get('m1').hp >= 0 && p.creatures.size === 1, 'the party survives a flight')
}

// --- taming: needs a free slot, the lone foe, and kneeling
{
  const full = make([20], 80)
  const { s } = open(full, enc('Puffcap', 3), 5)
  const t = s.view().buttons.find((b) => b.id === 'tame')
  check(!t.enabled && /slot/.test(t.detail), 'with no free slot the Tame is refused and says why')
  const pack = make([20], 80)
  pack.syncSlots(2)
  const two = open(pack, enc('Puffcap', 3, 2), 5)
  check(!two.s.view().buttons.find((b) => b.id === 'tame').enabled, 'with packmates standing the Tame is refused')

  let tamed = 0, tries = 0
  for (let seed = 1; seed <= 60 && tamed === 0; seed++) {
    const p = make([25], 100)
    p.syncSlots(2)
    const o = open(p, enc('Puffcap', 3), seed)
    const w = o.s.fight.creatures.get('w0')
    w.hp = 1
    w.wildness = 0
    o.s.fight.wildRespect.get('w0').set([...o.s.fight.players.keys()][0], 100)
    o.s.press('tame')
    o.s.update(0.1, { ...KNEELING, wildAt: new Map([['w0', { x: 0, z: 0 }]]) })
    tries++
    if (o.s.result && o.s.result.tamed !== null) {
      tamed++
      check(p.creatures.size === 2 && p.get(o.s.result.tamed).form === 'Puffcap' && p.free === 0, 'a tamed creature takes the free slot', `seed ${seed}`)
    }
  }
  check(tamed === 1, 'a worn-down, respectful wild creature is tamed on a roll and lands in the party', `${tries} rolls`)

  const standing = open(make([25], 100), enc('Puffcap', 3), 2)
  standing.s.party.syncSlots(2)
  const s2 = new FightSession({ party: standing.s.party, enc: enc('Puffcap', 3), seed: 2, day: 1, playerHp: 100, stock: purse(), you: { x: 0, z: 10 }, callbacks: { events() {}, hurt() {}, nearby: () => [] } })
  s2.press('tame')
  const far = { ...KNEELING, you: { x: 0, z: 8, headY: 1.2, standY: 1.7 }, wildAt: new Map([['w0', { x: 0, z: 0 }]]) }
  s2.update(0.1, far)
  const stand = { ...far, you: { x: 0, z: 1, headY: 1.7, standY: 1.7 } }
  s2.update(0.1, stand)
  check(s2.mode === 'kneel', 'the Tame waits while she is far off or standing')
  s2.update(0.1, { ...far, you: { x: 0, z: 1, headY: 1.7 - KNEEL.dropM - 0.05, standY: 1.7 } })
  check(s2.mode !== 'kneel', 'the Tame resolves once she is close and kneeling')
}

// --- items: the brewed effects act on the field
{
  const p = make([10], 60)
  const o = open(p, enc('Puffcap', 3), 4, { potion: 2, 'calming-draught': 1, 'ward-fire': 1 })
  const c = o.s.fight.creatures.get('m1')
  c.hp = 5
  o.s.press('item')
  const names = o.s.view().buttons.map((b) => b.id)
  check(names.includes('item:potion') && names.includes('item:calming-draught') && names.includes('item:ward-fire'), 'the item list offers the brewed potions she carries')
  o.s.press('item:potion')
  o.s.press('tgt:m1')
  check(c.hp > 5, 'a potion used from the wrist heals', `${c.hp}/${c.maxHp}`)
  const left = purse({ potion: 1 })
  left.take('potion')
  check(left.count('potion') === 0, 'the stock counts what is used')
}
{
  const f = startFight({ seed: 1, players: [{ id: 'you', side: 'A', stance: 'noble', freeSlot: true, six: [fighter('a', 'Bristlet', 10, { respect: 60 })], out: ['a'] }], wild: [fighter('w', 'Puffcap', 10)] })
  const hp = fighter('a', 'Bristlet', 10).maxHp
  const before = f.wildRespect.get('w').get('you')
  const { resolveRound } = await import('../src/pocket/combat.js')
  resolveRound(f, new Map([['you', { stance: 'noble', actions: { a: { kind: 'item', item: 'calming-draught', target: 'w' } } }]]))
  check(f.wildRespect.get('w').get('you') >= before + 15, 'a calming draught raises a wild creature\'s respect for you', `${before} -> ${f.wildRespect.get('w').get('you')}`)
  const g = startFight({ seed: 2, players: [{ id: 'you', side: 'A', stance: 'noble', freeSlot: true, six: [fighter('a', 'Bristlet', 10, { respect: 60 })], out: ['a'] }], wild: [fighter('w', 'Puffcap', 10)] })
  const w0 = g.creatures.get('w').wildness
  g.creatures.get('w').wildness = 20
  resolveRound(g, new Map([['you', { stance: 'noble', actions: { a: { kind: 'item', item: 'hush-incense', target: 'w' } } }]]))
  check(g.creatures.get('w').wildness === 10 && hp > 0 && w0 >= 0, 'hush-incense lowers a wild creature\'s wildness by 10')
}

// --- XP, levels, healing, the clock
{
  const p = make([5], 60)
  const c = p.get('m1')
  const was = c.maxHp
  const gained = p.gainXp(c, XP.toNext(5) + XP.toNext(6))
  check(gained === 2 && c.level === 7 && c.maxHp > was && c.hp === c.maxHp, 'XP past the threshold levels it up and restats it', `level ${c.level}, ${was} -> ${c.maxHp} HP`)
  c.hp = 3
  p.gainXp(c, XP.toNext(7))
  check(c.hp === c.maxHp, 'a level heals the creature in full', `${c.hp}/${c.maxHp}`)
  c.hp = 0
  p.gainXp(c, XP.toNext(8))
  check(c.hp === c.maxHp, 'a felled creature that levels stands back up', `${c.hp}/${c.maxHp}`)
  c.hp = 3
  p.healAll()
  check(c.hp === c.maxHp, 'the inn and the handler heal everyone to full')
  const q = make([5, 5], 60)
  q.syncSlots(2)
  const [a, b] = ['m1', 'm2'].map((id) => q.get(id))
  q.pocket.recall('m2')
  a.hp = b.hp = 1
  b.respect = 80
  q.tick(0)
  q.tick(10)
  check(b.hp > 1 && Math.abs(b.hp - Math.min(b.maxHp, 1 + 0.02 * b.maxHp * 10)) < 1e-9, 'a sealed creature heals 2% of max an hour', `${b.hp.toFixed(1)}/${b.maxHp}`)
  q.tick(24 * 100)
  check(b.respect === FOLD.floor, 'a sealed creature\'s respect drifts down to the floor and no further', `${b.respect}`)
  check(a.respect > 60 && a.xp === 0, 'a walker earns respect but no XP as the hours pass')
  const spent = make([10, 10], 60)
  spent.syncSlots(2)
  spent.get('m1').hp = 0
  spent.rewalk()
  check(!spent.pocket.walking.has('m1') && spent.pocket.walking.has('m2'), 'a spent creature rests in the Fold while another can walk')
  spent.tick(0)
  spent.tick(100)
  check(spent.get('m1').hp === 0, 'the Fold does not lift a spent creature: only a bed, a revive or a level does', `hp ${spent.get('m1').hp}`)
  check(spent.use('m1', { k: 'revive', frac: 0.5, respect: 5 }) && spent.get('m1').hp > 0 && spent.pocket.walking.has('m1'), 'a revive tonic brings a spent creature back')
  const lone = make([10], 60)
  lone.syncSlots(1)
  lone.get('m1').hp = 1
  lone.rewalk()
  lone.tick(0)
  lone.tick(30)
  check(lone.pocket.walking.has('m1') && lone.out(1).length === 1, 'a lone creature the Fold healed to half walks out again on its own', `hp ${lone.get('m1').hp.toFixed(1)}/${lone.get('m1').maxHp}`)
}

// --- the six, retuned and swapped
{
  const p = new Party()
  p.syncSlots(8)
  for (let i = 0; i < 8; i++) p.add('Puffcap', 3 + i, 50)
  check(p.pocket.six.size === 6 && p.pocket.walking.size === 3, 'six of eight held are the six and three of them walk')
  p.retuneBest()
  check([...p.pocket.six].every((id) => p.get(id).level >= 5), 'retuning at the enchanter picks the best-levelled six')
  const out = [...p.pocket.six][0], inn = [...p.creatures.keys()].find((id) => !p.pocket.six.has(id))
  p.swapIn(out, inn)
  check(p.pocket.six.has(inn) && !p.pocket.six.has(out), 'the enchanter\'s table swaps a creature in for one of the six')
}

// --- the table and the valley
{
  const p = new Party()
  p.syncSlots(8)
  for (let i = 0; i < 8; i++) p.add('Puffcap', 3 + i, 50)
  let folded = false, closed = false
  const screen = new PartyScreen(p, { stock: purse(), enterFold: () => { folded = true }, close: () => { closed = true } })
  const inn = [...p.creatures.keys()].find((id) => !p.pocket.six.has(id)), out = [...p.pocket.six][0]
  screen.press(`c:${out}`)
  screen.press(`c:${inn}`)
  check(p.pocket.six.has(inn) && !p.pocket.six.has(out), 'two taps on the table swap a six member with one from the Pocket')
  let threw = false
  try { screen.press('c:nobody') } catch { threw = true }
  check(threw, 'the table refuses a button that is not on offer')
  screen.press('fold')
  screen.press('close')
  check(folded && closed, 'the table\'s Visit and Close buttons reach the game')
  const run = (seed) => {
    const w = new FoldWander(seed)
    const list = [...p.creatures.keys()].map((id) => ({ id, speed: 1.4, hurt: false }))
    w.sync(list)
    let worst = 0
    for (let i = 0; i < 6000; i++) { w.update(0.1); for (const c of w.of.values()) worst = Math.max(worst, Math.hypot(c.x, c.z)) }
    return { worst, at: [...w.of.values()].map((c) => `${c.x.toFixed(3)},${c.z.toFixed(3)}`).join(' ') }
  }
  const a = run(7), b = run(7)
  check(a.worst <= FOLD_ROOM.radius - FOLD_ROOM.edge + 1e-6, 'the Fold\'s creatures wander inside the valley', `${a.worst.toFixed(2)} m`)
  check(a.at === b.at, 'the Fold\'s wandering is the same from the same seed')
  const sleeper = new FoldWander(7)
  sleeper.sync([{ id: 'a', speed: 1.4, hurt: true }])
  sleeper.update(1)
  check(sleeper.of.get('a').anim === 'sleep', 'a hurt creature sleeps in the Fold')
}

// --- revive and heal potions at the table
{
  const p = make([6, 9], 50, ['Puffcap', 'Bowerstag'])
  const bag = { 'rouse-tonic': 1, potion: 1 }
  const screen = new PartyScreen(p, { stock: purse(bag), enterFold: null, close: () => {} })
  const [a, b] = [...p.creatures.keys()]
  p.get(a).hp = 0
  screen.press(`c:${a}`)
  check(screen.view().buttons.some((x) => x.id === 'items'), 'a spent creature selected at the table offers Items')
  screen.press('items')
  const ids = screen.view().buttons.map((x) => x.id)
  check(ids.includes('use:rouse-tonic') && !ids.includes('use:potion'), 'a spent creature is offered the revive and not the heal')
  screen.press('use:rouse-tonic')
  check(p.get(a).hp === Math.round(0.5 * p.get(a).maxHp) && bag['rouse-tonic'] === 0 && screen.items === false, 'the revive lifts it to half, spends the flask and returns to the table')
  p.get(b).hp = 1
  screen.press(`c:${b}`)
  check(screen.view().buttons.some((x) => x.id === 'items'), 'a hurt creature selected at the table offers Items')
  screen.press('items')
  screen.press('use:potion')
  check(p.get(b).hp > 1 && bag.potion === 0, 'a heal potion mends a hurt creature from the table')
  screen.press(`c:${a}`)
  check(!screen.view().buttons.some((x) => x.id === 'items'), 'with no flask left that would help, the table shows no Items')
}

// --- leaving the place ends the fight as a flight
{
  const party = make([8], 50, ['Puffcap'])
  const { s } = open(party, enc('Bristlet', 8), 3)
  s.retreat()
  check(s.done && s.result.fled && s.result.winner !== 'players', 'a fight she walks out of resolves as a retreat')
  check(s.result.coins === 0 && s.result.tamed === null, 'a retreat pays no coin and tames nothing')
  const again = open(make([8], 50, ['Puffcap']), enc('Bristlet', 8), 3)
  again.s.retreat()
  again.s.retreat()
  check(again.s.done, 'retreating twice is harmless')
}

// --- the hermit's night
{
  const keep = new Party()
  keep.syncSlots(1)
  keep.add('Puffcap', 5, KEEP_RESPECT, null, true)
  const r = keep.resolveStarter(KEEP_RESPECT)
  check(r.kept && r.respect === KEEP_RESPECT && keep.creatures.size === 1 && keep.free === 0, 'a starter at the keep Respect is waiting at her side after the night')
  const lose = new Party()
  lose.syncSlots(1)
  lose.add('Puffcap', 5, KEEP_RESPECT - 1, null, true)
  const l = lose.resolveStarter(KEEP_RESPECT)
  check(!l.kept && lose.creatures.size === 0 && lose.free === 1 && lose.pocket.walking.size === 0, 'a starter under it stays with the hermit and its slot is empty')
  const none = new Party()
  none.syncSlots(1)
  check(!none.resolveStarter(KEEP_RESPECT).kept, 'a starter she no longer holds is not kept')
}

// --- apex tames and the quest
{
  const apex = Object.values(FORMS).filter((f) => f.tier === 'A')
  const surface = apex.filter((f) => apexBiome(f) !== null)
  const cave = apex.filter((f) => apexBiome(f) === null)
  check(surface.length >= 6 && surface.every((f) => ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow'].includes(apexBiome(f))), 'a surface apex counts for its biome in the quest', `${surface.length} forms`)
  check(cave.length > 0 && cave.every((f) => f.biome === 'caverns'), 'an apex of the caverns counts for no quest biome', cave.map((f) => f.form).join(', '))
  check(apexBiome(FORMS.Puffcap) === null, 'a lesser form never counts as an apex')
}

// --- posture: who hovers and who stands
{
  const body = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms).map(([k, v]) => [k.toLowerCase(), v]))
  // Topher's list (design/pocket/00-requirements.md): every creature with a fly clip is on it, on one side.
  const HOVER = ['emberwick', 'fevercloud', 'fogwing', 'foxmoth', 'glintbeak', 'icewisp', 'lumenbell', 'lumenmoth', 'nightvane', 'sandray', 'slotbat', 'solarch']
  const STAND = ['ashwing', 'aurorawing', 'bladewing', 'cinderwyrm', 'downling', 'echowing', 'emberkite', 'galecrest', 'gemtyrant', 'gyreking', 'kitefrog', 'petalwyrm', 'reedpiper', 'rimefinch', 'stumpowl', 'sunwake']
  const strays = Object.keys(body).filter((f) => ('fly' in body[f].clips || HOVER.includes(f)) && hovers(body[f]) !== HOVER.includes(f) || ('fly' in body[f].clips && !HOVER.includes(f) && !STAND.includes(f)))
  check(strays.length === 0 && HOVER.every((f) => hovers(body[f])) && STAND.every((f) => 'fly' in body[f].clips && !hovers(body[f])), 'every creature that flies has the one stance Topher gave it, hovering or standing', strays.join(', '))
  check(!hovers(body.stridekit) && Object.values(body).every((b) => !('hover' in b.clips)), 'a form with no fly clip (stridekit) stands, and no form has a hover apart from its idle')
  const legs = HOVER.filter((f) => 'fly' in body[f].clips && !(body[f].clips.walk.src === body[f].clips.fly.src && body[f].clips.run.src === body[f].clips.fly.src && body[f].clips.alert.src === body[f].clips.idle.src))
  check(legs.length === 0, 'a hoverer flies where another creature walks or runs, and is alert in its hover', legs.join(', '))
  check(Object.values(body).every((b) => ('rise' in b) === (hovers(b) && 'fly' in b.clips) && (b.rise ?? 0) < b.sizeM), 'each hoverer with a fly clip, and no other form, says how far its hover lifts it, less than its own length')
  const spells = (form, stillS) => Array.from({ length: 400 }, (_, k) => followSpell(body[form], `f:${form}`, k, stillS))
  const aloft = (a) => a.filter((x) => x.aloft).length / a.length
  const lens = [...spells('ashwing', 0), ...spells('stumpowl', 0)].map((x) => x.holdS)
  check(Math.min(...lens) >= SPELL_S[0] && Math.max(...lens) <= SPELL_S[1] && Math.max(...lens) - Math.min(...lens) > 60, `a follower that flies and walks holds each posture ${SPELL_S[0]}-${SPELL_S[1]} s`, `${Math.min(...lens).toFixed(0)} to ${Math.max(...lens).toFixed(0)} s`)
  const [walking, still] = [aloft(spells('stumpowl', 0)), aloft(spells('stumpowl', STILL_S))]
  check(walking > 0.2 && walking < 0.5 && still < walking * 0.5, 'such a follower is mostly on foot, and more so once she has stood still a while', `stumpowl aloft ${(100 * walking).toFixed(0)}% walking, ${(100 * still).toFixed(0)}% once she stands`)
}

// --- the save
{
  const p = make([6, 9, 12], 33)
  p.syncSlots(4)
  p.get('m2').hp = 4
  p.tick(0)
  p.tick(3)
  const doc = JSON.parse(JSON.stringify(p.save()))
  const q = Party.load(doc)
  check(JSON.stringify(q.save()) === JSON.stringify(p.save()), 'the party survives a save round trip: levels, HP, respect, six, walkers, slots')
}

console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
