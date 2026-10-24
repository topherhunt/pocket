// The save migration for procedural town names (design/pocket/systems/town-names.md): saves written before version 1 hold quest text that names towns with the retired TalkWorld generator, frozen here. Three-free.
import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'

/** The town-name version a save carries: `PocketHost.save()` writes it as `townNames`. */
export const TOWN_NAMES_VERSION = 1

const HEAD = ['Brack', 'Ost', 'Hollin', 'Gray', 'Ash', 'Thorn', 'Elder', 'Fenn', 'Kettle', 'Mire', 'Wolf', 'Stone', 'Birch', 'Raven', 'Cold', 'Haw']
const TAIL = ['water', 'ry', 'stead', 'by', 'ford', 'mere', 'holt', 'wick', 'dale', 'fell', 'heim', 'vik', 'ness', 'garth']

/** The retired name of town `index`. */
export function retiredTownName(seed, index) {
  const rand = mulberry32(hash32(seed, 7101, index))
  const pick = (list) => list[(rand() * list.length) | 0]
  const head = pick(HEAD)
  let tail = pick(TAIL)
  if (head.toLowerCase().endsWith(tail[0])) tail = TAIL[(TAIL.indexOf(tail) + 1) % TAIL.length]
  return head + tail
}

/** The saved quests text `text` with every retired town name replaced by `names[index]`, in one pass so a new name that equals another town's retired one is left alone. */
export function migrateTownNames(text, seed, names) {
  const to = new Map(names.map((n, i) => [retiredTownName(seed, i), n]))
  const pattern = new RegExp(`\\b(${[...to.keys()].join('|')})\\b`, 'g')
  return text.replace(pattern, (old) => to.get(old))
}
