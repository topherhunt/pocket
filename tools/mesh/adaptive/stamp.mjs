// The stamp build.mjs leaves in a mesh's `asset.extras.mesh`: which method built it, how well it did, and the hash of its colour map. The
// ship tools take no mesh without the current one and carry it into public/ with the hash of the map as they encoded it (`shipMap`), and
// scripts/check-mesh-dna.mjs refuses a shipped mesh that lacks it or whose map is not the one hashed.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readGlbChunks, viewOf, webpSize } from '../../tripo-pack.mjs'

/** Raised when the method improves enough that every mesh should be built again. */
export const METHOD = 'warped-texels-1'

/** A GLB's JSON chunk. */
export const glbJson = (file) => {
  const b = fs.readFileSync(file)
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString())
}

export const mapHash = (bytes) => createHash('sha1').update(bytes).digest('hex')

/** WebP quality of a shipped colour map (design/43-remesh.md "Shipping it"). */
export const SHIP_QUALITY = 90

/** An image's bytes (PNG, or a build's lossless WebP) as the WebP that ships. The one lossy step: never feed it a map that already shipped. */
export function encodeMap(bytes) {
  const r = spawnSync('cwebp', ['-quiet', '-q', String(SHIP_QUALITY), '-sharp_yuv', '-m', '6', '-o', '-', '--', '-'], { input: bytes, maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(`cwebp failed (brew install webp): ${r.error?.message ?? r.stderr}`)
  return r.stdout
}

/** A built map ready to ship: `{ map, stamp }`, encoded, with the stamp naming the encoded bytes. `mask` turns the built bytes into a PAM with the glow in its alpha: glowMask, or a building's window mask (tools/props/gen/window-mask.mjs). */
export function shipMap(bytes, stamp, mask = null) {
  if (!isLossless(bytes)) throw new Error('the built map is already lossy -- rebuild it with tools/mesh/adaptive/build.mjs')
  const map = encodeMap(mask ? mask(bytes) : bytes)
  return { map, stamp: { ...stamp, map: mapHash(map) } }
}

/** An image's WebP bytes as an RGBA PAM: `{ pam, start }`, its texels from byte `start`. Through a file, since dwebp now and then hangs reading a pipe. */
export function decodeMap(bytes) {
  const file = path.join(os.tmpdir(), `map-${process.pid}.webp`)
  fs.writeFileSync(file, bytes)
  const r = spawnSync('dwebp', ['-quiet', '-pam', '-o', '-', '--', file], { maxBuffer: 1 << 28 })
  fs.unlinkSync(file)
  if (r.status !== 0) throw new Error(`dwebp failed (brew install webp): ${r.error?.message ?? r.stderr}`)
  const pam = r.stdout, start = pam.indexOf('ENDHDR\n') + 7
  if (start < 7 || !pam.toString('latin1', 0, start).includes('DEPTH 4')) throw new Error('dwebp wrote no RGBA PAM')
  return { pam, start }
}

/**
 * A grey stone's map as a PAM whose alpha says what lights itself: 255 is plain stone and 128 full glow, for whatever is violet. It stops
 * at 128 because the encoder and a 2D canvas both spoil the colour under an alpha near 0.
 */
export function glowMask(bytes) {
  const { pam, start } = decodeMap(bytes)
  for (let i = start; i < pam.length; i += 4) {
    const violet = Math.min(pam[i], pam[i + 2]) - pam[i + 1]
    pam[i + 3] = 255 - Math.round(127 * Math.min(1, Math.max(0, (violet - 8) / 24)))
  }
  return pam
}

/** Whether a WebP is lossless. Blender wraps its WebP in an extended header, so the chunks are walked. */
export function isLossless(webp) {
  for (let at = 12; at < webp.length; at += 8 + webp.readUInt32LE(at + 4) + (webp.readUInt32LE(at + 4) & 1)) {
    const chunk = webp.toString('latin1', at, at + 4)
    if (chunk === 'VP8L') return true
    if (chunk === 'VP8 ') return false
  }
  throw new Error('a WebP with no image in it')
}

/** A build's colour map: its WebP bytes. */
function mapOf(file) {
  const { json, bin } = readGlbChunks(file)
  const tex = json.textures[json.materials[0].pbrMetallicRoughness.baseColorTexture.index]
  return viewOf(json, bin, json.images[tex.source ?? tex.extensions.EXT_texture_webp.source].bufferView)
}

/** Copies `src` to `out` with `info`, the method and the map's hash in its stamp. */
export function stampGlb(src, out, info) {
  const b = fs.readFileSync(src)
  const end = 20 + b.readUInt32LE(12)
  const json = JSON.parse(b.subarray(20, end).toString())
  json.asset.extras = { ...json.asset.extras, mesh: { method: METHOD, ...info, map: mapHash(mapOf(src)) } }
  let j = Buffer.from(JSON.stringify(json), 'utf8')
  j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 0x20)])
  const head = Buffer.from(b.subarray(0, 20))
  head.writeUInt32LE(20 + j.length + b.length - end, 8)
  head.writeUInt32LE(j.length, 12)
  fs.writeFileSync(out, Buffer.concat([head, j, b.subarray(end)]))
}

/** An installed build's stamp and its colour map: `{ stamp, map, px }`, the map as the WebP bytes the build solved. */
export function builtMap(id, file) {
  if (!fs.existsSync(file)) throw new Error(`${id}: no ${file} -- build it with node tools/mesh/adaptive/build.mjs ${id}`)
  const stamp = currentStamp(id, glbJson(file)), map = mapOf(file)
  const { width, height } = webpSize(map)
  if (width !== height) throw new Error(`${id}: the built map is ${width}x${height}, expected a square`)
  return { stamp, map, px: width }
}

/** The stamp of the installed build `file`, refusing a rig whose map (`bytes`) is not the one that build solved. */
export function boundStamp(id, file, bytes) {
  const { stamp, map, px } = builtMap(id, file)
  if (!map.equals(bytes)) throw new Error(`${id}: rigged from another build than ${file} -- rebind it with node tools/creatures/rig-kit.mjs all ${id}`)
  return { stamp, px }
}

/** The stamp of a GLB's JSON, refusing one this method did not build. */
export function currentStamp(name, json) {
  const stamp = json.asset.extras?.mesh
  if (stamp?.method !== METHOD) throw new Error(`${name}: built by ${stamp?.method ?? 'an unstamped tool'}, not ${METHOD} -- rebuild it with node tools/mesh/adaptive/build.mjs ${name}`)
  return stamp
}
