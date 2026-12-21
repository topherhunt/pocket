// The battle's sounds, placed in the world. Creature calls are files (public/sounds/creatures); the warp, the Pocket's hum and the moves' own (src/battle/fx) are made out of noise and tones, as stand-ins until recorded ones are chosen.
import { RATE, bell, hiss, lerp, tone } from './synth.js'

const DIR = '/sounds/'
const CRIES = 0.5 // how often a creature calls out as it attacks or is hit
const VARY = 0.15, VOICE_VARY = 0.1 // how far a sound's rate strays, up or down, each time it plays

// name -> [seconds, () => (t) => sample]
const MADE = {
  warp: [1.5, () => { const n = hiss(), a = tone(), b = tone(), c = tone(); return (t) => { const k = t / 1.5, up = 110 * 2 ** (k * 3), e = Math.min(1, t * 9) * (1 - k) ** 1.2; return e * (0.5 * n(300 + 7000 * bell(t, 0.45, 0.3)) + 0.22 * a(up + 14 * Math.sin(t * 38)) + 0.16 * b(up * 1.5) + 0.35 * c(150 * 2 ** (-k * 2.5))) } }],
  hum: [1.6, () => { const v = [220, 277.2, 329.6, 440, 554.4].map((f) => [f, tone(), tone()]), n = hiss(); return (t) => { const e = Math.min(1, t / 0.8) ** 2 * Math.min(1, (1.6 - t) / 0.35); return e * (v.reduce((s, [f, a, b], i) => s + (a(f) + b(f * 1.006)) * (0.5 + 0.5 * Math.sin(t * (5 + i) + i)), 0) * 0.075 + 0.15 * n(5000 * t + 200)) } }],
  spring: [0.9, () => { const a = tone(), b = tone(), n = hiss(); return (t) => { const e = Math.min(1, t * 40) * Math.exp(-t * 5), f = 330 * 2 ** Math.min(2, t * 5); return e * (0.35 * a(f) + 0.2 * b(f * 1.5) + 0.5 * n(6000 * Math.exp(-t * 4) + 200)) } }],
  whoosh: [0.6, () => { const n = hiss(); return (t) => 0.8 * n(300 + 3800 * bell(t, 0.3, 0.14)) * bell(t, 0.3, 0.16) }],
  blow: [0.45, () => { const n = hiss(), a = tone(); return (t) => Math.exp(-t * 13) * (0.8 * n(2600 * Math.exp(-t * 16) + 180) + 0.8 * a(130 * Math.exp(-t * 7) + 42)) }],
  shimmer: [1.4, () => { const v = [659, 880, 988, 1319].map((f) => [f, tone()]); return (t) => v.reduce((s, [f, a], i) => { const k = t - i * 0.12; return s + a(f) * (k > 0 ? Math.min(1, k * 60) * Math.exp(-k * 4) : 0) }, 0) * 0.16 }],
  murk: [1.4, () => { const a = tone(), b = tone(), n = hiss(); return (t) => Math.min(1, t * 6) * Math.exp(-t * 2.2) * (0.3 * a(196 * 2 ** (-t * 0.9)) + 0.25 * b(207 * 2 ** (-t * 0.9)) + 0.5 * n(500 + 300 * Math.sin(t * 9))) }],
  yank: [0.7, () => { const a = tone(), b = tone(), n = hiss(); return (t) => { const f = 92 * 2 ** (1.6 * Math.exp(-t * 9)) * (1 + 0.05 * Math.sin(t * 62) * Math.exp(-t * 5)); return Math.min(1, t * 90) * (Math.exp(-t * 6) * (0.45 * a(f) + 0.3 * b(f * 2.01)) + 0.6 * n(400 + 3600 * bell(t, 0.13, 0.08)) * bell(t, 0.13, 0.12)) } }],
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
    this.strayed = new Map() // name -> how far its rate strayed last time, -1 to 1
    const wake = () => this.ctx.resume()
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, wake)
  }

  async load() {
    this.calls = await (await fetch(`${DIR}creatures/index.json`)).json()
  }

  /** Takes in more made sounds, such as an element's. */
  add(sounds) { for (const [name, made] of Object.entries(sounds)) { if (name in MADE && MADE[name] !== made) throw new Error(`Sound: two sounds called ${name}`); MADE[name] = made } }

  make([seconds, make]) {
    const b = this.ctx.createBuffer(1, Math.ceil(seconds * RATE), RATE), d = b.getChannelData(0), f = make()
    for (let i = 0; i < d.length; i++) d[i] = f(i / RATE)
    return Promise.resolve(b)
  }

  get(name) {
    if (!this.buffers.has(name)) this.buffers.set(name, name in MADE ? this.make(MADE[name]) : fetch(name).then((r) => { if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r.arrayBuffer() }).then((b) => this.ctx.decodeAudioData(b)))
    return this.buffers.get(name)
  }

  /** Plays `name` at `pos`, or all round her when that is null; `cut` ends it early (s). A placed sound's rate strays by up to `vary`, never close to where it was last time. */
  async play(name, pos = null, { gain = 1, rate = 1, cut = 0, vary = pos ? VARY : 0 } = {}) {
    if (vary) rate *= (1 + vary) ** this.stray(name)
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

  stray(name) {
    const last = this.strayed.get(name)
    let s
    do s = 2 * Math.random() - 1; while (last !== undefined && Math.abs(s - last) < 0.4)
    this.strayed.set(name, s)
    return s
  }

  /** The call of a creature that attacks or is hit, which it makes only some of the time. */
  cry(actor, mood) { if (Math.random() < CRIES) this.call(actor, mood) }

  /** `actor`'s own voice, as it attacks or notices, is hurt, or slinks off. */
  call(actor, mood) {
    const voice = this.calls[actor.form.toLowerCase()]
    if (!voice) throw new Error(`call: ${actor.form} has no voice`)
    const [gain, rate, cut] = { roar: [1.1, 1, 0], hurt: [0.9, 1.28, 0.45], whimper: [0.6, 1.45, 0.8], faint: [0.9, 0.72, 0] }[mood]
    return this.play(`/${voice.hero}`, actor.heart, { gain, rate, cut, vary: VOICE_VARY })
  }

  listen(eye, look) {
    const l = this.ctx.listener
    if (!l.positionX) throw new Error('Sound: this browser has no AudioListener params')
    l.positionX.value = eye.x; l.positionY.value = eye.y; l.positionZ.value = eye.z
    l.forwardX.value = look.x; l.forwardY.value = look.y; l.forwardZ.value = look.z
  }
}
