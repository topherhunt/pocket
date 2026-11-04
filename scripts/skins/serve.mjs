// Tiny read-only static server for the proof page: serves the repo root over http. node scripts/skins/serve.mjs [port=5791]
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve } from 'node:path'
const ROOT = resolve(new URL('../..', import.meta.url).pathname)
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.glb': 'model/gltf-binary' }
const port = Number(process.argv[2] ?? 5791)
createServer(async (req, res) => {
  const file = resolve(ROOT, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname))
  if (!file.startsWith(ROOT + '/') || file.includes('/.env')) { res.writeHead(403).end(); return }
  let body
  try { body = await readFile(file) } catch (e) { console.log('404', req.url, e.code); res.writeHead(404).end(); return }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body)
}).listen(port, '127.0.0.1', () => console.log(`serving ${ROOT} on http://127.0.0.1:${port}`))
