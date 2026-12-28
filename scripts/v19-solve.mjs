// The solved ground of one bake, kept between bakes.
import { makeWorld } from '../src/v19/world.js'
import { solve } from '../src/v19/ground.js'
import { cliffs } from '../src/v19/profiles.js'
import { amend, unlean } from '../src/v19/amend.js'
import { AMENDS } from '../src/v19/amends.js'
import { lay, walked } from '../src/v19/stitch.js'
import { kept, recall } from './v19-kept.mjs'

const file = (f) => new URL(`../src/v19/${f}.js`, import.meta.url).href
/** What a sector's solve, the contours of its cliffs, and its patch (v19-stitch.mjs) are each made by. */
export const SOLVE = [file('ground')], CLIFFS = [...SOLVE, file('profiles')], PATCH = [...CLIFFS, file('stitch'), file('amend'), file('amends')]

/** One solve, its sector's places put right (amend.js) but its neighbours unseen: { world, plan: { wind }, G, E, links, start, Z, R, line }, and whether it was kept. */
export async function alone(seed, sectors, log, world = makeWorld(seed)) {
  const name = `s${sectors.join('-')}`, list = seed === 1 && sectors.length === 1 ? AMENDS[sectors[0]] : undefined, [made, was] = await kept(name, SOLVE, [String(seed)], () => {
    const { plan, G, E, links, start, Z, R, line } = solve(seed, sectors, log, world)
    return { plan: { wind: plan.wind }, G, E, links, start, Z, R, line }
  })
  const J = list ? amend(made, list) : made
  const [{ bend, scree, stats }] = await kept(`${name}-cliffs`, list ? [...CLIFFS, file('amend')] : CLIFFS, [String(seed), JSON.stringify(list ?? [])], () => { const c = cliffs(J); if (list) unlean(J.G, c.bend, list); return c })
  log?.('cliff profiles', stats)
  J.G.bend = bend; J.G.scree = scree
  return { ...J, world, kept: was }
}

/** What the bake needs of solve(): alone(), with the neighbours' ground laid over its margin where v19-stitch.mjs has been run since the code last changed. far: 1 on the zones that lead back to the start only by way of a neighbour's ground; stitched: whether they were laid. */
export async function solved(seed, sectors, log) {
  const J = await alone(seed, sectors, log), P = sectors.length === 1 ? recall(`s${sectors[0]}-seam`, PATCH, [String(seed)]) : null
  if (!P) return { ...J, far: new Uint8Array(J.Z.size.length), stitched: false }
  const L = lay(J, P)
  return { ...L, ...walked(L, P), line: { ...J.line, home: P.home }, stitched: true }
}
