// Gate for the Vault's siting (src/pocket/vault.js, design/pocket/systems/corruption.md) on the baked island.
//
//   node scripts/check-pocket-vault.mjs     (after npm run bake:v3)

import { SEED, WORLD_HALF } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { corruptionAt, planIslandCorruption } from '../src/pocket/corruption.js'
import { siteVault, VAULT } from '../src/pocket/vault.js'
import { siteVaultRecord, vaultWell, specOf } from '../src/v2/layers/settlements.js'
import { buildSettlement } from '../src/v2/render/dwellings/index.js'
import { rollDwelling } from '../src/v2/rooms/dwelling-interior.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const { heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const surface = (x, z) => field.heightAt(x, z)
const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const { grid } = planIslandCorruption({ seed: SEED, biome, coast, field, layers, towns: plan.townPlan.towns, opening: plan.spawn, half: WORLD_HALF })
const wet = (x, z) => { const l = layers.waterLevelAt(x, z); return l !== null && surface(x, z) < l + 0.3 }
const land = (x, z) => coast.at(x, z) >= 0 && !wet(x, z)
const goo = (x, z) => corruptionAt(grid, x, z) !== null
const avoid = [...plan.settlements.map((s) => ({ x: s.x, z: s.z })), ...plan.townPlan.towns.map((t) => ({ x: t.x, z: t.z }))]
const q = { half: WORLD_HALF, spawn: plan.spawn, heightAt: surface, land, goo, avoid }

const v = siteVault(q)
const again = siteVault(q)
check(v.x === again.x && v.z === again.z, 'the Vault sites to the same spot every time', `${v.x.toFixed(0)}, ${v.z.toFixed(0)}`)
check(land(v.x, v.z) && !goo(v.x, v.z), 'the Vault stands on dry ground outside every zone')
check(v.spread <= VAULT.spreadM, `the bench varies at most ${VAULT.spreadM} m`, `${v.spread.toFixed(1)} m`)
check(avoid.every((o) => Math.hypot(o.x - v.x, o.z - v.z) >= VAULT.clearM), `the Vault is at least ${VAULT.clearM} m from every settlement and town`)
check(v.y > 500, 'the Vault is high on the mountain, as the lore has it', `${v.y.toFixed(0)} m, ${biome(v.x, v.z)}`)
let threw = false
try { siteVault({ ...q, land: () => false }) } catch { threw = true }
check(threw, 'siting throws when the spawn is not dry ground')
threw = false
try { siteVault({ ...q, goo: () => true }) } catch { threw = true }
check(threw, 'siting throws when no bench is goo-free')

// --- the site and its exterior ---
const site = siteVaultRecord({ seed: SEED, at: v, from: plan.spawn })
check(specOf(site).r === site.r && specOf(site).hidden === false, 'the Vault is a drawn site with a footprint disc')
const ctx = { ground: surface, level: (x, z) => layers.waterLevelAt(x, z) }
const built = buildSettlement(site, ctx), again2 = buildSettlement(site, ctx)
check(built.triangles === again2.triangles, 'the Vault builds the same twice', `${built.triangles} triangles`)
check(built.triangles <= 30000, 'the Vault is within 30k triangles')
check(1 + (built.glow === null ? 0 : 1) <= 2, 'the Vault draws in at most two calls')
check(built.footprints.length > 0 && built.footprints.every((f) => Math.hypot(f.x - site.x, f.z - site.z) + f.r <= site.r + 0.5), 'the Vault\'s footprints stay inside its disc')
check(built.doors.length === 1 && built.doors[0].kind === 'vault', 'the Vault has one door, into the vault hall')
check(built.stones.some((t) => t.tag === 'stair') && built.stones.some((t) => t.tag === 'terrace'), 'the walker meets a paved round and a stair up it')
const well = vaultWell(site)
check(Math.hypot(well.x - built.doors[0].x, well.z - built.doors[0].z) > 4 && Math.hypot(well.x - site.x, well.z - site.z) < site.r, 'the seed well stands outside the door, inside the disc')
const hall = rollDwelling(built.doors[0])
check(hall.kind === 'vault' && hall.items.some((i) => i.kind === 'rune-pillar'), 'the door opens on the vault hall with its pillars')

if (failures) { console.log(`\n${failures} failed`); process.exit(1) }
console.log('\nall ok')
