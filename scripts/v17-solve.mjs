// The solved ground of one bake, kept between bakes.
import { makeWorld } from '../src/v16/world.js'
import { solve } from '../src/v17/ground.js'
import { kept } from './v17-kept.mjs'

/** What the bake needs of solve(): { world, plan: { wind }, G, E, links, start, Z, R, line }, and whether it was kept. */
export async function solved(seed, sectors, log) {
  const world = makeWorld(seed)
  const [J, was] = await kept(`s${sectors.join('-')}`, [new URL('../src/v17/ground.js', import.meta.url).href], [String(seed)], () => {
    const { plan, G, E, links, start, Z, R, line } = solve(seed, sectors, log, world)
    return { plan: { wind: plan.wind }, G, E, links, start, Z, R, line }
  })
  return { ...J, world, kept: was }
}
