// The far cards the game must have, read from the banks on disk and the bake's species tables, independent of the page that photographs them. Labels match src/props/card-cache.js `photograph`: `flora/<id>`, `creature/<form>`, `prop/<id>@<roll>`.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { TREE_SPECIES, UNDERSTORY, BOULDER } from '../bake/dress.mjs'
import { ROLLED, WRECK_KIT } from '../../src/v2/layers/wrecks.js'
import { TOWN_PROPS } from '../../src/v2/render/town-props.js'

const ROOT = resolve(import.meta.dirname, '../..')
const json = (f) => JSON.parse(readFileSync(resolve(ROOT, f), 'utf8'))

// Not in flora.json: foliage-art.js builds these from the tree bank, the ship fern and the boulder.
const BUILT_FLORA = ['pine', 'fern', 'boulder']

/** `{ all, used, distinct }`: every label the page must photograph, the labels the baked world can place (a subset of `all`, or the bake is broken), and how many distinct cards they record: a town prop built `from` another's mesh is only tinted at draw, so it shares that card. */
export function expectedCards() {
  const flora = [...Object.keys(json('public/flora/flora.json')), ...BUILT_FLORA].map((id) => `flora/${id}`)
  const creatures = Object.keys(json('public/creatures/roster/roster.json').forms).map((k) => `creature/${k}`)
  const props = [...new Set([...Object.keys(WRECK_KIT), ...Object.keys(TOWN_PROPS)])].map((id) => `prop/${id}@0`)
  for (const [id, roll] of ROLLED) props.push(`prop/${id}@${roll}`)
  const used = new Set()
  for (const ids of Object.values(TREE_SPECIES)) for (const id of ids) used.add(`flora/${id}`)
  for (const plants of Object.values(UNDERSTORY)) for (const [id] of plants) used.add(`flora/${id}`)
  used.add(`flora/${BOULDER.species}`)
  const all = [...flora, ...creatures, ...props]
  return { all, used: [...used], distinct: all.length - Object.values(TOWN_PROPS).filter((p) => p.from).length }
}

/** Throws unless `got` (labels the page photographed) is exactly `all`, and `all` covers `used`. Returns the label count. */
export function assertCardsComplete(got) {
  const { all, used } = expectedCards()
  const have = new Set(got), want = new Set(all)
  const missing = all.filter((l) => !have.has(l)), extra = got.filter((l) => !want.has(l))
  const unused = used.filter((l) => !want.has(l))
  const dup = got.length - have.size
  const problems = []
  if (missing.length) problems.push(`not photographed: ${missing.join(', ')}`)
  if (extra.length) problems.push(`photographed but in no bank on disk: ${extra.join(', ')}`)
  if (unused.length) problems.push(`placed by the world bake but have no card: ${unused.join(', ')}`)
  if (dup) problems.push(`${dup} labels photographed twice`)
  if (problems.length) throw new Error(`far cards incomplete:\n  ${problems.join('\n  ')}`)
  return all.length
}
