// The sky and the light: clock-driven sun, hemisphere, fog, sky dome, stars and the per-material lighting patch (src/clock.js, sky.js, stars.js, lighting.js). The same wiring the v2 client's applySky had.
import THREE from '../../three-instance.js'
import { WorldClock } from '../../clock.js'
import { Sky } from '../../sky.js'
import { Stars } from '../../stars.js'
import { WorldLighting } from '../../lighting.js'

const START_FOG = 0x9db4cf
const setSRGB = (col, rgb) => col.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)

/**
 * Adds the sky and lights to `scene`. `update(head, dt, clock)` once a frame sets them from `clock` (the game's clock, or this stage's own when null, which it then advances by `dt`). `lighting.patch(material, { mode: 'vertex', cacheKey })` is how a material takes the day's light.
 * @returns {{ lighting: WorldLighting, sky: Sky, stars: Stars, hemi: THREE.HemisphereLight, clock: WorldClock, ready: Promise<void>, update(head: {x:number,y:number,z:number}, dt: number, clock: WorldClock|null): void }}
 */
export function createStage(scene, renderer) {
  scene.background = new THREE.Color(START_FOG)
  scene.fog = new THREE.FogExp2(START_FOG, 0.00022)
  const sun = new THREE.DirectionalLight(0xffffff, 1)
  scene.add(sun)
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1)
  scene.add(hemi)

  const own = new WorldClock({ anchorMs: 0 })
  const lighting = new WorldLighting()
  lighting.useBlock(renderer)
  const sky = new Sky(scene)
  const stars = new Stars(scene, { seed: 1, pixelRatio: renderer.getPixelRatio(), clouds: sky.uniforms })
  const ready = new THREE.TextureLoader().loadAsync('/world/clouds.png').then(
    (tex) => sky.setClouds(tex),
    (err) => { throw new Error(`world/clouds.png did not load: ${err?.message ?? err}`) },
  )
  ready.catch((e) => setTimeout(() => { throw e }))

  let real = 0
  const tmp = new THREE.Color()
  return {
    lighting, sky, stars, hemi, clock: own, ready,
    update(head, dt, clock) {
      real += dt
      const c = clock ?? own
      if (clock === null) c.advance(dt)
      const state = c.state()
      sun.position.set(state.lightDir.x, state.lightDir.y, state.lightDir.z)
      setSRGB(sun.color, state.lightColor)
      sun.intensity = state.lightIntensity
      setSRGB(hemi.color, state.hemiSky)
      setSRGB(hemi.groundColor, state.hemiGround)
      hemi.intensity = state.hemiIntensity
      lighting.update(state)
      setSRGB(scene.fog.color, state.fog)
      scene.fog.density = state.hazeDensity
      setSRGB(tmp, state.fog)
      scene.background.copy(tmp)
      sky.update(head, state)
      stars.update(head, state, c.hour, real)
    },
  }
}
