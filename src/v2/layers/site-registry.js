// The places the world plan sites (design/pocket/workstreams/world-map.md deliverable 2), one list in the order they are sited, each kind placed clear of every place before it. A kind that joins by road is sited before the roads are routed between its kind's places; one that joins by trail gets a trail of its own to the web; a wreck or a settlement joins nothing, the shore or its own footpaths being its way. Three-free.

export const SITE_KINDS = {
  town: { joins: 'road' },
  opening: { joins: 'trail' },
  mouth: { joins: 'trail' },
  labyrinth: { joins: 'trail' },
  wreck: { joins: null },
  settlement: { joins: null },
  hermitage: { joins: 'trail' },
}

export class SiteRegistry {
  constructor() {
    this.sites = []
    this._occupies = []
  }

  /** Lists a place `{ kind, id, x, z, r }`, its footprint the disc `r` round (x, z) unless `occupies(x, z, pad)` draws it finer (a town's buildings). */
  add(kind, id, x, z, r, occupies = null) {
    if (!(kind in SITE_KINDS)) throw new Error(`SiteRegistry: no site kind named ${kind}`)
    this.sites.push({ kind, id, x, z, r, joins: SITE_KINDS[kind].joins })
    this._occupies.push(occupies ?? ((px, pz, pad) => Math.hypot(px - x, pz - z) < r + pad))
  }

  /** Whether a disc `pad` across at (x, z) meets any listed place's footprint. */
  occupied(x, z, pad) {
    return this._occupies.some((f) => f(x, z, pad))
  }
}
