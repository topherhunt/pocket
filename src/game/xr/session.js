// Renderer and WebXR session: local-floor, the eye buffers at fbscale (default 1.0), fixed foveation, the Enter VR button. Desktop is the same renderer without a session.
import THREE from '../../three-instance.js'
import { XRButton } from 'three/addons/webxr/XRButton.js'

const FOVEATION = 1

export function createSession(parent, params) {
  const fbscale = Number(params.get('fbscale') ?? 1)
  if (!(fbscale > 0 && fbscale <= 2)) throw new Error(`?fbscale must be a number in (0, 2], got ${params.get('fbscale')}`)
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.setSize(innerWidth, innerHeight)
  renderer.xr.enabled = true
  renderer.xr.setReferenceSpaceType('local-floor')
  renderer.xr.setFramebufferScaleFactor(fbscale)
  renderer.xr.setFoveation(FOVEATION)
  parent.append(renderer.domElement)
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 20000)
  addEventListener('resize', () => {
    if (renderer.xr.isPresenting) return
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  })
  const button = XRButton.createButton(renderer, { optionalFeatures: ['local-floor'] })
  button.classList.add('qa-enter-vr')
  parent.append(button)
  return { renderer, camera, fbscale }
}
