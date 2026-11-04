// Survey flight (desktop only; design/pocket/systems/v5-client.md §C): Player's fly mode over the baked island, for looking at the whole of it. Space takes off and rises, a double tap lands (desktop.js).
//
// While she flies, Player reads a flat floor under her instead of SpanWalk: the topmost span's top, or the sea where a column has none. SpanWalk's roofs, door seals and spanless columns would otherwise stop her flying out over the sea or past a sealed door. PocketGame is told (`survey` event) so the wild round her streams without engaging her and no guardian challenges; its `player.y` stays on the ground under her.

/** SpanWalk answers -1000 to a topmost query over a column with no span. */
const NO_FLOOR = -500

/** `ground` is the SpanWalk; `sea` the sea level; `game` PocketGame or null. */
export function createSurvey({ player, ground, sea, game }) {
  const floorAt = (x, z) => {
    const h = ground.heightAt(x, z)
    return h < NO_FLOOR ? sea : Math.max(h, sea)
  }
  const flat = { heightAt: floorAt }
  const s = {
    get active() { return player.th === flat },
    /** Ground y under (x, z) as flight sees it. */
    floorAt,
    /** Takes off from where she stands; false when a fight is on. */
    takeoff() {
      if (s.active) return true
      if (game !== null && game.fight.on) return false
      if (game !== null) game.apply({ type: 'survey', on: true })
      player.th = flat
      player.setFlying(true)
      return true
    },
    /** Lands on the topmost span under her; false (still flying) over a column with none. */
    land() {
      if (!s.active) return true
      const { x, z } = player.rig.position
      const h = ground.heightAt(x, z)
      if (h < NO_FLOOR) return false
      player.th = ground
      player.teleportTo(x, z, h)
      if (game !== null) game.apply({ type: 'survey', on: false })
      return true
    },
  }
  return s
}
