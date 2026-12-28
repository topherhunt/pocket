// Which creatures play the same library clip, for models.html's "shared" badge: a remark on a shared clip reaches them all.
import fs from 'node:fs'
import path from 'node:path'

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const baseName = (name) => name.split('/').at(-1)

/** The library clip `plan/file` under `dir` takes its motion from, followed through `as` and `reverses`. */
function motionOf(dir, plan, file) {
  const spec = readJson(path.join(dir, plan, `${file}.json`)), from = spec.as ?? spec.reverses
  if (!from) return `${plan}/${file}`
  return from.includes('/') ? motionOf(dir, ...from.split('/')) : motionOf(dir, plan, from)
}

/** The library clip the first builder (tools/creatures/anim) makes `src` from, or null where it is this creature's own. */
function anims(dir, rig, src) {
  if (rig.extraClips?.[src] || rig.clipTweaks?.[src]?.keys) return null
  const name = rig.clips?.find((c) => baseName(c) === src) ?? src, style = rig.styles?.[src]
  const plan = style?.includes('/') ? style.split('/')[0] : !style && name.includes('/') ? name.split('/')[0] : rig.plan ?? 'quadruped'
  return motionOf(dir, plan, style ? `${src}-${baseName(style)}` : src)
}

/** The library clip a recipe (tools/creatures/oh/creatures) fills `slot` from, or null where it is this creature's own. */
function slots(dir, recipe, slot) {
  const name = recipe.clips?.[slot] ?? recipe.own?.[slot]?.as
  return name ? motionOf(dir, ...name.split('/')) : null
}

/** For each creature with a body in `roster`: `{ [clip]: { name, with: [ids] } }`, for each clip the game or a candidate slot plays that another creature plays too. */
export function sharedClips(root, roster) {
  const at = (rel) => path.join(root, 'tools/creatures', rel)
  const users = new Map(), out = new Map()
  for (const [id, body] of Object.entries(roster)) {
    const rig = readJson(at(`rigs/${id}.json`)), recipe = readJson(at(`oh/creatures/${id}.json`))
    const from = { ...Object.fromEntries(Object.entries(body.clips).map(([clip, c]) => [clip, c.src])), ...Object.fromEntries(Object.keys({ ...recipe.clips, ...recipe.own }).map((s) => [s, s])) }
    const mine = {}
    for (const [clip, src] of Object.entries(from)) {
      const oh = src.startsWith('oh_'), name = oh ? slots(at('oh/clips'), recipe, src) : anims(at('anim/clips'), rig, src)
      if (name === null) continue
      const key = `${oh ? 'oh' : 'anim'}:${name}`
      if (!users.has(key)) users.set(key, new Set())
      users.get(key).add(id)
      mine[clip] = { key, name }
    }
    out.set(id, mine)
  }
  for (const [id, mine] of out) {
    out.set(id, Object.fromEntries(Object.entries(mine).filter(([, { key }]) => users.get(key).size > 1).map(([clip, { key, name }]) => [clip, { name, with: [...users.get(key)].filter((o) => o !== id).sort() }])))
  }
  return out
}
