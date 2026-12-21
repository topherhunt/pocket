#!/usr/bin/env node
// Turns tools/sfx/work/*.mp3 into public/sounds/creatures/ (trimmed, loudness-normalised,
// mono, 64 kbps mp3) and writes public/sounds/creatures/index.json. Requires every work
// file to exist: run generate.mjs first. Exits 1 if a clip is silent or the wrong length;
// those need regenerating (delete the work file, rerun generate.mjs, rerun this).

import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile) // rejects on a non-zero exit
const AT_ONCE = 4
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const WORK = resolve(ROOT, 'tools/sfx/work')
const OUT = resolve(ROOT, 'public/sounds/creatures')
const manifest = JSON.parse(readFileSync(resolve(ROOT, 'tools/sfx/manifest.json'), 'utf8'))

const TRIM_DB = 40 // silence is what lies this far under the clip's own peak: some are generated very quiet
const filterFor = (peak) => {
  const trim = `silenceremove=start_periods=1:start_threshold=${(peak - TRIM_DB).toFixed(1)}dB:start_silence=0.05`
  return [trim, 'areverse', trim, 'areverse', 'loudnorm=I=-16:TP=-1.5:LRA=11'].join(',')
}

const clips = [
  ...manifest.shared.map((s) => ({ name: `shared-${s.id}` })),
  ...Object.keys(manifest.creatures).map((id) => ({ name: id })),
]

const missing = clips.filter((c) => !existsSync(resolve(WORK, `${c.name}.mp3`)))
if (missing.length) throw new Error(`${missing.length} work files missing, first: ${missing[0].name}; run generate.mjs`)

mkdirSync(OUT, { recursive: true })

async function duration(file) {
  return Number((await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])).stdout)
}

async function maxVolume(file) {
  const { stderr } = await run('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-']) // it reports on stderr
  const m = stderr.match(/max_volume: (-?[\d.]+) dB/)
  if (!m) throw new Error(`no volumedetect output for ${file}`)
  return Number(m[1])
}

const failures = []
async function convert(clip) {
  const src = resolve(WORK, `${clip.name}.mp3`)
  const dst = resolve(OUT, `${clip.name}.mp3`)
  await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-af', filterFor(await maxVolume(src)), '-ac', '1', '-b:a', '64k', dst])
  const secs = await duration(dst)
  const peak = await maxVolume(dst)
  if (secs < 0.15 || secs > 3.0) failures.push(`${clip.name}: duration ${secs.toFixed(2)}s`)
  if (!(peak > -30)) failures.push(`${clip.name}: max volume ${peak} dB`)
}
const queue = [...clips]
await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (queue.length) await convert(queue.shift()) }))

const index = {}
for (const [id, c] of Object.entries(manifest.creatures)) {
  index[id] = { hero: `sounds/creatures/${id}.mp3`, shared: c.shared.map((s) => `sounds/creatures/shared-${s}.mp3`) }
}
writeFileSync(resolve(OUT, 'index.json'), JSON.stringify(index, null, 2) + '\n')

const bytes = clips.reduce((sum, c) => sum + statSync(resolve(OUT, `${c.name}.mp3`)).size, 0)
console.log(`wrote ${clips.length} clips to public/sounds/creatures (${(bytes / 1e6).toFixed(2)} MB) and index.json`)
if (failures.length) {
  console.error(`${failures.length} clips failed the sanity check:`)
  for (const f of failures) console.error(`  ${f}`)
  process.exit(1)
}
