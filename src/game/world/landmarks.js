// The Vault door and the portals as placeholder geometry (design/pocket/systems/v5-client.md §C Vault and Portals). Old Ones architecture is angular dark-gray stone with glowing runes or cracks, not metal (00-requirements.md Portals, C16); every such surface takes its material from `alloy()`, which the art pass replaces.

/** The hook for a portal's looped hum; the sound itself is not built. */
export const silentHum = { start() {}, stop() {} }

const DIAMOND_R = 2.4 // half-diagonal of a portal, metres
const BAR = 0.45 // width of the diamond's frame
const DEPTH = 0.5

// Dark-gray stone with a faint rune glow, until the runes are drawn.
export const placeholderAlloy = (THREE) => new THREE.MeshStandardMaterial({ color: 0x3a3b3f, emissive: 0x0e2a3a, metalness: 0, roughness: 0.85, flatShading: true })

function diamondRing(THREE) {
  const diamond = (r) => [[0, r], [r, 0], [0, -r], [-r, 0]]
  const shape = new THREE.Shape()
  diamond(DIAMOND_R).forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
  const hole = new THREE.Path()
  diamond(DIAMOND_R - BAR * Math.SQRT2).forEach(([x, y], i) => (i === 0 ? hole.moveTo(x, y) : hole.lineTo(x, y)))
  shape.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false })
  g.translate(0, 0, -DEPTH / 2)
  return g
}

function diamondPane(THREE) {
  const r = DIAMOND_R - BAR * Math.SQRT2
  const shape = new THREE.Shape()
  ;[[0, r], [r, 0], [0, -r], [-r, 0]].forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))
  return new THREE.ShapeGeometry(shape)
}

function vaultDoor(THREE, alloy) {
  const g = new THREE.Group()
  g.name = 'vault-door'
  const box = (w, h, d, x, y, z, name) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), alloy())
    m.position.set(x, y, z)
    m.name = name
    g.add(m)
    return m
  }
  box(2, 12, 3, -5, 6, 0, 'pylon-left')
  box(2, 12, 3, 5, 6, 0, 'pylon-right')
  box(12, 2, 3, 0, 13, 0, 'lintel')
  g.userData.slab = box(8, 12, 1.2, 0, 6, 0, 'slab')
  return g
}

/**
 * Adds the Vault door (when `world.places.vault` is not null) and one diamond doorway per `places.portals` to `scene`.
 * `open` is `{ vault: () => boolean, portals: () => boolean }` (installVault's vaultOpen and portalsOpen); `alloy` returns a fresh alloy material; `hum` is silentHum's shape.
 * Returns `{ group, vault, portals: Map id -> Group, update(dt), dispose() }`. A portal's pane glows when open; the door's slab sinks into the ground when open.
 */
export function mountLandmarks({ THREE, scene, world, open, alloy = () => placeholderAlloy(THREE), hum = silentHum }) {
  const group = new THREE.Group()
  group.name = 'landmarks'
  const ring = diamondRing(THREE), paneGeo = diamondPane(THREE)
  const inertPane = new THREE.MeshBasicMaterial({ color: 0x050507, side: THREE.DoubleSide })
  const openPane = new THREE.MeshBasicMaterial({ color: 0x8fd8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })

  const { vault } = world.places
  let door = null
  if (vault !== null) {
    door = vaultDoor(THREE, alloy)
    door.position.set(vault.x, vault.y, vault.z)
    door.rotation.y = vault.yaw
    group.add(door)
  }
  const portals = new Map()
  for (const p of world.places.portals) {
    const g = new THREE.Group()
    g.name = `portal-${p.id}`
    g.add(new THREE.Mesh(ring, alloy()))
    const pane = new THREE.Mesh(paneGeo, inertPane)
    pane.name = 'pane'
    g.add(pane)
    g.position.set(p.x, p.y + DIAMOND_R, p.z)
    group.add(g)
    portals.set(p.id, g)
    hum.start(p.id, p.x, p.y, p.z)
  }
  scene.add(group)

  let t = 0
  return {
    group, vault: door, portals,
    update(dt) {
      t += dt
      const on = open.portals()
      for (const g of portals.values()) g.getObjectByName('pane').material = on ? openPane : inertPane
      openPane.opacity = 0.45 + 0.15 * Math.sin(t * 2)
      if (door !== null) door.userData.slab.position.y = open.vault() ? -6 : 6
    },
    dispose() {
      scene.remove(group)
      for (const p of portals.keys()) hum.stop(p)
      group.traverse((o) => { if (o.geometry !== undefined) o.geometry.dispose(); if (o.material !== undefined && o.material !== inertPane && o.material !== openPane) o.material.dispose() })
      ring.dispose(); paneGeo.dispose(); inertPane.dispose(); openPane.dispose()
    },
  }
}
