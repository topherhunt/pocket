// Holds src/pocket/pocket.js to design/pocket/systems/pocket.md.
//
//   node scripts/check-pocket-pocket.mjs

import { Pocket, SIX, enchanterCap, foldHeal, retuneFee, slotPrice } from '../src/pocket/pocket.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => {
  try { fn() } catch { return true }
  return false
}

check(slotPrice(3) === 10 && slotPrice(30) === 145 && slotPrice(150) === 745, 'slots 3, 30 and 150 cost 10, 145 and 745')
let total = 0
for (let n = 3; n <= 150; n++) total += slotPrice(n)
check(Math.abs(total - 55900) < 100, 'all 148 slots cost about 55,900 coin', `${total}`)
check(enchanterCap(0) === 5 && enchanterCap(3) === 20, 'an enchanter adds 5, and 5 more per relic studied')

const p = new Pocket()
p.seal('starter', 'Greypup')
check(p.slots === 2 && p.free === 1 && p.six.has('starter'), 'a new Pocket has two slots; the starter fills one and joins the six')
p.seal('second', 'Sproutfawn')
check(p.free === 0, 'a second creature fits before any enchanter')
check(throws(() => p.seal('wolf', 'Greypup')),'with no free slot, nothing more can be sealed')

const town = { sold: 0, relics: 0 }
const paid = []
for (let i = 0; i < 5; i++) paid.push(p.buySlot(town))
check(paid.join() === '10,15,20,25,30', 'one town sells five slots at the rising price', paid.join())
check(throws(() => p.buySlot(town)), 'a sixth from the same enchanter is refused')
town.relics = 1
check(p.buySlot(town) === 35, 'a relic studied lets that enchanter sell five more')

for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) p.seal(id, 'Bristlet')
check(p.six.size === SIX && !p.six.has('f') && p.tamed.has('f'), 'a seventh creature is tamed but sealed untuned')
check(throws(() => p.retune(['a', 'b', 'c', 'd', 'e', 'f', 'starter'])), 'retuning to seven throws')
check(throws(() => p.retune(['ghost'])), 'retuning to an untamed creature throws')

check(p.callOut('a') && p.callOut('b') && p.callOut('c'), 'three of the six can walk beside you')
check(p.callOut('d') === false, 'a fourth can\'t')
check(throws(() => p.callOut('f')), 'one outside the six can\'t come out at all')
p.retune(['b', 'c', 'd', 'e', 'f', 'starter'])
check(!p.walking.has('a') && p.walking.has('b'), 'retuning a walker out of the six sends it back')

p.release('b')
check(!p.tamed.has('b') && !p.six.has('b') && !p.walking.has('b') && p.free === 1, 'release frees the slot and takes it out of the six')

p.evolved('starter', 'Duskmane')
check(p.held().has('Greypup') && p.held().has('Duskmane'), 'an evolved creature still counts for the form it was')
check(throws(() => p.seal('starter2')), 'sealing without a form throws')

check(foldHeal(1, 100, 25) === 51 && foldHeal(0, 100, 25) === 0, 'a worn creature heals back half its health in 25 in-game hours sealed, a spent one not at all')
check(foldHeal(90, 100, 24) === 100, 'Fold healing stops at its maximum')

const fees = Array.from({ length: 2000 }, (_, i) => retuneFee(i * 7919 + 13))
const charging = fees.filter((f) => f > 0)
check(Math.abs(charging.length / fees.length - 0.5) < 0.05, 'about half the enchanters charge to retune', `${charging.length} of ${fees.length}`)
check(charging.every((f) => Number.isInteger(f) && f >= 5 && f <= 10), 'a charging enchanter asks 5-10 coin')
check(new Set(charging).size === 6, 'every price from 5 to 10 turns up', [...new Set(charging)].sort().join())
check(retuneFee(4242) === retuneFee(4242), 'an enchanter\'s fee is fixed by its seed')

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
