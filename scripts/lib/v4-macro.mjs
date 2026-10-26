// The v4 macro map in node, read from the v3 bake under public/world-v3/<seed>/.

import { readFileSync } from 'node:fs'
import { SEED } from '../../src/v2/config.js'
import { BAKE_DIR } from '../../src/v3/bake.js'
import { loadMacro } from '../../src/v4/macro.js'

export async function loadMacroNode(seed = SEED) {
  const dir = new URL(`../../public/${BAKE_DIR}/${seed}/`, import.meta.url)
  const get = async (path) => {
    let buf
    try {
      buf = readFileSync(new URL(path, dir))
    } catch (e) {
      if (e.code === 'ENOENT') return new Response(null, { status: 404 })
      throw e
    }
    return new Response(buf, { headers: { 'content-type': path.endsWith('.json') ? 'application/json' : 'application/octet-stream' } })
  }
  return loadMacro({ seed, get, root: '.' })
}
