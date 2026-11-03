// The teleport lob: a ballistic arc from the hand (or the desktop eye) to the ground, accepted only where Player.pathClear walks to it under the movement rule (src/v5/move.js), so a lob has no rule of its own. It lands at pathY and costs pathHurt.
import THREE from '../../three-instance.js'

export const LOB = { speed: 6.5, gravity: 9.8, step: 0.04, samples: 40, range: 6 }
const COLOUR = { ok: 0x7fd7ff, hurt: 0xffa030, no: 0xff5a5a }

/**
 * Aims a lob from `origin` along the unit `dir`. Returns { valid, x, z, y, hurt, arc }: `arc` the sampled points as [x, y, z, ...] up to the landing (or the last sample), `valid` whether `player` can walk to the landing, `y` the floor she stands on there (pathY) and `hurt` what the landing costs. A lob that finds no ground within LOB.range is invalid with x, z, y, hurt null.
 */
export function aimLob(player, origin, dir) {
  const th = player.th
  const vx = dir.x * LOB.speed, vy = dir.y * LOB.speed, vz = dir.z * LOB.speed
  const arc = [origin.x, origin.y, origin.z]
  let px = origin.x, py = origin.y, pz = origin.z
  for (let k = 1; k <= LOB.samples; k++) {
    const t = k * LOB.step
    const x = origin.x + vx * t, z = origin.z + vz * t, y = origin.y + vy * t - 0.5 * LOB.gravity * t * t
    if (Math.hypot(x - origin.x, z - origin.z) > LOB.range) break
    if (x < player.bounds.x0 || x > player.bounds.x1 || z < player.bounds.z0 || z > player.bounds.z1) break
    const floor = th.heightAt(x, z, y)
    if (y <= floor) {
      // Bisect the crossing between the previous sample and this one.
      let a = 0, b = 1
      for (let n = 0; n < 8; n++) {
        const m = (a + b) / 2, mx = px + (x - px) * m, mz = pz + (z - pz) * m, my = py + (y - py) * m
        if (my <= th.heightAt(mx, mz, my)) b = m
        else a = m
      }
      const lx = px + (x - px) * b, lz = pz + (z - pz) * b
      arc.push(lx, th.heightAt(lx, lz, py + (y - py) * b), lz)
      const from = player.originPosition()
      const valid = player.pathClear(from.x, from.z, lx, lz, player.standY)
      return { valid, x: lx, z: lz, y: valid ? player.pathY : null, hurt: valid ? player.pathHurt : null, arc }
    }
    arc.push(x, y, z)
    px = x; py = y; pz = z
  }
  return { valid: false, x: null, z: null, y: null, hurt: null, arc }
}

/** The arc as a Line in the scene, coloured by what the landing would do; hidden until `show`. */
export function createArcLine(scene) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * (LOB.samples + 2)), 3))
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: COLOUR.ok }))
  line.frustumCulled = false
  line.visible = false
  scene.add(line)
  return {
    line,
    show(aim) {
      const n = aim.arc.length / 3
      line.geometry.attributes.position.array.set(aim.arc)
      line.geometry.attributes.position.needsUpdate = true
      line.geometry.setDrawRange(0, n)
      line.material.color.setHex(!aim.valid ? COLOUR.no : aim.hurt > 0 ? COLOUR.hurt : COLOUR.ok)
      line.visible = true
    },
    hide() { line.visible = false },
  }
}

/** Lands `player` on a valid `aim` and returns the hp it costs. Throws on an invalid aim: the caller checks `valid`. */
export function fireLob(player, aim) {
  if (!aim.valid) throw new Error('fireLob: the aim is not valid')
  player.teleportTo(aim.x, aim.z, aim.y)
  return aim.hurt
}
