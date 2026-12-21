// An effect made of nothing but the shared shards, in the element's colour: what a pair does until it has its own.
import { FX_COLOR } from './colors.js'
import THREE from '../../three-instance.js'

export function plain(kit, element, type) {
  const color = FX_COLOR[element], v = new THREE.Vector3(), p = new THREE.Vector3()
  return {
    meshes: [],
    sounds: type === 'ward' ? ['shimmer', null] : type === 'hinder' ? ['murk', null] : ['whoosh', 'blow'],
    play({ move, from, to, miss }) {
      if (type === 'ward') return kit.halo(to, color)
      if (type === 'hinder') {
        const r = 0.25 + to.size * 0.55
        for (let i = 0; i < 48; i++) kit.shard(p.set(to.x, to.y + 0.1 + to.aloft + to.tall * 1.2 * Math.random(), to.z), v.set(0, -0.12, 0), { life: 1.4, size: 0.05, r: r * (0.8 + 0.4 * Math.random()), spin: -5, color, delay: 0.4 * Math.random() })
        return { hit: 0.55, done: 1.6 }
      }
      const at = to.heart, big = 0.6 + 0.4 * Math.max(from.size, to.size), flight = 0.45
      if (miss) { at.x += (Math.random() < 0.5 ? -1 : 1) * (0.8 + to.size); at.y -= 0.2 }
      kit.stream(from.mouth, at, color, 26, flight, 0.05 * big)
      kit.at(flight * 0.75, () => kit.burst(at, color, miss ? 8 : type === 'afflict' ? 26 : 36, type === 'afflict' ? { speed: 1.2, g: -0.6, life: 1.1, size: 0.07 * big } : { speed: 2.6 + move.power / 40 }))
      return { hit: flight * 0.75, done: 1 }
    },
    update: () => false,
  }
}
