// Controllers and grips: the two Touch grips (and a camera-held desk hand on desktop) become Hands nodes, Input is polled once a frame, and the thumbsticks give Player's walk input, its snap turn and the teleport aim.
import THREE from '../../three-instance.js'
import { Input } from '../../input.js'
import { Hands, REACH_M } from '../../v2/hands.js'

const AIM_AT = 0.6
const DESK_REST = { x: 0.15, y: -0.15, z: -0.45 }

/**
 * `ground` gives Hands its heightAt/normalAt; `sea` is the water level or null. stow, the sounds and eaten are inert until the backpack and audio land (M2); a stow that returns false tells Hands the pack is full.
 */
export function createControllers({ renderer, scene, rig, camera, ground, sea }) {
  const input = new Input(renderer)
  const nodes = { left: new THREE.Group(), right: new THREE.Group() }
  const grips = [0, 1].map((i) => {
    const g = renderer.xr.getControllerGrip(i)
    g.addEventListener('connected', (e) => { g.userData.hand = e.data.handedness })
    g.addEventListener('disconnected', () => { g.userData.hand = null })
    return g
  })
  rig.add(nodes.left, nodes.right, ...grips)

  const buzz = (key, intensity, ms) => {
    const src = key === 'desk' ? null : input.state[key].source
    if (src === null || src === undefined) return
    const act = src.gamepad.hapticActuators
    if (act && act[0]) act[0].pulse(intensity, ms)
  }
  const none = () => {}
  const hands = new Hands(scene, {
    walk: { heightAt: (x, z, y) => ground.heightAt(x, z, y), normalAt: (x, z) => ground.normalAt(x, z) },
    water: { levelAt: () => sea },
    haptic: buzz, stow: () => false, thud: none, splash: none, douse: none, eaten: none,
  })
  hands.addHand('left', nodes.left)
  hands.addHand('right', nodes.right)
  const desk = new THREE.Group()
  desk.position.set(DESK_REST.x, DESK_REST.y, DESK_REST.z)
  camera.add(desk)
  hands.addHand('desk', desk, { reach: 4 * REACH_M })

  const c = { input, hands, nodes }
  /**
   * Polls Input, poses the hand nodes from their grips, and returns { move, strafe, turn, aim, recenter, select, triggers }: the left stick as Player.update takes it, the right stick's raw X for its snap turn, and `aim` true while the right stick is held forward (the teleport lob, from `rightGrip`), `recenter` on a left stick press, `select` while the right trigger is held.
   */
  c.update = () => {
    const s = input.update()
    for (const g of grips) {
      const node = nodes[g.userData.hand]
      if (node === undefined) continue
      node.position.copy(g.position)
      node.quaternion.copy(g.quaternion)
    }
    const stick = s.left.buttons.STICK, down = (hand) => { const t = s[hand].buttons.TRIGGER; return t !== undefined && t.pressed }
    return { move: -s.left.axes[1], strafe: s.left.axes[0], turn: s.right.axes[0], aim: s.right.axes[1] < -AIM_AT, recenter: stick !== undefined && stick.justPressed, select: down('right'), triggers: { left: down('left'), right: down('right') } }
  }
  /** The grip of the right hand, or null while it is not connected. */
  c.rightGrip = () => grips.find((g) => g.userData.hand === 'right') ?? null
  return c
}
