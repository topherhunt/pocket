// The battle's sounds, placed in the world. Creature calls are files (public/sounds/creatures); the warp, the Pocket's hum and the water are made here out of noise and tones, as stand-ins until recorded ones are chosen.
const DIR = '/sounds/'
const RATE = 44100

const lerp = (a, b, k) => a + (b - a) * k
const bell = (t, at, wide) => Math.exp(-(((t - at) / wide) ** 2))
/** Noise through a one-pole low pass whose cutoff (Hz) moves with time. */
function hiss() {
  let y = 0, z = 0
  return (cut) => { const a = 1 - Math.exp((-2 * Math.PI * cut) / RATE); y += a * (Math.random() * 2 - 1 - y); z += a * (y - z); return z * Math.min(9, 60 / Math.sqrt(cut)) }
}
function tone() { let p = 0; return (hz) => { p += hz / RATE; return Math.sin(p * 2 * Math.PI) } }

// name -> [seconds, () => (t) => sample]
const MADE = {
  warp: [1.5, () => { const n = hiss(), a = tone(), b = tone(), c = tone(); return (t) => { const k = t / 1.5, up = 110 * 2 ** (k * 3), e = Math.min(1, t * 9) * (1 - k) ** 1.2; return e * (0.5 * n(300 + 7000 * bell(t, 0.45, 0.3)) + 0.22 * a(up + 14 * Math.sin(t * 38)) + 0.16 * b(up * 1.5) + 0.35 * c(150 * 2 ** (-k * 2.5))) } }],
  hum: [1.6, () => { const v = [220, 277.2, 329.6, 440, 554.4].map((f) => [f, tone(), tone()]), n = hiss(); return (t) => { const e = Math.min(1, t / 0.8) ** 2 * Math.min(1, (1.6 - t) / 0.35); return e * (v.reduce((s, [f, a, b], i) => s + (a(f) + b(f * 1.006)) * (0.5 + 0.5 * Math.sin(t * (5 + i) + i)), 0) * 0.075 + 0.15 * n(5000 * t + 200)) } }],
  spring: [0.9, () => { const a = tone(), b = tone(), n = hiss(); return (t) => { const e = Math.min(1, t * 40) * Math.exp(-t * 5), f = 330 * 2 ** Math.min(2, t * 5); return e * (0.35 * a(f) + 0.2 * b(f * 1.5) + 0.5 * n(6000 * Math.exp(-t * 4) + 200)) } }],
  surge: [2.2, () => { const n = hiss(), low = hiss(), top = hiss(); return (t) => { const e = Math.min(1, t / 0.75) ** 1.6 * Math.min(1, (2.2 - t) / 1.1); return e * (0.75 * n(250 + 1700 * Math.min(1, t)) * (0.8 + 0.2 * Math.sin(t * 23)) + 0.9 * low(140) + 0.25 * top(6000) * Math.min(1, t)) } }],
  crash: [1.8, () => { const n = hiss(), low = hiss(), drops = hiss(); let drip = 0; return (t) => { if (Math.random() < 22 / RATE) drip = 1; drip *= 0.9985; return Math.min(1, t * 60) * (0.95 * n(5500 * Math.exp(-t * 2.4) + 350) * Math.exp(-t * 2.6) + 1.1 * low(120) * Math.exp(-t * 6) + 0.25 * drip * drops(4500) * Math.min(1, t * 2) * (1 - t / 1.8)) } }],
  whoosh: [0.6, () => { const n = hiss(); return (t) => 0.8 * n(300 + 3800 * bell(t, 0.3, 0.14)) * bell(t, 0.3, 0.16) }],
  blow: [0.45, () => { const n = hiss(), a = tone(); return (t) => Math.exp(-t * 13) * (0.8 * n(2600 * Math.exp(-t * 16) + 180) + 0.8 * a(130 * Math.exp(-t * 7) + 42)) }],
  shimmer: [1.4, () => { const v = [659, 880, 988, 1319].map((f) => [f, tone()]); return (t) => v.reduce((s, [f, a], i) => { const k = t - i * 0.12; return s + a(f) * (k > 0 ? Math.min(1, k * 60) * Math.exp(-k * 4) : 0) }, 0) * 0.16 }],
  murk: [1.4, () => { const a = tone(), b = tone(), n = hiss(); return (t) => Math.min(1, t * 6) * Math.exp(-t * 2.2) * (0.3 * a(196 * 2 ** (-t * 0.9)) + 0.25 * b(207 * 2 ** (-t * 0.9)) + 0.5 * n(500 + 300 * Math.sin(t * 9))) }],
  tick: [0.09, () => { const a = tone(); return (t) => 0.35 * Math.exp(-t * 60) * a(lerp(760, 540, t / 0.09)) }],
  sizzle: [0.7, () => { const n = hiss(); return (t) => 0.5 * Math.min(1, t * 30) * Math.exp(-t * 5) * n(5200) * (0.6 + 0.4 * Math.sin(t * 61)) }],
}

export class Sound {
  constructor() {
    this.ctx = new AudioContext({ sampleRate: RATE })
    this.out = this.ctx.createDynamicsCompressor()
    this.out.connect(this.ctx.destination)
    this.buffers = new Map()
    this.speed = 1 // slow motion drags the sound down with it
    this.played = [] // names, newest last: what the check reads
    const wake = () => this.ctx.resume()
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake)
  }

  async load() {
    this.calls = await (await fetch(`${DIR}creatures/index.json`)).json()
    for (const [name, [seconds, make]] of Object.entries(MADE)) {
      const b = this.ctx.createBuffer(1, Math.ceil(seconds * RATE), RATE), d = b.getChannelData(0), f = make()
      for (let i = 0; i < d.length; i++) d[i] = f(i / RATE)
      this.buffers.set(name, Promise.resolve(b))
    }
  }

  get(name) {
    if (!this.buffers.has(name)) this.buffers.set(name, fetch(name).then((r) => { if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r.arrayBuffer() }).then((b) => this.ctx.decodeAudioData(b)))
    return this.buffers.get(name)
  }

  /** Plays `name` at `pos`, or all round her when that is null; `cut` ends it early (s). */
  async play(name, pos = null, { gain = 1, rate = 1, cut = 0 } = {}) {
    this.played.push(name)
    if (this.played.length > 200) this.played.splice(0, 100)
    const buffer = await this.get(name)
    if (this.ctx.state !== 'running') return // no gesture yet, so the browser allows no sound
    const { ctx } = this, src = ctx.createBufferSource(), g = ctx.createGain()
    src.buffer = buffer
    src.playbackRate.value = rate * this.speed
    g.gain.value = gain
    if (cut) { const end = ctx.currentTime + cut / this.speed; g.gain.setValueAtTime(gain, end - 0.12 / this.speed); g.gain.linearRampToValueAtTime(0, end) }
    src.connect(g)
    if (pos) {
      const p = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 4, rolloffFactor: 0.8, positionX: pos.x, positionY: pos.y, positionZ: pos.z })
      g.connect(p).connect(this.out)
    } else g.connect(this.out)
    src.start()
    if (cut) src.stop(ctx.currentTime + cut / this.speed)
  }

  /** `actor`'s own voice, as it attacks or notices, is hurt, or slinks off. */
  call(actor, mood) {
    const voice = this.calls[actor.form.toLowerCase()]
    if (!voice) throw new Error(`call: ${actor.form} has no voice`)
    const [gain, rate, cut] = { roar: [1.1, 1, 0], hurt: [0.9, 1.28, 0.45], whimper: [0.6, 1.45, 0.8], faint: [0.9, 0.72, 0] }[mood]
    return this.play(`/${voice.hero}`, actor.heart, { gain, rate: rate * (0.96 + 0.08 * Math.random()), cut })
  }

  listen(eye, look) {
    const l = this.ctx.listener
    if (!l.positionX) throw new Error('Sound: this browser has no AudioListener params')
    l.positionX.value = eye.x; l.positionY.value = eye.y; l.positionZ.value = eye.z
    l.forwardX.value = look.x; l.forwardY.value = look.y; l.forwardZ.value = look.z
  }
}
