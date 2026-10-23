// What each live subsystem shows, dumped from a running game page for scripts/check-netplay-browser.mjs.
//
// A subsystem is one entry of DUMPS: `expr` is a JavaScript expression the page evaluates to an array of
// `{ key, kind, x, z, state }` -- one row per creature or character the layer holds right now, `key` the name every
// client gives it, `kind` its species or body, `state` the discrete thing it is doing -- or null when the layer is not
// booted. `speed` is the fastest the row can move (m/s), which turns a clock difference between two samples into a
// position tolerance. To cover a new subsystem, add an entry; nothing else in the harness changes.

const wildlife = `(() => !window.v2wildlife ? null : v2wildlife.species.flatMap((sp) => sp.slots.filter((c) => c.spawn !== null).map((c) => ({ key: c.key, kind: sp.key, x: c.x, z: c.z, state: c.act + '/' + (c.live ? 'live' : c.rejoin ? 'rejoin' : 'plan') }))))()`

const snowmen = `(() => !window.v2snowmen ? null : v2snowmen.slots.filter((c) => c.tile || c.loose).map((c) => ({ key: c.key, kind: 'snowman', x: c.x, z: c.z, state: c.state })))()`

const dragons = `(() => !window.v2dragons ? null : [...v2dragons.byKey.values()].map((d) => ({ key: d.key, kind: 'dragon', x: d.x, z: d.z, state: d.state })))()`

const wildStriders = `(() => !window.v2wildStriders ? null : [...v2wildStriders.live.values()].map((m) => ({ key: 'ws:' + m.key, kind: 'strider', x: m.pose.x, z: m.pose.z, state: m.state })))()`

// A town's people by town and id, its tethered striders by town and index, and the travellers on the road by their journey key.
const townsfolk = `(() => {
  if (!window.v2townsfolk) return null
  const rows = []
  for (const [town, { life }] of v2townsfolk.alive) {
    for (const c of life.all) rows.push({ key: 'ts:' + town + ':' + c.id, kind: 'body' + c.body, x: c.x, z: c.z, state: c.state + (c.job ? '/' + c.job.kind : '') })
    life.mounts.forEach((m, i) => rows.push({ key: 'tm:' + town + ':' + i, kind: 'mount', x: m.x, z: m.z, state: m.state + (m.active ? '' : '/idle') }))
  }
  for (const [key, r] of v2townsfolk.road) rows.push({ key: 'tr:' + key, kind: 'body' + r.c.body, x: r.c.x, z: r.c.z, state: r.c.state })
  return rows
})()`

// The roster's wild creatures (render/wild-creatures.js): every settled one the world holds.
const wildCreatures = `(() => !window.v2wildCreatures ? null : v2wildCreatures.creatures.filter((c) => c.dying === null && c.mode !== 'gone').map((c) => ({ key: 'wc:' + c.id, kind: c.form + ' L' + c.level, x: c.x, z: c.z, state: c.mode + '/' + c.anim })))()`

const villagers = `(() => !window.v2villagers ? null : v2villagers.all.map((c, i) => ({ key: 'vg:' + i, kind: 'villager', x: c.x, z: c.z, state: c.state })))()`

export const DUMPS = {
  wildlife: { expr: wildlife, speed: 12 },
  snowmen: { expr: snowmen, speed: 10 },
  dragons: { expr: dragons, speed: 40 },
  wildStriders: { expr: wildStriders, speed: 20 },
  townsfolk: { expr: townsfolk, speed: 8 },
  villagers: { expr: villagers, speed: 6 },
  wildCreatures: { expr: wildCreatures, speed: 6 },
}
