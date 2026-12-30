// The survey on the content planning page: the floors in the colours of one of its VIEWS, the figures under the cursor, and markers to find the villages by from afar. survey= and markers=1 in the URL.
import THREE from '../three-instance.js'
import { BIOMES } from '../v19/world.js'
import { stampOf } from './placed.js'
import { SIDE, VIEWS, openSurvey, squareAt, tell } from './survey.js'

const STRENGTH = 215 // of 255: how far the colours cover the ground's own
const REACH = 56, TALL = 90, FOOT = 14, DEEP = 12, RISE = 5 // a village's ring (m) and its beam, which starts FOOT up, over a head at its middle; the ring runs from DEEP under its ground to RISE over it
const REBAKE = 'node scripts/bake-survey.mjs'

const url = (name, value) => { const now = new URLSearchParams(location.search); if (value === null) now.delete(name); else now.set(name, value); history.replaceState(null, '', `?${now}`) }

/** A village's name as a sign of one size on the screen wherever it stands. */
function sign(text) {
  const g = new OffscreenCanvas(256, 48).getContext('2d')
  g.fillStyle = 'rgba(20, 16, 40, 0.8)'; g.fillRect(0, 0, 256, 48)
  g.fillStyle = '#fff'; g.font = '600 28px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 25)
  const map = new THREE.CanvasTexture(g.canvas), s = new THREE.Sprite(new THREE.SpriteMaterial({ map, sizeAttenuation: false, depthTest: false, toneMapped: false }))
  s.scale.set(0.16, 0.03, 1); s.center.set(0.5, 0); s.renderOrder = 10
  return s
}

function markers(villages) {
  const group = new THREE.Group(), material = (opacity) => new THREE.MeshBasicMaterial({ color: 0xff2fa0, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
  const ring = new THREE.InstancedMesh(new THREE.CylinderGeometry(REACH, REACH, DEEP + RISE, 64, 1, true), material(0.55), villages.length), beam = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.5, 1.5, TALL - FOOT, 10, 1, true), material(0.85), villages.length), m = new THREE.Matrix4()
  villages.forEach((v, i) => {
    ring.setMatrixAt(i, m.makeTranslation(v.x, v.y + (RISE - DEEP) / 2, v.z)); beam.setMatrixAt(i, m.makeTranslation(v.x, v.y + (TALL + FOOT) / 2, v.z))
    const s = sign(`${v.biome} village`)
    s.position.set(v.x, v.y + TALL, v.z)
    group.add(s)
  })
  ring.frustumCulled = beam.frustumCulled = false
  return group.add(ring, beam)
}

/** The panel's rows go after `line`. `on`: whether the floors are coloured, when the page leaves out what would hide them. */
export class SurveyView {
  #q = new URLSearchParams(location.search); #planes = null; #sky = null; #group = null; #seen = null; #loading = null
  #pick = document.createElement('select'); #key = document.createElement('div'); #tell = document.createElement('div'); #button = document.createElement('button')
  constructor(line) {
    const bar = document.createElement('div')
    this.view = this.#q.get('survey') ?? ''
    if (this.view && !VIEWS[this.view]) throw new Error(`survey=${this.view}: there are ${Object.keys(VIEWS).join(', ')}`)
    this.marked = this.#q.get('markers') === '1'
    bar.className = 'qa-survey'; this.#pick.className = 'qa-survey-pick'; this.#key.className = 'qa-survey-key'; this.#tell.className = 'qa-survey-tell'; this.#button.className = 'qa-villages'; this.#button.type = 'button'
    this.#pick.append(new Option('off', ''), ...Object.entries(VIEWS).map(([id, v]) => new Option(v.label, id)))
    this.#pick.value = this.view
    this.#pick.addEventListener('change', () => { this.view = this.#pick.value; url('survey', this.view || null); this.#pick.blur(); this.#show() })
    this.#button.addEventListener('click', () => { this.marked = !this.marked; url('markers', this.marked ? '1' : null); this.#button.blur(); this.#show() })
    bar.append('survey: ', this.#pick, this.#button)
    line.after(bar, this.#key, this.#tell)
    this.#show()
  }
  get on() { return this.view !== '' }
  /** Once, when the viewer draws: its uniforms, scene and packs. */
  start({ sky, scene, packs }) {
    this.#sky = sky
    this.#loading = (async () => {
      const files = await Promise.all(['survey.bin', 'villages.json'].map((n) => fetch(`/world-v19/${n}`)))
      if (files.some((r) => !r.ok || r.headers.get('content-type')?.includes('html'))) return this.#fail('no survey is baked')
      const { stamps, villages } = await files[1].json()
      if (packs.some((p) => stamps[p.name] !== stampOf(p.index))) return this.#fail('the survey was not baked on this ground')
      this.#planes = await openSurvey(await files[0].arrayBuffer())
      this.#group = markers(villages)
      scene.add(this.#group)
      this.#show()
    })()
    this.#loading.catch((e) => this.#fail(e.message))
  }
  #fail(why) { this.#tell.textContent = `${why}. Run: ${REBAKE}`; throw new Error(`survey: ${this.#tell.textContent}`) }
  #show() {
    this.#button.textContent = this.marked ? 'Hide village markers' : 'Show village markers'
    this.#key.replaceChildren(...(this.on ? VIEWS[this.view].key : []).map(([rgb, words]) => { const row = document.createElement('div'), dot = document.createElement('span'); dot.style.cssText = `display: inline-block; width: 12px; height: 12px; margin-right: 6px; background: rgb(${rgb.map(Math.round).join(',')})`; row.append(dot, words); return row }))
    if (!this.on) this.#tell.textContent = ''
    if (!this.#planes) return
    this.#group.visible = this.marked
    this.#sky.uSurveyOn.value = this.on ? 1 : 0
    if (!this.on) return
    const data = new Uint8Array(SIDE * SIDE * 4), { colour } = VIEWS[this.view], p = this.#planes
    for (let c = 0; c < SIDE * SIDE; c++) if (p.room[c] !== 0xffff) { const [r, g, b] = colour(p, c); data[c * 4] = r; data[c * 4 + 1] = g; data[c * 4 + 2] = b; data[c * 4 + 3] = STRENGTH }
    this.#sky.uSurvey.value?.dispose()
    const map = new THREE.DataTexture(data, SIDE, SIDE)
    map.needsUpdate = true
    this.#sky.uSurvey.value = map
    this.sees(this.#seen)
  }
  /** The ground under the cursor, or null. */
  sees(point) {
    this.#seen = point
    if (this.on && this.#planes) this.#tell.textContent = point ? tell(this.#planes, squareAt(point.x, point.z), BIOMES) : ''
  }
}
