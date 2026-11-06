// The bake cache keeps only recently used stages (design/pocket/systems/v5-client.md, Bake). Works on a throwaway cache folder; bakes nothing.
//
//   node scripts/check-bake-prune.mjs
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { KEEP_STAGES, pruneCache } from './bake/prune.mjs'

const ROOT = resolve(import.meta.dirname, '..')
let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }

mkdirSync(join(ROOT, 'tmp'), { recursive: true })
const cache = mkdtempSync(join(ROOT, 'tmp/check-bake-prune-'))
const hash = (n) => n.toString(16).padStart(16, '0')
/** Stage folders 0..count-1, where a higher number was used more recently. */
const seed = (stage, count) => {
  const dirs = []
  for (let n = 0; n < count; n++) {
    const dir = join(cache, `${stage}-${hash(n)}`)
    mkdirSync(dir)
    writeFileSync(join(dir, 'stage.done'), '')
    const when = new Date(Date.now() - (count - n) * 3_600_000)
    utimesSync(dir, when, when)
    dirs.push(dir)
  }
  return dirs
}

try {
  const terra = seed('terra', KEEP_STAGES + 3)
  const pack = seed('pack', KEEP_STAGES + 2)
  const site = seed('site', KEEP_STAGES)
  const dress = seed('dress', 1)
  const other = join(cache, 'terra-notes')
  mkdirSync(other)

  // The stage in use is the oldest of its kind on disk: a cache hit writes nothing, so its mtime says nothing about use.
  const removed = pruneCache(cache, [terra[0], site[0], dress[0], pack[0]])
  const left = readdirSync(cache)

  check(existsSync(terra[0]) && existsSync(pack[0]), 'a stage this bake used survives even when its folder is the oldest on disk')
  check(existsSync(terra.at(-1)) && existsSync(pack.at(-1)), 'the most recently used stages of the other bakes survive')
  check(!existsSync(terra[1]) && !existsSync(pack[1]), 'the oldest unused stages are deleted')
  check(left.filter((f) => f.startsWith('terra-') && f !== 'terra-notes').length === KEEP_STAGES, `each stage keeps ${KEEP_STAGES} folders`)
  check(left.filter((f) => f.startsWith('pack-')).length === KEEP_STAGES, 'stages are counted separately')
  check(site.every(existsSync) && existsSync(dress[0]), 'a stage already at or under the limit loses nothing')
  check(existsSync(other), 'a folder that is not a hashed stage is left alone')
  check(removed.length === 5 && removed.every((f) => !existsSync(join(cache, f))), 'it returns exactly the folders it deleted')

  const again = pruneCache(cache, [terra[0], site[0], dress[0], pack[0]])
  check(again.length === 0, 'a second prune with nothing stale deletes nothing')

  let threw = false
  try { pruneCache(cache, [join(cache, 'terra-missing')]) } catch { threw = true }
  check(threw, 'naming a stage that is not on disk throws rather than pruning around it')
} finally {
  rmSync(cache, { recursive: true, force: true })
}

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
