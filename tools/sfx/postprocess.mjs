#!/usr/bin/env node
// Turns tools/sfx/work/*.mp3 into public/sounds/creatures/ (trimmed, loudness-normalised,
// mono, 64 kbps mp3) and writes public/sounds/creatures/index.json. Requires every work
// file to exist: run generate.mjs first. Exits 1 if a clip is silent or the wrong length;
// those need regenerating (delete the work file, rerun generate.mjs, rerun this).

import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const WORK = resolve(ROOT, 'tools/sfx/work')
const OUT = resolve(ROOT, 'public/sounds/creatures')
const manifest = JSON.parse(readFileSync(resolve(ROOT, 'tools/sfx/manifest.json'), 'utf8'))

const FILTER = [
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05',
  'areverse',
  'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05',
  'areverse',
  'loudnorm=I=-16:TP=-1.5:LRA=11',
].join(',')

const clips = [
  ...manifest.shared.map((s) => ({ name: `shared-${s.id}` })),
  ...Object.keys(manifest.creatures).map((id) => ({ name: id })),
]

const missing = clips.filter((c) => !existsSync(resolve(WORK, `${c.name}.mp3`)))
if (missing.length) throw new Error(`${missing.length} work files missing, first: ${missing[0].name}; run generate.mjs`)

mkdirSync(OUT, { recursive: true })

function duration(file) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString())
}

function maxVolume(file) {
  // volumedetect reports on stderr, and ffmpeg exits 0 with the report there.
  const log = execFileSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { stdio: ['ignore', 'pipe', 'pipe'] }).toString()
  const m = log.match(/max_volume: (-?[\d.]+) dB/)
  if (!m) throw new Error(`no volumedetect output for ${file}`)
  return Number(m[1])
}

const failures = []
for (const clip of clips) {
  const src = resolve(WORK, `${clip.name}.mp3`)
  const dst = resolve(OUT, `${clip.name}.mp3`)
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-af', FILTER, '-ac', '1', '-b:a', '64k', dst])
  const secs = duration(dst)
  const peak = maxVolume(dst)
  if (secs < 0.2 || secs > 3.0) failures.push(`${clip.name}: duration ${secs.toFixed(2)}s`)
  if (!(peak > -30)) failures.push(`${clip.name}: max volume ${peak} dB`)
}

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
