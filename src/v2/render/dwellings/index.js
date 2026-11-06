// The nonhuman peoples' settlements, one builder per people (design/pocket/peoples/dwellings.md). `buildSettlement(site, ctx)` returns the merged solid and glass geometries about the site's origin, the walker's boxes, the footprints, the lamps and the folk.
import { buildWindsworn } from './windsworn.js'
import { buildBonewardens } from './bonewardens.js'
import { buildRememberers } from './rememberers.js'
import { buildMirefolk } from './mirefolk.js'
import { buildHermit } from './hermit.js'
import { buildHut } from './hut.js'
import { buildVault } from './vault.js'
import { buildFort, buildLabyrinth } from './medal-sites.js'

const BUILDERS = { windsworn: buildWindsworn, mirefolk: buildMirefolk, bonewardens: buildBonewardens, rememberers: buildRememberers, hermit: buildHermit, hut: buildHut, vault: buildVault, fort: buildFort, labyrinth: buildLabyrinth }

export function buildSettlement(site, ctx) {
  const build = BUILDERS[site.people]
  if (build === undefined) throw new Error(`buildSettlement: no dwellings for ${site.people}`)
  return build(site, ctx)
}
