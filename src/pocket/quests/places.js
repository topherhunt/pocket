// The scripted speakers at the places of the main line (design/pocket/quests/engine.md, Client triggers): the survivor on the shore, one at each nonhuman settlement and the hermit at his hearth. `open` is what a speaker says on being hailed, `choose` what an option does. Each returns `{ text, options, events, trust, take, flags, night }`: the main-line events to record, trust acts to log (`people` names whose nearest settlement hears it), items to take from the purse, flags to set and whether the night passes. Pure; PocketHost applies it.

import { PHRASEBOOKS, TIERS } from '../language.js'
import { band } from '../trust.js'
import { TRADES } from '../items/loot.js'
import { PIECE_TIER } from './main.js'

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
const STAND = { hostile: 'They glare at you.', cold: 'They keep well away.', wary: 'They watch you, not unkindly.', warm: 'They greet you as someone known.', trusted: 'They greet you as kin.' }
const HEARD = { none: 'You understand none of it.', basic: 'You follow a few simple words.', advanced: 'You follow most of it.', fluent: 'You follow every word.' }

const reply = (text, options = []) => ({ text, options, events: [], trust: [], take: [], flags: [], night: false })
const rank = (tier) => (tier === null ? -1 : TIERS.indexOf(tier))
const isWarm = (st, p) => ['warm', 'trusted'].includes(band(st.standing[p]).name)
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
    if ('door.open' in done && !f.keystone) opts.push({ id: 'keystone', label: 'Go below to the keystone' })
    if (f.keystone && f.pieces.includes(p) && f.bound === null) for (const b of f.apexes) opts.push({ id: `mend:${b}`, label: `Bind the ${b} apex` })
  }
  return opts
}

function openPeople(spk, st) {
  const p = spk.people, f = st.main.facts
  if (p === 'rememberers' && !('door.open' in st.main.done)) return reply('Black stone, cord and tablet ring a sealed shaft. Nothing answers from below.')
  const tier = st.tier(p)
  const r = reply(`${spk.name} speaks to you. ${HEARD[tier ?? 'none']} ${STAND[band(st.standing[p]).name]}`, peopleOptions(spk, st))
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
    case 'keystone':
      r.events.push({ type: 'keystone-found' })
      said('They lead you down the shaft to a chamber of black stone. In its middle, humming, lies the keystone.')
      break
    case 'mend':
      r.events.push({ type: 'mended', apex: arg })
      said(`You set the keystone against the ${arg} apex's seal. The strain stills, and the cities below are quiet.`)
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
  return reply(`${head} "You brought my son home."`, opts)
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

const SURVIVOR_TOLD = 'Another survivor drags a crate up the shingle, soaked and short with you. "The ship is done for. There is a village along this coast, there always is. The one under the sailcloth did not make it. Corin, he said his name was. An islander, always talking about going home."'
const SURVIVOR_OFFER = '"Here is his Pocket, still on its cord. You will need what is in it. I think I see a path up the shore. I am going to find somewhere safe to rest and eat. Will you come with me?"'
const SURVIVOR_ANSWER = { come: '"Good. Keep close."', stay: '"Suit yourself. The wreck is yours to pick over. I will be on the shore path."' }

function openSurvivor(st) {
  const f = st.main.facts
  if (!f.survivor) {
    const r = reply(`${SURVIVOR_TOLD} ${SURVIVOR_OFFER}`, [{ id: 'answer:come', label: 'Come with you' }, { id: 'answer:stay', label: 'Stay a while' }])
    r.events.push({ type: 'survivor-met' })
    return r
  }
  if (f.answer === null) return reply(SURVIVOR_OFFER, [{ id: 'answer:come', label: 'Come with you' }, { id: 'answer:stay', label: 'Stay a while' }])
  if (!f.opened) return reply('"Open it. Whatever is in there was his, and it is yours now."', [{ id: 'open', label: 'Open the Pocket' }])
  return reply(`"It did not choose you. Give it time." ${SURVIVOR_ANSWER[f.answer]}`)
}

function chooseSurvivor(st, id) {
  const r = reply('', [])
  const [kind, arg] = id.split(':')
  if (kind === 'answer') {
    if (!(arg in SURVIVOR_ANSWER)) throw new Error(`places: the survivor has no answer ${arg}`)
    r.events.push({ type: 'pocket-answered', choice: arg })
    r.text = `${SURVIVOR_ANSWER[arg]} They press the Pocket into your hand.`
    r.options = [{ id: 'open', label: 'Open the Pocket' }]
  } else if (kind === 'open') {
    r.events.push({ type: 'pocket-opened' })
    r.text = 'The seal gives. Your creature steps out, looks at you, and goes past you to the sailcloth. It lies down there and will not come further than halfway when called.'
  } else throw new Error(`places: the survivor has no option ${id}`)
  return r
}

/** What speaker `spk` (`{ id, kind, people, name }`) says when hailed, at state `st` (`{ main, standing, held, flags, tier(people) }`). */
export function open(spk, st) {
  if (spk.kind === 'survivor') return openSurvivor(st)
  return spk.kind === 'hermit' ? openHermit(st) : openPeople(spk, st)
}

/** Option `id` of `spk`: its effects, and its text with the options that follow (`open` again afterwards if `options` is empty and the host wants the menu). */
export function choose(spk, st, id) {
  if (spk.kind === 'survivor') return chooseSurvivor(st, id)
  return spk.kind === 'hermit' ? chooseHermit(st, id) : choosePeople(spk, st, id)
}
