// The browser side of a relay room (design/pocket/systems/v5-client.md Netplay: two browsers, steps 1-3 and 5): one Netplay per page, the room's clock fed to PocketGame, the room sleep, the wild interrupts over creature-net, and every other player drawn on a human mesh in a player skin. Each client runs its own PocketGame; they agree where state is a pure function of the package and the room's seconds, and fights ride the relay's ordered log (play/fight-share.js).

import THREE from '../../three-instance.js'
import { Netplay } from '../../net.js'
import { CreatureNet } from '../../v2/creature-net.js'
import { wildNetLayer } from '../../v2/wild-net.js'
import { PLAYER_AVATARS, PeerAvatars } from '../../v2/render/avatar.js'
import { ASK_MS, BED_REACH_M, leadsSleep } from '../../v2/vitals.js'
import { bedAt } from '../play/rest.js'
import { FightShare } from '../play/fight-share.js'

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _yaw = new THREE.Euler(0, 0, 0, 'YXZ')
// Desktop hands hang at the hip beside her: head-relative, turned with her yaw.
const REST = [new THREE.Vector3(-0.22, -0.55, -0.12), new THREE.Vector3(0.22, -0.55, -0.12)]

/**
 * `game` PocketGame, `camera`/`scene`, `ground` the SpanWalk her peers stand on, `lighting` the stage's WorldLighting, `rig` her Group (its y is her feet), `presenting()` whether a headset is on and `grips` the two hand nodes then, `room` the room name, `url` a relay URL or undefined for this host's /ws.
 * Returns { netplay, avatars, creatureNet, share, before(), after(now, dt) }: `before` once a frame ahead of the game's own update, `after` once behind it (`dt` the frame's seconds).
 */
export function joinRoom({ game, camera, scene, ground, lighting, rig, presenting, grips, room, url }) {
  const avatars = new PeerAvatars(scene, { camera, patch: (m) => lighting.patch(m, { mode: 'vertex', cacheKey: 'v2-avatars' }) })
  avatars.ground(ground)
  const netplay = new Netplay({ room, url, onState: (peers) => avatars.apply(peers) })
  // A random player skin until Settings lets her choose her body.
  netplay.avatar = PLAYER_AVATARS[Math.floor(Math.random() * PLAYER_AVATARS.length)]

  const live = () => netplay.time !== null
  game.room = { live, now: () => Date.now() + netplay.offsetMs }
  const creatureNet = new CreatureNet(netplay, game.clock, [])
  creatureNet.add(wildNetLayer(game.wild), ['wc'])

  const share = new FightShare({ netplay, host: game.fight, real: game.wild, standingEnc: (id) => game.guardians.encounterOfFighter(id) ?? game.trainers.encounterOfFighter(id), refused: (enc) => { game.guardians.refused(enc); game.trainers.refused(enc) } })
  game.fight.share = share

  const pose = new Array(21).fill(0)
  const put = (at, pos, quat) => { pose[at] = pos.x; pose[at + 1] = pos.y; pose[at + 2] = pos.z; pose[at + 3] = quat.x; pose[at + 4] = quat.y; pose[at + 5] = quat.z; pose[at + 6] = quat.w }
  const writePose = () => {
    camera.getWorldPosition(_p)
    camera.getWorldQuaternion(_q)
    put(0, _p, _q)
    const head = _p.clone()
    if (presenting()) {
      grips.forEach((g, k) => { g.getWorldPosition(_p); g.getWorldQuaternion(_q); put(7 + 7 * k, _p, _q) })
      return [true, true]
    }
    camera.getWorldQuaternion(_q)
    _yaw.setFromQuaternion(_q)
    _q.setFromEuler(_yaw.set(0, _yaw.y, 0))
    REST.forEach((r, k) => put(7 + 7 * k, head.clone().add(r.clone().applyQuaternion(_q)), _q))
    return [false, false]
  }

  let sleptFrom = null, lastAsk = -Infinity

  return {
    netplay, avatars, creatureNet, share,
    before() {
      const t = netplay.time
      if (t !== null && (t.anchorMs !== game.clock.anchorMs || t.skipHours !== game.clock.skipHours)) game.apply({ type: 'room-clock', anchorMs: t.anchorMs, skipHours: t.skipHours })
    },
    after(now, dt) {
      const hands = writePose()
      netplay.asleep = game.sleeping !== null
      netplay.sendPose(pose, hands, now, null, rig.position.y)
      netplay.update(now)
      creatureNet.update()
      share.update(dt)
      if (game.sleeping === null) { sleptFrom = null; return }
      if (netplay.time === null) throw new Error('room: asleep in a room the relay has not timed')
      sleptFrom ??= netplay.time.skipHours
      const bed = bedAt(game.world, game.bed)
      if (netplay.time.skipHours !== sleptFrom || Math.hypot(game.player.x - bed.x, game.player.z - bed.z) > BED_REACH_M) {
        game.apply({ type: 'wake' })
        return
      }
      const peers = [...netplay.peers.values()]
      if (peers.every((p) => p.asleep === true) && leadsSleep(netplay.id, peers.map((p) => p.id)) && now - lastAsk > ASK_MS) {
        lastAsk = now
        netplay.sendClock(sleptFrom + game.sleeping.hours)
      }
    },
  }
}
