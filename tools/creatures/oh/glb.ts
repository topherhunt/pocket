// The glTF container, the 3x4 affine maths and typed accessor io every rig step shares.
import fs from "node:fs";

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
/** Column-major 3x4: three basis columns then the translation. */
export type M34 = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

// --- the glTF fields the kit reads and writes --------------------------------

export interface GltfNode {
  name?: string;
  children?: number[];
  mesh?: number;
  skin?: number;
  matrix?: number[];
  translation?: Vec3;
  rotation?: Quat;
  scale?: Vec3;
}
export interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  min?: number[];
  max?: number[];
  sparse?: unknown;
}
export interface BufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}
export interface Primitive {
  attributes: Record<string, number>;
  indices?: number;
}
export interface Skin {
  joints: number[];
  inverseBindMatrices?: number;
  skeleton?: number;
}
export interface Animation {
  name: string;
  samplers: { input: number; output: number; interpolation: string }[];
  channels: { sampler: number; target: { node: number; path: string } }[];
  extras?: Record<string, unknown>;
}
export interface Gltf {
  scenes: { nodes: number[] }[];
  nodes: GltfNode[];
  meshes: { primitives: Primitive[] }[];
  accessors: Accessor[];
  bufferViews: BufferView[];
  buffers: { byteLength: number }[];
  skins?: Skin[];
  animations?: Animation[];
  materials?: unknown[];
  images?: unknown[];
}

/** `list[i]`, throwing when a glTF index points past its list. */
export function item<T>(list: readonly T[] | undefined, i: number | undefined, what: string): T {
  const v = i === undefined ? undefined : list?.[i];
  if (v === undefined) throw new Error(`glb has no ${what} ${i}`);
  return v;
}

// --- glb container ----------------------------------------------------------

const MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

export function readGlb(file: string): { json: Gltf; bin: Buffer } {
  const buf = fs.readFileSync(file);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error(`${file} is not a glb`);
  let off = 12;
  let json: Gltf | null = null;
  let bin: Buffer | null = null;
  while (off + 8 <= buf.byteLength) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === JSON_CHUNK) json = JSON.parse(new TextDecoder().decode(body)) as Gltf;
    if (type === BIN_CHUNK) bin = Buffer.from(body);
    off += 8 + len + ((4 - (len % 4)) % 4);
  }
  if (!json) throw new Error(`${file} has no JSON chunk`);
  if (!bin) throw new Error(`${file} has no BIN chunk`);
  return { json, bin };
}

export function writeGlb(file: string, json: Gltf, bin: Buffer): Buffer {
  const out = glbBuffer(json, bin);
  fs.writeFileSync(file, out);
  return out;
}

/** A new binary chunk with one view's bytes replaced; every view is laid out again in offset order, 4-byte aligned. */
export function replaceView(json: Gltf, bin: Buffer, index: number, data: Buffer): Buffer {
  const parts: Buffer[] = [];
  let at = 0;
  const order = json.bufferViews
    .map((v, i) => ({ v, i }))
    .sort((a, b) => (a.v.byteOffset ?? 0) - (b.v.byteOffset ?? 0));
  for (const { v, i } of order) {
    const from = v.byteOffset ?? 0;
    const bytes = i === index ? data : bin.subarray(from, from + v.byteLength);
    const pad = (4 - (at % 4)) % 4;
    parts.push(Buffer.alloc(pad), bytes);
    at += pad;
    v.byteOffset = at;
    v.byteLength = bytes.length;
    at += bytes.length;
  }
  parts.push(Buffer.alloc((4 - (at % 4)) % 4));
  const out = Buffer.concat(parts);
  item(json.buffers, 0, "buffer").byteLength = out.length;
  return out;
}

export function glbBuffer(json: Gltf, bin: Buffer): Buffer {
  const jsonBytes = Buffer.from(JSON.stringify(json), "utf8");
  // Both chunks pad to a 4-byte boundary, JSON with spaces and BIN with zeros,
  // and a decoder that trusts the declared length will read the padding.
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4;
  const binPad = (4 - (bin.length % 4)) % 4;
  const total = 12 + 8 + jsonBytes.length + jsonPad + 8 + bin.length + binPad;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonBytes.length + jsonPad, 12);
  out.writeUInt32LE(JSON_CHUNK, 16);
  jsonBytes.copy(out, 20);
  out.fill(0x20, 20 + jsonBytes.length, 20 + jsonBytes.length + jsonPad);
  const at = 20 + jsonBytes.length + jsonPad;
  out.writeUInt32LE(bin.length + binPad, at);
  out.writeUInt32LE(BIN_CHUNK, at + 4);
  bin.copy(out, at + 8);
  return out;
}

// --- affine transforms ------------------------------------------------------
//
// A joint hierarchy needs nothing wider than 3x4 -- no projection, no shear
// beyond what a scale gives.

export function compose(t: Vec3, q: Quat, s: Vec3): M34 {
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0],
    (xy + wz) * s[0],
    (xz - wy) * s[0],
    (xy - wz) * s[1],
    (1 - (xx + zz)) * s[1],
    (yz + wx) * s[1],
    (xz + wy) * s[2],
    (yz - wx) * s[2],
    (1 - (xx + yy)) * s[2],
    t[0],
    t[1],
    t[2],
  ];
}

export function mul(a: M34, b: M34): M34 {
  const m = new Array<number>(12);
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      m[c * 3 + r] = a[r]! * b[c * 3]! + a[3 + r]! * b[c * 3 + 1]! + a[6 + r]! * b[c * 3 + 2]!;
    }
  }
  for (let r = 0; r < 3; r++)
    m[9 + r] = a[r]! * b[9] + a[3 + r]! * b[10] + a[6 + r]! * b[11] + a[9 + r]!;
  return m as M34;
}

export function invert(m: M34): M34 {
  const [a, b, c, d, e, f, g, h, i] = m;
  const det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
  if (Math.abs(det) < 1e-20) {
    throw new Error("joint transform is singular -- a zero scale somewhere in the chain");
  }
  const inv = [
    (e * i - f * h) / det,
    (c * h - b * i) / det,
    (b * f - c * e) / det,
    (f * g - d * i) / det,
    (a * i - c * g) / det,
    (c * d - a * f) / det,
    (d * h - e * g) / det,
    (b * g - a * h) / det,
    (a * e - b * d) / det,
  ] as const;
  const [tx, ty, tz] = [m[9], m[10], m[11]];
  return [
    ...inv,
    -(inv[0] * tx + inv[3] * ty + inv[6] * tz),
    -(inv[1] * tx + inv[4] * ty + inv[7] * tz),
    -(inv[2] * tx + inv[5] * ty + inv[8] * tz),
  ];
}

export function decompose(m: M34): { translation: Vec3; rotation: Quat; scale: Vec3 } {
  let sx = Math.hypot(m[0], m[1], m[2]);
  const sy = Math.hypot(m[3], m[4], m[5]);
  const sz = Math.hypot(m[6], m[7], m[8]);
  const det =
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[3] * (m[1] * m[8] - m[2] * m[7]) +
    m[6] * (m[1] * m[5] - m[2] * m[4]);
  if (det < 0) sx = -sx;
  // The three orthonormal basis columns, named for the axis each one is.
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = [
    m[0] / sx,
    m[1] / sx,
    m[2] / sx,
    m[3] / sy,
    m[4] / sy,
    m[5] / sy,
    m[6] / sz,
    m[7] / sz,
    m[8] / sz,
  ];
  // Shepperd's method: take the square root off whichever diagonal term is
  // largest, so the divisor is never near zero for a half-turn rotation.
  const trace = xx + yy + zz;
  let q: Quat;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    q = [(yz - zy) / s, (zx - xz) / s, (xy - yx) / s, s / 4];
  } else if (xx > yy && xx > zz) {
    const s = Math.sqrt(1 + xx - yy - zz) * 2;
    q = [s / 4, (yx + xy) / s, (zx + xz) / s, (yz - zy) / s];
  } else if (yy > zz) {
    const s = Math.sqrt(1 + yy - xx - zz) * 2;
    q = [(yx + xy) / s, s / 4, (zy + yz) / s, (zx - xz) / s];
  } else {
    const s = Math.sqrt(1 + zz - xx - yy) * 2;
    q = [(zx + xz) / s, (zy + yz) / s, s / 4, (xy - yx) / s];
  }
  const len = Math.hypot(...q);
  return {
    translation: [m[9], m[10], m[11]],
    rotation: [q[0] / len, q[1] / len, q[2] / len, q[3] / len],
    scale: [sx, sy, sz],
  };
}

/** The column-major 4x4 glTF stores, narrowed to our 3x4. */
export const narrow = (m: readonly number[]): M34 => {
  if (m.length !== 16) throw new Error(`a glTF matrix has 16 numbers, not ${m.length}`);
  return [m[0]!, m[1]!, m[2]!, m[4]!, m[5]!, m[6]!, m[8]!, m[9]!, m[10]!, m[12]!, m[13]!, m[14]!];
};

/** A node's local transform, from either spelling glTF allows. */
export const localOf = (node: GltfNode): M34 => {
  if (!node.matrix) {
    return compose(
      node.translation ?? [0, 0, 0],
      node.rotation ?? [0, 0, 0, 1],
      node.scale ?? [1, 1, 1],
    );
  }
  return narrow(node.matrix);
};

/** Our 3x4 widened back out to the column-major 4x4 glTF stores. */
export const widen = (m: M34): number[] => [
  m[0],
  m[1],
  m[2],
  0,
  m[3],
  m[4],
  m[5],
  0,
  m[6],
  m[7],
  m[8],
  0,
  m[9],
  m[10],
  m[11],
  1,
];

// --- typed accessor io ------------------------------------------------------
//
// Enough of the accessor spec to rewrite skinning data in place: no sparse
// accessors, but interleaved bufferViews are honoured, because reading a stride
// wrong corrupts a mesh in a way that only shows up as a shrug in a viewport.

type TypedArray = Int8Array | Uint8Array | Int16Array | Uint16Array | Uint32Array | Float32Array;
interface Component {
  make: (n: number) => TypedArray;
  bytes: number;
  get: (dv: DataView, at: number) => number;
  set: (dv: DataView, at: number, v: number) => void;
}

const COMPONENT: Record<number, Component> = {
  5120: {
    make: (n) => new Int8Array(n),
    bytes: 1,
    get: (dv, o) => dv.getInt8(o),
    set: (dv, o, v) => dv.setInt8(o, v),
  },
  5121: {
    make: (n) => new Uint8Array(n),
    bytes: 1,
    get: (dv, o) => dv.getUint8(o),
    set: (dv, o, v) => dv.setUint8(o, v),
  },
  5122: {
    make: (n) => new Int16Array(n),
    bytes: 2,
    get: (dv, o) => dv.getInt16(o, true),
    set: (dv, o, v) => dv.setInt16(o, v, true),
  },
  5123: {
    make: (n) => new Uint16Array(n),
    bytes: 2,
    get: (dv, o) => dv.getUint16(o, true),
    set: (dv, o, v) => dv.setUint16(o, v, true),
  },
  5125: {
    make: (n) => new Uint32Array(n),
    bytes: 4,
    get: (dv, o) => dv.getUint32(o, true),
    set: (dv, o, v) => dv.setUint32(o, v, true),
  },
  5126: {
    make: (n) => new Float32Array(n),
    bytes: 4,
    get: (dv, o) => dv.getFloat32(o, true),
    set: (dv, o, v) => dv.setFloat32(o, v, true),
  },
};
const ITEMS: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};
const FLOAT = 5126;

function layoutOf(json: Gltf, index: number | undefined) {
  const acc = item(json.accessors, index, "accessor");
  if (acc.sparse)
    throw new Error("this glb uses a sparse accessor, which the rig kit cannot rewrite");
  if (acc.bufferView === undefined) {
    throw new Error(
      "this glb has an accessor with no bufferView, which the rig kit cannot rewrite",
    );
  }
  const comp = COMPONENT[acc.componentType];
  if (!comp) throw new Error(`unknown accessor componentType ${acc.componentType}`);
  const items = ITEMS[acc.type];
  if (!items) throw new Error(`unknown accessor type ${acc.type}`);
  const view = item(json.bufferViews, acc.bufferView, "bufferView");
  return {
    acc,
    comp,
    items,
    base: (view.byteOffset ?? 0) + (acc.byteOffset ?? 0),
    stride: view.byteStride ?? comp.bytes * items,
  };
}

export function readAccessor(json: Gltf, bin: Buffer, index: number | undefined): TypedArray {
  const { acc, comp, items, base, stride } = layoutOf(json, index);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const out = comp.make(acc.count * items);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < items; c++)
      out[i * items + c] = comp.get(dv, base + i * stride + c * comp.bytes);
  }
  return out;
}

/** A float accessor: positions, normals, matrices, animation keys. */
export function readFloats(json: Gltf, bin: Buffer, index: number | undefined): Float32Array {
  const out = readAccessor(json, bin, index);
  if (!(out instanceof Float32Array)) {
    throw new Error(
      `accessor ${index} is componentType ${item(json.accessors, index, "accessor").componentType}, not FLOAT ${FLOAT}`,
    );
  }
  return out;
}

export function writeAccessor(
  json: Gltf,
  bin: Buffer,
  index: number | undefined,
  values: ArrayLike<number>,
): void {
  const { acc, comp, items, base, stride } = layoutOf(json, index);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < items; c++) {
      const v = values[i * items + c];
      if (v === undefined)
        throw new Error(
          `accessor ${index} needs ${acc.count * items} values, got ${values.length}`,
        );
      comp.set(dv, base + i * stride + c * comp.bytes, v);
    }
  }
}
