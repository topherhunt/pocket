// The v5 save (design/pocket/systems/v5-client.md §C): one JSON document under SAVE_KEY, every id a content id. Three-free.
//
// `store` is localStorage-shaped: `read()` the string or null, `write(string)`. `openSave` also needs `has(name)`, `archive(name, text)` and `clear()`; `localSave` and `memorySave` have them.

export const SAVE_KEY = 'pocket.v5.save'
export const SAVE_VERSION = 13
// pos {x, y, z, yaw}; bed {place, bed} (a content id and the bed's index there); clock, vitals, unlocks, guardians, locks, touched (biomes lit on the Vault's door), portals (ids opened), medals (site ids cleared), gates (progress.js), pocket (PocketHost.save), party (Party.save), purse {coins, items}, trade (Trade.save), chests (Chests.save), trainers (Trainers.save), wild (Stock.save).
const FIELDS = ['v', 'world', 'pos', 'bed', 'clock', 'vitals', 'unlocks', 'guardians', 'locks', 'touched', 'portals', 'gates', 'medals', 'pocket', 'party', 'purse', 'trade', 'chests', 'trainers', 'wild']

/** Throws unless `doc` is a save of this version with every field. */
export function checkSave(doc) {
  if (typeof doc !== 'object' || doc === null) throw new Error('save: not an object')
  if (doc.v !== SAVE_VERSION) throw new Error(`save: version ${doc.v}, this client reads ${SAVE_VERSION} (older saves are not migrated)`)
  for (const k of FIELDS) if (!(k in doc)) throw new Error(`save: missing ${k}`)
  return doc
}

export function writeSave(store, doc) {
  store.write(JSON.stringify(checkSave(doc)))
}

/** The stored save, or null when there is none. */
export function readSave(store) {
  const text = store.read()
  return text === null ? null : checkSave(JSON.parse(text))
}

/** The name an old world's save is kept under. */
export const archiveName = (worldKey) => `${SAVE_KEY}.${worldKey}`

/**
 * The save policy across rebakes (dev phase, design/pocket/systems/v5-client.md §C Save): a save of another world key is archived under `archiveName(oldKey)` (`.2`, `.3` ... when taken), the main save is cleared and the game starts fresh.
 * Returns `{ store, notice }`; `notice` is the one line to show, null when nothing was replaced. Throws on text that is not JSON or names no world.
 */
export function openSave(store, worldKey) {
  const text = store.read()
  if (text === null) return { store, notice: null }
  const doc = JSON.parse(text)
  if (typeof doc !== 'object' || doc === null || typeof doc.world !== 'string') throw new Error('save: the stored save names no world')
  if (doc.world === worldKey) return { store, notice: null }
  let name = archiveName(doc.world)
  for (let n = 2; store.has(name); n++) name = `${archiveName(doc.world)}.${n}`
  store.archive(name, text)
  store.clear()
  return { store, notice: `The world was rebuilt (${doc.world} to ${worldKey}), so this is a new game; the old save is kept as ${name}.` }
}

/** A Storage (localStorage) as a save store. */
export function localSave(storage) {
  return {
    read: () => storage.getItem(SAVE_KEY),
    write: (text) => storage.setItem(SAVE_KEY, text),
    has: (name) => storage.getItem(name) !== null,
    archive: (name, text) => storage.setItem(name, text),
    clear: () => storage.removeItem(SAVE_KEY),
  }
}

/** A save store in memory; `kept` maps archive names to their text. */
export function memorySave(text = null) {
  const kept = new Map()
  let main = text
  return { kept, read: () => main, write: (t) => { main = t }, has: (name) => kept.has(name), archive: (name, t) => { kept.set(name, t) }, clear: () => { main = null } }
}
