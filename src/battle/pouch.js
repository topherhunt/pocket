// The Pocket in her hand: a small plump drawstring pouch of indigo leather, its cord gold and its runes alight. A stand-in shape in code until it has a mesh.
import THREE from '../three-instance.js'

export function createPouch() {
  const size = 256, hide = document.createElement('canvas'), lit = document.createElement('canvas')
  for (const c of [hide, lit]) c.width = c.height = size
  const h = hide.getContext('2d'), l = lit.getContext('2d')
  h.fillStyle = '#352663'
  h.fillRect(0, 0, size, size)
  for (let i = 0; i < 900; i++) { h.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'}, 0.05)`; h.beginPath(); h.arc(Math.random() * size, Math.random() * size, 1 + 5 * Math.random(), 0, 7); h.fill() }
  l.fillStyle = '#000'
  l.fillRect(0, 0, size, size)
  for (const c of [h, l]) {
    c.strokeStyle = '#6ff3ff'
    c.lineWidth = 5
    c.lineCap = 'round'
    for (let i = 0; i < 8; i++) { const x = 16 + i * 32, y = 150; c.beginPath(); c.moveTo(x, y - 22); c.lineTo(x, y + 22); c.moveTo(x, y - (i % 3) * 8); c.lineTo(x + 11, y - 16 + (i % 2) * 14); c.lineTo(x + (i % 2 ? 11 : 2), y + 12); c.stroke() }
  }
  const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t }
  const side = [[0, 0], [0.035, 0.002], [0.058, 0.018], [0.066, 0.042], [0.058, 0.068], [0.036, 0.09], [0.02, 0.1], [0.024, 0.108], [0.038, 0.125]].map(([x, y]) => new THREE.Vector2(x, y))
  const leather = new THREE.MeshStandardMaterial({ map: tex(hide), emissiveMap: tex(lit), emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.75, side: THREE.DoubleSide })
  const bag = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(side).getPoints(24), 28), leather)
  const cord = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.0055, 8, 24), new THREE.MeshStandardMaterial({ color: 0xe8b84a, roughness: 0.4, metalness: 0.3 }))
  cord.rotation.x = Math.PI / 2
  cord.position.y = 0.1
  const pouch = new THREE.Group()
  pouch.add(bag, cord)
  pouch.name = 'qa-pocket'
  /** How alight it is, 0 to 1: its runes, and a swell of the whole pouch. */
  pouch.glow = (k) => { leather.emissiveIntensity = 0.7 + 7 * k; leather.emissive.setRGB(1, 1, 1); leather.color.setScalar(1 + 1.5 * k); pouch.scale.setScalar(1 + 0.18 * k) }
  return pouch
}
