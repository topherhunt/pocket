// The frame: phases run in the order given, each timed, the last one rendering. `laps` holds each phase's smoothed ms for the perf trace (src/v2/perf-trace.js stages).
const SMOOTH = 0.1

export function createLoop(renderer, phases) {
  if (phases.length === 0) throw new Error('loop: no phases')
  const names = new Set()
  for (const [name, fn] of phases) {
    if (typeof fn !== 'function' || names.has(name)) throw new Error(`loop: phase ${name} is not a unique function`)
    names.add(name)
  }
  const loop = {
    frames: 0,
    time: 0,
    laps: Object.fromEntries(phases.map(([name]) => [name, 0])),
    /** One frame of `dt` seconds. The animation loop calls it; a gate may too. */
    step(dt) {
      loop.time += dt
      for (const [name, fn] of phases) {
        const t0 = performance.now()
        fn(dt, loop.time)
        loop.laps[name] += (performance.now() - t0 - loop.laps[name]) * SMOOTH
      }
      loop.frames++
    },
    start() {
      let last = null
      renderer.setAnimationLoop((now) => {
        // Capped so a backgrounded tab does not resume with one huge step.
        const dt = last === null ? 0 : Math.min(0.1, (now - last) / 1000)
        last = now
        loop.step(dt)
      })
    },
  }
  return loop
}
