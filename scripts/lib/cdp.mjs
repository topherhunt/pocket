// A minimal Chrome DevTools Protocol client over the raw debug WebSocket, for the headless drivers (tmp/headless-chrome.mjs launches the browser).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
export { sleep }

export class Page {
  /** Attaches to the first page target of the Chrome on `port`. */
  static async attach(port, chrome) {
    let target = null
    for (let i = 0; i < 80 && !target; i++) {
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page') } catch {}
      if (!target) await sleep(250)
    }
    if (!target) throw new Error(`no debug target on ${port} after 20 s; chrome said:\n${chrome?.errText ?? ''}`)
    const page = new Page()
    page.ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((res, rej) => { page.ws.onopen = res; page.ws.onerror = rej })
    page.ws.onmessage = (e) => {
      const msg = JSON.parse(e.data)
      if (msg.id && page.pending.has(msg.id)) {
        const { res, rej } = page.pending.get(msg.id)
        page.pending.delete(msg.id)
        msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result)
      } else if (msg.method) page.events.push(msg)
    }
    await page.send('Page.enable')
    await page.send('Runtime.enable')
    return page
  }

  constructor() { this.id = 0; this.pending = new Map(); this.events = [] }

  send(method, params = {}) {
    return new Promise((res, rej) => {
      const n = ++this.id
      this.pending.set(n, { res, rej })
      this.ws.send(JSON.stringify({ id: n, method, params }))
    })
  }

  /** The value of `expression` in the page (JSON-serialisable); a throw in the page throws here. */
  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(`page threw: ${JSON.stringify(r.exceptionDetails).slice(0, 600)}`)
    return r.result.value
  }

  /** The page's errors since the last call. */
  errors() {
    return this.events.splice(0)
      .filter((e) => e.method === 'Runtime.exceptionThrown')
      .map((e) => JSON.stringify(e.params.exceptionDetails).slice(0, 400))
  }

  close() { this.ws.close() }
}
