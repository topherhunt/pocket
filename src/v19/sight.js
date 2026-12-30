// What ground can be seen from where, baked: for each CELL m square that can be walked, a bit for each BLOCK m square of each sector's ground, set if any of it shows past the hills from an eye there. Written by scripts/v19-sight.mjs, read by view.js, which leaves out the tiles it hides. Three-free. Design: design/pocket/26-terrain-v19.md "What hills hide".
export const CELL = 8, PART = 4, BLOCK = 128 // metres
export const PARTS = (CELL / PART) ** 2
/** An eye this far (m) over the lowest ground of its PART m square, at the least, up to this far over the highest, is one the bits hold for. One crouched, or in a tunnel, is under the first, a flier's over the second. */
export const EYES = [1.2, 2.5]
export const NEAR = 48 // tiles nearer than this (m) are drawn whatever the bits say
export const NONE = 32767 // the span of a part the bits do not hold for
const UNIT = 10 // spans are in tenths of a metre

/** Which bit is a sector's block's, at [sector * w * h + block], or -1 where it has no ground: `of` lists each sector's blocks. */
export function bitsOf({ w, h, of }) {
  const map = new Int32Array(of.length * w * h).fill(-1)
  let n = 0
  of.forEach((list, s) => { for (const b of list) map[s * w * h + b] = n++ })
  return { map, n }
}

/** `head` is `{ ground, x0, z0, w, h, blocks: { x0, z0, w, h, of } }`, `ground` what groundKey gives; `cells` each `{ at, spans, seen }`: its place in the w * h grid, the lowest and highest ground (m) of each of its parts or null, and a byte a bit. -> the file's bytes before they are deflated, and its head. */
export function encodeSight(head, cells) {
  const n = cells.length, wide = Math.ceil(bitsOf(head.blocks).n / 8), body = new Uint8Array(n * (4 + PARTS * 4 + wide)), at = new Int32Array(body.buffer, 0, n), spans = new Int16Array(body.buffer, n * 4, n * PARTS * 2)
  cells.forEach((c, i) => {
    at[i] = c.at
    c.spans.forEach((s, k) => spans.set(s ? [Math.floor(s[0] * UNIT), Math.ceil(s[1] * UNIT)] : [NONE, NONE], (i * PARTS + k) * 2))
    c.seen.forEach((v, b) => { if (v) body[n * (4 + PARTS * 4) + i * wide + (b >> 3)] |= 1 << (b & 7) })
  })
  return { head: { ...head, n }, body }
}

/** Names the ground the bits were baked on: `packs` each `{ name, stamp, levels }`. */
export const groundKey = (packs) => packs.map(({ name, stamp, levels }) => `${name}:${stamp}:${levels.map((l) => l.near).join('/')}`).sort().join(' ')

/** The file: its head's length as Uint32, the head as JSON, then the body, deflated. */
export async function decodeSight(buffer) {
  const size = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)))
  return new Sight(head, await new Response(new Blob([new Uint8Array(buffer, 4 + size)]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
}

export class Sight {
  #at; #spans; #bits; #wide; #map; #row = -1
  constructor(head, body) {
    const { n, w, h, blocks } = head
    this.head = head
    const { map, n: bits } = bitsOf(blocks)
    this.#map = map; this.#wide = Math.ceil(bits / 8)
    if (body.byteLength !== n * (4 + PARTS * 4 + this.#wide)) throw new Error('sight: sight.bin is cut short')
    this.places = new Int32Array(body, 0, n)
    this.#at = new Int32Array(w * h).fill(-1)
    this.places.forEach((at, i) => { this.#at[at] = i })
    this.#spans = new Int16Array(body, n * 4, n * PARTS * 2)
    this.#bits = new Uint8Array(body, n * (4 + PARTS * 4))
  }

  /** Row i as it is baked: `{ at, spans }`, its place in the grid and its parts' spans in tenths of a metre. */
  part(i) { return { at: this.places[i], spans: this.#spans.subarray(i * PARTS * 2, (i + 1) * PARTS * 2) } }

  /** Takes the eye to (x, y, z): whether anything is known of what it sees. */
  look(x, y, z) {
    const { x0, z0, w, h } = this.head, i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL)
    this.#row = i < 0 || j < 0 || i >= w || j >= h ? -1 : this.#at[j * w + i]
    if (this.#row < 0) return false
    const k = (this.#row * PARTS + Math.floor((z - z0 - j * CELL) / PART) * (CELL / PART) + Math.floor((x - x0 - i * CELL) / PART)) * 2, low = this.#spans[k]
    if (low === NONE || y < low / UNIT + EYES[0] || y > this.#spans[k + 1] / UNIT + EYES[1]) this.#row = -1
    return this.#row >= 0
  }

  /** Whether any of a sector's tile `t` may show from where the eye is. */
  sees(t, sector) {
    if (this.#row < 0) return true
    if (t.sightRow === this.#row) return t.sighted
    const { x0, z0, w, h } = this.head.blocks, i0 = Math.floor((t.x - x0) / BLOCK), j0 = Math.floor((t.z - z0) / BLOCK), m = Math.max(1, t.s / BLOCK)
    let seen = false
    for (let j = j0; j < j0 + m && !seen; j++) for (let i = i0; i < i0 + m; i++) {
      if (i < 0 || j < 0 || i >= w || j >= h) throw new Error(`sight: a tile at ${t.x}, ${t.z} lies off the baked blocks`)
      const b = this.#map[(sector * h + j) * w + i]
      if (b >= 0 && this.#bits[this.#row * this.#wide + (b >> 3)] & (1 << (b & 7))) { seen = true; break }
    }
    t.sightRow = this.#row
    return (t.sighted = seen)
  }
}
