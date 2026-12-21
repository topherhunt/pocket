// The survivor with the hurt leg (design/pocket/quests/opening.md beats 2-5): what he says at the cove, then at the hut where he rests. Plain content: his opening speech, his tips on fighting and growing and taming, and his reminders to follow the road. places.js dispatches `openSurvivor` and `chooseSurvivor`; pure, PocketHost applies the replies.

const reply = (text, options = []) => ({ text, options, events: [], trust: [], take: [], flags: [], night: false, deposit: null })

const TOLD = 'Another survivor sits on an upturned crate at the tideline, one trouser leg torn and dark, soaked and short with you. "The ship is done for. I wrenched my leg coming ashore and I am not walking far on it. The one under the sailcloth did not make it. Corin, he said his name was. An islander, always talking about going home."'
const OFFER = '"Here is his Pocket, still on its cord. You will need what is in it. There is an old trainer\'s hut up the slope in the trees, door to the shore. I will rest my leg there. Come and find me when you have your bearings, and I will tell you what I know about fighting and taming. Will you walk me up?"'
const ANSWER = { come: '"Good. Mind the roots. It is just inside the treeline."', stay: '"Take your time. The hut is up the slope through the trees. I will be there."' }
const COVE_NOW = '"My leg will not wait. I am going up to the hut now. Come and find me there."'
const OPEN_IT = '"Open it. Whatever is in there was his, and it is yours now."'

/** His advice, as `advice:<id>` options once the Pocket is open (`tip:` ids belong to the talk engine's tips): `id`, the `label` she asks it by, what he `says`. Facts follow src/pocket (combat, XP, respect, taming) and design/pocket/systems. */
export const TIPS = [
  { id: 'fight', label: 'How do fights work?', says: '"Both sides choose before anyone strikes: a move, a swap, an item, hold, tame or run. Each creature knows four moves, and a move of its own element hits a quarter harder. Stamina starts at a hundred and comes back only when you hold, so do not spend it all in one go."' },
  { id: 'moves', label: 'What about elements?', says: '"Every creature has an element. A move strong against the foe\'s element hits three times as hard, a weak one only a third. Learn what a thing is weak to before you pick a fight."' },
  { id: 'xp', label: 'How do they grow?', says: '"By fighting at your side, and a little by walking with you. A win is worth three times what the beaten creature is worth, shared among those that fought. Level two to three takes sixteen points, and every level after wants eight more. A new level mends it, too."' },
  { id: 'taming', label: 'How do I tame one?', says: '"Kneel to it, once its pack is down. It may say yes if it is hurt and has some respect for you. It is never certain. And you need a free slot in your Pocket. Yours is full: the enchanter in a town will sell you another."' },
  { id: 'respect', label: 'Why does mine ignore me?', says: '"It did not choose you, and it still mourns him. That is Respect, and yours is low, so it may ignore your word in a fight. Win nobly, mend it when it is hurt, walk with it, and it will come round."' },
  { id: 'rest', label: 'Where can I heal?', says: '"Here. Either bed mends every creature you carry, and you sleep till morning besides. It costs nothing. Come back whenever a fight has gone badly. In a town the inn will charge you for the same."' },
  { id: 'ring', label: 'Is the forest safe?', says: '"Near the shore the wild things are young, the smallest of their kind. Learn on those. Further out they grow, and in the deep wood they will not be kind. Something big has been pacing the trees behind us since we landed. Keep your distance from it."' },
  { id: 'diary', label: 'Anything to read?', says: '"A trainer\'s diary, on the table at the back. Whoever lived here wrote down what they learned. Read it. It is better than my telling."' },
]

/** Why she should go, and where: one at a time (the last once all are told), he never knowing how far the nearest town is. */
export const ROAD = [
  '"When you feel ready, follow the road. There will be a town at the end of it. I could not tell you whether it is a short walk or a long one."',
  '"Do not settle here on my account. Find the road and follow it, and you will come to a town sooner or later. I would guess it is further than it looks, but I could not say how far."',
  '"A trainer cannot stay in a hut forever. Take the trail up from the shore to the road and keep going. There must be a town at the other end of it."',
]
const DONE = '"You found a town? Good. There is a bed here whenever your creatures are hurt, and I will be here too."'

const count = (st, prefix) => [...st.flags].filter((f) => f.startsWith(prefix)).length

export function openSurvivor(st) {
  const f = st.main.facts
  if (!f.survivor) {
    const r = reply(`${TOLD} ${OFFER}`, [{ id: 'answer:come', label: 'Walk him up' }, { id: 'answer:stay', label: 'Look over the wreck first' }])
    r.events.push({ type: 'survivor-met' })
    return r
  }
  if (f.answer === null) return reply(OFFER, [{ id: 'answer:come', label: 'Walk him up' }, { id: 'answer:stay', label: 'Look over the wreck first' }])
  if (!f.opened) return reply(OPEN_IT, [{ id: 'open', label: 'Open the Pocket' }])
  const heard = new Set([...st.flags].filter((x) => x.startsWith('survivor-advice:')).map((x) => x.slice('survivor-advice:'.length)))
  const options = TIPS.filter((t) => !heard.has(t.id)).map((t) => ({ id: `advice:${t.id}`, label: t.label }))
  options.push({ id: 'road', label: 'Where is the nearest town?' })
  const greet = f.village ? DONE : `${heard.size === 0 ? 'He looks up. "Ask what you like."' : '"Anything else?"'} ${ROAD[heard.size % ROAD.length]}`
  return reply(greet, options)
}

export function chooseSurvivor(st, id) {
  const r = reply('', [])
  const [kind, arg] = id.split(':')
  if (kind === 'answer') {
    if (!(arg in ANSWER)) throw new Error(`places: the survivor has no answer ${arg}`)
    r.events.push({ type: 'pocket-answered', choice: arg })
    r.text = `${ANSWER[arg]} He presses the Pocket into your hand.`
    r.options = [{ id: 'open', label: 'Open the Pocket' }]
  } else if (kind === 'open') {
    r.events.push({ type: 'pocket-opened' })
    r.text = `The seal gives. Your creature steps out, looks at you, and goes past you to the sailcloth. It lies down there and will not come further than halfway when called. ${COVE_NOW}`
  } else if (kind === 'advice') {
    const tip = TIPS.find((t) => t.id === arg)
    if (tip === undefined) throw new Error(`places: the survivor has no tip ${arg}`)
    r.flags.push(`survivor-advice:${arg}`)
    r.text = tip.says
  } else if (kind === 'road') {
    const n = Math.min(count(st, 'survivor-road:'), ROAD.length - 1)
    r.flags.push(`survivor-road:${n}`)
    r.text = ROAD[n]
  } else throw new Error(`places: the survivor has no option ${id}`)
  return r
}
