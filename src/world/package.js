// Client side of the world package (design/pocket/systems/v5-client.md §A): a decode worker that fetches through Cache Storage (one cache per package key, older keys deleted) and returns merged terrain chunks, flora groups and walk tiles as transferred buffers. Needs a browser; node gates read files through src/world/merge.js directly.
import { tileName } from './format.js'

export class WorldPackage {
  /** Opens the package at `base` (ends in '/') described by `manifest`; resolves once the worker has its cache. */
  static async open(base, manifest) {
    const pkg = new WorldPackage(base, manifest)
    pkg.info = await pkg.#call({ op: 'init', base, key: manifest.key, files: manifest.files })
    return pkg
  }

  #worker
  #next = 1
  #pending = new Map()
  #flora = new Map()

  constructor(base, manifest) {
    this.base = base
    this.manifest = manifest
    /** Every file the worker asked for: { path, status, cached }. */
    this.requests = []
    this.info = null
    this.#worker = new Worker(new URL('./package-worker.js', import.meta.url), { type: 'module' })
    this.#worker.onmessage = ({ data }) => {
      if (data.log !== undefined) { this.requests.push(data.log); return }
      const p = this.#pending.get(data.id)
      this.#pending.delete(data.id)
      if (data.error !== undefined) p.reject(new Error(data.error)); else p.resolve(data.value)
    }
    this.#worker.onerror = (e) => {
      const err = new Error(`package worker: ${e.message}`)
      for (const p of this.#pending.values()) p.reject(err)
      this.#pending.clear()
    }
  }

  #call(msg) {
    return new Promise((resolve, reject) => {
      const id = this.#next++
      this.#pending.set(id, { resolve, reject })
      this.#worker.postMessage({ ...msg, id })
    })
  }

  /** Merged terrain of `tiles` ([{ i, j, lod }]) relative to island point `origin`: mergeMeshes' result plus `ways`, [{ i, j, data: the .ways bytes, or null }]. */
  chunk(tiles, origin) {
    return this.#call({ op: 'terrain', paths: tiles.map((t) => `tiles/${tileName(t.i, t.j)}.L${t.lod}.mesh`), ways: tiles.map(({ i, j }) => ({ i, j })), origin })
  }

  /** The whole-island coarse mesh, in island coordinates. */
  far() {
    return this.#call({ op: 'terrain', paths: ['far.mesh'], ways: [], origin: { x: 0, z: 0 } })
  }

  /**
   * { groups: [{ key: 'species/form', data: Float32Array of x, y, z, scale, yaw }], trunks: [{ x, z, r }] } for a tile, or null when it has no flora file. The one path to a .flora file: the view draws the groups, the walk takes the trunks, and a tile is fetched once.
   */
  flora(i, j) {
    const name = tileName(i, j)
    if (!this.#flora.has(name)) this.#flora.set(name, this.#call({ op: 'flora', i, j }))
    return this.#flora.get(name)
  }

  /** The decoded WalkTile. */
  walk(i, j) { return this.#call({ op: 'walk', i, j }) }

  dispose() { this.#worker.terminate() }
}
