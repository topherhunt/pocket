// Viewer for the v19 pack (scripts/v19-bake.mjs, design/pocket/26-terrain-v19.md): the baked quadtree of tiles is drawn as it is, and only the ground right by the viewer is made finer (refine.js). URL: ?w=<pack name, default s0; all for the ten sectors at once>&cam=x,y,z,tx,ty,tz or &eye=x,z,heading,pitch,height, &fov=55&hud=0&trees=0&paths=1&tiles=1&fine=1&near=30&canyon=bands,sandstone. Click to capture the mouse (Esc frees it); WASD flies, space up, shift down, faster the further from the nearest ground (src/world/fly.js), sliding along any it meets; double-tap space (or G) to walk, space to take off again; the address bar follows the camera.
import THREE from '../three-instance.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { makePick, OVER } from './pick.js'
import { refine } from './refine.js'
import { BLEND, REACH } from './edges.js'
import { HALF } from './world.js'
import { makeFlight } from '../world/fly.js'
import { loadGroundArray } from '../game/world/terrain.js'
import { LAYER, LAYERS as TILES, layerMetres } from '../world/ground-layers.js'
import { makeWater } from './water.js'
import { makeBed, MURK } from './bed.js'
import { makeOver, seaGeometry } from './surface.js'
import { guests } from './guests.js'
import { HALF_WIDTH } from '../content/road-lines.js'
import { REPEAT, UNIT } from '../content/road-ground.js'

const q = new URLSearchParams(location.search), first = q.get('w') ?? 's0'
/** Writes one name of the URL, null to drop it. Off the URL as it stands, since the page round the viewer writes its own names there too (survey=, air=). */
function put(name, value) {
  const now = new URLSearchParams(location.search)
  for (const p of [q, now]) if (value === null) p.delete(name); else p.set(name, value)
  history.replaceState(null, '', `?${now}`)
}
const hud = document.querySelector('#hud'), hudText = hud.querySelector('.qa-hud-text'), copyCam = hud.querySelector('.qa-copy-cam'), spinner = hud.querySelector('.qa-loading')
let camText = '', news = '' // news: what the readout adds once a newer bake is on disk, or a sector will not load
// The readout's cam=... line to the clipboard: the button, or C while the mouse is captured.
const copyCoords = () => navigator.clipboard.writeText(camText).then(() => { copyCam.textContent = 'Copied'; setTimeout(() => { copyCam.textContent = 'Copy my coords' }, 1200) })
copyCam.addEventListener('click', copyCoords)
const togglePaths = hud.querySelector('.qa-toggle-paths'), layerBar = hud.querySelector('.qa-layers')
if (q.get('hud') === '0') hud.style.display = 'none'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight)
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 55), innerWidth / innerHeight, 0.5, 9000)

const sun = new THREE.Vector3(-0.52, 0.6, 0.61).normalize()
const SKY = { zenith: new THREE.Color(0.2, 0.42, 0.78), horizon: new THREE.Color(0.72, 0.84, 0.94), haze: new THREE.Color(0.66, 0.78, 0.9) }
const tint = { uTint: { value: 0 } }, shared = { uSun: { value: sun }, uZenith: { value: SKY.zenith }, uHorizon: { value: SKY.horizon }, uHaze: { value: SKY.haze }, uUnder: { value: 0 }, uAurora: { value: new THREE.Vector2() }, uAuroraAir: { value: new THREE.Vector3() }, uAuroraLand: { value: new THREE.Vector3() }, uSurvey: { value: null }, uSurveyOn: { value: 0 } } // uUnder: 1 while the camera is under water. uAurora..: Aurora's haze (src/content/aurora-air.js) in place of this page's own, off while uAurora.x is 0. uSurvey: a page's colours for the floors (guests.js), over the whole island, alpha how strongly

const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  vec3 skyColor(vec3 d, vec3 sun, vec3 zenith, vec3 horizon) {
    float h = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(horizon, zenith, pow(h, 0.55));
    float s = max(dot(d, sun), 0.0);
    c += vec3(1.0, 0.86, 0.6) * (0.25 * pow(s, 8.0) + 0.9 * pow(s, 400.0));
    // Cumulus on a plane overhead, thinning to nothing at the horizon.
    vec2 p = d.xz / (max(d.y, 0.0) + 0.16) * 1.3;
    float n = vnoise(vec3(p, 0.0)) * 0.55 + vnoise(vec3(p * 2.3, 3.0)) * 0.3 + vnoise(vec3(p * 5.1, 7.0)) * 0.15;
    float cover = smoothstep(0.57, 0.72, n) * smoothstep(0.0, 0.12, d.y);
    vec3 cloud = mix(vec3(0.74, 0.8, 0.9), vec3(1.0), smoothstep(0.55, 0.85, n + 0.25 * s));
    return mix(c, cloud, cover * 0.92);
  }
  vec3 haze(vec3 c, vec3 pos, vec3 cam, vec3 hazeCol) {
    // Haze thins with height (scale 220 m), integrated along the ray, so a high camera looks down through little of it.
    float dist = length(pos - cam), a = max(pos.y, 0.0) / 220.0, b = max(cam.y, 0.0) / 220.0, dy = b - a;
    float mean = abs(dy) < 0.01 ? exp(-a) : (exp(-a) - exp(-b)) / dy;
    float f = 1.0 - exp(-dist * (0.000012 + 0.00014 * mean));
    return mix(c, hazeCol, clamp(f, 0.0, 0.9));
  }
  const vec3 DEEP = vec3(0.015, 0.11, 0.2); // the sea bed out of sight
  vec3 tone(vec3 c) { c *= 1.05; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
  vec3 untone(vec3 c) { c = pow(c, vec3(2.2)); vec3 a = 2.51 - 2.43 * c, b = 0.59 * c - 0.03; return (b + sqrt(b * b + 0.56 * a * c)) / (2.1 * a); }
  uniform vec2 uAurora; uniform vec3 uAuroraAir, uAuroraLand; // haze per metre and the metres of it overhead; its display colour before the sea and sky, and before land
  // Display colour c through air as thick as Aurora's (src/lighting.js AERIAL_GLSL): depth metres into the view.
  vec3 aurora(vec3 c, float depth, vec3 air) { float t = depth * uAurora.x; return mix(air, c, exp(-t * t)); }
  // Linear light to display colour, through the air between: the one way out of every shader above water.
  vec3 finish(vec3 c, vec3 pos, vec3 cam, vec3 hazeCol, float depth) { return uAurora.x > 0.0 ? aurora(tone(c), depth, uAuroraLand) : tone(haze(c, pos, cam, hazeCol)); }
  // The sky along d likewise (src/sky-glsl.js skyRadiance, which mixes in linear light).
  vec3 finishSky(vec3 c, vec3 d) {
    c = tone(c);
    if (uAurora.x <= 0.0) return c;
    float t = uAurora.y / max(d.y, 0.004) * uAurora.x;
    return pow(mix(pow(uAuroraAir, vec3(2.2)), pow(c, vec3(2.2)), exp(-t * t)), vec3(1.0 / 2.2));
  }
`

const LEVEL_TINT = [[0.2, 0.9, 0.3], [0.2, 0.85, 1.0], [1.0, 0.95, 0.2], [1.0, 0.6, 0.1], [1.0, 0.25, 0.2], [0.8, 0.35, 1.0]] // the tile overlay's colour of each level, finest first
// Tile positions are quantised to [0, 1] per tile (the mesh matrix carries corner and size), so world position is modelMatrix * position and the normal goes through untouched.
// Each pack has its own floor maps. Where packs are drawn side by side, each stops OVER m (pick.js) past its own sector's border (uOwn; -1: alone, drawn whole).
const SEAM = [0.3, 0.5] // two grounds' tiles run into each other where the lesser's share of the colour (paint.js) lies in this range, about 2 m to either side of their border: all other ground reads one tile
const BOULDER = 4 // the rock tile (m) on the finest level; each level up doubles it, so it changes only where a tile's mesh does
// The canyon's walls (paint.js beds 1: rock where beds > 0.88): BANDS m thick on average, wobbling up to WOBBLE m over the island, and the sandstone (design/pocket/art/cliff-tiles, FLUX 3.1, made to tile) STRATA m square.
const BANDS = 1.8, WOBBLE = 3, STRATA = 12
/** A tile of public/terrain and its mean colour, which it is divided by where worn: it shades the ground without moving its colour. */
async function meanTile(file) {
  const r = await fetch(`/terrain/${file}`)
  if (!r.ok) throw new Error(`/terrain/${file}: HTTP ${r.status}`)
  const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none' }), cx = new OffscreenCanvas(64, 64).getContext('2d'), mean = new THREE.Vector3()
  cx.drawImage(bmp, 0, 0, 64, 64)
  const px = cx.getImageData(0, 0, 64, 64).data, lin = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4
  for (let i = 0; i < px.length; i += 4) mean.x += lin(px[i]) / 4096, mean.y += lin(px[i + 1]) / 4096, mean.z += lin(px[i + 2]) / 4096
  const t = new THREE.Texture(bmp)
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true
  return [{ value: t }, { value: mean }]
}
// uCanyon: bands and sandstone, each on or off.
const [[uStrata, uStrataMean], [uGrass, uGrassMean]] = await Promise.all(['strata.webp', 'woodland-grass.webp'].map(meanTile))
const cobble = guests.roads ? Object.fromEntries((await meanTile('cobble.webp')).map((u, i) => [['uCobble', 'uCobbleMean'][i], u])) : {}
const canyonWalls = { uStrata, uStrataMean, uCanyon: { value: new THREE.Vector2(1, 1) } }
const TURF = 3
const GRASS = 4 // the metres of one repeat of the short woodland grass (design/pocket/art/grass-tiles.html, Forest 1), the ground of forest, jungle and swamp
const SOIL = ['grass', 'sand', 'grass', 'sand', 'grass', 'snow', 'sand', 'swamp'].map((n) => (n === 'grass' ? -1 : LAYER[n])) // the ground tile of each biome, in world.js order (-1: the grass); a beach is sand, and so is the canyon's floor), then of a lake's bed, and of a swamp's, whose browns are painted under the plain mottle
const sectorMap = { uOwners: { value: null } }, tiles = { uTiles: { value: await loadGroundArray() } }
// uMaps: 1 where the floor maps hold the ground's colour, 0 where the vertices do (a layer under the finished ground, where color.a is how bare the rock is), -1 on the rest of the island, which has no biome map either: only its rock is tiled; -2 on the sea's bed (bed.js), rock and sand. ROADS: for the tiles a road crosses, whose vertices say where on its stones they are (src/content/road-ground.js). SWAP: half of a dithered change between two meshes, uSwap the share of pixels drawn, or if negative the share left out.
const landOf = () => new THREE.ShaderMaterial({
  uniforms: { ...shared, ...cobble, ...sectorMap, ...tint, ...tiles, ...canyonWalls, uGrass, uGrassMean, uFloor: { value: null }, uLight: { value: null }, uSoil: { value: null }, uSnow: { value: null }, uMaps: { value: 1 }, uMap: { value: new THREE.Vector4() }, uRes: { value: 1 }, uOwn: { value: -1 } },
  vertexShader: /* glsl */ `
    attribute vec4 color; attribute vec4 aux; attribute float beds;
    varying vec3 vPos; varying vec3 vNor; varying vec4 vCol; varying vec4 vAux; varying vec3 vTile; varying vec3 vRel; varying vec2 vEdge; varying vec2 vCanyon; // vRel: from the camera, as a face's slope read off vPos itself is speckled by rounding. vEdge: how far the ground is (edges.js). vCanyon: how much of the canyon's rock, and the height its beds are laid at
    #ifdef ROADS
      attribute vec4 road; varying vec4 vRoad;
    #endif
    ${NOISE}
    void main() {
      #ifdef ROADS
        vRoad = road / vec4(${UNIT.map((u) => u.toFixed(1)).join(', ')});
      #endif
      vec4 w = modelMatrix * vec4(position, 1.0);
      #ifdef FINE
        vTile = vec3(position.xz / 32.0, 0.0);
      #else
        vTile = vec3(position.xz * 1.25 - 0.125, log2(modelMatrix[0][0] / 40.0));
      #endif
      vPos = w.xyz; vRel = w.xyz - cameraPosition; vNor = normal; vCol = color; vAux = aux; vEdge = ${REACH.toFixed(1)} * vec2(color.a * color.a, aux.b * aux.b);
      vCanyon = vec2(smoothstep(0.88, 0.98, beds), w.y + ${WOBBLE.toFixed(1)} * (2.0 * vnoise(vec3(w.xz / 45.0, 0.0)) - 1.0)); gl_Position = projectionMatrix * viewMatrix * w; }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uSun, uZenith, uHorizon, uHaze; uniform float uUnder; uniform sampler2D uFloor, uLight, uOwners, uSoil, uSnow; uniform sampler2DArray uTiles; uniform vec4 uMap; uniform float uRes, uOwn, uTint, uMaps, uSurveyOn; uniform sampler2D uSurvey; uniform sampler2D uStrata; uniform vec3 uStrataMean; uniform vec2 uCanyon; uniform sampler2D uGrass; uniform vec3 uGrassMean;
    varying vec3 vPos; varying vec3 vNor; varying vec4 vCol; varying vec4 vAux; varying vec3 vTile; varying vec3 vRel; varying vec2 vEdge; varying vec2 vCanyon;
    #ifdef SWAP
      uniform float uSwap;
    #endif
    #ifdef ROADS
      uniform sampler2D uCobble; uniform vec3 uCobbleMean; varying vec4 vRoad;
      // How much of the ground is a road's stone here, and that stone over its mean colour: whole along the middle, and thinning through the verge to scattered stones, its edge wavy. The stones run along the road, as the bake laid them; the waves of the edge are the world's, so they run on where two roads meet.
      vec4 cobbles() {
        vec2 p = vPos.xz, s = vRoad.yx / ${REPEAT.toFixed(1)}, sx = dFdx(s), sy = dFdy(s);
        float side = length(vec2(vRoad.z, max(vRoad.w, 0.0)));
        if (side > 12.0) return vec4(0.0);
        vec4 cob = textureGrad(uCobble, s, sx, sy);
        float hem = side / ${HALF_WIDTH.toFixed(2)} + 0.12 * sin(p.x * 0.71 + 1.3 * sin(p.y * 0.53)) + 0.07 * sin(p.x * 1.7 - p.y * 2.3), keep = smoothstep(0.75, 1.3, hem);
        return vec4(cob.rgb / uCobbleMean, max(1.0 - smoothstep(0.7, 0.95, hem), smoothstep(keep, keep + 0.15, cob.a * 2.0 - 1.0) * (1.0 - step(1.3, hem))) * smoothstep(0.5, 0.7, vNor.y));
      }
    #endif
    ${NOISE}
    ${MURK}
    vec3 levelTint(float l) { return ${LEVEL_TINT.map((c, l) => `l < ${l}.5 ? vec3(${c.join(', ')}) : `).join('')}vec3(1.0); }
    bool mine(vec2 p) { float s = floor(texture2D(uOwners, p / ${(2 * HALF).toFixed(1)} + 0.5).r * 255.0 + 0.5); return s == uOwn || s > 250.0; }
    // 0 to 1 by pixel, evenly spread among neighbours.
    float dither() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }
    // The tiles modulate the baked colour: their mean is 0.5.
    vec3 tile(vec2 p, float m, float layer) { return 2.0 * textureGrad(uTiles, vec3(p / m, layer), dFdx(p) / m, dFdy(p) / m).rgb; }
    // A soil's tile (-1: the grass) and its metres, and that tile as worn at p.
    vec2 soilOf(float b) { return ${SOIL.map((l, b) => `b < ${b}.5 ? vec2(${l}.0, ${(l < 0 ? GRASS : layerMetres(TILES[l])).toFixed(1)}) : `).join('')}vec2(${LAYER.sand}.0, ${layerMetres('sand').toFixed(1)}); }
    // The grass is turned and shifted at random in each triangle of a net TURF m a side, laid on the world so that it holds still while the ground's own triangles are refined, its edges wavy so that none shows as a line.
    vec3 turf(vec2 p, float m) {
      vec2 w = p + 0.07 * sin(p.yx * 17.0) + 0.035 * sin(p.yx * 41.0 + p * 13.0), s = vec2(w.x - 0.57735 * w.y, 1.1547 * w.y) / ${TURF.toFixed(1)}, i = floor(s), f = s - i;
      float h = 6.28319 * hash(vec3(i, f.x + f.y > 1.0 ? 5.0 : 2.0)); // h turns it, and shifts it too
      mat2 r = mat2(cos(h), sin(h), -sin(h), cos(h)) / m;
      return textureGrad(uGrass, r * p + h * vec2(3.7, 5.3), r * dFdx(p), r * dFdy(p)).rgb / uGrassMean;
    }
    vec3 worn(vec2 p, vec2 kind) { return kind.x < 0.0 ? turf(p, kind.y) : tile(p, kind.y, kind.x); }
    // A canyon bed's colour (sRGB): cream, ochre, rust, deep red or pale pink.
    vec3 bed(float i) { float h = hash(vec3(i, 7.0, 3.0)); return h < 0.2 ? vec3(0.92, 0.8, 0.62) : h < 0.45 ? vec3(0.85, 0.58, 0.3) : h < 0.7 ? vec3(0.72, 0.36, 0.2) : h < 0.85 ? vec3(0.55, 0.22, 0.15) : vec3(0.88, 0.62, 0.55); }
    // Snow's lit and shaded ramp (as src/snow-light.js, per fragment here); color is sRGB, ao and sun 1 for open and lit.
    vec3 snowLight(vec3 n, vec3 color, float ao, float sunLit) {
      vec3 tint = pow(color, vec3(2.2)) / vec3(0.89, 0.93, 1.0) * mix(0.5, 1.0, ao);
      float lit = clamp(0.5 * dot(n, uSun) / max(uSun.y, 0.25), 0.0, 1.0) * sunLit;
      return mix(mix(vec3(0.11, 0.17, 0.33), vec3(0.2, 0.28, 0.46), n.y * n.y) * tint, vec3(2.3, 2.15, 1.95) * tint, lit * lit);
    }
    void main() {
      #ifdef SWAP
        if (uSwap >= 0.0 ? dither() >= uSwap : dither() < -uSwap) discard;
      #endif
      if (uOwn >= 0.0 && !mine(vPos.xz) && !mine(vPos.xz + vec2(${OVER.toFixed(1)}, 0.0)) && !mine(vPos.xz - vec2(${OVER.toFixed(1)}, 0.0)) && !mine(vPos.xz + vec2(0.0, ${OVER.toFixed(1)})) && !mine(vPos.xz - vec2(0.0, ${OVER.toFixed(1)}))) discard;
      // The maps hold the ground's colour and snow everywhere, and the light on floors (aux.a; r open, g sunlit); texel centres sit on the grid points.
      float fl = step(0.5, vAux.a);
      vec2 uv = ((vPos.xz - uMap.xy) / uRes + 0.5) / uMap.zw;
      vec2 lt = texture2D(uLight, uv).rg; vec3 n = normalize(vNor), face = normalize(cross(dFdx(vRel), dFdy(vRel)));
      face *= sign(dot(face, n));
      float ao = mix(vAux.r, lt.r, fl), lit = mix(vAux.g, lt.g, fl), snow = vAux.b, bare = vCol.a, seam = 0.0;
      vec3 srgb = vCol.rgb, grain = vec3(1.0);
      if (uMaps > 0.5) {
        vec2 e = smoothstep(vec2(0.0), vec2(${BLEND.map((v) => v.toFixed(1)).join(', ')}), vEdge);
        bare = (1.0 - fl) * min(e.x, e.y); snow = 0.0;
        if (bare < 1.0) { srgb = mix(texture2D(uFloor, uv).rgb, srgb, bare); vec2 s = texture2D(uSnow, uv).rg; snow = s.r * (1.0 - bare); seam = 0.5 * smoothstep(${SEAM.map((v) => v.toFixed(2)).join(', ')}, s.g); }
      }
      {
        vec3 a = abs(face), stone = vec3(1.0), soil = vec3(1.0);
        bool wall = a.y < max(a.x, a.z);
        vec2 p = wall ? (a.x > a.z ? vPos.zy : vPos.xy) : vPos.xz, s = vec2(p.x, vCanyon.y), sx = dFdx(s) / ${STRATA.toFixed(1)}, sy = dFdy(s) / ${STRATA.toFixed(1)};
        float canyon = uMaps > 0.5 && wall ? vCanyon.x * bare : 0.0;
        if (bare > 0.0) stone = tile(p, ${BOULDER.toFixed(1)} * exp2(uMaps < -1.5 ? 1.0 : floor(vTile.z + 0.5)), ${LAYER.rock}.0);
        if (canyon > 0.0) {
          if (uCanyon.y > 0.5) stone = mix(stone, textureGrad(uStrata, s / ${STRATA.toFixed(1)}, sx, sy).rgb / uStrataMean, canyon);
          // Beds of uneven thickness (the warp's slope stays under 1, so they never fold), blurred across their edges and faded out where they would shimmer.
          float y = (s.y + sin(0.37 * s.y) + 0.4 * sin(1.13 * s.y)) / ${BANDS.toFixed(1)}, fw = max(fwidth(y), 1e-3);
          if (uCanyon.x > 0.5) srgb = mix(srgb, mix(bed(floor(y)), bed(floor(y) + 1.0), smoothstep(1.0 - fw, 1.0, fract(y))), canyon * 0.6 * (1.0 - smoothstep(0.3, 0.8, fw)));
        }
        if (bare < 1.0 && uMaps > -0.5) {
          vec2 two = floor(texture2D(uSoil, uv).rg * 255.0 + 0.5); float b = two.x;
          vec2 kind = soilOf(b), other = seam > 0.0 ? soilOf(two.y) : kind;
          soil = worn(p, kind);
          if (other.x != kind.x) soil = mix(soil, worn(p, other), seam);
          // The coast is painted sand (paint.js ground: all but snow and swamp), and wears its tile.
          float beach = b == 4.0 || b == 5.0 || b == 7.0 ? 0.0 : smoothstep(1.9, 1.0, vPos.y);
          if (beach > 0.0) soil = mix(soil, tile(p, ${layerMetres('sand').toFixed(1)}, ${LAYER.sand}.0), beach);
        }
        if (uMaps < -1.5) soil = tile(p, ${layerMetres('sand').toFixed(1)}, ${LAYER.sand}.0);
        grain = mix(soil, stone, bare);
      }
      if (uUnder > 0.5) { float k = smoothstep(-8.0, -10.0, vPos.y); srgb = mix(srgb, vec3(0.9, 0.83, 0.62), k * (1.0 - bare)); ao = mix(ao, 0.9, k); lit = mix(lit, 1.0, k); } // the sector's maps end about here
      vec3 albedo = pow(srgb, vec3(2.2)) * grain;
      #ifdef ROADS
        vec4 cob = cobbles();
        albedo = mix(albedo, mix(uCobbleMean * 0.85, albedo, 0.15) * cob.rgb, cob.a); snow *= 1.0 - 0.9 * cob.a;
      #endif
      albedo = mix(albedo, vec3(0.88, 0.9, 0.95) * grain, snow * 0.6);
      albedo = mix(albedo, albedo * vec3(0.4, 0.85, 0.85), smoothstep(0.2, -1.2, vPos.y));

      float ndl = dot(n, uSun), direct = smoothstep(-0.05, 0.4, ndl) * (0.55 + 0.45 * max(ndl, 0.0)) * lit;
      vec3 sky = mix(vec3(0.34, 0.4, 0.62), vec3(0.5, 0.64, 0.9), n.y * 0.5 + 0.5) * (0.35 + 0.65 * ao);
      vec3 bounce = vec3(0.5, 0.42, 0.26) * (0.5 - 0.5 * n.y) * 0.5 * ao;
      vec3 c = albedo * (vec3(1.0, 0.9, 0.72) * 1.5 * direct * (0.6 + 0.4 * ao) + sky * 0.6 + bounce);
      c = mix(c, snowLight(n, srgb, ao, lit) * grain, snow);
      gl_FragColor = vec4(uUnder > 0.5 ? tone(sunk(c, vRel)) : finish(mix(c, DEEP, smoothstep(-1.5, -12.0, vPos.y)), vPos, cameraPosition, uHaze, 1.0 / gl_FragCoord.w), 1.0);
      if (uSurveyOn > 0.0) { vec4 s = texture2D(uSurvey, vPos.xz / ${(2 * HALF).toFixed(1)} + 0.5); gl_FragColor.rgb = mix(gl_FragColor.rgb, s.rgb * (0.6 + 0.4 * direct), s.a * smoothstep(0.4, 0.6, n.y)); }
      if (uTint > 0.0) {
        vec2 e = min(vTile.xy, 1.0 - vTile.xy) / max(fwidth(vTile.xy), 1e-6);
        gl_FragColor.rgb = mix(gl_FragColor.rgb * mix(vec3(1.0), levelTint(vTile.z), 0.65), levelTint(vTile.z), 1.0 - smoothstep(1.0, 2.0, min(e.x, e.y)));
      }
    }
  `,
})

const water = await makeWater({ sky: shared, glsl: NOISE, url: `/world-v19/${q.get('skyline') ?? guests.skyline}.bin` })

const sky = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 16), new THREE.ShaderMaterial({
  uniforms: shared, side: THREE.BackSide, depthWrite: false,
  vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `uniform vec3 uSun, uZenith, uHorizon; uniform float uUnder; varying vec3 vDir; ${NOISE} ${MURK} void main() { vec3 d = normalize(vDir); gl_FragColor = vec4(uUnder > 0.5 ? tone(murk(d)) : finishSky(skyColor(d, uSun, uZenith, uHorizon), d), 1.0); }`,
}))
scene.add(sky)

// A pack, fetched once. Its `land` is the one ArrayBuffer every tile geometry views.
const BAKE = 'node scripts/v19-bake.mjs --sector'
const packs = []
// Every pack's swamps, lakes, rivers and falls are one mesh, made again as packs come and go.
const inland = new THREE.Mesh(new THREE.BufferGeometry(), water.inland)
const sea = new THREE.Mesh(seaGeometry([]), water.sea) // open at the mouths of the rivers shown
let over = () => NaN // the level of the inland water over a point (surface.js)
const crossings = new THREE.Group() // every pack's bridges, boardwalks, logs and ladders
scene.add(sea, inland, crossings)
const poolsOf = (p) => p.index.water.map((w) => ({ kind: w.kind, pos: new Float32Array(p.waterBin, w.at, w.n), flow: w.flow === undefined ? null : new Float32Array(p.flowBin, w.flow, (w.n / 3) * 4) }))
async function fetchPack(name) {
  const base = `/world-v19/${name}`
  let got = 0, baked = null
  const get = async (file, kind) => {
    const r = await fetch(`${base}/${file}`)
    if (!r.ok) throw new Error(`no ${file} in public/world-v19/${name}. Bake it: ${BAKE} ${name.slice(1)} --name ${name}`)
    if (kind === 'json') baked = r.headers.get('Last-Modified')
    const v = kind === 'json' ? await r.json() : kind === 'image' ? await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' }) : kind === 'packed' ? await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : await r.arrayBuffer()
    hudText.textContent = `Loading ${name}: ${++got} of 8 files${all ? `, sector ${packs.length + 1} of 10` : ''}`
    return v
  }
  const [index, land, floor, light, waterBin, trees, graph, soil] = await Promise.all([get('index.json', 'json'), get('land.bin'), get('floor.webp', 'image'), get('light.webp', 'image'), get('water.bin'), get('trees.bin'), get('graph.bin'), get('soil.bin', 'packed')])
  // What the two gates failed this bake on. No file: not run on it yet.
  const gates = await Promise.all(['walk', 'shape'].map(async (g) => { const r = await fetch(`${base}/${g}-gate.json`); return r.ok ? r.json() : null }))
  const flowBin = index.water.some((w) => w.flow !== undefined) ? await get('flow.bin') : null
  return { name, base, baked, gates, index, land, floor, light, waterBin, flowBin, trees, graph, soil, group: new THREE.Group(), material: landOf(), rock: { index, land, grid: null }, layer: null, placed: new THREE.Group(), paths: null }
}
function mapTexture(img) {
  const t = new THREE.Texture(img)
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true
  return t
}

// Each level is drawn out to its `near` (tiles.js LEVELS), measured to the tile's nearest point, whatever it costs.
let pick = null
// shown: what is drawn this frame, [tile, indices, from, -1 going, 0 staying, 1 coming]; settled: the last set of tiles drawn whole. A change of tiles is dithered over FADE seconds, the one set going as the next comes, and the next change waits for it: each set covers the ground, so no hole opens between them.
const FADE = 0.4, IN = { value: 0 }, OUT = { value: 0 }
let shown = [], settled = [], change = null
function tileMesh(t) {
  if (t.mesh) return t.mesh
  t.laid = (guests.roads && !t.pack.layer && !t.back && guests.roads.tile(t)) || null
  t.paved = t.laid ? t.laid.ni - t.ni : 0
  const { pack } = t, { land: b, nv, at: o, ni } = t.laid ?? t, g = new THREE.BufferGeometry()
  const pos = new THREE.InterleavedBuffer(new Uint16Array(b, o, nv * 4), 4)
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(pos, 3, 0, true)); g.setAttribute('beds', new THREE.InterleavedBufferAttribute(pos, 1, 3, true))
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, o + nv * 8, nv * 4), 4, true))
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(b, o + nv * 12, nv * 4), 4, true))
  g.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(b, o + nv * 16, nv * 4), 4, true))
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o + nv * 20, ni), 1))
  if (t.laid) g.setAttribute('road', new THREE.BufferAttribute(t.laid.road, 4))
  g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), Math.sqrt(3) / 2)
  const m = new THREE.Mesh(g, t.back ? pack.backs : groundOf(t)), w = t.s * 1.25
  m.position.set(t.x - t.s / 8, t.y0, t.z - t.s / 8); m.scale.set(w, Math.max(t.y1 - t.y0, 1e-3), w)
  m.visible = false; m.userData.tile = t; pack.group.add(m)
  return (t.mesh = m)
}

// The finest tiles within `near` metres of the viewer, refined in memory: one is made a frame, the nearest first, and dropped well past where it shows. A tile changes as a whole, dithered from one mesh to the other over SWAP seconds, and holds its refined one to LEAVE times as far. Off until the button, F, or fine=1 in the URL turns it on; near= sets the distance.
let fine = q.get('fine') === '1', near = Number(q.get('near') ?? 16)
const SWAP = 0.5, LEAVE = 1.25
const refined = new Set(), away = (t, p) => Math.hypot(Math.max(t.x - p.x, 0, p.x - t.x - t.s), Math.max(t.y0 - p.y, 0, p.y - t.y1), Math.max(t.z - p.z, 0, p.z - t.z - t.s))
const ROADS = { ROADS: '' }, roadsOf = (t) => (t.laid ? ROADS : {})
/** What a tile's ground wears: the stones cost the tiles without a road nothing. */
const groundOf = (t) => (t.laid ? (t.pack.roads ??= variant(t.pack, ROADS)) : t.pack.material)
const finely = (t) => (t.pack[t.laid ? 'fineRoads' : 'fine'] ??= variant(t.pack, { FINE: '', ...roadsOf(t) }))
/** The pack's land material again with other defines or uniforms of its own; the rest of them stay shared. */
function variant(pack, defines, uniforms = {}) {
  const m = landOf()
  m.uniforms = { ...pack.material.uniforms, ...uniforms }; m.defines = { ...m.defines, ...defines }
  return m
}
function fineMesh(t) {
  tileMesh(t) // finds the tile's road
  const r = refine({ ...t, ...t.laid }, (t.laid ?? t).land), g = new THREE.BufferGeometry(), at = (n, a, w, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, w, norm))
  at('position', r.pos, 3); at('normal', r.nor, 3); at('color', r.color, 4, true); at('aux', r.aux, 4, true); at('beds', r.beds, 1)
  if (r.road) at('road', r.road, 4)
  g.setIndex(new THREE.BufferAttribute(r.idx, 1))
  const { pack } = t, m = new THREE.Mesh(g, finely(t))
  m.position.set(t.x, t.y0, t.z); m.userData.tile = t; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.s / 2, (t.y1 - t.y0) / 2, t.s / 2), Math.hypot(t.s, (t.y1 - t.y0) / 2, t.s)); pack.group.add(m); refined.add(t)
  t.fine = m; t.more = r.ground - (t.is[2] - t.is[1]); t.part = 0
  t.swap ??= [variant(pack, { SWAP: '', ...roadsOf(t) }, { uSwap: { value: 0 } }), variant(pack, { SWAP: '', FINE: '', ...roadsOf(t) }, { uSwap: { value: 0 } })]
}
function coarsen(t) { t.pack.group.remove(t.fine); t.fine.geometry.dispose(); t.fine = null; t.mesh.material = groundOf(t); refined.delete(t) }
/** The material for a tile going (-1) or coming (1): its ground's, its far sheet's (back) or its refined ground's (fine). */
function fading(t, kind, way) {
  const { pack } = t
  pack.fades ??= {}
  return (pack.fades[kind + way + (t.laid ? 'roads' : '')] ??= variant(pack, { SWAP: '', ...(kind === 'fine' ? { FINE: '' } : {}), ...roadsOf(t) }, { uSwap: way > 0 ? IN : OUT, ...(kind === 'back' ? { uMaps: pack.backs.uniforms.uMaps } : {}) }))
}
function lod(dt) {
  const p = camera.position
  for (const [t] of shown) { t.mesh.visible = false; if (t.fine) t.fine.visible = false }
  if (!change) {
    const next = [...pick(p.x, p.y, p.z, 1, Infinity), ...bed.pick(p, shared.uUnder.value > 0)], on = new Set(settled.map(([t]) => t))
    if (settled.length && (next.length !== settled.length || next.some(([t]) => !on.has(t)))) change = { from: settled, to: next, part: 0 }
    else settled = next
  }
  if (change && (change.part = Math.min(1, change.part + dt / FADE)) >= 1) { settled = change.to; change = null }
  IN.value = change ? change.part : 0; OUT.value = -IN.value
  let list = settled.map(([t, n, from]) => [t, n, from, 0])
  if (change) {
    // A tile in both sets is drawn whole, with the skirts of either.
    const coming = new Map(change.to.map(([t, n, from]) => [t, [t, n, from, 1]]))
    list = change.from.map(([t, n, from]) => { const c = coming.get(t); if (!c) return [t, n, from, -1]; coming.delete(t); const a = Math.min(from, c[2]); return [t, Math.max(from + n, c[2] + c[1]) - a, a, 0] })
    list.push(...coming.values())
  }
  const can = (t) => fine && layer === 'finished' && t.l === 0 && t.pack.rock.index.levels[0]
  const due = list.filter(([t]) => can(t) && !t.fine && away(t, p) < near).sort((a, b) => away(a[0], p) - away(b[0], p))[0]
  if (due) fineMesh(due[0])
  for (const t of refined) if (away(t, p) > 2 * near) coarsen(t)
  let still = !due && !change
  for (const s of list) {
    const [t, n, from, way] = s, m = tileMesh(t)
    m.visible = true; m.geometry.setDrawRange(from, n + t.paved); s[1] = n + t.paved; m.material = way ? fading(t, t.back ? 'back' : 'ground', way) : t.back ? t.pack.backs : groundOf(t)
    if (!t.fine) continue
    // While its set changes a refined tile is one mesh: the refined one only if it was wholly in.
    if (way) {
      if (t.part < 1) continue
      m.visible = false; t.fine.visible = true; t.fine.material = fading(t, 'fine', way); t.fine.geometry.setDrawRange(from, n + t.more); s[1] = n + t.more
      continue
    }
    const on = can(t) && away(t, p) < near * (t.part > 0 ? LEAVE : 1)
    t.part = Math.max(0, Math.min(1, t.part + ((on ? 1 : -1) * dt) / SWAP))
    const both = t.part > 0 && t.part < 1
    if (both) still = false
    m.visible = t.part < 1; t.fine.visible = t.part > 0
    m.material = both ? t.swap[0] : groundOf(t); t.fine.material = both ? t.swap[1] : finely(t)
    t.swap[0].uniforms.uSwap.value = -t.part; t.swap[1].uniforms.uSwap.value = t.part
    t.fine.geometry.setDrawRange(from, n + t.more)
    if (t.part > 0) s[1] = n + t.more + (both ? n + t.paved : 0)
  }
  shown = list
  return still
}

// The layers under the finished ground (scripts/v19-layers.mjs), each with levels of its own: keys 1 to 5, or layer= in the URL. 4 is the slabs as the plan laid them and, pressed again, as the solver settled them; 5 is the finished ground, the only one that needs no fetching.
const LAYERS = [['macro', '1 Heightmap'], ['land', '2 Landforms'], ['coast', '3 Coast'], ['planned', '4 Slabs, planned'], ['settled', '4 Slabs, settled'], ['finished', '5 Finished']]
let layer = 'finished', turn = 0
const viewOf = (p) => p.layer ?? p.rock
function drawn() {
  for (const p of packs) { p.material.uniforms.uMaps.value = p.layer ? 0 : 1; p.placed.visible = !p.layer }
  const wet = packs.filter((p) => !p.layer || p.layer.pools), named = wet.map((p) => p.name).join()
  if (named !== inland.userData.of) { const runs = wet.flatMap(poolsOf); inland.geometry.dispose(); sea.geometry.dispose(); inland.geometry = water.join(runs); sea.geometry = seaGeometry(runs); over = makeOver(runs); inland.userData.of = named; inland.visible = inland.geometry.attributes.position.count > 0 }
  pick = makePick(...packs.map((p) => viewOf(p).index))
}
function drop(p) {
  if (!p.layer) return
  const gone = new Set(p.layer.index.tiles), keep = (list) => list.filter(([t]) => !gone.has(t))
  for (const t of gone) if (t.mesh) { p.group.remove(t.mesh); t.mesh.geometry.dispose() }
  shown = keep(shown); settled = keep(settled); change = null; p.layer = null
}
async function fetchLayer(p, name) {
  const base = `/world-v19/layers/${p.name}`, how = `no layers of ${p.name} yet. Make them: node scripts/v19-layers.mjs ${p.name.slice(1)}`, [a, b] = await Promise.all([fetch(`${base}/index.json`), fetch(`${base}/${name}.bin`)])
  if (![a, b].every((r) => r.ok && r.headers.get('Content-Type') !== 'text/html')) throw new Error(how) // Vite answers a missing file with its own page
  const book = await a.json(), land = await new Response(b.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), { tiles } = book.layers[name]
  for (const t of tiles) { t.pack = p; t.land = land }
  return { name, index: { ...p.index, levels: book.levels, tiles }, land, grid: null, pools: name === 'planned' || name === 'settled' }
}
/** Draws one layer of every pack loaded, each as it arrives. */
async function openLayer(name) {
  if (!LAYERS.some(([n]) => n === name)) throw new Error(`layer=${name}: there are ${LAYERS.map(([n]) => n).join(', ')}`)
  const mine = ++turn
  layer = name
  for (const b of layerBar.querySelectorAll('button')) b.disabled = b.dataset.layer === name
  put('layer', name === 'finished' ? null : name)
  news = ''; spinner.hidden = false; window.__idle = false
  try { for (let i = 0; i < packs.length; i++) { if ((packs[i].layer ? packs[i].layer.name : 'finished') === name) continue; const v = name === 'finished' ? null : await fetchLayer(packs[i], name); if (mine !== turn) return; drop(packs[i]); packs[i].layer = v; drawn() } } catch (e) { if (mine === turn) news = `\n${e.message}` }
  if (mine === turn) { spinner.hidden = !loading; window.__idle = !loading }
}
for (const [name, text] of LAYERS) { const b = document.createElement('button'); b.type = 'button'; b.className = `qa-layer qa-layer-${name}`; b.dataset.layer = name; b.textContent = text; b.disabled = name === layer; b.addEventListener('click', () => openLayer(name)); layerBar.append(b) }

const toggleFine = hud.querySelector('.qa-toggle-fine')
function setFine(v) {
  fine = v; toggleFine.textContent = fine ? 'Plain near ground (F)' : 'Refine near ground (F)'
  put('fine', fine ? 1 : null)
}
toggleFine.addEventListener('click', () => setFine(!fine)); setFine(fine)
// How far off the near ground is refined.
const nearBar = hud.querySelector('.qa-nears')
function setNear(v) {
  near = v
  put('near', v === 16 ? null : v)
  for (const b of nearBar.querySelectorAll('button')) b.disabled = Number(b.dataset.near) === v
}
for (const v of [16, 30]) { const b = document.createElement('button'); b.type = 'button'; b.className = `qa-near qa-near-${v}`; b.dataset.near = v; b.textContent = `${v} m`; b.disabled = v === near; b.addEventListener('click', () => setNear(v)); nearBar.append(b) }

// Which of the canyon walls' looks are worn: the buttons, or canyon= in the URL, those on by name (canyon= alone: none).
const WALLS = ['bands', 'sandstone'], canyonBar = hud.querySelector('.qa-canyon'), walls = new Set(q.has('canyon') ? q.get('canyon').split(',').filter(Boolean) : WALLS)
for (const w of walls) if (!WALLS.includes(w)) throw new Error(`canyon=${q.get('canyon')}: the looks are ${WALLS.join(', ')}`)
function setWalls() {
  canyonWalls.uCanyon.value.set(...WALLS.map((w) => (walls.has(w) ? 1 : 0)))
  put('canyon', walls.size === WALLS.length ? null : WALLS.filter((w) => walls.has(w)).join(','))
  for (const b of canyonBar.querySelectorAll('button')) b.textContent = `${b.dataset.wall} ${walls.has(b.dataset.wall) ? 'on' : 'off'}`
}
for (const w of WALLS) { const b = document.createElement('button'); b.type = 'button'; b.className = `qa-wall qa-wall-${w}`; b.dataset.wall = w; b.addEventListener('click', () => { if (!walls.delete(w)) walls.add(w); setWalls() }); canyonBar.append(b) }
setWalls()

// What is drawn from here, as three draws it: the triangles of what lies in the camera's view, and their draw calls.
const cone = new THREE.Frustum(), both = new THREE.Matrix4()
function tally(objects) {
  cone.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  const sum = { n: 0, calls: 0 }
  for (const object of objects) object.traverseVisible((o) => {
    if (!o.isMesh || (o.frustumCulled && !cone.intersectsObject(o))) return
    const { index, attributes, drawRange, groups, instanceCount = Infinity } = o.geometry, times = o.isInstancedMesh ? o.count : Number.isFinite(instanceCount) ? instanceCount : 1, n = Math.min(drawRange.count, (index ?? attributes.position).count - drawRange.start)
    if (!(n > 0) || !times) return
    sum.n += (n / 3) * times; sum.calls += Array.isArray(o.material) ? groups.length : 1
  })
  return sum
}

// Trees and the rest of what is placed come from the pack. One group holds everything but the sea.
function loadPack(pack) {
  const { index } = pack, land = pack.material
  for (const t of [...index.tiles, ...index.far]) { t.pack = pack; t.land = pack.land }
  for (const t of index.far) t.back = true
  land.uniforms.uFloor.value = mapTexture(pack.floor); land.uniforms.uLight.value = mapTexture(pack.light)
  const M = index.map
  if (pack.floor.width !== M.w || pack.floor.height !== M.h || pack.light.width !== M.w || pack.light.height !== M.h) throw new Error(`floor.webp / light.webp are ${pack.floor.width}x${pack.floor.height} / ${pack.light.width}x${pack.light.height}, index.json map says ${M.w}x${M.h}`)
  land.uniforms.uMap.value.set(M.x0, M.z0, M.w, M.h); land.uniforms.uRes.value = M.res
  const sw = Math.ceil(M.w / 2), sh = Math.ceil(M.h / 2) // of every other cell: its soil and the nearest other, then its snow and that other's share
  if (pack.soil.byteLength !== 4 * sw * sh) throw new Error(`soil.bin holds ${pack.soil.byteLength} bytes, index.json map says ${M.w}x${M.h}`)
  const half = (i) => { const t = new THREE.DataTexture(new Uint8Array(pack.soil, i * 2 * sw * sh, 2 * sw * sh), sw, sh, THREE.RGFormat); t.unpackAlignment = 1; t.needsUpdate = true; return t }
  land.uniforms.uSoil.value = half(0); land.uniforms.uSnow.value = half(1)
  land.uniforms.uSnow.value.minFilter = land.uniforms.uSnow.value.magFilter = THREE.LinearFilter
  pack.backs = variant(pack, {}, { uMaps: { value: -1 } })
  if (all) land.uniforms.uOwn.value = index.sectors[0]
  packs.push(pack); drawn()
  pack.group.add(pack.placed); scene.add(pack.group)
  dress(pack)
}

// Trees and boulders: trees.bin holds x, y, z, height, kind each (kind = biome for a tree, 8 + biome for a boulder), drawn in 256 m blocks so the far ones cull. Three unit-height shapes; leaf is 0 on a trunk and 1 elsewhere; foliage normals are rounded, a boulder keeps its facets.
function treeShape(parts) {
  const pos = [], nor = [], leaf = []
  for (const [g, isLeaf, cx, cy, cz] of parts) {
    const p = g.toNonIndexed(), a = p.attributes.position, n = p.attributes.normal
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i)); leaf.push(isLeaf ? 1 : 0)
      const v = isLeaf === 1 ? new THREE.Vector3(a.getX(i) - cx, (a.getY(i) - cy) * 1.4 + 0.1, a.getZ(i) - cz).normalize() : new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i))
      nor.push(v.x, v.y, v.z)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 1))
  return g
}
const blob = (r, x, y, z) => [new THREE.IcosahedronGeometry(r, 0).scale(1.2, 0.9, 1.2).translate(x, y, z), 1, x, y, z]
const tier = (r, y0, y1) => [new THREE.ConeGeometry(r, y1 - y0, 6, 1, true).translate(0, (y0 + y1) / 2, 0), 1, 0, y0, 0]
const trunk = (h) => [new THREE.CylinderGeometry(0.025, 0.045, h, 5, 1, true).translate(0, h / 2, 0), 0, 0, 0, 0]
function boulder() {
    const g = new THREE.IcosahedronGeometry(0.62, 0), a = g.attributes.position, h = (x, y, z) => { const v = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + Math.round(z * 50) * 37.719) * 43758.5453; return v - Math.floor(v) }
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 0.6 + 0.75 * h(x, y, z); a.setXYZ(i, x * k * 1.3, Math.max(y * k * 0.9 + 0.36, 0), z * k) }
    g.computeVertexNormals()
    return [g, 2, 0, 0, 0]
  }
const palm = () => [[new THREE.CylinderGeometry(0.02, 0.035, 0.86, 5, 1, true).translate(0, 0.43, 0), 0, 0, 0, 0], ...Array.from({ length: 8 }, (_, i) => {
  // A frond: a strip that rises from the crown, then droops.
  const g = new THREE.PlaneGeometry(0.11, 0.46, 1, 3).rotateX(-Math.PI / 2).translate(0, 0, 0.23), a = g.attributes.position
  for (let v = 0; v < a.count; v++) { const t = a.getZ(v) / 0.46; a.setXYZ(v, a.getX(v) * (1.15 - 0.9 * t), 0.85 + 0.3 * t - 0.52 * t * t - Math.abs(a.getX(v)) * 0.4, a.getZ(v)) }
  g.rotateY((i * Math.PI) / 4 + (i % 2) * 0.2); g.computeVertexNormals()
  return [g, 1, 0, 0.6, 0]
})]
const SHAPES = [treeShape([trunk(0.5), blob(0.3, 0, 0.7, 0), blob(0.2, 0.17, 0.52, 0.08), blob(0.19, -0.15, 0.56, -0.1)]), treeShape([trunk(0.3), tier(0.26, 0.2, 0.6), tier(0.2, 0.45, 0.82), tier(0.13, 0.68, 1)]), treeShape([boulder()]), treeShape(palm())]
// Foliage tones by biome (world.js order).
const STONE = [[[0.5, 0.5, 0.45], [0.66, 0.64, 0.56]], [[0.62, 0.3, 0.19], [0.8, 0.5, 0.3]], [[0.36, 0.42, 0.4], [0.52, 0.56, 0.5]], [[0.66, 0.5, 0.33], [0.82, 0.66, 0.45]], [[0.25, 0.26, 0.28], [0.34, 0.35, 0.36]], [[0.36, 0.4, 0.48], [0.52, 0.55, 0.62]]]
const TINT = [[[0.26, 0.42, 0.16], [0.42, 0.54, 0.2]], [[0.42, 0.46, 0.24], [0.56, 0.5, 0.3]], [[0.14, 0.34, 0.17], [0.3, 0.48, 0.2]], [[0.5, 0.5, 0.26], [0.62, 0.56, 0.3]], [[0.18, 0.33, 0.2], [0.33, 0.42, 0.2]], [[0.16, 0.3, 0.26], [0.7, 0.78, 0.84]], [[0.3, 0.46, 0.16], [0.44, 0.56, 0.22]]]
const treeMat = new THREE.ShaderMaterial({
  uniforms: shared, side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    attribute float leaf; varying vec3 vPos; varying vec3 vNor; varying vec3 vTint; varying vec2 vLeaf;
    void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vPos = w.xyz; vNor = normalize(mat3(instanceMatrix) * normal); vTint = instanceColor; vLeaf = vec2(leaf, position.y); gl_Position = projectionMatrix * viewMatrix * w; }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uSun, uHaze; varying vec3 vPos; varying vec3 vNor; varying vec3 vTint; varying vec2 vLeaf;
    ${NOISE}
    void main() {
      vec3 n = normalize(vNor), albedo = mix(vec3(0.07, 0.045, 0.03), pow(vTint, vec3(2.2)) * (0.55 + 0.6 * vLeaf.y), vLeaf.x);
      float direct = smoothstep(-0.35, 0.7, dot(n, uSun));
      vec3 c = albedo * (vec3(1.0, 0.9, 0.72) * 1.5 * direct + mix(vec3(0.3, 0.36, 0.5), vec3(0.5, 0.64, 0.9), n.y * 0.5 + 0.5) * 0.55);
      gl_FragColor = vec4(finish(c, vPos, cameraPosition, uHaze, 1.0 / gl_FragCoord.w), 1.0);
    }
  `,
})
// A layer's trees and what is built on its ground, added to its group. Beside other packs, only what stands in its own sector, as each pack's solve plants its margin too.
function dress(L) {
const { index, placed: scene } = L, own = (x, z) => !all || ownerAt(x, z) === index.sectors[0]
if (q.get('trees') !== '0') {
  const t = new Float32Array(L.trees), n = t.length / 5, rnd = (i, s) => { const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v) }
  const blocks = new Map()
  for (let i = 0; i < n; i++) {
    if (!own(t[i * 5], t[i * 5 + 2]) || guests.trees) continue
    const b = t[i * 5 + 4], shape = b >= 8 ? 2 : b === 6 ? 3 : b === 5 || ((b === 4 || b === 2) && rnd(i, 1) < 0.35) ? 1 : 0, key = `${shape},${Math.floor(t[i * 5] / 256)},${Math.floor(t[i * 5 + 2] / 256)}`
    if (!blocks.has(key)) blocks.set(key, [])
    blocks.get(key).push(i)
  }
  const m = new THREE.Matrix4(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), qt = new THREE.Quaternion(), col = new THREE.Color()
  for (const [key, list] of blocks) {
    const mesh = new THREE.InstancedMesh(SHAPES[Number(key[0])], treeMat, list.length)
    list.forEach((i, c) => {
      const h = t[i * 5 + 3], kind = t[i * 5 + 4], a = kind >= 8 ? STONE[kind - 8] : TINT[kind], w = rnd(i, 2)
      m.compose(p.set(t[i * 5], t[i * 5 + 1], t[i * 5 + 2]), qt.setFromEuler(e.set(0, rnd(i, 3) * 6.283, 0)), s.set(h * (0.85 + 0.4 * rnd(i, 4)), h, h * (0.85 + 0.4 * rnd(i, 5))))
      mesh.setMatrixAt(c, m); mesh.setColorAt(c, col.setRGB(a[0][0] + (a[1][0] - a[0][0]) * w, a[0][1] + (a[1][1] - a[0][1]) * w, a[0][2] + (a[1][2] - a[0][2]) * w))
    })
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }
}
// What is built on the ground, all of instanced boxes and logs: fallen logs, plank walks (on legs where they run low over water), sagging rope bridges, and ladders up the walls.
const ARCH = { rise: [0.035, 0.17], steep: 0.46 } // how high a boardwalk's middle rises, per metre of its length, and the steepest any length of it climbs (m a metre)
const ours = index.built.filter((k) => own((k.ax + k.bx) / 2, (k.az + k.bz) / 2)), spans = ours.filter((k) => k.kind !== 'ladder' && k.kind !== 'tunnel' && k.kind !== 'arch'), ladders = ours.filter((k) => k.kind === 'ladder' && k.feet)
if (spans.length + ladders.length) {
  const box = new THREE.BoxGeometry(1, 1, 1), log = new THREE.CylinderGeometry(0.5, 0.43, 1, 9).rotateX(Math.PI / 2)
  for (const g of [box, log]) g.setAttribute('leaf', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1))
  const parts = [[], []], m = new THREE.Matrix4(), qt = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), V = (x, y, z) => new THREE.Vector3(x, y, z)
  const rnd = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) }
  // A unit shape stretched from p to q (its z axis along the span), w wide and h tall.
  const span = (list, p, q, w, h, tone) => list.push({ m: m.compose(p.clone().add(q).multiplyScalar(0.5), qt.setFromUnitVectors(Z, q.clone().sub(p).normalize()), V(w, h, p.distanceTo(q))).clone(), tone })
  spans.forEach((br, bi) => {
    const a = V(br.ax, br.ay, br.az), b = V(br.bx, br.by, br.bz), len = a.distanceTo(b), along = b.clone().sub(a).normalize(), side = V(b.z - a.z, 0, a.x - b.x).normalize(), w = br.w
    if (br.kind === 'log') {
      // The trunk lies past both banks with its top at the deck, and its middle line clear of the water; a root plate at the thick end, a few broken limbs.
      const lie = (y) => Math.max(y - w / 2 + 0.08, br.water + 0.08), p = a.clone().addScaledVector(along, -1.6).setY(lie(a.y)), q = b.clone().addScaledVector(along, 1.3).setY(lie(b.y))
      span(parts[1], q, p, w, w, 0.8)
      span(parts[1], p.clone().addScaledVector(along, -0.5), p.clone().addScaledVector(along, 0.15), w * 1.9, w * 1.9, 0.6)
      for (let i = 0; i < 4; i++) {
        const t = 0.15 + 0.7 * rnd(bi, i), ang = (rnd(bi, i + 9) - 0.5) * 2.4, from = p.clone().lerp(q, t), out = side.clone().multiplyScalar(Math.sin(ang) * (i & 1 ? 1 : -1)).add(V(0, -0.15 + 0.5 * Math.abs(Math.cos(ang)), 0)).addScaledVector(along, 0.5).normalize()
        span(parts[1], from, from.clone().addScaledVector(out, w * (0.9 + 1.2 * rnd(bi, i + 20))), 0.2 * w, 0.2 * w, 0.65)
      }
      return
    }
    if (br.kind === 'plank') {
      // Past 6 m a walk is jointed: lengths of about 4 m meet on a pair of posts, each joint knocked out of line, to alternate sides. One of three lengths or more is a dome, from nearly flat to steeply arched, no length of it steeper than ARCH.steep. Over water every post is a leg driven into the bed.
      const segs = len > 6 ? Math.ceil(len / 4.2) : 1, J = [], v = rnd(br.ax + br.bz, 220), dome = segs > 2 ? len * Math.min(THREE.MathUtils.lerp(...ARCH.rise, v * v), Math.max(0, ARCH.steep - Math.abs(b.y - a.y) / len) / (segs * Math.sin(Math.PI / segs))) : 0
      for (let k = 0; k <= segs; k++) {
        const mid = k > 0 && k < segs, c = a.clone().lerp(b, k / segs).addScaledVector(side, mid ? (0.45 + 0.5 * rnd(bi, k + 200)) * ((k + bi) % 2 ? 1 : -1) : 0)
        c.y += 0.12 + (mid ? (rnd(bi, k + 210) - 0.5) * 0.1 : 0) + dome * Math.sin((Math.PI * k) / segs)
        if (br.low) c.y = Math.max(c.y, br.water + 0.3)
        J.push(c)
      }
      J.forEach((c, k) => {
        const post = (p, sd) => p.clone().addScaledVector(side, (w / 2 + 0.05) * sd)
        for (const sd of [-1, 1]) {
          const e = post(c, sd)
          if (br.low) span(parts[1], e.clone().setY(br.water - 5), e.clone().setY(e.y + (rnd(bi, k * 2 + sd) < 0.5 ? 0.25 : 0.95)), 0.2, 0.2, 0.6)
          else { span(parts[0], e.clone().setY(e.y - 0.2), e.clone().setY(e.y + 1.05), 0.12, 0.12, 0.65); if (k < segs) span(parts[0], e.clone().setY(e.y + 1), post(J[k + 1], sd).setY(J[k + 1].y + 1), 0.08, 0.1, 0.7) }
        }
        if (k === segs) return
        const d = J[k + 1], fwd = d.clone().sub(c).normalize(), n = Math.ceil(c.distanceTo(d) / 0.42)
        for (let i = 0; i < n; i++) { const o = c.clone().lerp(d, (i + 0.5) / n), q = k * 40 + i, skew = (rnd(bi, q) - 0.5) * 0.12, wide = w / 2 + 0.12 * rnd(bi, q + 50); span(parts[0], o.clone().addScaledVector(side, -wide).addScaledVector(fwd, skew), o.clone().addScaledVector(side, wide).addScaledVector(fwd, -skew), 0.36, 0.07, 0.75 + 0.4 * rnd(bi, q + 100)) }
        for (const sd of [-0.32, 0.32]) span(parts[1], c.clone().addScaledVector(side, sd * w).setY(c.y - 0.14), d.clone().addScaledVector(side, sd * w).setY(d.y - 0.14), 0.2, 0.2, 0.55)
      })
      return
    }
    const n = Math.ceil(len / 0.7), sag = (t) => -br.sag * 4 * t * (1 - t), deck = (t) => a.clone().lerp(b, t).add(V(0, 0.3 + sag(t), 0))
    for (let i = 0; i < n; i++) span(parts[0], deck(i / n).addScaledVector(side, -0.9), deck(i / n).addScaledVector(side, 0.9), 0.55, 0.09, 0.8 + 0.4 * ((i * 7) % 5) / 5)
    for (const sd of [-0.95, 0.95]) {
      for (let i = 0; i < n; i += 3) span(parts[0], deck(i / n).addScaledVector(side, sd).setY(deck(i / n).y + 1.05), deck(Math.min(1, (i + 3) / n)).addScaledVector(side, sd).setY(deck(Math.min(1, (i + 3) / n)).y + 1.05), 0.07, 0.07, 0.6)
      for (const e of [a, b]) span(parts[0], e.clone().addScaledVector(side, sd).setY(e.y - 0.5), e.clone().addScaledVector(side, sd).setY(e.y + 1.7), 0.24, 0.24, 0.7)
    }
  })
  for (const L of ladders) {
    // Leant by scripts/v19-finish.mjs: feet and tops lie in the plane that touches the lip, and the wood stands just in front of it.
    const [fl, fr] = L.feet.map((p) => V(...p)), [tl, tr] = L.tops.map((p) => V(...p)), up = tl.clone().sub(fl).normalize(), side = tr.clone().sub(tl).normalize(), out = up.clone().cross(side).multiplyScalar(0.045)
    if (out.x * (L.ax - L.bx) + out.z * (L.az - L.bz) < 0) out.negate()
    for (const [p, q] of [[fl, tl], [fr, tr]]) span(parts[0], p.clone().add(out), q.clone().add(out), 0.08, 0.08, 0.7)
    const tall = Math.min(tl.distanceTo(fl), tr.distanceTo(fr)), n = Math.floor((tall - 0.2) / 0.36)
    for (let i = 0; i < n; i++) { const c = tl.clone().add(tr).multiplyScalar(0.5).addScaledVector(up, -0.2 - i * 0.36).add(out); span(parts[0], c.clone().addScaledVector(side, -0.3), c.clone().addScaledVector(side, 0.3), 0.05, 0.05, 0.85) }
  }
  parts.forEach((list, shape) => {
    if (!list.length) return
    const mesh = new THREE.InstancedMesh(shape ? log : box, treeMat, list.length)
    mesh.frustumCulled = false
    list.forEach((p, i) => { mesh.setMatrixAt(i, p.m); mesh.setColorAt(i, new THREE.Color(0.55 * p.tone, 0.4 * p.tone, 0.25 * p.tone)) })
    crossings.add(mesh)
  })
}
}
// The pathability overlay (the pack's graph.bin, src/v19/graph.js packGraph): a 3 m disc at each walked room's centre, the ways between rooms, each slide slope (orange, walked down only) and a curtain along each sector boundary. A line is 3 px wide near the camera and 1 px past 100 m. A disc or line the ground hides shows through it at half strength within SEEN[0] m of the camera, fading out by SEEN[1] m, so far paths never show through mountains. Built on first use; &paths=1 opens with it on.
const SEEN = [50, 100]
const FAR_THIN = 'vNear = length( ( position.y < 0.5 ) ? start.xyz : end.xyz ); offset *= mix( linewidth, 1.0, smoothstep( 80.0, 100.0, vNear ) );'
const fade = (a) => `${a} * ( 1.0 - smoothstep( ${SEEN[0].toFixed(1)}, ${SEEN[1].toFixed(1)}, vNear ) )`
// The hidden copy of a basic material: drawn only behind the ground, at half strength fading out with distance.
function behind(color) {
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthFunc: THREE.GreaterDepth, depthWrite: false })
  mat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying float vNear;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvNear = length( mvPosition.xyz );')
    s.fragmentShader = 'varying float vNear;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.a = ${fade('gl_FragColor.a')};`)
  }
  return mat
}
function pathLines(positions, color, near = 3, far = 1) {
  const geo = new LineSegmentsGeometry().setPositions(positions), out = []
  for (const hidden of [false, true]) {
    const mat = new LineMaterial({ color, linewidth: near, ...(hidden ? { transparent: true, opacity: 0.5, depthFunc: THREE.GreaterDepth, depthWrite: false } : {}) })
    const tail = 'gl_FragColor = vec4( diffuseColor.rgb, alpha );'
    if (!mat.vertexShader.includes('offset *= linewidth;') || !mat.fragmentShader.includes(tail)) throw new Error('LineMaterial shader changed: the far 1 px and hidden fade hooks need new anchors')
    mat.vertexShader = 'varying float vNear;\n' + mat.vertexShader.replace('offset *= linewidth;', FAR_THIN.replace('1.0,', `${far.toFixed(1)},`))
    mat.fragmentShader = 'varying float vNear;\n' + mat.fragmentShader.replace(tail, hidden ? `gl_FragColor = vec4( diffuseColor.rgb, ${fade('alpha')} );` : tail)
    const lines = new LineSegments2(geo, mat)
    lines.frustumCulled = false
    out.push(lines)
  }
  return out
}
// Where the water's reflections are captured (scripts/v19-skyline.mjs): a green cube a metre over each probe, a small one for what stands near it and a large one for the land far off.
let probes = null
async function makeProbes() {
  const url = `/world-v19/${q.get('skyline') ?? guests.skyline}-probes.bin`, r = await fetch(url)
  if (!r.ok || r.headers.get('Content-Type') === 'text/html') throw new Error(`no ${url}. Bake it: node scripts/v19-skyline.mjs`)
  const at = new Float32Array(await r.arrayBuffer()), box = new THREE.BoxGeometry(1, 1, 1), n = at.length / 4, seen = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: 0x18d848 }), n), hidden = new THREE.InstancedMesh(box, behind(0x18d848), n), m = new THREE.Matrix4()
  for (let i = 0; i < n; i++) { const [x, y, z, far] = at.subarray(i * 4, i * 4 + 4), s = far ? 2 : 0.8; seen.setMatrixAt(i, m.makeScale(s, s, s).setPosition(x, y + 1, z)) }
  hidden.instanceMatrix = seen.instanceMatrix; seen.frustumCulled = hidden.frustumCulled = false
  probes.add(seen, hidden)
}
let pathsOn = false, roadLines = null // the roads, cyan, over the ways they follow
function showPaths() {
  pathsOn = !pathsOn; togglePaths.textContent = pathsOn ? 'Hide paths' : 'Show paths'
  for (const p of packs) { if (pathsOn) makePaths(p); if (p.paths) p.paths.visible = pathsOn }
  if (!probes) { scene.add(probes = new THREE.Group()); makeProbes() }
  probes.visible = pathsOn
  if (guests.roads && !roadLines) scene.add(roadLines = new THREE.Group().add(...pathLines(guests.roads.lines, 0x00d0ff, 6, 3)))
  if (roadLines) roadLines.visible = pathsOn
}
function makePaths(L) {
  if (L.paths) return
  const g = new Float32Array(L.graph)
  // graph.bin (scripts/v19-finish.mjs, crowded rooms drawn as one): a header of counts, rooms (x, y, z, gx, gz, main), then main ways, other ways, slides and one-way ways as segments.
  const [nr, nm, no, , ns, n1] = g, at = { o: 8 }, take = (n, w) => { const p = g.subarray(at.o, at.o + n * w); at.o += n * w; return p }
  // A pack's solve covers a box past its sector, so with every sector loaded each pack draws only the rooms and segments on its own ground, or the neighbours' graphs overlap.
  const mine = (x, z) => !all || ownerAt(x, z) === L.index.sectors[0]
  const ours = (a, mid) => { const o = []; for (let i = 0; i < a.length; i += 6) if (mid ? mine((a[i] + a[i + 3]) / 2, (a[i + 2] + a[i + 5]) / 2) : mine(a[i], a[i + 2])) o.push(...a.subarray(i, i + 6)); return new Float32Array(o) }
  const rooms = ours(take(nr, 6), false), mainWays = ours(take(nm, 6), true), otherWays = ours(take(no, 6), true), slides = ours(take(ns, 6), true), oneWays = ours(take(n1, 6), true)
  const paths = L.paths = new THREE.Group()
  const blue = 0x1560ff, purple = 0x9b40ff, amber = 0xffb000
  // Room nodes: blue where the start reaches and comes back (walk.js home), the rest purple, mostly islands reached from their own landing.
  for (const [main, color] of [[1, blue], [0, purple]]) {
    const ids = []
    for (let i = 0; i < rooms.length / 6; i++) if (rooms[i * 6 + 5] === main) ids.push(i)
    if (!ids.length) continue
    const disc = new THREE.CircleGeometry(1.5, 20).rotateX(-Math.PI / 2), discs = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }), ids.length)
    const m = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
    ids.forEach((i, k) => discs.setMatrixAt(k, m.compose(new THREE.Vector3(rooms[i * 6], rooms[i * 6 + 1] + 0.45, rooms[i * 6 + 2]), qt.setFromUnitVectors(up, nrm.set(-rooms[i * 6 + 3], 1, -rooms[i * 6 + 4]).normalize()), one)))
    const hidden = new THREE.InstancedMesh(disc, behind(color), ids.length)
    hidden.instanceMatrix = discs.instanceMatrix
    discs.frustumCulled = hidden.frustumCulled = false
    paths.add(discs, hidden)
  }
  if (mainWays.length) paths.add(...pathLines(mainWays, blue))
  if (otherWays.length) paths.add(...pathLines(otherWays, purple))
  if (oneWays.length) paths.add(...pathLines(oneWays, amber))
  if (slides.length) paths.add(...pathLines(slides, 0xff7a00))
  // A sector boundary, along the 8 m squares the packs are drawn by: a curtain from under the ground to 14 m over it, each drawn once, by the lower-numbered sector of the two (a lone pack draws all of its own).
  const pos = [], me = L.index.sectors[0], c = cellSize, n = (2 * HALF) / c, wall = (x0, z0, x1, z1) => {
    const [y0, y1] = [[x0, z0], [x1, z1]].map(([x, z]) => { const g = groundIn(L.rock, x, 900, z); return Number.isNaN(g) ? 0 : Math.max(g, 0) })
    pos.push(x0, y0 - 3, z0, x1, y1 - 3, z1, x1, y1 + 14, z1, x0, y0 - 3, z0, x1, y1 + 14, z1, x0, y0 + 14, z0)
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = i * c - HALF, z = j * c - HALF, s = ownerAt(x + c / 2, z + c / 2)
    for (const [t, edge] of [[ownerAt(x + 1.5 * c, z + c / 2), [x + c, z, x + c, z + c]], [ownerAt(x + c / 2, z + 1.5 * c), [x, z + c, x + c, z + c]]]) if (s !== t && s !== 255 && t !== 255 && (all ? Math.min(s, t) === me : s === me || t === me)) wall(...edge)
  }
  const curtain = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), new THREE.MeshBasicMaterial({ color: 0xd030ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }))
  curtain.frustumCulled = false
  paths.add(curtain)
  L.group.add(paths)
}
togglePaths.addEventListener('click', showPaths)

// The tile overlay: each tile tinted and edged by its level, and a line in the readout, in the tile's colour, for the tile drawn at the middle of the view: its level, the error that level aims for and its triangles. The button, L, or tiles=1 in the URL.
const toggleTiles = hud.querySelector('.qa-toggle-tiles'), tileInfo = hud.querySelector('.qa-tile-info'), ray = new THREE.Raycaster(), middle = new THREE.Vector2()
const sight = (at) => { ray.setFromCamera(at, camera); return ray.intersectObjects(shown.flatMap(([t]) => [t.mesh, t.fine].filter((m) => m?.visible)), false)[0] }
const mouse = new THREE.Vector2()
/** Metres to the ground or the sea under the cursor, or under the dot while the mouse is captured, for the readout: `--` for the sky. */
function reach() {
  const hit = sight(document.pointerLockElement === canvas ? middle : mouse), { origin, direction } = ray.ray, sea = -origin.y / direction.y
  guests.sees?.(hit?.point ?? null)
  const d = Math.min(hit?.distance ?? Infinity, sea > 0 && origin.y > 0 ? sea : Infinity)
  return `D=${d < camera.far ? `${Math.round(d)}m` : '--'}`
}
function aimed() {
  tileInfo.hidden = !tint.uTint.value
  if (tileInfo.hidden) return
  const hit = sight(middle)
  if (!hit) { tileInfo.textContent = 'no ground at the middle of the view'; tileInfo.style.background = '#ddd'; return }
  const t = hit.object.userData.tile, level = viewOf(t.pack).index.levels[t.l] // none: a sheet of the rest of the island round a lone sector
  tileInfo.textContent = `${level ? `L${t.l}, ${t.s} m tile, aims at ${level.err} m error` : 'the rest of the island'}: ${((t.is[2] - t.is[1]) / 3000).toFixed(1)}k tris${hit.object === t.fine ? `, refined to ${((t.is[2] - t.is[1] + t.more) / 3000).toFixed(1)}k` : ''}, ${Math.round(hit.distance)} m off`
  tileInfo.style.background = `rgb(${LEVEL_TINT[Math.min(t.l, 5)].map((v) => Math.round(v * 255)).join(',')})`
}
function showTiles() {
  tint.uTint.value = 1 - tint.uTint.value; toggleTiles.textContent = tint.uTint.value ? 'Hide tiles (L)' : 'Show tiles (L)'
  aimed()
}
toggleTiles.addEventListener('click', showTiles)
{ // The dot at the middle of the view: painted, as a browser that darkens pages leaves a canvas alone.
  const dot = document.querySelector('.qa-dot').getContext('2d')
  dot.fillStyle = '#fff'; dot.arc(10, 10, 10, 0, 2 * Math.PI); dot.fill()
}
const bed = await makeBed({ url: `/world-v19/${q.get('bed') ?? 'bed'}.bin`, material: (() => { const m = landOf(); m.uniforms.uMaps.value = -2; m.uniforms.uMap.value.set(0, 0, 1, 1); return m })() })
scene.add(bed.group)

/** A tile's ground in world metres, decoded on first use. */
function faces(t) {
  if (!t.xyz) {
    const raw = new Uint16Array(t.land, t.at, t.nv * 4), w = t.s * 1.25, h = t.y1 - t.y0, v = new Float32Array(t.nv * 3)
    for (let i = 0; i < t.nv; i++) { v[i * 3] = t.x - t.s / 8 + (raw[i * 4] / 65535) * w; v[i * 3 + 1] = t.y0 + (raw[i * 4 + 1] / 65535) * h; v[i * 3 + 2] = t.z - t.s / 8 + (raw[i * 4 + 2] / 65535) * w }
    t.xyz = v; t.idx = new Uint16Array(t.land, t.at + t.nv * 20 + t.is[1] * 2, t.is[2] - t.is[1])
  }
  return t
}
// The ground under (x, z) at or below height y: the highest surface of the level-0 tile there (its triangles decoded once, on first use); NaN where there is none.
function groundAt(x, y, z) {
  const own = all ? ownerAt(x, z) : -1
  let best = NaN
  for (const p of packs) if (!all || own === 255 || p.index.sectors[0] === own) { const g = groundIn(viewOf(p), x, y, z); if (!(g <= best) && !Number.isNaN(g)) best = g }
  return best
}
/** Whether p is in a river, a lake or a swamp, and not in the rock or a cave under it. */
function submerged({ x, y, z }) { const level = over(x, y, z); return level > y && !(groundAt(x, level, z) > y) }
function groundIn(pack, x, y, z) {
  let { grid } = pack
  if (!grid) {
    const t0 = pack.index.tiles.filter((t) => t.l === 0), s = t0[0].s, ox = Math.min(...t0.map((t) => t.x)), oz = Math.min(...t0.map((t) => t.z))
    grid = pack.grid = { s, ox, oz, cells: new Map(t0.map((t) => [`${Math.round((t.x - ox) / s)},${Math.round((t.z - oz) / s)}`, t])) }
  }
  const t = grid.cells.get(`${Math.floor((x - grid.ox) / grid.s)},${Math.floor((z - grid.oz) / grid.s)}`)
  if (!t) return NaN
  const { xyz: v, idx: ix } = faces(t), EPS = -1e-4
  let best = NaN
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ax = v[a], az = v[a + 2], bx = v[b], bz = v[b + 2], cx = v[c], cz = v[c + 2]
    if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (z < az && z < bz && z < cz) || (z > az && z > bz && z > cz)) continue
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
    if (Math.abs(d) < 1e-6) continue
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2
    if (l1 < EPS || l2 < EPS || l3 < EPS) continue
    const h = l1 * v[a + 1] + l2 * v[b + 1] + l3 * v[c + 1]
    if (h <= y + 1e-3 && !(h <= best)) best = h
  }
  return best
}

// Which sector owns each 8 m of the island (255: none), as the packs beside each other need to know.
const all = first === 'all'
let ownerAt = null, cellSize = 0
async function loadOwners() {
  const r = await fetch('/world-v19/sectors.bin')
  if (!r.ok) throw new Error(`no sectors.bin in public/world-v19. Any bake writes it: ${BAKE} 0 --name s0`)
  const at = new Uint8Array(await r.arrayBuffer()), n = Math.sqrt(at.length), t = new THREE.DataTexture(at, n, n, THREE.RedFormat)
  t.unpackAlignment = 1; t.needsUpdate = true; sectorMap.uOwners.value = t; cellSize = (2 * HALF) / n
  const cell = (v) => Math.max(0, Math.min(n - 1, Math.floor(((v + HALF) / (2 * HALF)) * n)))
  ownerAt = (x, z) => at[cell(z) * n + cell(x)]
  // The sectors by how near each comes to the camera.
  const [x, , z] = (q.get('cam') ?? q.get('eye')?.replace(',', ',0,') ?? '1500,0,-300').split(',').map(Number), far = new Array(10).fill(Infinity)
  at.forEach((s, k) => { if (s < 10) far[s] = Math.min(far[s], Math.hypot((((k % n) + 0.5) / n) * 2 * HALF - HALF - x, ((Math.floor(k / n) + 0.5) / n) * 2 * HALF - HALF - z)) })
  return far.map((_, s) => s).sort((a, b) => far[a] - far[b])
}
let pack, loading = all
try {
  const order = await loadOwners()
  pack = await fetchPack(all ? `s${order[0]}` : first)
  loadPack(pack)
  // The other sectors follow one at a time, while the first is flown over.
  if (all) (async () => { for (const s of order.slice(1)) { const p = await fetchPack(`s${s}`); loadPack(p); if (pathsOn) makePaths(p); if (layer !== 'finished') await openLayer(layer) } loading = false; spinner.hidden = true; window.__idle = true })().catch((e) => { news = `\n${e.message}`; spinner.hidden = true; throw e })
} catch (e) { hud.style.display = ''; hudText.textContent = e.message; spinner.hidden = true; throw e }
if (!all) { spinner.hidden = true; window.__idle = true }
if (q.get('paths') === '1') showPaths()
if (q.get('tiles') === '1') showTiles()
if (q.has('layer')) openLayer(q.get('layer'))

// Flown among the tiles as they are drawn, each pack's as far as it is drawn, and down through the sea to its bed.
const flight = makeFlight({ tiles: function* () { for (const [t] of settled) yield t; yield* bed.finest }, mesh: faces, sea: false, owns: (t, x, z) => !all || t.pack.group === bed.group || [[0, 0], [OVER, 0], [-OVER, 0], [0, OVER], [0, -OVER]].some(([a, b]) => { const s = ownerAt(x + a, z + b); return s === 255 || s === t.pack.index.sectors[0] }) })

// Camera: position and target from the URL (cam), or standing on the ground (eye), else a view of the start from the sea.
const st = pack.index.start, STEP = 1, TALL = 1.7
let yaw = 0, pitch = 0, walk = false, settle = false, feet = 0, fall = 0, tall = TALL, calm = 0
const aim = () => camera.lookAt(camera.position.x + Math.sin(yaw) * Math.cos(pitch), camera.position.y + Math.sin(pitch), camera.position.z + Math.cos(yaw) * Math.cos(pitch))
function setCam(c) {
  if (c.length !== 6 || !c.every(Number.isFinite)) throw new Error(`cam wants six numbers (x,y,z of the eye, then of what it looks at), got "${q.get('cam')}"`)
  camera.position.set(c[0], c[1], c[2])
  yaw = Math.atan2(c[3] - c[0], c[5] - c[2]); pitch = Math.atan2(c[4] - c[1], Math.hypot(c[3] - c[0], c[5] - c[2]))
  walk = false; calm = 0; window.__shot = false; flight.place(); aim()
}
// eye=x,z,heading,pitch,height: heading in degrees clockwise from north.
function setEye(x, z, head = 0, tilt = 0, height = TALL) {
  camera.position.set(x, 0, z)
  yaw = Math.PI - (head * Math.PI) / 180; pitch = (tilt * Math.PI) / 180; tall = height
  walk = settle = true; calm = 0; window.__shot = false
}
if (q.get('eye')) setEye(...q.get('eye').split(',').map(Number))
else setCam((q.get('cam') ?? `${st[0]},${st[1] + 70},${st[2] + 190},${st[0]},${st[1] + 10},${st[2] - 60}`).split(',').map(Number))
window.__cam = (...c) => setCam(c)
window.__eye = setEye

const keys = new Set(), canvas = renderer.domElement, DOUBLE_TAP_MS = 320
let tap = 0
// Walking starts on the ground under the camera.
function toggleWalk() {
  const g = groundAt(camera.position.x, camera.position.y, camera.position.z)
  walk = !walk && !Number.isNaN(g)
  feet = g; fall = 0; tall = TALL; tap = 0
}
addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault()
  if (e.repeat) return
  keys.add(e.code)
  if (e.code === 'KeyG') toggleWalk()
  if (/^Digit[1-5]$/.test(e.code)) openLayer(e.code === 'Digit4' ? (layer === 'planned' ? 'settled' : 'planned') : LAYERS.find(([, t]) => t[0] === e.code[5])[0])
  if (e.code === 'KeyL') showTiles()
  if (e.code === 'KeyF') setFine(!fine)
  if (e.code === 'KeyC' && !e.metaKey && !e.ctrlKey) copyCoords()
  if (e.code !== 'Space') return
  // Space takes off from a walk; a double tap in flight lands.
  const now = performance.now()
  if (walk || now - tap < DOUBLE_TAP_MS) toggleWalk(); else tap = now
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => keys.clear())
canvas.addEventListener('click', () => { if (document.pointerLockElement !== canvas) canvas.requestPointerLock() })
addEventListener('mousemove', (e) => { mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); if (document.pointerLockElement === canvas) { yaw -= e.movementX * 0.0022; pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.0022)) } })
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix() })

const clock = (t) => new Date(t).toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
/** What the readout says of a pack: the one the camera is over. */
function about(p) {
  const fails = p.gates.flatMap((g) => g ?? [])
  return `v19 "${p.name}"${all ? ` of the whole island (${packs.length} of 10 sectors loaded)` : ''}, baked ${clock(p.baked)}, ${fails.length ? `fails: ${fails.join('; ')}` : p.gates.includes(null) ? 'not checked yet' : 'passed every check'}`
}
setInterval(async () => { for (const p of packs) { const r = await fetch(`${p.base}/index.json`, { method: 'HEAD' }); if (r.ok && r.headers.get('Last-Modified') !== p.baked) news = `\nA NEWER BAKE OF ${p.name} IS READY (${clock(r.headers.get('Last-Modified'))}): reload the page` } }, 30000)
const sectors = hud.querySelector('.qa-sectors')
for (const [w, text] of [['all', 'island'], ...Array.from({ length: 10 }, (_, i) => [`s${i}`, `s${i}`])]) { const a = document.createElement('a'); a.href = `?w=${w}`; a.textContent = text; sectors.append(a) }
let last = performance.now(), stamp = 0, ticks = 0
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000), p = camera.position
  last = now; ticks++
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), shift = keys.has('ShiftLeft') || keys.has('ShiftRight'), u = (keys.has('Space') ? 1 : 0) - (shift ? 1 : 0)
  if (settle) {
    const g = groundAt(p.x, 900, p.z)
    if (Number.isNaN(g)) throw new Error(`eye=${p.x},${p.z}: no ground there`)
    feet = Math.max(g, 0); p.y = feet + tall
    if (ticks > 3) settle = false
  } else if (walk) {
    // On foot: a rise of up to STEP within reach of a stride is climbed, anything taller stops you, and any drop is taken.
    const speed = (shift ? 11 : 4.5) * dt, dx = Math.sin(yaw) * f - Math.cos(yaw) * s, dz = Math.cos(yaw) * f + Math.sin(yaw) * s, l = Math.hypot(dx, dz)
    if (l > 0) {
      const ahead = groundAt(p.x + (dx / l) * 0.6, feet + 1.5, p.z + (dz / l) * 0.6)
      if (ahead - feet <= STEP) { p.x += (dx / l) * speed; p.z += (dz / l) * speed }
    }
    const g = groundAt(p.x, feet + 1.5, p.z)
    if (!Number.isNaN(g)) {
      if (feet > g + 0.05) { fall += 22 * dt; feet = Math.max(g, feet - fall * dt) } else { fall = 0; feet += (g - feet) * Math.min(1, 14 * dt) }
    }
    p.y = feet + tall
  } else if (f || s || u) {
    const step = flight.speed(p) * dt
    flight.move(p, (Math.sin(yaw) * Math.cos(pitch) * f - Math.cos(yaw) * s) * step, (Math.sin(pitch) * f + u) * step, (Math.cos(yaw) * Math.cos(pitch) * f + Math.sin(yaw) * s) * step)
  }
  aim()
  const under = p.y < 0 || submerged(p)
  shared.uUnder.value = under ? 1 : 0; water.dive(under)
  const made = lod(dt)
  sky.position.copy(p); water.uTime.value = now / 1000
  guests.frame?.({ renderer, scene, camera, packs, owns: (k, x, z) => !all || ownerAt(x, z) === k.index.sectors[0], sky: shared, glsl: NOISE, finished: layer === 'finished', loading })
  renderer.render(scene, camera)
  calm = !settle && made ? calm + 1 : 0
  window.__shot = calm >= 3 && spinner.hidden
  if (now - stamp > 500) {
    stamp = now
    // The rest is all of the last frame but the ground, so what no part claims (water, sky, markers) still counts.
    const k = (n) => `${(n / 1000).toFixed(n < 9950 ? 1 : 0)}k`, frame = { n: renderer.info.render.triangles, calls: renderer.info.render.calls }, ground = tally(shown.flatMap(([t]) => (t.fine ? [t.mesh, t.fine] : [t.mesh]))), rest = { n: frame.n - ground.n, calls: frame.calls - ground.calls }
    const parts = (guests.parts ? [...guests.parts(), ['bridges and ladders', crossings]] : []).map(([name, object]) => [name, tally([object])]).filter(([, p]) => p.calls), other = parts.reduce((o, [, p]) => ({ n: o.n - p.n, calls: o.calls - p.calls }), rest)
    if (parts.length && other.calls) parts.push(['water, sky and the like', other])
    const t = [p.x + Math.sin(yaw) * Math.cos(pitch) * 100, p.y + Math.sin(pitch) * 100, p.z + Math.cos(yaw) * Math.cos(pitch) * 100], c = [p.x, p.y, p.z, ...t].map((v) => v.toFixed(0)).join(',')
    camText = `cam=${c}`
    const say = (className, textContent) => Object.assign(document.createElement('span'), { className, textContent })
    hudText.replaceChildren(`${about(packs.find((k) => all && k.index.sectors[0] === ownerAt(p.x, p.z)) ?? pack)}${news}\nground${packs.some((p) => p.layer) ? ` (${LAYERS.find(([n]) => n === layer)[1]})` : ''}: `, say('qa-tris', `${k(ground.n)} tris`), ` in ${ground.calls} draw calls\neverything else: `, say('qa-rest', `${k(rest.n)} tris in ${rest.calls} draw calls`), '\n', say('qa-parts', parts.map(([name, p]) => `${name} ${k(p.n)} in ${p.calls}`).join(', ')), parts.length ? '\n' : '', say('qa-cam', camText), '\u00a0', say('qa-reach', reach()))
    aimed()
    if (f || s || u || !(q.get('cam') || q.get('eye'))) { put('eye', null); put('cam', c) }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
