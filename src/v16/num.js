// The trigonometry, exp and log the v16 terrain is built on, from + - * / and Math.sqrt alone. Math.sin and its kin may round differently in every engine and every release of one, and the planner's searches turn a last-bit difference into other slides and ramps: the ground a browser builds would not be the ground the bake planned on. Nothing the plan or the field reads may call Math's own (scripts/check-v16-num.mjs). The method is fdlibm's, for angles under about 1e6.
const P1 = 1.57079632673412561417, P2 = 6.07710050630396597660e-11, P3 = 2.02226624871116645580e-21, TWO_PI = 0.636619772367581343076
const LN2A = 6.93147180369123816490e-1, LN2B = 1.90821492927058770002e-10, SQRT2 = 1.4142135623730951

const sinK = (x, z) => x + x * z * (-1.66666666666666324348e-1 + z * (8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)))))
const cosK = (z) => 1 - 0.5 * z + z * z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 - z * 1.13596475577881948265e-11)))))
function turn(x, q) {
  const n = Math.floor(x * TWO_PI + 0.5), y = x - n * P1 - n * P2 - n * P3, z = y * y, k = (n + q) & 3, v = k & 1 ? cosK(z) : sinK(y, z)
  return k & 2 ? -v : v
}
export const sin = (x) => turn(x, 0)
export const cos = (x) => turn(x, 1)

const A = [3.33333333333329318027e-1, -1.99999999998764832476e-1, 1.42857142725034663711e-1, -1.11111104054623557880e-1, 9.09088713343650656196e-2, -7.69187620504482999495e-2, 6.66107313738753120669e-2, -5.83357013379057348645e-2, 4.97687799461593236017e-2, -3.65315727442169155270e-2, 1.62858201153657823623e-2]
function atan(x) { // x from 0 to 1
  const far = x > 0.4142135623730951, t = far ? (x - 1) / (x + 1) : x, z = t * t
  let s = 0
  for (let i = 10; i >= 0; i--) s = s * z + A[i]
  return (far ? Math.PI / 4 : 0) + (t - t * z * s)
}
export function atan2(y, x) {
  const ax = Math.abs(x), ay = Math.abs(y)
  if (ax === 0 && ay === 0) return 0
  let a = ay > ax ? Math.PI / 2 - atan(ax / ay) : atan(ay / ax)
  if (x < 0) a = Math.PI - a
  return y < 0 ? -a : a
}

const POW2 = new Float64Array(2048) // 2 ** (i - 1024); below the smallest normal number it is 0
for (let i = 1024, u = 1, d = 1; i < 2048; i++, u *= 2) { POW2[i] = u; if (i > 1024 && 2048 - i > 1) { d /= 2; POW2[2048 - i] = d } }
export function exp(x) {
  if (x < -700) return 0
  if (!(x <= 700)) throw new Error(`exp(${x}) is out of range`)
  const k = Math.floor(x / Math.LN2 + 0.5), hi = x - k * LN2A, lo = k * LN2B, r = hi - lo, t = r * r
  const c = r - t * (1.66666666666666019037e-1 + t * (-2.77777777770155933842e-3 + t * (6.61375632143793436117e-5 + t * (-1.65339022054652515390e-6 + t * 4.13813679705723846039e-8))))
  return (1 - (lo - (r * c) / (2 - c) - hi)) * POW2[k + 1024]
}
export function log(x) {
  if (!(x > 0 && x < 1e300)) throw new Error(`log(${x}) is out of range`)
  let k = 0
  while (x > SQRT2) { x /= 2; k++ }
  while (x < SQRT2 / 2) { x *= 2; k-- }
  const f = x - 1, s = f / (2 + f), z = s * s
  const R = z * (6.666666666666735130e-1 + z * (3.999999999940941908e-1 + z * (2.857142874366239149e-1 + z * (2.222219843214978396e-1 + z * (1.818357216161805012e-1 + z * (1.531383769920937332e-1 + z * 1.479819860511658591e-1))))))
  return k * LN2A - (s * (f - R) - k * LN2B - f)
}
/** x ** p for x of 0 or more. */
export const pow = (x, p) => x === 0 ? 0 : exp(p * log(x))
