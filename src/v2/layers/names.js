// Town names (design/pocket/systems/town-names.md): a pure function of the seed, the town's index and its biome, so every client names the towns alike. Each biome has its own grammar, every name is pronounceable, unique on the island and clear of the deny-list. Three-free.
import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'

const CORNISH = ['Tre', 'Pen', 'Pol', 'Lan', 'Ros', 'Caer', 'Aber', 'Bryn', 'Glen', 'Dun', 'Bod', 'Nant', 'Cwm']
const CORNISH_ROOT = ['wen', 'vean', 'morgan', 'dour', 'garrow', 'lyn', 'mar', 'tewan', 'ellen', 'fynn', 'dyn', 'gwyn', 'hael', 'kerris', 'nans']
const TREE = ['Ash', 'Oak', 'Elm', 'Yew', 'Birch', 'Hazel', 'Alder', 'Thorn', 'Holly', 'Bram', 'Fern', 'Wren', 'Rook', 'Willow', 'Sloe', 'Lark']
const ENGLISH = ['ford', 'ton', 'ham', 'wick', 'ley', 'combe', 'hurst', 'worth', 'bury', 'stow', 'den', 'field', 'mere', 'by']
const SHADE = ['Long', 'Fair', 'Green', 'Old', 'High', 'Low', 'Grey', 'Red', 'White', 'Black', 'Cold', 'Mid']
const LAND = ['barrow', 'hollow', 'wood', 'marsh', 'cross', 'bridge', 'stone', 'water', 'brook', 'heath', 'moor', 'down', 'thorpe']

const NORSE_HEAD = ['Kvit', 'Frost', 'Is', 'Snø', 'Kald', 'Vinter', 'Ravn', 'Ørn', 'Svart', 'Grå', 'Bratt', 'Stein', 'Djup', 'Lang', 'Gran', 'Hval', 'Ulv', 'Bjørn', 'Hjort']
const NORSE_TAIL = ['fjell', 'tind', 'bre', 'kam', 'berg', 'stein', 'dal', 'vik', 'fjord', 'vatn', 'haug', 'heim', 'stad', 'by', 'nes', 'sund', 'foss', 'li', 'vang']
const NORSE_MAN = ['Ulf', 'Thor', 'Sigr', 'Orm', 'Hald', 'Eirik', 'Gunn', 'Rolf', 'Sten', 'Arn', 'Ketil', 'Bjarn']
const NORSE_HOME = ['stad', 'by', 'heim', 'vik', 'nes', 'dal', 'fjord', 'haug', 'berg', 'sund']

const DUNE = ['Qasr', 'Wadi', 'Bir', 'Ain', 'Ras', 'Tell', 'Dar', 'Jebel', 'Khor']
const DUNE_NAME = ['Hamra', 'Safra', 'Nakhl', 'Najm', 'Rimal', 'Zahra', 'Sabr', 'Hadid', 'Maqam', 'Yasmin', 'Qamar', 'Ghazal', 'Sidra', 'Ward', 'Tamr', 'Karam', 'Noor']
const DUNE_ROOT = ['Zar', 'Qar', 'Kha', 'Sama', 'Tam', 'Dah', 'Rim', 'Hal', 'Nas', 'Baq', 'Sal', 'Jah', 'Shar', 'Fay', 'Lah', 'Wah', 'Sah']
const DUNE_END = ['an', 'at', 'ah', 'iya', 'abad', 'ir', 'ur', 'im', 'eh']

const LODE = ['Copper', 'Silver', 'Iron', 'Gold', 'Dry', 'Dust', 'Lone', 'Rattle', 'Red', 'Salt', 'Tin', 'Cinder', 'Powder', 'Buzzard', 'Coyote', 'Cactus', 'Blind']
const TERRAIN = ['Bluff', 'Gulch', 'Flats', 'Springs', 'Wells', 'Mesa', 'Butte', 'Creek', 'Ridge', 'Crossing', 'Camp', 'Diggings', 'Junction', 'Canyon', 'Hollow', 'Pass', 'Rock']
const SETTLER = ['Miller', 'Hale', 'Boone', 'Tucker', 'Cassidy', 'Harlan', 'Dawson', 'Mercer', 'Rafferty', 'Tate', 'Garrett', 'Pike', 'Slade', 'Bannock', 'Colt', 'Dunn', 'Rusk']
const CLAIM = ['Gulch', 'Diggings', 'Camp', 'Crossing', 'Springs', 'Wells', 'Bend', 'Landing']
const SPANISH = ['Oro', 'Plata', 'Cobre', 'Sierra', 'Piedra', 'Agua', 'Rio', 'Roca', 'Sol', 'Mesa']
const SPANISH_FEMININE = new Set(['Plata', 'Sierra', 'Piedra', 'Agua', 'Roca', 'Mesa'])
// Masculine forms; a feminine noun takes the -a ending ('Verde' has one form).
const SPANISH_TAIL = ['Blanco', 'Seco', 'Rojo', 'Verde', 'Alto', 'Negro', 'Frio', 'Perdido', 'Viejo']

const ONSET = ['k', 'l', 'm', 'n', 'p', 't', 'v', 'r', 'y', 'h', 'z', 'b', 'd']
const VOWEL = ['a', 'e', 'i', 'o', 'u']
const JUNGLE_END = ['ua', 'ani', 'ora', 'eli', 'ana', 'atu', 'ula', 'imu', 'opa']
const CANOPY = ['Rain', 'Mist', 'Vine', 'Orchid', 'Fig', 'Palm', 'Heron', 'Parrot', 'Liana', 'Ember', 'Jade', 'Moss', 'Tapir']
const CANOPY_TAIL = ['fall', 'mouth', 'reach', 'ford', 'hollow', 'bend', 'pool', 'crown', 'grove', 'landing']

const BAYOU = ['Bel', 'Beau', 'Bon', 'Mar', 'Pont', 'Port', 'Fleur', 'Lac', 'Bois', 'Terre', 'Roche']
const BAYOU_TAIL = ['rive', 'lac', 'pre', 'bois', 'eau', 'chene', 'roux', 'vert', 'marais', 'ville', 'fort']
const FEN = ['Eel', 'Reed', 'Sedge', 'Mire', 'Peat', 'Heron', 'Alder', 'Willow', 'Rush', 'Cress', 'Moss', 'Crane']
const FEN_TAIL = ['mere', 'fen', 'ham', 'ey', 'wick', 'holm', 'moor', 'pool', 'ness', 'lode']

// Real words no town may contain, matched on the lowercased name with spaces removed.
const DENY = ['fuck', 'shit', 'cunt', 'dick', 'cock', 'piss', 'twat', 'slut', 'whore', 'bitch', 'nigg', 'fag', 'rape', 'nazi', 'hitler', 'arse', 'asshole', 'penis', 'vagin', 'anal', 'cum', 'tits', 'boob', 'porn', 'sex', 'kike', 'spic', 'chink', 'coon', 'gook', 'wank', 'bollock', 'dyke', 'homo', 'retard', 'spastic', 'bastard', 'damn', 'hell']

/** The morphemes each biome's grammar draws on (`parts`, as written) and the letters a name may use; the style gate reads these. */
export const STYLE = {
  forest: { letters: /^[A-Za-z]+$/, parts: [...CORNISH, ...TREE, ...SHADE] },
  snow: { letters: /^[A-Za-zåäöøæÅÄÖØÆ]+$/, parts: [...NORSE_HEAD, ...NORSE_MAN] },
  desert: { letters: /^[A-Za-z ]+$/, parts: [...DUNE, ...DUNE_ROOT] },
  canyon: { letters: /^[A-Za-z ]+$/, parts: [...LODE, ...SETTLER, ...SPANISH] },
  jungle: { letters: /^[A-Za-z]+$/, parts: [...JUNGLE_END, ...CANOPY] },
  swamp: { letters: /^[A-Za-z]+$/, parts: [...BAYOU, ...FEN] },
}

/** Whether the name contains a deny-listed word. */
export function denied(name) {
  const flat = name.toLowerCase().replaceAll(' ', '')
  return DENY.some((w) => flat.includes(w))
}

const VOWELS = 'aeiouyåäöøæw'
/** Whether every word is pronounceable: 2 to 14 letters, no letter three times running, at most three consonants or vowels in a row. */
export function pronounceable(name) {
  return name.split(' ').every((w) => {
    if (w.length < 2 || w.length > 14 || /(.)\1\1/i.test(w)) return false
    let run = 0, kind = null
    for (const ch of w.toLowerCase()) {
      const v = VOWELS.includes(ch)
      run = v === kind ? run + 1 : 1
      kind = v
      if (run > 3) return false
    }
    return true
  })
}

// Joins two parts, dropping a letter where three alike would meet.
function join(a, b) {
  const x = a.at(-1).toLowerCase()
  return x === b[0].toLowerCase() && x === a.at(-2).toLowerCase() ? a + b.slice(1) : a + b
}

const cap = (s) => s[0].toUpperCase() + s.slice(1)

const GRAMMAR = {
  forest: (r, pick) => {
    const k = r()
    if (k < 0.4) return join(pick(CORNISH), pick(CORNISH_ROOT))
    if (k < 0.8) return join(pick(TREE), pick(ENGLISH))
    return join(pick(SHADE), pick(LAND))
  },
  snow: (r, pick) => (r() < 0.7 ? join(pick(NORSE_HEAD), pick(NORSE_TAIL)) : join(pick(NORSE_MAN), pick(NORSE_HOME))),
  desert: (r, pick) => {
    if (r() < 0.45) return `${pick(DUNE)} ${pick(DUNE_NAME)}`
    return join(pick(DUNE_ROOT), pick(DUNE_END))
  },
  canyon: (r, pick) => {
    const k = r()
    if (k < 0.4) return `${pick(LODE)} ${pick(TERRAIN)}`
    if (k < 0.75) return `${pick(SETTLER)} ${pick(CLAIM)}`
    const noun = pick(SPANISH)
    const tail = pick(SPANISH_TAIL)
    return `${noun} ${SPANISH_FEMININE.has(noun) ? tail.replace(/o$/, 'a') : tail}`
  },
  jungle: (r, pick) => {
    if (r() < 0.35) return join(pick(CANOPY), pick(CANOPY_TAIL))
    let s = ''
    for (let n = r() < 0.5 ? 1 : 2; n > 0; n--) s += pick(ONSET) + pick(VOWEL)
    return cap(join(s, pick(JUNGLE_END)))
  },
  swamp: (r, pick) => (r() < 0.45 ? join(pick(BAYOU), pick(BAYOU_TAIL)) : join(pick(FEN), pick(FEN_TAIL))),
}

/** The name of town `index` in `biome` at `attempt` (0 is the first draw; later attempts are redraws for a clash). Throws on an unknown biome. */
export function townName(seed, index, biome, attempt) {
  if (!(biome in GRAMMAR)) throw new Error(`townName: no grammar for biome ${biome}`)
  const rand = mulberry32(hash32(seed, 4409, index, attempt))
  return GRAMMAR[biome](rand, (list) => list[Math.floor(rand() * list.length)])
}

// Settlement names of the nonhuman peoples: one grammar per people (design/pocket/systems/town-names.md).
const LEAF_SYL = ['ti', 'pe', 'ki', 're', 'si', 'li', 'ne', 'fi', 'ta', 'chi']
const LEAF_END = ['tik', 'pee', 'sek', 'lit', 'nix', 'pel', 'kip', 'tee']
const WIND_ONSET = ['k', 'kh', 'sk', 'tr', 'cr', 'sh', 'ch', 'th']
const WIND_VOWEL = ['ae', 'ii', 'i', 'a', 'e']
const WIND_END = ['sk', 'rr', 'th', 'kh', 'ss', 'rn', 'rk']
const WIND_PERCH = ['Spire', 'Aerie', 'Crag', 'Gale', 'Talon', 'Updraft', 'Eyrie']
const MIRE_SYL = ['oo', 'ol', 'um', 'om', 'ull', 'ahm', 'ell', 'oth', 'umm']
const MIRE_ONSET = ['', 'm', 'l', 'th', 'b', 'v', 'n']
const MIRE_END = ['moth', 'lum', 'oom', 'mere', 'neth', 'vull', 'woth']
const BONE_HEAD = ['Grim', 'Hall', 'Dorn', 'Varr', 'Skar', 'Brund', 'Thrum', 'Harn', 'Korr', 'Marn']
const BONE_TAIL = ['hold', 'varr', 'thal', 'garn', 'kar', 'dun', 'rok', 'mund']
const REMEM_SYL = ['shu', 'hu', 'nu', 'mu', 'she', 'hen', 'nem', 'mel', 'lu', 'su']
const REMEM_END = ['uum', 'meth', 'leh', 'shen', 'hum', 'num', 'oleh']

const PEOPLE_GRAMMAR = {
  leafkin: (r, pick) => cap(join(pick(LEAF_SYL) + (r() < 0.4 ? pick(LEAF_SYL) : ''), pick(LEAF_END))),
  windsworn: (r, pick) => { const base = cap(join(pick(WIND_ONSET) + pick(WIND_VOWEL), pick(WIND_END))); return r() < 0.25 ? `${base} ${pick(WIND_PERCH)}` : base },
  mirefolk: (r, pick) => cap(join(pick(MIRE_ONSET) + pick(MIRE_SYL) + (r() < 0.25 ? pick(MIRE_ONSET) + pick(MIRE_SYL) : ''), pick(MIRE_END))),
  bonewardens: (r, pick) => join(pick(BONE_HEAD), pick(BONE_TAIL)),
  rememberers: (r, pick) => cap(join(pick(REMEM_SYL) + (r() < 0.3 ? pick(REMEM_SYL) : ''), pick(REMEM_END))),
}

/** The morphemes and letter set of each people's settlement grammar; the style gate reads these. */
export const PEOPLE_STYLE = {
  leafkin: { letters: /^[A-Za-z]+$/, parts: [...LEAF_SYL, ...LEAF_END] },
  windsworn: { letters: /^[A-Za-z ]+$/, parts: [...WIND_ONSET, ...WIND_END, ...WIND_PERCH] },
  mirefolk: { letters: /^[A-Za-z]+$/, parts: [...MIRE_SYL, ...MIRE_END] },
  bonewardens: { letters: /^[A-Za-z]+$/, parts: [...BONE_HEAD, ...BONE_TAIL] },
  rememberers: { letters: /^[A-Za-z]+$/, parts: [...REMEM_SYL, ...REMEM_END] },
}

/** Sets `s.name` on every settlement site from its people's grammar, redrawn until pronounceable, clean and unique among `taken` (the town names) and each other. Throws on an unknown people. */
export function nameSettlements(sites, { seed, taken }) {
  const used = new Set(taken.map((n) => n.toLowerCase()))
  sites.forEach((s, index) => {
    if (!(s.people in PEOPLE_GRAMMAR)) throw new Error(`nameSettlements: no grammar for people ${s.people}`)
    for (let attempt = 0; attempt < 400; attempt++) {
      const rand = mulberry32(hash32(seed, 4423, index, attempt))
      const name = PEOPLE_GRAMMAR[s.people](rand, (list) => list[Math.floor(rand() * list.length)])
      if (name.length > 12 || used.has(name.toLowerCase()) || denied(name) || !pronounceable(name)) continue
      used.add(name.toLowerCase())
      s.name = name
      return
    }
    throw new Error(`nameSettlements: no unique name left for ${s.id}`)
  })
}

/** Sets `t.name` on every town: its biome's grammar, redrawn until pronounceable, clean and unique on the island. */
export function nameTowns(towns, { seed }) {
  const used = new Set()
  towns.forEach((t, index) => {
    for (let attempt = 0; attempt < 400; attempt++) {
      const name = townName(seed, index, t.biome, attempt)
      if (used.has(name.toLowerCase()) || denied(name) || !pronounceable(name)) continue
      used.add(name.toLowerCase())
      t.name = name
      return
    }
    throw new Error(`nameTowns: no unique name left for ${t.id}`)
  })
}
