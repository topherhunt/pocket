// Holds src/pocket/netplay.js to design/pocket/systems/netplay.md.
//
//   node scripts/check-pocket-netplay.mjs

import { readFileSync } from 'node:fs'

import { CHALLENGE_M, DRAW_CHANCE, DRAW_M, DROP_S, INVITE_M, PER_SIDE, REARM_M, ROUND_S, authority, drawIn, drawRoll, sendCaps, invited, lockRound, tameOrder } from '../src/pocket/netplay.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => {
  try { fn() } catch { return true }
  return false
}

const doc = readFileSync(new URL('../design/pocket/systems/netplay.md', import.meta.url), 'utf8')
check(doc.includes(`within **${INVITE_M} m**`) && doc.includes(`more than ${REARM_M} m away`) && doc.includes(`within ${CHALLENGE_M} m`), 'the invitation, re-arm and challenge distances match the doc')
check(doc.includes(`locks **${ROUND_S} s**`) && doc.includes(`no message for ${DROP_S} s`) && PER_SIDE === 3 && doc.includes('Up to three players a side'), 'the round clock, drop time and side size match the doc')

check(doc.includes(`within **${DRAW_M} m**`), 'the draw-in radius matches the doc')
check(drawIn(0.49, 1, 4) === 1 && drawIn(0.5, 1, 4) === 0, 'a joiner draws one wild creature in when the roll falls under 50%, not at it')
check(drawIn(0.1, 1, 0) === 0, 'with nothing near, they got lucky')
check(drawIn(0.1, 3, 5) === 0 && drawIn(0.1, 2, 5) === 1, 'never more than three wild')
{
  const rolls = Array.from({ length: 4000 }, (_, k) => drawRoll(k, 1))
  const hits = rolls.filter((r) => r < DRAW_CHANCE).length
  check(rolls.every((r) => r >= 0 && r < 1) && hits > 1800 && hits < 2200, 'the draw-in roll is uniform, about half of seeds hit', `${hits} of 4000`)
  check(drawRoll(77, 1) === drawRoll(77, 1) && new Set([1, 2, 3].map((k) => drawRoll(77, k))).size === 3, 'the roll is a pure function of the seed and the join count, a fresh one for each joiner')
}
check(sendCaps(2, 2).join() === '1,1' && sendCaps(1, 3).join() === '3', 'two players on two wild send one each; alone on three, three')
check(sendCaps(2, 1).join() === '1,1' && sendCaps(2, 3).join() === '2,1', 'every player has one out; the rest split')

const near = { dist: 12, inFight: false, declined: false, sideFull: false }
check(invited(near), 'a player 12 m from a fight is invited')
check(!invited({ ...near, dist: 16 }), 'not at 16 m')
check(!invited({ ...near, inFight: true }) && !invited({ ...near, declined: true }) && !invited({ ...near, sideFull: true }), 'not while in a fight, after declining, or when the side is full')

const picks = new Map([['a', ['bite']]])
check(lockRound(['a'], new Map(), 600) === null, 'alone, a round waits for you as long as you like')
check(lockRound(['a', 'b'], picks, ROUND_S - 1) === null, 'together, a round waits for a late player until the clock')
const locked = lockRound(['a', 'b'], picks, ROUND_S)
check(locked.get('b') === 'hold' && locked.get('a')[0] === 'bite', 'at the clock, the late player Holds and the others\' picks stand')
check(lockRound(['a', 'b'], new Map([...picks, ['b', ['claw']]]), 0).size === 2, 'a round resolves as soon as every pick is in')
check(throws(() => lockRound([], picks, 0)), 'a fight with no players throws')

const respect = { a: 40, b: 70, c: 40 }
const order = tameOrder(['a', 'b', 'c'], (p) => respect[p], (p) => ({ a: 0.9, b: 0.5, c: 0.1 })[p])
check(order.join() === 'b,c,a', 'the most respected tamer goes first, and ties break on the seeded roll', order.join())

check(authority(7, [3, 7, 9]) === 7, 'the host is the authority while present')
check(authority(7, [9, 3]) === 3, 'once the host drops, the lowest remaining client id')
check(throws(() => authority(7, [])), 'a fight with no one left throws')

console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
