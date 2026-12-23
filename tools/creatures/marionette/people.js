// The peoples as bodies the marionette page can draw: each shipped people's mesh, its parts, its clips as the roster's pose texels, and its looks as layers of one array texture.
import * as THREE from 'three'
import { cloneBones } from '/src/v2/render/puppet.js'
import { varyFlat } from '/src/v2/render/baked-puppet.js'
import { HUMAN_MESH, LAYERS, loadPeopleMesh, loadWardrobe, lookGap, nativeLook } from '/src/v2/render/humans.js'

export const PEOPLE = {
  'human-male-a': 'Human man', 'human-female-a': 'Human woman', 'leafkin-female-a': 'Leafkin', 'windsworn-male-a': 'Windsworn', 'mirefolk-male-a': 'Mirefolk man', 'mirefolk-female-a': 'Mirefolk woman',
  'bonewardens-male-a': 'Bonewarden man', 'bonewardens-female-a': 'Bonewarden woman', 'rememberers-female-e': 'Rememberer',
}
/** The skins the trial page photographs, by name; the bake takes the whole wardrobe. */
const OUTFITS = {
  'human-male-a': ['m-farmer', 'm-hermit', 'm-enchanter'],
  'human-female-a': ['f-herbalist', 'f-innkeeper', 'f-enchanter'],
}
const BIOMES = ['snow', 'jungle', 'desert']
const NATIVE_LOOKS = 6 // of each nonhuman mesh: a far person wears the nearest of them
const ROLLS = 256 // people they are picked from
/** The trial page's clips, under the names a creature's have. */
const CLIPS = { idle: 'idle', walk: 'walk', run: 'run', attack: 'threaten', sleep: 'lie-idle', sit: 'sit-idle', talk: 'talk-gesture' }
const LOOK_PX = 512

/** The parts of the peoples' shared skeleton, for `partsOf`: the torso takes the hips, collarbones and neck, a shin its foot, a forearm its hand. */
function partsFor(names) {
  const has = (n) => names.includes(n), out = [{ name: 'torso', joints: ['Pelvis', 'Spine1', 'Spine2', 'Chest', 'Clavicle.L', 'Clavicle.R', 'Neck'], to: 'Neck', order: 1, ends: true, core: true }]
  out.push({ name: 'head', joints: ['Head'], to: null, order: 3, ends: true, kind: 'head' })
  const tail = names.filter((n) => /^Tail\d$/.test(n))
  // The last piece holds two joints, so that it has a length.
  if (tail.length) { const c = tail.length >> 1; out.push({ name: 'tail0', joints: tail.slice(0, c), to: tail[c], order: 0 }, { name: 'tail1', joints: tail.slice(c), to: tail.at(-1), order: 0 }) }
  for (const s of ['.L', '.R']) {
    const shin = ['Knee', 'Hock', 'Ankle', 'Toe'].map((n) => n + s).filter(has)
    out.push({ name: `thigh${s}`, joints: [`Hip${s}`], to: `Knee${s}`, order: 1.5 }, { name: `shin${s}`, joints: shin, to: `Ankle${s}`, order: 1.5 })
    out.push({ name: `arm${s}`, joints: [`Shoulder${s}`], to: `Elbow${s}`, order: 2 }, { name: `forearm${s}`, joints: ['Elbow', 'Wrist', 'Hand'].map((n) => n + s).filter(has), to: `Wrist${s}`, order: 2 })
    for (const t of ['A', 'B']) {
      const c = [1, 2, 3].map((k) => `Tentacle${t}${k}${s}`)
      if (has(c[0])) out.push({ name: `tentacle${t}${s}.0`, joints: [c[0]], to: c[1], order: 2 }, { name: `tentacle${t}${s}.1`, joints: c.slice(1), to: c[2], order: 2 })
    }
  }
  return out
}

/** The clips sampled at `fps` as half floats, two texels a joint (rotation, then translation in metres), their starts counted from `base`. `names` maps each clip's name here to its name in the GLB. */
function bakeClips(asset, k, fps, base, names) {
  const copies = new Map(), rig = cloneBones(asset.root, copies), mixer = new THREE.AnimationMixer(rig)
  const bones = asset.skeleton.bones.map((b) => copies.get(b)), half = THREE.DataUtils.toHalfFloat
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
  const texels = [], clips = {}
  for (const [name, from] of Object.entries(names)) {
    const clip = asset.clips.find((c) => c.name === from), loop = !/^attack$|-(in|out)$/.test(name), dur = clip.duration
    const frames = loop ? Math.max(2, Math.round(dur * fps)) : Math.floor(dur * fps) + 1
    mixer.stopAllAction()
    const action = mixer.clipAction(clip).play()
    clips[name] = { start: base + texels.length / 4, frames, dur, loop, rate: 1 }
    for (let f = 0; f < frames; f++) {
      action.time = loop ? (f / frames) * dur : f / fps
      mixer.update(0)
      rig.updateMatrixWorld(true)
      bones.forEach((b, j) => {
        m.multiplyMatrices(b.matrixWorld, asset.skeleton.boneInverses[j]).decompose(p, q, s)
        if (Math.max(Math.abs(s.x - 1), Math.abs(s.y - 1), Math.abs(s.z - 1)) > 1e-2) throw new Error(`${from}: ${b.name} is scaled, and a pose texel holds no scale`)
        texels.push(...[q.x, q.y, q.z, q.w, p.x * k, p.y * k, p.z * k, 0].map(half))
      })
    }
  }
  return { texels, clips }
}

/** The GLB's LOD0 in metres, with the roster's attribute names and weights of 0 to 255. */
function geometryOf(asset, k) {
  const src = asset.tiers[0], g = new THREE.BufferGeometry(), n = src.attributes.position.count
  const { position, normal, uv, skinIndex, skinWeight } = src.attributes
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 2), J = new Uint8Array(n * 4), W = new Uint8Array(n * 4)
  for (let v = 0; v < n; v++) {
    for (let a = 0; a < 3; a++) { P[v * 3 + a] = position.getComponent(v, a) * k; N[v * 3 + a] = normal.getComponent(v, a) }
    for (let a = 0; a < 2; a++) T[v * 2 + a] = uv.getComponent(v, a)
    for (let a = 0; a < 4; a++) { J[v * 4 + a] = skinIndex.getComponent(v, a); W[v * 4 + a] = Math.round(skinWeight.getComponent(v, a) * 255) }
  }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(T, 2))
  g.setAttribute('aJoint', new THREE.BufferAttribute(J, 4, false))
  g.setAttribute('aWeight', new THREE.BufferAttribute(W, 4, true))
  g.setIndex(new THREE.BufferAttribute(Uint16Array.from(src.index.array), 1))
  return g
}

/** The looks that stand for a nonhuman people: of ROLLS rolled ones, those that between them leave every other the least far from one. */
function nativeLooks(id, vary) {
  const rolls = Array.from({ length: ROLLS }, (_, i) => nativeLook(id.includes('-male-') ? 'male' : 'female', vary, i * 7919 + 3, null))
  const near = rolls.map(() => Infinity), picked = []
  while (picked.length < NATIVE_LOOKS) {
    const left = rolls.map((l) => rolls.reduce((sum, o, i) => sum + Math.min(near[i], lookGap(l, o, vary.texels)), 0))
    const best = rolls[left.indexOf(Math.min(...left))]
    rolls.forEach((o, i) => { near[i] = Math.min(near[i], lookGap(best, o, vary.texels)) })
    picked.push(best)
  }
  return picked.map(({ skin, hair, cloth, accent, layer }) => ({ skin, hair, cloth, accent, layer }))
}

/** A nonhuman people's recoloured skins, each flattened to a whole texture: the game mixes the four colours in the mesh's shader, and a photograph needs only the result. */
function flattenLooks(renderer, asset, looks) {
  const { material, wear } = varyFlat(asset.map, asset.vary), linear = (hex) => new THREE.Color().setHex(hex, THREE.SRGBColorSpace)
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), scene = new THREE.Scene().add(quad), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  cam.position.z = 1
  const rt = new THREE.WebGLRenderTarget(LOOK_PX, LOOK_PX, { colorSpace: THREE.SRGBColorSpace }), size = LOOK_PX * LOOK_PX * 4, data = new Uint8Array(size * looks.length)
  looks.forEach((look, i) => {
    wear({ skin: linear(look.skin), hair: linear(look.hair), cloth: linear(look.cloth), accent: linear(look.accent), layer: look.layer === null ? 0 : LAYERS.indexOf(look.layer) + 1 })
    renderer.setRenderTarget(rt)
    renderer.render(scene, cam)
    renderer.readRenderTargetPixels(rt, 0, 0, LOOK_PX, LOOK_PX, data.subarray(i * size, (i + 1) * size))
  })
  renderer.setRenderTarget(null)
  rt.dispose()
  const texture = new THREE.DataArrayTexture(data, LOOK_PX, LOOK_PX, looks.length)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return { texture, looks: looks.map((look, i) => ({ layer: i, name: `look ${i + 1}`, look })) }
}

async function humanLooks(id, all) {
  const { texture, looks } = await loadWardrobe(id)
  if (all) return { texture, looks: looks.map(({ name }, layer) => ({ layer, name })) }
  const names = [...OUTFITS[id], ...BIOMES.map((b) => looks.find((l) => l.set === b).name)]
  return { texture, looks: names.map((name) => {
    const layer = looks.findIndex((l) => l.name === name)
    if (layer < 0) throw new Error(`${id}: no skin named ${name}`)
    return { layer, name }
  }) }
}

/** One people, unclothed: `{ asset, person: { id, body, geometry, rig }, texels }`, with the clips `names` picks, or every one it ships under its own name. */
export async function loadPerson(id, { fps, base = 0, names = null }) {
  const asset = await loadPeopleMesh(id), k = asset.sizeM / asset.height, { bones, boneInverses } = asset.skeleton
  const { texels, clips } = bakeClips(asset, k, fps, base, names ?? Object.fromEntries(asset.clips.map((c) => [c.name, c.name])))
  const geometry = geometryOf(asset, k)
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  // GLTFLoader drops the dot from a node's name.
  const joined = bones.map((b) => b.name.replace(/([a-z\d])([LR])$/, '$1.$2'))
  const joints = bones.map((b, j) => ({ name: joined[j], at: new THREE.Vector3().setFromMatrixPosition(boneInverses[j].clone().invert()).multiplyScalar(k).toArray(), parent: bones.indexOf(b.parent) }))
  const body = { id, plan: 'biped', sizeM: asset.sizeM, joints: bones.length, clips, speeds: { walk: asset.gait.walk * k }, bounds: { min: min.toArray(), max: max.toArray() } }
  return { asset, person: { id, geometry, rig: { joints, parts: partsFor(joined) }, body }, texels }
}

/** Every people: `{ people: [{ id, body, geometry, rig, color, skins: { texture, looks } }], texels }`, `texels` the poses to append to the roster's at texel `base`. With `all`, as the game ships them, every clip and every look; else the trial page's few, which its pictures at 64 have room for. */
export async function loadPeople(renderer, { fps, base = 0, all = false }) {
  const texels = [], people = []
  for (const id of Object.keys(PEOPLE)) {
    const { asset, person, texels: poses } = await loadPerson(id, { fps, base: base + texels.length / 4, names: all ? null : CLIPS })
    for (const v of poses) texels.push(v)
    const human = Object.values(HUMAN_MESH).includes(id)
    people.push({ ...person, color: asset.vary.color, regions: asset.vary.texels, skins: human ? await humanLooks(id, all) : flattenLooks(renderer, asset, nativeLooks(id, asset.vary).slice(0, all ? NATIVE_LOOKS : 1)) })
  }
  return { people, texels }
}
