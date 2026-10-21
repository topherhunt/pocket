// Holds src/pocket/language.js to design/pocket/systems/languages.md and bible §5: glyph words that reveal in place,
// phrasebooks by tier, learning by exposure, and each people's names for itself and the others.
//
//   node scripts/check-pocket-language.mjs

import { readFileSync } from 'node:fs'
import { CALLS, EXPOSURES, GLYPHS, LEXICON, PHRASEBOOKS, SCRIPTS, SELF, createKnowledge, hear, heldTier, nameFor, spellings, teach } from '../src/pocket/language.js'
import { PEOPLES } from '../src/pocket/trust.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (f) => { try { f() } catch { return true } return false }

// The done-when: a leafkin's line, heard with and without a Basic phrasebook.
const line = 'Hello, Stompers! The glade is not for you.'
const bare = hear(createKnowledge(), line, 'leafkin')
const book = hear(createKnowledge(), line, 'leafkin', heldTier([{ people: 'leafkin', tier: 'basic' }], 'leafkin'))
check(bare.words.every((w) => !w.known) && !/[A-Za-z]/.test(bare.text), 'with no phrasebook every word is glyphs', bare.text)
check(book.text === line.replace('glade', bare.text.substr(line.indexOf('glade'), 5)), 'a Basic phrasebook reveals its words and leaves the Advanced "glade" in glyphs', book.text)
check(bare.text.length === line.length && book.text.length === line.length, 'the line is the same length either way, so nothing reflows')
check([...bare.text].every((c, i) => /[A-Za-z]/.test(line[i]) || c === line[i]), 'spaces and punctuation stay where they were')
check(book.words.every((w) => book.text.slice(w.start, w.end) === (w.known ? line.slice(w.start, w.end) : spellings('leafkin').get(w.word))), 'each word sits in its own cells, revealed or not')
const adv = hear(createKnowledge(), line, 'leafkin', 'advanced')
check(adv.text === line, 'an Advanced phrasebook reveals Basic and Advanced alike')

// Scripts.
const cells = (people) => [...spellings(people).values()].join('')
for (const p of Object.keys(SCRIPTS)) {
  const sp = spellings(p)
  const s = SCRIPTS[p]
  check([...cells(p)].every((c) => c.charCodeAt(0) >= s.base && c.charCodeAt(0) < s.base + GLYPHS), `${p} spells only in its own ${GLYPHS} glyphs`)
  check(new Set(sp.values()).size === sp.size, `no two ${p} words spell alike`)
  check([...sp].every(([w, g]) => g.length === w.length), `every ${p} spelling is as long as its word`)
}
check(Object.keys(SCRIPTS).length === PEOPLES.length - 1 && !('humans' in SCRIPTS), 'every nonhuman people has a script, and humans speak your own tongue')
check(spellings('windsworn').get('stone') !== spellings('mirefolk').get('stone').replace(/./g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x40)), 'two languages spell a word differently, not just in another hue')
check(throws(() => hear(createKnowledge(), 'Hello, banana.', 'leafkin')), 'a word missing from the lexicon throws')
check(throws(() => spellings('humans')), 'humans have no script')

// Phrasebooks and teachers.
check(PHRASEBOOKS.rememberers.length === 0 && Object.values(PHRASEBOOKS).every((t) => !t.includes('fluent')), 'nobody sells the Rememberers\', and no phrasebook is Fluent')
check(throws(() => heldTier([{ people: 'rememberers', tier: 'basic' }], 'rememberers')), 'a Rememberer phrasebook can\'t be held')
check(heldTier([{ people: 'leafkin', tier: 'basic' }, { people: 'windsworn', tier: 'advanced' }], 'leafkin') === 'basic', 'only that people\'s phrasebook counts')
const deep = 'The Builders made the Fold.'
const taught = createKnowledge()
teach(taught, 'fluent')
check(hear(taught, deep, 'rememberers').text === deep, 'a person who teaches Fluent reveals everything, with no book')

// Learning by exposure.
const k = createKnowledge()
for (let i = 0; i < EXPOSURES - 1; i++) hear(k, 'Hello hello, Stompers.', 'leafkin', 'basic')
check(!k.known.has('hello') && k.seen.get('hello') === EXPOSURES - 1, `a word counts once per line: ${EXPOSURES - 1} lines are not enough`)
hear(k, 'Hello.', 'leafkin', 'basic')
check(k.known.has('hello') && hear(k, 'Hello, Stompers.', 'leafkin').text.startsWith('Hello,'), `after ${EXPOSURES} lines "hello" is known with no book`)
check(!hear(k, 'Hello, Stompers.', 'leafkin').text.includes('Stompers'), 'a word seen fewer times is still glyphs without the book')
const n = k.seen.get('stompers')
hear(k, 'Hello, Stompers.', 'leafkin')
check(k.seen.get('stompers') === n, 'a word in glyphs teaches nothing')

// Names, against bible §5's table.
const bible = readFileSync(new URL('../design/pocket/05-peoples.md', import.meta.url), 'utf8')
const rows = bible.split('## Names')[1].split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| People') && !l.startsWith('|---')).slice(0, PEOPLES.length)
const quoted = (s) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1])
const expect = { '*': {} }
rows.forEach((r, i) => {
  const [, , self, byHumans, byOthers] = r.split('|').map((c) => c.trim())
  const p = PEOPLES[i]
  const names = self.replace(/\([^)]*\)/g, '').replace(/\*\*/g, '').split(/[,;]/).map((s) => s.trim())
  check(names.every((s) => Object.values(SELF[p]).includes(s)) && Object.values(SELF[p]).every((s) => names.includes(s)), `${p} call themselves bible §5's names`, names.join(', '))
  for (const m of byOthers.matchAll(/((?:"[^"]+",?\s*)+)\((\w+)/g)) {
    const by = m[2] === 'everyone' ? '*' : PEOPLES.find((q) => q === m[2].toLowerCase())
    if (!by) throw new Error(`check: unknown speaker ${m[2]}`)
    ;(expect[by] ||= {})[p] = quoted(m[1])
  }
  if (byHumans !== '--' && !expect['*'][p]) (expect.humans ||= {})[p] = quoted(byHumans)
})
const same = (a, b) => JSON.stringify(Object.keys(a).sort().map((k) => [k, Object.keys(a[k]).sort().map((q) => [q, a[k][q]])])) === JSON.stringify(Object.keys(b).sort().map((k) => [k, Object.keys(b[k]).sort().map((q) => [q, b[k][q]])]))
check(same(CALLS, expect), 'what each people calls the others is bible §5\'s')
check(Object.values(SELF).flatMap(Object.values).every((nm) => hear(createKnowledge(), nm, 'leafkin', 'basic').text === nm), 'every name is a Basic word')

check(nameFor('windsworn', 'windsworn') === 'Windsworn' && nameFor('windsworn', 'windsworn', { context: 'household' }) === 'the Aerie' && nameFor('windsworn', 'windsworn', { context: 'lineage' }) === 'Kestrel-kin', 'the Windsworn name themselves by context, as the bible\'s example')
check(nameFor('leafkin', 'humans', { regard: 'wary' }) === 'Stompers' && nameFor('leafkin', 'humans', { regard: 'wary', variant: 1 }) === 'Tallfolk', 'below warm a leafkin calls you a Stomper, or a Tallfolk')
check(nameFor('leafkin', 'humans', { regard: 'warm' }) === 'Islanders', 'from warm up, by your own name')
check(nameFor('windsworn', 'rememberers', { regard: 'trusted' }) === 'the Unlit' && nameFor('humans', 'rememberers') === 'the Unlit', 'the Rememberers are the Unlit to everyone, however warm')
check(nameFor('mirefolk', 'windsworn') === 'Windsworn', 'with no name of its own for a people, a speaker uses theirs')
check(throws(() => nameFor('leafkin', 'humans', { regard: 'fond' })) && throws(() => nameFor('leafkin', 'leafkin', { context: 'clan' })), 'an unknown regard or context throws')

const tiers = Object.values(LEXICON)
check(tiers.includes('fluent') && tiers.includes('advanced') && tiers.filter((t) => t === 'basic').length > 100, 'the lexicon has all three tiers')

console.log(failures ? `\n${failures} FAILED` : '\nall ok')
process.exit(failures ? 1 : 0)
