// The world village-meshes.html stands the buildings in: the game's own sky, sun and fog (stage.js), ground tiles, trees and their far cards (flora.js), grass, ferns and town props, on flat ground. Two sites share the one scene, too far apart to see each other.
import THREE from './three-instance.js'
import { createStage } from './game/world/stage.js'
import { createFlora } from './game/world/flora.js'
import { FERN_TIER } from './game/world/foliage-art.js'
import { WorldClock } from './clock.js'
import { buildShipFernTiers } from './props/fern-bank.js'
import { buildBladeClump, createBladeMaterial } from './props/grass-blades.js'
import { loadProp, TOWN_PROPS } from './v2/render/town-props.js'
import { layerFile, layerMetres } from './world/ground-layers.js'
import { mulberry32 } from './sim/mathx.js'
import { STYLE } from './v5/style.js'

const CARD_PX = 128
const GROUND_R = 420, CLEARING_M = 24, WOOD_R = 300, GRASS_R = 34, PATH_HALF_M = 1.7
const PROPS = { ...TOWN_PROPS, 'forest-fence': { size: 2.4 } }

// Where everything stands, in metres from the site's centre; a building's and a prop's front faces +z, turned by `yaw`. The path runs along x at `pathZ`.
const SITES = {
  forest: {
    at: [0, 0], pathZ: 8, trees: [['oak-proc', 0.3], ['pine', 0.62], ['antlerbush-1', 1]], spacing: 8, odds: 0.75, grass: 0.8, ferns: 0.22,
    buildings: { 'forest-alchemist': [-9, 0], 'forest-trading-post': [7, 0] },
    props: [['forest-well', -1.2, -5.5, 0.4], ['forest-woodpile', -14.6, 1, 0], ['forest-chopping-block', -14.4, 3.4, 0.5], ['barrel', 2.2, 4.4, 0], ['barrel', 1.5, 5, 1], ['crate', 12.8, 4, 0.3], ['crate', 13.3, 3.2, 0.9], ['lantern-post', -1.4, 5.6, 0], ['lantern-post', 3.4, 10.8, Math.PI], ['handcart', 12, 12.6, 1.2], ['bench', -8, 11.4, Math.PI], ['forest-fence', -14, 11.6, 0], ['forest-fence', -16.4, 11.6, 0]],
  },
  snow: {
    at: [1600, 0], pathZ: 10, trees: [['pine', 0.75], ['bristlecone-1', 0.93], ['snowcandle-1', 1]], spacing: 9, odds: 0.4, grass: 0.08, ferns: 0,
    buildings: { 'snow-dragon-longhouse': [0, 0] },
    props: [['snow-sled', 6.5, 6.6, 0.5], ['snow-cauldron', -6.8, 6.4, 0], ['snow-hide-frame', -9.5, 2, 0.7], ['snow-ski-rack', 7.4, 2.4, -0.4], ['barrel', 4.2, 6.2, 0], ['forest-woodpile', 8.2, -1.5, 0], ['lantern-post', -3.8, 7.6, 0]],
  },
}

/** A ground tile as the terrain shader reads it: divided by its own mean, so the ground's colour sets the hue; `grey` false keeps the tile's colour. */
async function groundTile(name, grey) {
  const img = await new THREE.ImageLoader().loadAsync(`/terrain/${layerFile(name)}`)
  const cv = new OffscreenCanvas(256, 256), cx = cv.getContext('2d', { willReadFrequently: true })
  cx.drawImage(img, 0, 0, 256, 256)
  const data = cx.getImageData(0, 0, 256, 256), px = data.data, c = new THREE.Color()
  if (grey) {
    const mean = [0, 0, 0], lin = new Float32Array(256 * 256 * 3)
    for (let i = 0; i < 65536; i++) c.setRGB(px[i * 4] / 255, px[i * 4 + 1] / 255, px[i * 4 + 2] / 255, THREE.SRGBColorSpace).toArray(lin, i * 3)
    for (let i = 0; i < lin.length; i++) mean[i % 3] += lin[i] / 65536
    for (let i = 0; i < 65536; i++) {
      c.setRGB(...[0, 1, 2].map((k) => Math.min(1, (lin[i * 3 + k] / mean[k]) * 0.5))).convertLinearToSRGB()
      px.set([c.r * 255, c.g * 255, c.b * 255], i * 4)
    }
  }
  for (let i = 3; i < px.length; i += 4) px[i] = 255
  const t = new THREE.DataTexture(px, 256, 256)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

async function layGround(scene, biome, { at, pathZ }) {
  const [tile, path] = await Promise.all([groundTile(biome, true), groundTile('path', false)])
  const m = layerMetres(biome), g = new THREE.CircleGeometry(GROUND_R, 64).rotateX(-Math.PI / 2)
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from({ length: g.attributes.position.count * 2 }, (_, i) => g.attributes.position.array[(i >> 1) * 3 + (i % 2) * 2] / m), 2))
  const floor = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tile }))
  floor.material.color.setRGB(...STYLE[biome].look.grass.map((v) => v * 2))
  floor.position.set(at[0], 0, at[1])
  // The path: full in the middle, fading over its last 0.6 m, with a slow wander.
  const pos = [], uv = [], col = [], index = [], len = 160
  for (let i = 0; i <= len; i++) {
    const x = i * 2 - len, z = pathZ + Math.sin(x * 0.06) * 1.2 * Math.min(1, Math.abs(x) / 25)
    for (const [o, a] of [[-PATH_HALF_M - 0.6, 0], [-PATH_HALF_M, 1], [PATH_HALF_M, 1], [PATH_HALF_M + 0.6, 0]]) {
      pos.push(x, 0.015, z + o); uv.push(x / layerMetres('path'), (z + o) / layerMetres('path')); col.push(1, 1, 1, a)
    }
    if (i) for (let k = 0; k < 3; k++) { const b = i * 4 + k, p = b - 4; index.push(p, p + 1, b, b, p + 1, b + 1) }
  }
  const r = new THREE.BufferGeometry()
  r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  r.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  r.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  r.setIndex(index)
  r.computeVertexNormals()
  const way = new THREE.Mesh(r, new THREE.MeshLambertMaterial({ map: path, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }))
  way.position.copy(floor.position)
  scene.add(floor, way)
}

/** Trees on a jittered grid outside the clearing, clear of the path and of a wedge to the south, so a house can be seen from 200 m. Rows are flora.js's x, y, z, scale, yaw. */
function plantTrees({ at, pathZ, trees, spacing, odds }) {
  const rand = mulberry32(7), rows = new Map()
  for (let gx = -WOOD_R; gx < WOOD_R; gx += spacing) {
    for (let gz = -WOOD_R; gz < WOOD_R; gz += spacing) {
      const x = gx + rand() * spacing, z = gz + rand() * spacing, keep = rand() < odds, pick = rand(), scale = 0.75 + rand() * 0.5, yaw = rand() * Math.PI * 2
      const d = Math.hypot(x, z)
      if (!keep || d < CLEARING_M || d > WOOD_R || Math.abs(z - pathZ) < 5 || (z > -14 && x > -16)) continue // open meadow on the front and the side, so every distance has a clear view
      const id = trees.find(([, p]) => pick <= p)[0]
      if (!rows.has(id)) rows.set(id, [])
      rows.get(id).push(at[0] + x, 0, at[1] + z, scale, yaw)
    }
  }
  return [...rows].map(([id, r]) => ({ key: `${id}/wood`, data: Float32Array.from(r) }))
}

function growUnderfoot(scene, site, biome, fern, blocked) {
  const rand = mulberry32(11), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color()
  const spots = (cell, odds, reach) => {
    const out = []
    for (let gx = -reach; gx < reach; gx += cell) for (let gz = -reach; gz < reach; gz += cell) {
      const x = gx + rand() * cell, z = gz + rand() * cell, keep = rand() < odds
      if (keep && Math.hypot(x, z) < reach && Math.abs(z - site.pathZ) > PATH_HALF_M + 0.9 && !blocked.some((b) => Math.abs(x - b.x) < b.hx && Math.abs(z - b.z) < b.hz)) out.push([x, z])
    }
    return out
  }
  const stand = (mesh, list, base, grow) => list.forEach(([x, z], i) => {
    const size = base + rand() * grow
    mesh.setMatrixAt(i, m4.compose(p.set(site.at[0] + x, -0.02, site.at[1] + z), q.setFromAxisAngle(up, rand() * 6.28), s.setScalar(size)))
  })
  const tufts = spots(1.3, site.grass, GRASS_R), blade = buildBladeClump({}, 1)
  blade.setAttribute('aTipMul', new THREE.InstancedBufferAttribute(Float32Array.from(tufts, () => 0.9 + rand() * 0.2), 1))
  const grass = new THREE.InstancedMesh(blade, createBladeMaterial({ wind: false }), tufts.length)
  stand(grass, tufts, 0.8, 0.5)
  const look = biome === 'snow' ? [0.55, 0.58, 0.5] : STYLE[biome].look.grass // undergrowth.js DRY
  tufts.forEach((_, i) => { const k = 0.85 + rand() * 0.3; grass.setColorAt(i, c.setRGB(look[0] * k, look[1] * k, look[2] * k)) })
  grass.frustumCulled = false
  scene.add(grass)
  const fronds = spots(2.4, site.ferns, GRASS_R + 10).filter(([x, z]) => Math.hypot(x, z) > 15)
  if (fronds.length === 0) return
  const ferns = new THREE.InstancedMesh(fern.geometry, fern.material, fronds.length)
  stand(ferns, fronds, 1, 0.9)
  ferns.frustumCulled = false
  scene.add(ferns)
}

/**
 * The scene, lit at ten in the morning, with `sizes` (Map of building id to its Vector3 size) leaving room in the grass for each.
 * @returns {{ scene, stand(id, root): void, spot(id): {x, z}, card(root, size): THREE.Object3D, aim(camera): void }} `aim` settles the sky and the trees for the camera about to draw.
 */
export async function createVillageWorld(renderer, sizes) {
  const scene = new THREE.Scene(), stage = createStage(scene, renderer), clock = new WorldClock({ hour: 10, anchorMs: 0 })
  const flora = createFlora(scene, { renderer })
  const spots = new Map(), head = new THREE.Vector3()
  for (const site of Object.values(SITES)) for (const [id, [x, z]] of Object.entries(site.buildings)) spots.set(id, { x: site.at[0] + x, z: site.at[1] + z })
  flora.setTiles(new Map(Object.entries(SITES).map(([biome, site]) => [biome, plantTrees(site)])))
  await Promise.all([stage.ready, flora.ready])
  const fern = { geometry: buildShipFernTiers().tiers[FERN_TIER].geometry, material: flora.group.getObjectByName('flora-pine').material }
  const n = fern.geometry.attributes.position.count
  if (!fern.geometry.hasAttribute('color')) fern.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3))
  if (!fern.geometry.hasAttribute('hem')) fern.geometry.setAttribute('hem', new THREE.BufferAttribute(new Float32Array(n), 1))
  await Promise.all(Object.entries(SITES).map(async ([biome, site]) => {
    await layGround(scene, biome, site)
    const blocked = Object.entries(site.buildings).map(([id, [x, z]]) => ({ x, z, hx: sizes.get(id).x / 2 + 0.2, hz: sizes.get(id).z / 2 + 0.2 }))
    await Promise.all(site.props.map(async ([id, x, z, yaw]) => {
      const prop = await loadProp(id, PROPS[id])
      const mesh = new THREE.Mesh(prop.geometry, new THREE.MeshLambertMaterial({ map: prop.map }))
      mesh.position.set(site.at[0] + x, 0, site.at[1] + z)
      mesh.rotation.y = yaw
      scene.add(mesh)
      blocked.push({ x, z, hx: 0.6, hz: 0.6 })
    }))
    growUnderfoot(scene, site, biome, fern, blocked)
  }))
  stage.update(head, 0, clock)

  return {
    scene,
    spot: (id) => spots.get(id),
    stand(id, root) { root.position.set(spots.get(id).x, 0, spots.get(id).z); scene.add(root) },
    /** The far card: the front in a square 128 px picture, photographed in this light, on a quad the caller turns to the eye. */
    card(root, size) {
      const side = Math.max(size.y, Math.hypot(size.x, size.z)) * 1.02
      const target = new THREE.WebGLRenderTarget(CARD_PX, CARD_PX, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType })
      const cam = new THREE.OrthographicCamera(-side / 2, side / 2, side, 0, 0.1, 200)
      cam.position.set(0, 0, 100)
      const booth = new THREE.Scene()
      scene.traverse((o) => { if (o.isLight) booth.add(o.clone()) })
      booth.add(root)
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(booth, cam)
      renderer.setRenderTarget(null)
      booth.remove(root)
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(side, side).translate(0, side / 2, 0), new THREE.MeshBasicMaterial({ map: target.texture, alphaTest: 0.5 }))
      return new THREE.Group().add(quad)
    },
    aim(camera) {
      camera.updateMatrixWorld()
      head.copy(camera.position)
      stage.update(head, 0, clock)
      flora.update(head, camera)
    },
  }
}
