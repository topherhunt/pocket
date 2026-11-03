// The playthrough viewer (scripts/sim-run.mjs, design/pocket/systems/playtest-sim.md): a short run writes run.log, trace.json and viewer.html; the trace holds a fight with its moves, turns and outcome; viewer.html opened from file:// in headless Chrome throws nothing, and moving the scrubber moves the marker.
//
//   node scripts/check-sim-viewer.mjs        about 15 s; writes tmp/runs/check-sim-viewer/ and a screenshot tmp/sim-viewer.png

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const CDP_PORT = Number(process.env.SIMV_CDP_PORT ?? 9489)
const RUN = resolve(ROOT, 'tmp/runs/check-sim-viewer')
let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }

const run = spawnSync('node', ['scripts/sim-run.mjs', '--max-ticks', '20000', '--out-dir', 'tmp/runs', '--run-id', 'check-sim-viewer', '--refresh-s', '1'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 24 })
check(run.status === 0, 'sim-run exits cleanly even when the bot throws its stuck error', run.status === 0 ? '' : run.stderr.slice(-400))
const files = ['run.log', 'trace.json', 'viewer.html'].map((f) => resolve(RUN, f))
check(files.every(existsSync), 'run.log, trace.json and viewer.html are written')
if (failures > 0) process.exit(1)

const log = readFileSync(files[0], 'utf8')
const trace = JSON.parse(readFileSync(files[1], 'utf8'))
const html = readFileSync(files[2], 'utf8')
check(/^min \d+\.\d room \d+ \w+: met .+ L\d+/m.test(log) && /fight (won|lost)|she fled|tamed|BLACKOUT/.test(log), 'run.log has plain-words lines for meeting a wild group and the fight\'s result')
check(trace.status === 'error' && /stuck/.test(trace.error) && /RUN ENDED WITH AN ERROR/.test(log), 'a run that throws records the error in the trace and the log', trace.error?.slice(0, 60))

const fights = trace.events.filter((e) => e.k === 'fight')
const f = fights.find((q) => q.turnCount > 0 && q.turns.some((t) => t.lines.some(([, text]) => / uses .* on .*: \d+/.test(text))))
check(f !== undefined && ['won', 'lost', 'fled', 'tamed', 'blackout'].includes(f.outcome) && f.pack.length > 0 && f.party0.length > 0, `the trace holds a fight with its moves, damage and outcome (${fights.length} fights)`, f ? f.text.slice(0, 90) : '')
check(trace.pos.length > 20 && trace.events.some((e) => e.k === 'room') && trace.events.some((e) => e.k === 'beat') && trace.events.some((e) => e.k === 'rest'), 'the trace holds the trail, room visits, beats and rests', `${trace.pos.length} samples, ${trace.events.length} events`)
check(html.includes(`"runId":"${trace.runId}"`) && html.includes('data:image/png;base64,') && !html.includes('/*TRACE*/null'), 'viewer.html embeds the trace and the base map')
check(!html.includes('—'), 'viewer.html has no em dash')

const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-simv-profile', lifetimeSec: 120 })
try {
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false })
  await page.send('Page.navigate', { url: `file://${files[2]}` })
  await sleep(2500)
  const ok = await page.evaluate("document.querySelector('.qa-map') !== null && document.querySelector('.qa-timeline') !== null && document.querySelector('.qa-scrubber') !== null && document.querySelector('.qa-party') !== null && document.querySelector('.qa-events') !== null")
  check(ok, 'the viewer has its map, timeline, scrubber, party and event list')
  const at = (t) => page.evaluate(`(() => { const s = document.querySelector('.qa-scrubber'); s.value = ${t}; s.dispatchEvent(new Event('input')); const m = document.querySelector('.qa-map').dataset; return { x: Number(m.px), z: Number(m.pz), t: Number(m.t) } })()`)
  const a = await at(1), b = await at(trace.minutes * 0.9)
  check(Math.hypot(a.x - b.x, a.z - b.z) > 20, 'moving the scrubber moves the marker', `min ${a.t} (${a.x}, ${a.z}) -> min ${b.t} (${b.x}, ${b.z})`)
  await at(f.t + 0.001)
  const shown = await page.evaluate("document.querySelector('.qa-fight-detail').textContent")
  check(shown.includes(f.outcome.toUpperCase()) && shown.includes('turn 1'), 'at a fight the detail panel shows its outcome and turns', shown.slice(0, 80))
  const cards = await page.evaluate("document.querySelectorAll('.qa-party-card').length")
  check(cards >= 1, 'her party shows as cards', `${cards}`)
  const shot = await page.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(resolve(ROOT, 'tmp/sim-viewer.png'), Buffer.from(shot.data, 'base64'))
  console.log(`  shot  ${resolve(ROOT, 'tmp/sim-viewer.png')}`)
  const problems = page.events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')).map((e) => JSON.stringify(e.params).slice(0, 300))
  check(problems.length === 0, 'no exception or console error on load or scrub', problems.slice(0, 3).join(' | '))
} finally {
  chrome.kill()
}
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
