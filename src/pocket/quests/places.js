// The scripted speakers at the places of the main line (design/pocket/quests/engine.md, Client triggers): the survivor (survivor.js), the hut's diary (diary.js), one at each nonhuman settlement and the hermit at his hearth. `open` is what a speaker says on being hailed, `choose` what an option does. Each returns `{ text, options, events, trust, take, flags, night }`: the main-line events to record, trust acts to log (`people` names whose nearest settlement hears it), items to take from the purse, flags to set and whether the night passes. Pure; PocketHost applies it.

import { PHRASEBOOKS, TIERS } from '../language.js'
import { WARM, band } from '../trust.js'
import { TRADES } from '../items/loot.js'
import { PIECE_TIER } from './main.js'
import { openSurvivor, chooseSurvivor } from './survivor.js'
import { openDiary, chooseDiary } from './diary.js'

/** What each people accepts as a gift. */
export const GIFTS = { leafkin: TRADES.leafkin.wants, windsworn: ['juniper-berry'], mirefolk: ['pitcher-nectar'], bonewardens: TRADES.bonewardens.wants, rememberers: ['frostbell'] }
/** The one item that eases each leader's crisis (the Bonewardens have none). */
export const REMEDY = { leafkin: 'moonbell', windsworn: 'aerie-down', mirefolk: 'mangrove-moss', rememberers: 'glacier-lichen' }
/** Gifts after which a people's speaker vouches for her. */
export const FRIEND_GIFTS = 2
export const VOUCHES_BELOW = 5

const CRISIS = {
  leafkin: 'The great ring of mushrooms is sickening. Something sweet and blue might ease it: a moonbell.',
  windsworn: 'A trapper is sealing wild things in the canyon, and the passes may close to you all. The eldest sleeps badly. Soft aerie down helps.',
  mirefolk: 'The apex clutches fail, more each year. The eldest breeds on in silence. Fresh mangrove moss calms the nests.',
  rememberers: 'The strain you let through shakes the cities below. Glacier lichen is the one thing that quiets it.',
}
const STORY = {
  leafkin: 'the song of the sky that bled, sung once a year at the ring',
  windsworn: 'the seep map painted on the inner roost wall',
  mirefolk: 'the stud-cords, knotted records of thinning lines',
  bonewardens: 'the carving on the wardens\' bones: they died of the binding, and the seal was a sacrifice, not a lock',
  rememberers: 'the whole of it, told plainly: who made the keystone, and what it cost',
}
/** What the wise say of the Vault before it is opened: they promise it ends the dark. The hall corrects them (`REVEAL`). */
const VAULT_HINT = {
  leafkin: 'Our eldest dreams of a shut door in the snow. "The one who opens it can wake the land," she says. "Open it, and the dark is done."',
  windsworn: 'The old fliers say the Builders left a door high in the snow. "Whoever has the six apexes\' trust can open it. What waits inside will heal everything."',
  mirefolk: 'The stud-cords end at a door in the snow. "It is meant for hands like yours," says the eldest. "Open it and the sickness lifts."',
  bonewardens: 'The wardens\' carvings end at a sealed door. "A stranger who can open it will undo what we could only hold. That is all the carvings say."',
  rememberers: 'Below, the old ones whisper that the Vault answers only to the one who can hear us. "Open it, and the dark will be healed."',
  hermit: '"There is a door in the snow that the Builders shut," he says. "You have the hands for it. Open it, and all this will mend. I would stake my life."',
}
const REVEAL = 'It is warm, and heavier than it looks. Something far below the floor goes quiet as you lift it. Then the pillars speak, in the Builders\' own hand, and you read them: the door was never the cure. The Vault only holds the well. The dark is seeds, loosed across the land, each held by a Guardian. Go back out, break the Guardians, carry the seeds here and pour them into the well, until every zone is clean. Opening the door was only the beginning.'
const STAND = { hostile: 'They glare at you.', cold: 'They keep well away.', wary: 'They watch you, not unkindly.', warm: 'They greet you as someone known.', trusted: 'They greet you as kin.', confidant: 'They greet you as kin.', sworn: 'They greet you as kin.' }
const HEARD = { none: 'You understand none of it.', basic: 'You follow a few simple words.', advanced: 'You follow most of it.', fluent: 'You follow every word.' }

const reply = (text, options = []) => ({ text, options, events: [], trust: [], take: [], flags: [], night: false, deposit: null })
const rank = (tier) => (tier === null ? -1 : TIERS.indexOf(tier))
const isWarm = (st, p) => st.standing[p] >= WARM
const gifts = (st, p) => [...st.flags].filter((f) => f.startsWith(`gift:${p}:`)).length
const nice = (item) => item.replace(/-/g, ' ')

/** The tier of `p`'s tongue she has been taught or has a book of, or null. */
const nextBook = (st, p) => PHRASEBOOKS[p].find((t) => !st.main.facts.books[p].includes(t)) ?? null

function peopleOptions(spk, st) {
  const p = spk.people, f = st.main.facts, done = st.main.done
  const opts = []
  const book = nextBook(st, p)
  if (f.gap[p] && book !== null && (book === 'basic' || isWarm(st, p))) opts.push({ id: 'book', label: 'Look for writing' })
  for (const item of GIFTS[p]) if ((st.held[item] ?? 0) > 0) opts.push({ id: `gift:${item}`, label: `Give ${nice(item)}` })
  if (`${p}.warm` in done && !f.leader[p]) opts.push({ id: 'leader', label: 'See the leader' })
  if (f.leader[p]) {
    if (p === 'bonewardens') {
      if (!f.pieces.includes(p)) opts.push({ id: 'story', label: 'Read the carvings' })
      else if (!f.consent) opts.push({ id: 'testimony', label: 'Lay the pieces' })
    } else if (!f.crisis[p]) {
      opts.push({ id: 'crisis', label: 'Ask what ails them' })
      if ((st.held[REMEDY[p]] ?? 0) > 0) opts.push({ id: 'remedy', label: `Give ${nice(REMEDY[p])}` })
    } else if (!f.pieces.includes(p)) opts.push({ id: 'story', label: 'Hear the old story' })
  }
  if (p === 'rememberers') {
    if (f.keystone && f.pieces.includes(p) && f.bound === null) for (const b of f.apexes) opts.push({ id: `mend:${b}`, label: `Bind the ${b} apex` })
  }
  return opts
}

function openPeople(spk, st) {
  const p = spk.people, f = st.main.facts
  if (p === 'rememberers' && !('door.open' in st.main.done)) return reply(`Black stone, cord and tablet ring a sealed shaft. Nothing answers from below. ${VAULT_HINT.rememberers}`)
  const tier = st.tier(p)
  const hint = f.leader[p] && !('door.open' in st.main.done) ? ` ${VAULT_HINT[p]}` : ''
  const r = reply(`${spk.name} of ${spk.home} speaks to you. ${HEARD[tier ?? 'none']} ${STAND[band(st.standing[p]).name]}${hint}`, peopleOptions(spk, st))
  // The hermit's lessons give her the Rememberers' tongue early, but hearing it spoken is still the gap beat.
  if ((tier === null || p === 'rememberers') && !f.gap[p]) r.events.push({ type: 'language-gap', people: p })
  return r
}

function choosePeople(spk, st, id) {
  const p = spk.people, f = st.main.facts
  const r = reply('', [])
  const [kind, arg] = id.split(':')
  const said = (text) => { r.text = text }
  switch (kind) {
    case 'book': {
      const tier = nextBook(st, p)
      r.events.push({ type: 'phrasebook-found', people: p, tier })
      said(`In a hut you find a worn phrasebook of their words, ${tier} pages. You take it.`)
      break
    }
    case 'gift': {
      if (!GIFTS[p].includes(arg)) throw new Error(`places: ${p} take no ${arg}`)
      const n = gifts(st, p) + 1
      r.take.push(arg)
      r.trust.push({ act: 'gift', people: p })
      r.flags.push(`gift:${p}:${n}`)
      said(`${spk.name} takes the ${nice(arg)} and turns it over, pleased.`)
      if (n === FRIEND_GIFTS && p !== 'rememberers' && !f.friend[p]) {
        r.events.push({ type: 'befriended', people: p })
        r.trust.push({ act: 'vouch', people: p })
        r.text += ' "I will speak for you."'
      }
      break
    }
    case 'leader':
      r.events.push({ type: 'leader-met', people: p })
      said(`${spk.name} walks you to the leader, who sees you at last.`)
      break
    case 'crisis':
      said(CRISIS[p])
      break
    case 'remedy':
      r.take.push(REMEDY[p])
      r.events.push({ type: 'crisis-solved', people: p })
      r.trust.push({ act: 'help', people: p })
      said(`The ${nice(REMEDY[p])} works. The leader is in your debt.`)
      break
    case 'story': {
      const tier = st.tier(p)
      r.events.push({ type: 'piece', people: p, tier })
      said(rank(tier) >= rank(PIECE_TIER[p]) ? `You hear ${STORY[p]}, and you understand it.` : `They tell it, but you understand too little to keep it. Come back knowing more of their words.`)
      break
    }
    case 'mend':
      r.events.push({ type: 'mended', apex: arg })
      said(`With the dark sealed, you set the keystone against the ${arg} apex's seal at last. The strain stills, and the cities below are quiet.`)
      break
    case 'testimony': {
      const others = f.pieces.filter((x) => x !== 'bonewardens').length
      r.events.push({ type: 'testimony' })
      said(others >= 3 ? 'The eldest hears every piece laid beside theirs, and is silent a long while. Then: consent.' : `The eldest hears you out. "You hold ${others} pieces besides ours. It is not enough." They refuse.`)
      break
    }
    default:
      throw new Error(`places: ${spk.id} has no option ${id}`)
  }
  r.options = []
  return r
}

/** The seed well in the Vault hall: names the zones left, takes the seeds she carries (`st.carried`, zone ids; `st.healed` how many zones are healed of `st.zones`). It takes nothing until the keystone has told her what it is for. */
function openVault(st) {
  const left = st.zones - st.healed
  if (!st.main.facts.keystone) return reply('A black basin of still water sits in the hall. It does not stir for you yet.')
  const state = left === 0 ? 'The well is still; the dark has gone from every zone.' : `The well still hungers: ${left} of ${st.zones} dark places remain.`
  const r = reply(`The basin brims with pale light. ${state}`)
  for (const z of st.carried) r.options.push({ id: `deposit:${z}`, label: `Pour in the ${z} seed` })
  return r
}

function chooseVault(st, id) {
  const [kind, arg] = id.split(':')
  if (kind !== 'deposit' || !st.carried.includes(arg)) throw new Error(`places: the Vault well has no option ${id}`)
  const r = reply('The seed sinks into the well and the light climbs. Far off, the dark lets go of the ground.')
  r.deposit = arg
  return r
}

/** The hall's ledge, where the keystone lies: touching it is finding it. */
function openKeystone(st) {
  const { done, facts: f } = st.main
  if (!('door.open' in done)) return reply('The hall is dark and the ledge bare.')
  if (!f.keystone) return reply('On a ledge of black stone lies the keystone, humming, as the Rememberers said.', [{ id: 'touch', label: 'Take the keystone' }])
  return reply('The ledge is empty. The keystone is in your keeping. The seeds go into the well.')
}

function chooseKeystone(st, id) {
  if (id !== 'touch') throw new Error(`places: the keystone has no option ${id}`)
  const r = reply(REVEAL)
  r.events.push({ type: 'keystone-found' })
  return r
}

const HERMIT_TOLD = { plain: 'You tell it plainly. He listens with his eyes shut.', kind: 'You tell it gently, and leave out the cold. He nods as if he knew.', lie: 'You tell him it was quick. He looks at you a long time, and lets you.' }

function openHermit(st) {
  const f = st.main.facts, done = st.main.done
  if (!('ship.village' in done)) return reply('An old man looks you over from his door and does not ask you in. "No. Whatever it is, no."')
  if (f.kept === null) {
    if (!st.flags.has('hermit-told')) {
      const r = reply('Your creature slips past your legs and runs to him. He kneels, unsurprised, a faint violet in his eyes. "That one is mine to know. Tell me how it happened."', [{ id: 'told:plain', label: 'Plainly' }, { id: 'told:kind', label: 'Kindly' }, { id: 'told:lie', label: 'A kind lie' }])
      r.events.push({ type: 'hermit-met' })
      return r
    }
    return reply('"Leave it with me tonight. Sleep by my fire. In the morning we will see what it chooses."', [{ id: 'sleep', label: 'Sleep by his fire' }])
  }
  const opts = []
  const taught = st.tier('rememberers')
  if (rank(taught) < TIERS.length - 1) opts.push({ id: 'lesson', label: 'Learn their words' })
  if ('door.open' in done && !f.friend.rememberers) opts.push({ id: 'below', label: 'Go below together' })
  const head = f.kept ? 'Your creature waits at your side. "It was mine, and now it is yours."' : 'Your creature stays by his fire. "It has chosen to stay with me. Go well."'
  return reply(`${head} "You brought my son home."${'door.open' in done ? '' : ` ${VAULT_HINT.hermit}`}`, opts)
}

function chooseHermit(st, id) {
  const r = reply('', [])
  const [kind, arg] = id.split(':')
  switch (kind) {
    case 'told':
      if (!(arg in HERMIT_TOLD)) throw new Error(`places: the hermit has no answer ${arg}`)
      r.flags.push('hermit-told', `told:${arg}`)
      r.text = `${HERMIT_TOLD[arg]} "Stay the night."`
      r.options = [{ id: 'sleep', label: 'Sleep by his fire' }]
      return r
    case 'sleep':
      r.night = true
      r.text = 'You sleep by his fire.'
      return r
    case 'lesson': {
      const tier = TIERS[rank(st.tier('rememberers')) + 1]
      if (tier === undefined) throw new Error('places: the hermit has nothing left to teach')
      r.events.push({ type: 'phrasebook-found', people: 'rememberers', tier })
      r.flags.push(`taught:${tier}`)
      r.text = `He teaches you the Rememberers' words, ${tier} ones, slowly, by the fire.`
      return r
    }
    case 'below':
      r.events.push({ type: 'befriended', people: 'rememberers' })
      for (let i = 0; i < VOUCHES_BELOW; i++) r.trust.push({ act: 'vouch', people: 'rememberers' })
      r.text = 'He takes down a cord from the wall. "I have not gone below since I came up for him. I will go with you."'
      return r
    default:
      throw new Error(`places: the hermit has no option ${id}`)
  }
}

const RECLUSE_SAYS = [
  'An old hermit looks up from his woodpile. "Roads are for people in a hurry. I have the one path, and it suits me."',
  'A hermit in a patched coat nods you to the bench by his door. "Sit. Nobody walks out this far by mistake."',
  'The hermit lets his kettle go off the boil to look at you. "You are a long way from the road. Good. Ask, then."',
  'A hermit leans in his doorway, whittling. "I came for the quiet. You may as well have some of it, and some advice."',
]

// A lone hermit at the end of a side path: no errand, only what he has learned (tips.js, `hermit` knows), a greeting by his hut.
function openRecluse(spk) {
  let h = 7
  for (const ch of spk.id) h = (h * 31 + ch.charCodeAt(0)) % 9973
  return reply(RECLUSE_SAYS[h % RECLUSE_SAYS.length])
}

/** What speaker `spk` (`{ id, kind, people, name }`) says when hailed, at state `st` (`{ main, standing, held, flags, tier(people) }`). */
export function open(spk, st) {
  if (spk.kind === 'survivor') return openSurvivor(st)
  if (spk.kind === 'diary') return openDiary()
  if (spk.kind === 'recluse') return openRecluse(spk)
  if (spk.kind === 'vault') return openVault(st)
  if (spk.kind === 'keystone') return openKeystone(st)
  return spk.kind === 'hermit' ? openHermit(st) : openPeople(spk, st)
}

/** Option `id` of `spk`: its effects, and its text with the options that follow (`open` again afterwards if `options` is empty and the host wants the menu). */
export function choose(spk, st, id) {
  if (spk.kind === 'survivor') return chooseSurvivor(st, id)
  if (spk.kind === 'diary') return chooseDiary(id)
  if (spk.kind === 'recluse') throw new Error(`places: a recluse has no option ${id}`)
  if (spk.kind === 'vault') return chooseVault(st, id)
  if (spk.kind === 'keystone') return chooseKeystone(st, id)
  return spk.kind === 'hermit' ? chooseHermit(st, id) : choosePeople(spk, st, id)
}
