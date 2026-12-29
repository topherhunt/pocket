// The baked survey of the land (scripts/bake-survey.mjs): what every CELL m square of floor is like. Three-free. Row by row from -HALF, a plane at a time.
import { HALF } from '../v19/world.js'

export const CELL = 4, SIDE = (2 * HALF) / CELL
export const ENDS = { through: 0, pocket: 1, tip: 2, choke: 3 }
/** room: the island's index of the square's room, 65535 off the floor. walk: metres of walking from the start, 65535 where there is no way. district: its sector times 6 and its biome, 255 for none. ends: one of ENDS. width: metres between walls, or ledges too tall to step up. level: quarters of a metre of level ground all round. sea: eights of metres; water: twos, to any inland. shelter, view: percent. */
export const PLANES = { room: Uint16Array, walk: Uint16Array, district: Uint8Array, ends: Uint8Array, width: Uint8Array, level: Uint8Array, sea: Uint8Array, water: Uint8Array, shelter: Uint8Array, view: Uint8Array }

export function encodeSurvey(planes) {
  const parts = Object.entries(PLANES).map(([name, Kind]) => { const p = planes[name]; if (!(p instanceof Kind) || p.length !== SIDE * SIDE) throw new Error(`survey: ${name} is not a plane`); return new Uint8Array(p.buffer, p.byteOffset, p.byteLength) })
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0))
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.length }
  return out
}

export function decodeSurvey(bytes) {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), out = {}
  let o = 0
  for (const [name, Kind] of Object.entries(PLANES)) { out[name] = new Kind(buffer, o, SIDE * SIDE); o += out[name].byteLength }
  if (o !== buffer.byteLength) throw new Error(`survey: ${buffer.byteLength} bytes for ${o}`)
  return out
}

/** The square (x, z) is in, or -1 off the map. */
export const squareAt = (x, z) => { const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); return i < 0 || j < 0 || i >= SIDE || j >= SIDE ? -1 : j * SIDE + i }

/** survey.bin's ArrayBuffer to its planes. */
export const openSurvey = async (packed) => decodeSurvey(new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()))

const GREY = [120, 112, 130], BIOME = [[70, 150, 60], [214, 110, 50], [20, 190, 140], [240, 205, 90], [130, 95, 170], [225, 238, 255]] // forest, canyon, jungle, desert, swamp, snow, as world.js orders them
const COOL = [[250, 245, 140], [120, 205, 100], [35, 150, 145], [45, 85, 160], [60, 25, 90]], HEAT = [...COOL].reverse()
const mix = (ramp, t) => { const f = Math.min(1, Math.max(0, t)) * (ramp.length - 1), i = Math.min(ramp.length - 2, Math.floor(f)); return ramp[i].map((v, k) => v + (ramp[i + 1][k] - v) * (f - i)) }
const steps = (ramp, stops, read, unit) => ({ colour: (p, c) => { const v = read(p, c), i = stops.findIndex((s) => v < s); return mix(ramp, (i < 0 ? stops.length : i) / stops.length) }, key: [...stops.map((s, i) => [mix(ramp, i / stops.length), i ? `${stops[i - 1]} to ${s} ${unit}` : `under ${s} ${unit}`]), [mix(ramp, 1), `${stops.at(-1)} ${unit} or more`]] })
const walk = steps(COOL, [250, 500, 1000, 1500, 2000, 2500, 3000, 3500], (p, c) => p.walk[c], 'm')
const END = [[[175, 205, 200], 'on the way to somewhere'], [[255, 150, 40], 'in a pocket with one way in'], [[225, 30, 45], 'a dead end'], [[125, 40, 230], 'a chokepoint: the only way to 5,000 m² or more']]
/** What the page can colour the floors by: `{ label, colour(planes, square) as 0 to 255 rgb, key: [[rgb, words]] }`. */
export const VIEWS = {
  walk: { label: 'walk from the start', colour: (p, c) => (p.walk[c] === 0xffff ? GREY : walk.colour(p, c)), key: [...walk.key, [GREY, 'no way there on foot']] },
  district: { label: 'districts', colour: (p, c) => { const d = p.district[c]; return d === 255 ? GREY : BIOME[d % 6].map((v) => v * (Math.floor(d / 6) % 2 ? 0.72 : 1)) }, key: ['forest', 'canyon', 'jungle', 'desert', 'swamp', 'snow'].map((n, i) => [BIOME[i], n]).concat([[GREY, 'none']]) },
  ends: { label: 'dead ends and chokepoints', colour: (p, c) => END[p.ends[c]][0], key: END },
  width: { label: 'width', ...steps(HEAT, [3, 6, 10, 20, 40], (p, c) => p.width[c], 'm') },
  room: { label: 'room to build', ...steps(HEAT, [1, 2, 3, 5, 8], (p, c) => p.level[c] / 4, 'm of level ground all round') },
  sea: { label: 'distance to the sea', ...steps(COOL, [25, 50, 100, 200, 400, 700], (p, c) => p.sea[c] * 8, 'm') },
  water: { label: 'distance to inland water', ...steps(COOL, [10, 25, 50, 100, 200], (p, c) => p.water[c] * 2, 'm') },
  shelter: { label: 'shelter', ...steps(HEAT, [15, 30, 50, 70, 85], (p, c) => p.shelter[c], '% walled in') },
  view: { label: 'view', ...steps(HEAT, [5, 10, 20, 35, 50], (p, c) => p.view[c], '% of the land within 600 m seen') },
}

/** The square's figures in words. */
export function tell(p, c, biomes) {
  if (c < 0 || p.room[c] === 0xffff) return 'no floor here'
  const d = p.district[c], more = (v, top, unit) => `${v >= top ? 'over ' : ''}${v} ${unit}`
  return `${d === 255 ? 'no district' : `${biomes[d % 6].name}, sector ${Math.floor(d / 6)}`}; ${p.walk[c] === 0xffff ? 'no way here on foot' : `${p.walk[c]} m walk from the start`}; ${END[p.ends[c]][1]}; ${p.width[c]} m wide, ${(p.level[c] / 4).toFixed(1)} m of level ground all round; ${more(p.sea[c] * 8, 2040, 'm')} to the sea, ${more(p.water[c] * 2, 510, 'm')} to inland water; ${p.shelter[c]}% walled in, sees ${p.view[c]}% of the land near`
}
