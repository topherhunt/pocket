// The trainer's diary on the table in the abandoned hut by the opening cove (design/pocket/quests/opening.md): a few pages of in-world advice and the story of whoever left. Plain content; places.js dispatches `openDiary` and `chooseDiary`. Pure; PocketHost applies the replies.

const reply = (text, options = []) => ({ text, options, events: [], trust: [], take: [], flags: [], night: false, deposit: null })

/** The pages in reading order: `id`, the `label` of its option and its `text`. */
export const PAGES = [
  { id: 'landing', label: 'The first page', text: 'The first page is blotted with salt. "Landed in the cove with a Pocket, a cracked lantern and one creature that did not know me. Wrecking Isle, the sailors call it, and they are not wrong. Two beds, in case the sea sends company. It never has. The old hermit\'s hearth is cold and I have not had the heart to light it."' },
  { id: 'young', label: 'A page on the shore wilds', text: 'A page with a small drawing of a hatchling. "The wild things by the shore are young and mostly harmless, and every one I beat taught my creature more than a week of walking. Keep to them until your creature is sure on its feet. The older ones live further in and further out, and they are not young."' },
  { id: 'kneel', label: 'A page on taming', text: 'A page underlined twice. "To tame a wild thing, kneel to it once its pack is down. It must be hurt and must think something of you. Have a slot free before you try, because a wasted kneel costs you its trust. Respect first, always. Mend your own before you ask anything of another."' },
  { id: 'rest', label: 'A page on resting', text: '"The beds mend more than backs. Sleep a night here and every creature I carry wakes whole, and the hut keeps the rain off. Nobody to charge me for it either. Whoever finds this: use them."' },
  { id: 'beast', label: 'A page with a mane drawn on it', text: 'A page with a heavy mane scratched across it. "Something with a mane and a grudge prowls the deep trees at dusk. I have not fought it and will not. If it watches you from the dark, give it room and it will give you yours."' },
  { id: 'road', label: 'The last page', text: 'The last page is brief. "The road past the shore trail goes somewhere. Folk must live at the end of it, because a road is not laid for nothing. I am going to find them. The beds are made. The diary stays, for whoever washes up next."' },
]

export function openDiary() {
  return reply('A worn leather diary lies open on the table, held flat by a smooth stone. The pages are dry and the hand is steady.', PAGES.map((p) => ({ id: `page:${p.id}`, label: p.label })))
}

export function chooseDiary(id) {
  const [kind, arg] = id.split(':')
  if (kind !== 'page') throw new Error(`places: the diary has no option ${id}`)
  const page = PAGES.find((p) => p.id === arg)
  if (page === undefined) throw new Error(`places: the diary has no page ${arg}`)
  const r = reply(page.text)
  r.flags.push(`diary-read:${arg}`)
  return r
}
