// ---------------------------------------------------------------------------
// THE PEOPLES' MESHES AND THEIR LOOKS (design/pocket/workstreams/peoples.md, design/pocket/peoples/variety.md).
// One shipped mesh per people and gender (public/creatures/<id>.glb, an atlas-textured GLB with the `human` clip set) and its variety atlas
// (<id>.vary.webp, tools/peoples/paint-variety.mjs), loaded by `loadPeopleMesh`. Every person drawn through a mesh is one instance of
// one draw; what makes them differ is a LOOK: four region colours, an overlay layer and a scale, written to a baked puppet's
// `paint` by `paintPuppet`.
//
//   humanLook({ gender, skin, tints: { hair, cloth, accent }, layer, scale })   a look from hex colours
//   rollHumanLook(key, gender)                                                  a deterministic one from an integer key
//   bodyLook(body, key, named)                                                  a townsfolk role's look: its theme, a person's skin and hair
// ---------------------------------------------------------------------------

import THREE from '../../three-instance.js'
import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'
import { Puppet, loadSkinnedAsset } from './puppet.js'
import { varyFlat, varyMaterial } from './baked-puppet.js'
import { CARD_RUNGS, LOD_DEG, LOD_STEP, critterCardExtents, distAt, ladderTier } from './critters.js'

/** The clips every people's mesh carries, as the world plays them. */
export const HUMAN_CLIPS = [
  'idle', 'walk', 'run', 'wave', 'beckon', 'gather', 'ride', 'ride-idle', 'threaten', 'recoil',
  'sit-in', 'sit-idle', 'sit-out', 'lie-in', 'lie-idle', 'lie-out', 'eat-in', 'eat-idle', 'eat-out', 'cower-in', 'cower-idle', 'cower-out',
  'talk-gesture', 'talk-point', 'talk-nod', 'talk-shrug',
]
// A people's GLB ships one mesh, its adaptive LOD0 (2000 triangles): one draw a gender, and the shared card pool stands in past it.
export const HUMAN_MESH = { male: 'human-male-a', female: 'human-female-a' }
/** Layer names in the order of the vary atlas's columns after the mask (tools/peoples/paint-variety.mjs LAYERS). */
export const LAYERS = ['grime', 'freckles', 'tattoo', 'wear', 'beard', 'elder']

/** A people's mesh: the loaded asset plus `vary`, `{ texture, columns, luma, layers }`, which dressPlain puts on a settled material. */
export async function loadPeopleMesh(id) {
  const asset = await loadSkinnedAsset(`creatures/${id}.glb`, { tiers: 1, clips: HUMAN_CLIPS, extras: 'biped' })
  if (!(asset.extras.height > 0)) throw new Error(`${id}: no turned height in its extras -- re-ship it`)
  if (asset.extras.legs.length !== 2) throw new Error(`${id}: no two legs in its extras -- re-ship it`)
  const res = await fetch(`creatures/${id}.vary.json`)
  if (!res.ok) throw new Error(`${id}.vary.json answered ${res.status} -- run tools/peoples/paint-variety.mjs`)
  const meta = await res.json()
  if (meta.layers.join() !== LAYERS.join()) throw new Error(`${id}: the vary atlas's layers are ${meta.layers}, the engine's are ${LAYERS}`)
  const texture = await new Promise((resolve, reject) => new THREE.TextureLoader().load(`creatures/${id}.vary.webp`, resolve, undefined, reject))
  texture.colorSpace = THREE.SRGBColorSpace
  texture.flipY = false
  texture.generateMipmaps = false
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  return { ...asset, ...asset.extras, vary: { texture, columns: meta.columns, luma: meta.regionLuma, color: meta.regionColor, texels: meta.regionTexels } }
}

// A person is drawn as the mesh (at most 36 of them at TOWNSFOLK.puppets a body, about 72k triangles, against frames that already carry 200-400k) out to twice the distance a person subtends LOD_DEG of arc, then as a card of the shared pool out to the wildlife cards' reach, then not at all. `humanRung` is 0 for the mesh, 1 for the card, HUMAN_RUNGS for neither.
export const HUMAN_RUNGS = 2
const HUMAN_STEPS = [LOD_STEP, LOD_STEP ** (CARD_RUNGS - 1)]
export const humanRung = (size, dist, prev) => ladderTier(distAt(size, LOD_DEG), HUMAN_STEPS, HUMAN_RUNGS, dist, prev)

/**
 * The picture of `look` for the shared SharedCards: the front of a person standing in `idle`, wearing the look's colours, photographed once, added as a spun card (so it faces her), and its index returned. `asset` is a loaded people's mesh (loadPeopleMesh). The look rides in the bounds because the bake cache hashes geometry, pose and bounds, not the material's colours.
 */
export function bakeHumanCard(renderer, cards, asset, look) {
  const box = new THREE.Box3().setFromBufferAttribute(asset.tiers[0].attributes.position)
  const bounds = { halfX: Math.max(Math.abs(box.min.x), Math.abs(box.max.x)), halfZ: Math.max(Math.abs(box.min.z), Math.abs(box.max.z)), height: asset.height, look: [look.skin, look.hair, look.cloth, look.accent, look.layer] }
  const { material, wear } = varyFlat(asset.map, asset.vary)
  const toLinear = (hex) => new THREE.Color().setHex(hex, THREE.SRGBColorSpace)
  wear({ skin: toLinear(look.skin), hair: toLinear(look.hair), cloth: toLinear(look.cloth), accent: toLinear(look.accent), layer: look.layer === null ? 0 : LAYERS.indexOf(look.layer) + 1 })
  const p = new Puppet(asset, { plain: material, in: material, out: material, uCut: { value: 1 } }, {})
  p.show(0)
  p.play('idle')
  p.step(0)
  p.group.updateMatrixWorld(true)
  const ext = critterCardExtents(bounds)
  const i = cards.addPicture({ kind: 'spun', cx: 0, cy: (ext.y0 + ext.y1) / 2, hw: ext.hz, hh: (ext.y1 - ext.y0) / 2 })
  cards.bake(renderer, i, p.group, asset.map, bounds, 'spun', ['front'])
  p.release()
  p.skeleton.dispose()
  material.dispose()
  return i
}

/** A human mesh's wardrobe (design/pocket/systems/npc-skins.md): `{ texture, looks }`, `looks` the skins' { name, set, role } in the order of the array's layers. */
export async function loadWardrobe(id) {
  const get = async (file) => {
    const res = await fetch(`creatures/skins/${file}`)
    if (!res.ok) throw new Error(`${file} answered ${res.status} -- run scripts/skins/pack.mjs`)
    return res
  }
  const { tile, cols, looks } = await (await get(`${id}.json`)).json()
  const sheet = await createImageBitmap(await (await get(`${id}.webp`)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const ctx = new OffscreenCanvas(tile, tile).getContext('2d', { willReadFrequently: true })
  const data = new Uint8Array(tile * tile * 4 * looks.length)
  looks.forEach((_, i) => {
    ctx.drawImage(sheet, -(i % cols) * tile, -Math.floor(i / cols) * tile)
    data.set(ctx.getImageData(0, 0, tile, tile).data, i * tile * tile * 4)
  })
  sheet.close()
  const texture = new THREE.DataArrayTexture(data, tile, tile, looks.length)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return { texture, looks }
}

/** The mesh ids, one settled material each: every puppet of a mesh is worn through its one. */
export const PEOPLE_MESHES = Object.values(HUMAN_MESH)

/** Puts a loaded mesh's colour map and variety atlas (and its `wardrobe`, for humans) on its settled material, before any puppet of it is drawn. */
export function dressPlain(plain, asset, wardrobe = null) {
  plain.map = asset.map
  plain.needsUpdate = true
  varyMaterial(plain, asset.vary, wardrobe)
}

// The roles a town building's trade is staffed by, best first (design/pocket/peoples/humans.md).
const TRADE_ROLES = { inn: ['innkeeper'], potions: ['alchemist', 'healer', 'herbalist'], enchanter: ['enchanter'], handler: ['tamer', 'shepherd', 'hunter'], trader: ['caravan-trader'] }

/** The skin a townsperson wears: their trade's where this wardrobe has one in the town's biome or `common`, else a biome skin rolled from `key`. Throws when the wardrobe has no skins for `biome`. */
export function townOutfit(looks, biome, trade, key) {
  const local = looks.filter((l) => l.set === biome)
  if (local.length === 0) throw new Error(`humans: no skins for the biome ${biome}`)
  const roles = TRADE_ROLES[trade]
  if (roles === undefined) throw new Error(`humans: no roles for the trade ${trade}`)
  const staff = [...local, ...looks.filter((l) => l.set === 'common')]
  const role = roles.find((r) => staff.some((l) => l.role === r))
  const from = role === undefined ? local : staff.filter((l) => l.role === role)
  return from[hash32(key, 0x5c1f) % from.length].name
}

// ---------------------------------------------------------------------------
// LOOKS. Colours are sRGB hex; the shader matches each region's brightness to the painted texture's.
// ---------------------------------------------------------------------------
const SKIN = [0xf1c9a5, 0xe6b48c, 0xd29b73, 0xc08560, 0xa56b45, 0x8a5636, 0x6b412a, 0x4f2f1f]
const HAIR = [0x1c130e, 0x2f1f13, 0x4a2f1a, 0x6b4726, 0x8c6a34, 0xb08a4c, 0xd2b27a, 0x8a3b1d, 0xa8a49a, 0xe4e0d8]
const CLOTH = [0xd9cbb0, 0xc9a24a, 0xa8542f, 0x6a7f45, 0x5f7388, 0x7a2f3f, 0x33477a, 0xe8e0cc, 0xb07a58, 0x8d7f66]
const ACCENT = [0x4a2f1c, 0x6b4423, 0x2e2a28, 0x7d2b24, 0x2f4f4f, 0x8a6a2a]

/** A look from hex colours. `gender` ('male' or 'female') picks the mesh; `layer` is a name of LAYERS or null; `scale` multiplies the person's height. */
export function humanLook({ gender, skin, tints, layer = null, scale = 1 }) {
  if (gender !== 'male' && gender !== 'female') throw new Error(`humanLook: gender is male or female, not ${gender}`)
  if (layer !== null && !LAYERS.includes(layer)) throw new Error(`humanLook: no layer named ${layer}`)
  for (const [name, c] of Object.entries({ skin, hair: tints.hair, cloth: tints.cloth, accent: tints.accent })) {
    if (!Number.isInteger(c) || c < 0 || c > 0xffffff) throw new Error(`humanLook: ${name} is a 24-bit colour, not ${c}`)
  }
  return { mesh: HUMAN_MESH[gender], gender, skin, hair: tints.hair, cloth: tints.cloth, accent: tints.accent, layer, scale }
}

const pickOf = (list, rand) => list[Math.floor(rand() * list.length)]
const _c = new THREE.Color()
const _hsl = { h: 0, s: 0, l: 0 }
/** `hex` nudged in hue, saturation and lightness by `rand`, so two people on one palette entry still differ. */
function jitter(hex, rand, amount = 0.05) {
  _c.setHex(hex, THREE.SRGBColorSpace)
  _c.getHSL(_hsl, THREE.SRGBColorSpace)
  _c.setHSL((_hsl.h + (rand() - 0.5) * amount * 0.5 + 1) % 1, Math.min(1, Math.max(0, _hsl.s + (rand() - 0.5) * amount * 2)), Math.min(0.95, Math.max(0.05, _hsl.l + (rand() - 0.5) * amount * 2)), THREE.SRGBColorSpace)
  return _c.getHex(THREE.SRGBColorSpace)
}

// Chance of each layer on a roll; the beard is the men's alone.
const LAYER_ODDS = [['grime', 0.14], ['freckles', 0.14], ['tattoo', 0.07], ['wear', 0.2], ['beard', 0.3], ['elder', 0.03]]

/** A look rolled from the integer `key`, the same on every client: palette skin and hair, cloth and accent, one layer or none, a scale within a few percent. */
export function rollHumanLook(key, gender) {
  const rand = mulberry32(hash32(key, 0x6a11))
  const skin = jitter(pickOf(SKIN, rand), rand)
  let layer = null
  const dice = rand()
  let at = 0
  for (const [name, odds] of LAYER_ODDS) {
    if (name === 'beard' && gender !== 'male') continue
    if (dice < (at += odds)) { layer = name; break }
  }
  return humanLook({ gender, skin, tints: { hair: jitter(pickOf(HAIR, rand), rand, 0.06), cloth: jitter(pickOf(CLOTH, rand), rand), accent: jitter(pickOf(ACCENT, rand), rand) }, layer, scale: 0.97 + rand() * 0.06 })
}

/**
 * A person of a nonhuman people's mesh: its own region colours (the atlas's mean skin, hair, cloth and accent) nudged by `key`, so they look like the people they are and no two alike. `vary` is the loaded mesh's. Humans' palettes would repaint a Mirefolk's skin; this never leaves the people's own range.
 */
export function nativeLook(gender, vary, key, role) {
  const rand = mulberry32(hash32(key, 0x7a71))
  const [skin, hair, cloth, accent] = vary.color
  const layer = rand() < 0.2 ? 'wear' : rand() < 0.15 ? 'grime' : null
  return humanLook({ gender, skin: jitter(skin, rand, 0.08), tints: { hair: jitter(hair, rand, 0.1), cloth: jitter(cloth, rand, 0.14), accent: jitter(accent, rand, 0.1) }, layer, scale: role === 'elder' ? 1.03 : 0.97 + rand() * 0.06 })
}

const REGIONS = ['skin', 'hair', 'cloth', 'accent'] // in the order of a mesh's `vary.texels`, the texels each covers
/** How unlike two looks are on a body whose regions cover `texels`, 0 for the same. */
export function lookGap(a, b, texels) {
  const all = texels.reduce((x, y) => x + y)
  let gap = a.layer === b.layer ? 0 : 0.01
  REGIONS.forEach((region, i) => { for (const s of [16, 8, 0]) gap += (texels[i] / all) * ((((a[region] >> s) & 255) - ((b[region] >> s) & 255)) / 255) ** 2 })
  return gap
}

/** The tint that gives a body painted in look `b` the mean colour of look `a`. */
export function lookTint(a, b, texels) {
  const mean = (look) => REGIONS.reduce((sum, region, i) => sum.add(_c.setHex(look[region], THREE.SRGBColorSpace).multiplyScalar(texels[i])), new THREE.Color(0, 0, 0))
  const to = mean(a), from = mean(b)
  return new THREE.Color(to.r / from.r, to.g / from.g, to.b / from.b)
}

// The townsfolk roles (layers/trades.js bodies), each on the man's mesh or the woman's, with the cloth and accent its trade wears. A `fixed` role never rolls skin or hair (the shopkeepers: a name points at one face). A `layer` of undefined rolls one with the person; `heightM` is the role's stature, so the child stands on the woman's mesh at a child's height.
const THEME = {
  blacksmith: { gender: 'male', heightM: 1.82, cloth: 0x3a3835, accent: 0x2a1d14, layer: 'grime' },
  alchemist: { gender: 'female', heightM: 1.62, cloth: 0x6b3f7a, accent: 0x2f5d4a, layer: null, fixed: { skin: 0xe6b48c, hair: 0x2f1f13 } },
  innkeeper: { gender: 'female', heightM: 1.68, cloth: 0xa8542f, accent: 0xe8e0cc, layer: 'freckles', fixed: { skin: 0xf1c9a5, hair: 0x8a3b1d } },
  farmer: { gender: 'female', heightM: 1.65, cloth: 0xc9b27a, accent: 0x6b4423, layer: undefined },
  shepherd: { gender: 'male', heightM: 1.75, cloth: 0x8d7f66, accent: 0x4a2f1c, layer: 'wear' },
  woodcutter: { gender: 'male', heightM: 1.85, cloth: 0x7a2f2a, accent: 0x33281c, layer: 'beard' },
  hunter: { gender: 'male', heightM: 1.78, cloth: 0x4f6a3a, accent: 0x5a3a1e, layer: 'tattoo', fixed: { skin: 0xa56b45, hair: 0x1c130e } },
  miner: { gender: 'male', heightM: 1.77, cloth: 0x6c6f73, accent: 0x3a3028, layer: 'grime', fixed: { skin: 0x8a5636, hair: 0x4a2f1a } },
  fisherman: { gender: 'female', heightM: 1.63, cloth: 0x3b5f7a, accent: 0xd9cbb0, layer: undefined },
  herbalist: { gender: 'female', heightM: 1.6, cloth: 0x5f8a4f, accent: 0xd9cbb0, layer: null, fixed: { skin: 0xd29b73, hair: 0xb08a4c } },
  thief: { gender: 'female', heightM: 1.6, cloth: 0x2f3338, accent: 0x5a1f1f, layer: 'tattoo' },
  trapper: { gender: 'male', heightM: 1.79, cloth: 0x6b4c2f, accent: 0xd9cbb0, layer: 'beard' },
  healer: { gender: 'female', heightM: 1.64, cloth: 0xe8e0cc, accent: 0x4f8a6f, layer: undefined },
  skald: { gender: 'male', heightM: 1.72, cloth: 0x2f4a7a, accent: 0xc9a24a, layer: undefined },
  guard: { gender: 'male', heightM: 1.83, cloth: 0x4a5a7a, accent: 0x7a7d80, layer: 'wear' },
  shieldmaiden: { gender: 'female', heightM: 1.72, cloth: 0x7a3030, accent: 0x7a7d80, layer: 'tattoo' },
  jarlsthane: { gender: 'male', heightM: 1.86, cloth: 0x7a2030, accent: 0xc9a24a, layer: 'beard' },
  battlemage: { gender: 'female', heightM: 1.68, cloth: 0x4a2f7a, accent: 0xc9a24a, layer: undefined },
  'child-villager-2': { gender: 'female', heightM: 1.25, cloth: 0xc98a3a, accent: 0x6b4423, layer: 'freckles' },
}

/** The named characters, fixed on the shared meshes: the opening's survivor (a man, sunburnt, in a tattered shirt over one shoulder) and the hermit (pale and weathered, white hair, the violet in his eyes). */
export const NAMED = {
  survivor: humanLook({ gender: 'male', skin: 0xd08a64, tints: { hair: 0x8c6a34, cloth: 0x8d7f66, accent: 0x4a2f1c }, layer: 'wear' }),
  hermit: humanLook({ gender: 'male', skin: 0xe6c3a4, tints: { hair: 0xe4e0d8, cloth: 0x5a4a3a, accent: 0x2e2a28 }, layer: 'elder', scale: 1.02 }),
}

function themeOf(body) {
  const t = THEME[body]
  if (t === undefined) throw new Error(`humans: no look for the body ${body}`)
  return t
}

/** 'male' or 'female': which of the two meshes a townsfolk role stands on. */
export const bodyGender = (body) => themeOf(body).gender

/** The mesh id a townsfolk role stands on. */
export const bodyMesh = (body) => HUMAN_MESH[themeOf(body).gender]

/** A townsfolk role's stature in metres. */
export const bodyHeight = (body) => themeOf(body).heightM

/** The person `key` standing as townsfolk role `body`: the role's theme, skin, hair, scale and (when the theme leaves it open) a layer rolled from `key`. `named` ('hermit', 'survivor') overrides the role's look. */
export function bodyLook(body, key, named = null) {
  if (named !== null) {
    if (NAMED[named] === undefined) throw new Error(`humans: no named look ${named}`)
    if (NAMED[named].gender !== themeOf(body).gender) throw new Error(`humans: ${named} is ${NAMED[named].gender}, the body ${body} stands on the other mesh`)
    return NAMED[named]
  }
  const t = themeOf(body)
  const roll = rollHumanLook(key, t.gender)
  const look = humanLook({
    gender: t.gender,
    skin: t.fixed ? t.fixed.skin : roll.skin,
    tints: { hair: t.fixed ? t.fixed.hair : roll.hair, cloth: t.fixed ? t.cloth : jitter(t.cloth, mulberry32(hash32(key, 0xc10f)), 0.04), accent: t.accent },
    layer: t.layer === undefined ? roll.layer : t.layer,
    scale: t.fixed ? 1 : roll.scale,
  })
  return look
}

/** Writes `look` onto a baked puppet worn through a varied material. */
export function paintPuppet(puppet, look) {
  if (!puppet.baked) return
  const p = puppet.paint
  if (p === null) throw new Error('paintPuppet: the puppet is not worn through a varied material')
  p.skin.setHex(look.skin, THREE.SRGBColorSpace)
  p.hair.setHex(look.hair, THREE.SRGBColorSpace)
  p.cloth.setHex(look.cloth, THREE.SRGBColorSpace)
  p.accent.setHex(look.accent, THREE.SRGBColorSpace)
  p.layer = look.layer === null ? 0 : LAYERS.indexOf(look.layer) + 1
}
