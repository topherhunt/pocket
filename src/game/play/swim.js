// The swim unlock quest as a game rule (design/pocket/systems/room-content.md, the swimquest point; 00-requirements.md Movement and water). Three-free.
//
// The swamp holds one `swimquest` point (world.content.rooms[].pois, with `after`: the clean guardians beaten before the quest opens, content.js swimShare). Standing in that room with a tamed Water creature out and `after` guardians beaten, the quest grants progress `swim`, which move.js reads (water deeper than MOVE.wade is refused until then).
//
// PocketGame.#run routes 'swimquest' here; it throws when its rule is not met, so a refused event is never logged. Rooms are the quest's site until the bake sites a spot (places.js SITED).
import { FORMS } from '../../pocket/stats.js'

const WATER_ELEMENT = 'Water'

/** `{ room, after }` of the world's swimquest point; throws unless there is exactly one. */
export function swimQuestOf(world) {
  const found = world.content.rooms.flatMap((r) => r.pois.filter((p) => p.kind === 'swimquest').map((p) => ({ room: r.id, after: p.after })))
  if (found.length !== 1) throw new Error(`swim: ${found.length} swimquest points in the world, want 1`)
  if (!Number.isInteger(found[0].after)) throw new Error('swim: the swimquest point has no integer `after` (rebake the package)')
  return found[0]
}

/** True when a fit walker beside her is of the Water element. */
export function waterCreatureOut(game) {
  const { party } = game
  return party.out(party.pocket.walking.size).some((id) => FORMS[party.get(id).form].elements.includes(WATER_ELEMENT))
}

/** Why the quest cannot be done now: 'done', 'room', 'creature' or 'guardians'; null when it can. */
export function swimRefusal(game) {
  if (game.progress.unlocks.swim) return 'done'
  const { room, after } = swimQuestOf(game.world)
  if (game.ground.roomAt(game.player.x, game.player.z) !== room) return 'room'
  if (!waterCreatureOut(game)) return 'creature'
  if (game.progress.guardians.size < after) return 'guardians'
  return null
}

/** `{ swimquest: (game) => void }`. */
export function makeSwimEvents() {
  return {
    swimquest: (game) => {
      const why = swimRefusal(game)
      if (why !== null) throw new Error(`swimquest: refused (${why})`)
      game.progress.unlock('swim')
    },
  }
}
