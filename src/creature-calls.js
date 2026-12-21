// creature-calls.html: every creature's call beside its still from models.html, with a comment button each. The calls are
// tools/sfx/manifest.json's, as postprocess.mjs wrote them; the index and stills come from the dev server.

import manifest from '../tools/sfx/manifest.json'
import { commentButton } from './models-comments.js'

const $ = (s) => document.querySelector(s)
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const fail = (text) => { document.body.append(h('div', 'err', text)); throw new Error(text) }

const TIERS = { H: 'Hatchling', C: 'Common', S: 'Seasoned', F: 'Formidable', A: 'Apex' }
const res = await fetch('/__assets')
if (!res.headers.get('content-type')?.startsWith('application/json')) fail('creature-calls.html reads its index from the dev server: run npm start.')
const index = await res.json()
if (index.error) fail(index.error)

const rank = (a) => Object.keys(TIERS).indexOf(a.info.tier)
const creatures = index.assets.filter((a) => manifest.creatures[a.id])
  .sort((a, b) => a.info.family.localeCompare(b.info.family) || rank(a) - rank(b) || a.name.localeCompare(b.name))
for (const a of creatures) if (!TIERS[a.info.tier]) fail(`${a.id} has no tier`)
const users = new Map()
for (const a of creatures) for (const s of manifest.creatures[a.id].shared) users.set(s, [...(users.get(s) ?? []), a.name])

const audio = new Audio()
let lit = null
function play(name, tile) {
  lit?.classList.remove('playing')
  lit = tile
  tile.classList.add('playing')
  audio.src = `/sounds/creatures/${name}.mp3`
  audio.play().catch((e) => { if (e.name !== 'AbortError') alert(`${name} did not play: ${e.message}`) }) // the next click aborts this one
}
audio.addEventListener('ended', () => lit?.classList.remove('playing'))

const tiles = creatures.map((a) => {
  const { hero, shared } = manifest.creatures[a.id]
  const tile = h('div', 'tile qa-call-tile'), view = h('div', 'view')
  tile.dataset.id = a.id
  const picture = a.thumb ?? a.image
  if (picture) {
    const img = h('img')
    Object.assign(img, { src: picture, alt: a.name, loading: 'lazy' })
    view.append(img)
  }
  if (!a.thumb) view.append(h('div', 'note', a.view ? 'Its newest mesh has no picture yet: open models.html once to draw it.' : 'No mesh yet'))
  const button = h('button', 'play qa-play')
  button.title = `Play ${a.name}'s call`
  button.append(h('span', '', '▶ Call'))
  button.addEventListener('click', () => play(a.id, tile))
  view.append(button, commentButton({ asset: a.id, clip: 'call' }, `${a.name}'s call`))
  const cap = h('div', 'cap')
  cap.append(h('b', '', a.name), h('span', 'qa-tile-tier', TIERS[a.info.tier]))
  const others = h('div', 'shared')
  for (const s of shared) {
    const b = h('button', 'qa-shared', s.replaceAll('-', ' '))
    b.title = `Shared by ${users.get(s).join(', ')}`
    b.addEventListener('click', () => play(`shared-${s}`, tile))
    others.append(b)
  }
  tile.append(view, cap, h('div', 'dim', [`${a.info.family} line`, a.info.elements, a.info.size].filter(Boolean).join(' · ')), h('p', 'asked', hero.prompt), others)
  return { a, tile, text: `${a.name} ${a.info.family} ${a.info.elements}`.toLowerCase() }
})
$('#grid').append(...tiles.map((t) => t.tile))

$('.qa-tier').append(new Option('all tiers', ''), ...Object.entries(TIERS).map(([k, name]) => new Option(name, k)))
function filter() {
  const q = $('.qa-search').value.trim().toLowerCase(), tier = $('.qa-tier').value, only = $('.qa-commented').checked
  let n = 0
  for (const { a, tile, text } of tiles) {
    const show = text.includes(q) && (!tier || a.info.tier === tier) && (!only || !!tile.querySelector('.has-comment'))
    tile.hidden = !show
    if (show) n++
  }
  $('.qa-count').textContent = `${n} of ${tiles.length}`
}
for (const [s, on] of [['.qa-search', 'input'], ['.qa-tier', 'change'], ['.qa-commented', 'change']]) $(s).addEventListener(on, filter)
filter()
