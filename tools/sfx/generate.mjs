#!/usr/bin/env node
// Generates the creature sound effects in tools/sfx/manifest.json through ElevenLabs
// sound-generation. Each file is written once to tools/sfx/work/<id>.mp3 (heroes by
// creature id, shared sounds as shared-<id>) and never re-fetched. Every charge is
// appended to tools/sfx/spend.jsonl before the audio is written, so a failed write
// still leaves a record of the money spent.
//
// Usage: node tools/sfx/generate.mjs [--dry]
//   --dry  count the missing files and estimate credits; makes no API calls.

import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, appendFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const WORK = resolve(ROOT, 'tools/sfx/work')
const SPEND = resolve(ROOT, 'tools/sfx/spend.jsonl')
const CAP = 20000
const CONCURRENCY = 3
const ESTIMATE_CREDITS_PER_SECOND = 10
// Appended to every prompt so the manifest holds only the sound itself.
const SUFFIX = "Close-mic'd, isolated, no background, no music."

const dry = process.argv.includes('--dry')
const manifest = JSON.parse(readFileSync(resolve(ROOT, 'tools/sfx/manifest.json'), 'utf8'))

function allJobs() {
  const jobs = manifest.shared.map((s) => ({ id: `shared-${s.id}`, text: s.prompt, seconds: s.seconds }))
  for (const [creature, entry] of Object.entries(manifest.creatures)) {
    jobs.push({ id: creature, text: entry.hero.prompt, seconds: entry.hero.seconds })
  }
  return jobs
}

function readSpend() {
  if (!existsSync(SPEND)) return []
  return readFileSync(SPEND, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function readApiKey() {
  const env = readFileSync(resolve(ROOT, '.env'), 'utf8')
  const m = env.match(/^ELEVENLABS_API_KEY=(.+)$/m)
  if (!m) throw new Error('ELEVENLABS_API_KEY missing from .env')
  return m[1].trim().replace(/^["']|["']$/g, '')
}

const spentSoFar = readSpend().reduce((sum, row) => sum + row.credits, 0)
const missing = allJobs().filter((job) => !existsSync(resolve(WORK, `${job.id}.mp3`)))
const estimate = missing.reduce((sum, job) => sum + job.seconds * ESTIMATE_CREDITS_PER_SECOND, 0)

if (dry) {
  console.log(`${missing.length} files missing of ${allJobs().length} (${manifest.shared.length} shared, ${Object.keys(manifest.creatures).length} heroes)`)
  console.log(`estimated ${estimate.toFixed(0)} credits at ~${ESTIMATE_CREDITS_PER_SECOND}/s; spent so far ${spentSoFar}; cap ${CAP}`)
  process.exit(0)
}

const apiKey = readApiKey()
mkdirSync(WORK, { recursive: true })

// Reserved credits: an estimate is added before each call and corrected to the
// actual charge after it, so concurrent workers cannot overshoot the cap together.
let committed = spentSoFar
let stopped = false
const failures = []
let generated = 0

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function callApi(job) {
  const res = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
    method: 'POST',
    headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: `${job.text}. ${SUFFIX}`, duration_seconds: job.seconds, prompt_influence: 0.5 }),
  })
  if (!res.ok) {
    // ElevenLabs answers 401 both for a bad key and for an account out of credits (`quota_exceeded`); the body says which.
    const err = new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`)
    err.status = res.status
    throw err
  }
  return res
}

// Retries once, and only on 429 or 5xx.
async function requestWithRetry(job) {
  try {
    return await callApi(job)
  } catch (e) {
    if (!(e.status === 429 || e.status >= 500)) throw e
    await sleep(3000)
    return await callApi(job)
  }
}

async function generateOne(job) {
  const res = await requestWithRetry(job)
  const credits = Number(res.headers.get('character-cost'))
  if (!Number.isFinite(credits)) throw new Error('character-cost header missing or not a number')
  appendFileSync(SPEND, JSON.stringify({ id: job.id, credits }) + '\n')
  const audio = Buffer.from(await res.arrayBuffer())
  const out = resolve(WORK, `${job.id}.mp3`)
  writeFileSync(`${out}.tmp`, audio)
  renameSync(`${out}.tmp`, out)
  return credits
}

async function worker(queue) {
  while (queue.length && !stopped) {
    const job = queue.shift()
    const reserve = job.seconds * ESTIMATE_CREDITS_PER_SECOND
    if (committed + reserve > CAP) {
      stopped = true
      console.error(`cap ${CAP} would be exceeded by ${job.id}; stopping`)
      break
    }
    committed += reserve
    try {
      const actual = await generateOne(job)
      committed += actual - reserve
      generated += 1
      console.log(`ok ${job.id} ${actual} credits`)
    } catch (e) {
      committed -= reserve
      failures.push(`${job.id}: ${e.message}`)
      console.error(`FAIL ${job.id}: ${e.message}`)
    }
  }
}

const queue = [...missing]
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(queue)))

const runCredits = readSpend().reduce((sum, row) => sum + row.credits, 0) - spentSoFar
console.log(`generated ${generated}, ${failures.length} failed, ${runCredits} credits this run, ${committed.toFixed(0)} total`)
if (stopped || failures.length) process.exit(1)
