// Clears stale stages from the bake cache (design/pocket/systems/v5-client.md, Bake). Lives outside lib.mjs because terra hashes that file: an edit there re-bakes every room.
import { readdirSync, rmSync, statSync, utimesSync } from 'node:fs'
import { join } from 'node:path'

/** Per stage, not per bake: fixture and other-seed bakes share the cache, so one slot would have them evict each other. */
export const KEEP_STAGES = 3

/** Marks the `used` stage folders as just used, deletes all but the `keep` most recently used of each stage, and returns the deleted names. A cache hit writes nothing, so without the mark a stage in use can look like the oldest. */
export function pruneCache(cache, used, keep = KEEP_STAGES) {
  const now = new Date()
  for (const dir of used) utimesSync(dir, now, now)
  const stages = new Map()
  for (const name of readdirSync(cache)) {
    const stage = /^(terra|site|dress|pack)-[0-9a-f]{16}$/.exec(name)?.[1]
    if (!stage) continue
    if (!stages.has(stage)) stages.set(stage, [])
    stages.get(stage).push({ name, used: statSync(join(cache, name)).mtimeMs })
  }
  const removed = []
  for (const folders of stages.values()) {
    for (const { name } of folders.sort((a, b) => b.used - a.used).slice(keep)) {
      rmSync(join(cache, name), { recursive: true })
      removed.push(name)
    }
  }
  return removed
}
