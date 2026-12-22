// Worker threads for the v18 bake.
import { Worker } from 'node:worker_threads'

const WORKERS = 4

/** Workers of one script, all given `data`. run(jobs): they take the jobs off one list, and each answer comes back in its job's place. */
export function crew(script, data) {
  const hands = Array.from({ length: WORKERS }, () => new Worker(new URL(script, import.meta.url), { workerData: data }))
  return {
    async run(jobs) {
      const out = new Array(jobs.length)
      let at = 0
      await Promise.all(hands.map((w) => new Promise((ok, no) => {
        let mine
        const next = () => { if (at < jobs.length) { mine = at++; w.postMessage(jobs[mine]) } else { w.off('message', take); w.off('error', no); ok() } }, take = (r) => { out[mine] = r; next() }
        w.on('message', take); w.on('error', no); next()
      })))
      return out
    },
    end() { for (const w of hands) w.terminate() },
  }
}
