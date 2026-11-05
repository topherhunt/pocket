// How each people's trainers keep and speak of their creatures (design/pocket/systems/trainers.md, The peoples). `walks` says who is out of the Pocket: 'all' never seal, so every creature follows them and fights at once; 'lead' keeps one beside them and the rest in reserve; 'none' keeps them all sealed. Pure data.

const RESERVED = [['challenger', 0.75], ['needy', 0.06], ['chatter', 0.07], ['wanderer', 0.07], ['pro', 0.05]]

export const PEOPLES = {
  humans: {
    plural: 'the settlers', walks: 'lead', more: 0, title: null, meshes: null,
    roles: [['challenger', 0.62], ['needy', 0.08], ['chatter', 0.15], ['wanderer', 0.08], ['pro', 0.07]],
    names: ['Ansel', 'Bryn', 'Cato', 'Dara', 'Ezra', 'Fen', 'Greer', 'Hale', 'Isa', 'Joss', 'Kit', 'Lark', 'Marlo', 'Nell', 'Orin', 'Pell', 'Quill', 'Rue', 'Sorrel', 'Tam', 'Una', 'Vesper', 'Wren', 'Yarrow'],
    hail: (form) => `You there! My ${form} wants a fight, and I want your coin.`,
    beaten: 'You fought well. Mind how you go.', wander: (biome) => `I have walked the ${biome} for years and I would not trade a day of it.`,
  },
  leafkin: {
    plural: 'the Leafkin', walks: 'all', more: 0, title: 'the Song', meshes: ['leafkin-female-a'], roles: RESERVED,
    names: ['Tipee', 'Lumi', 'Feyo', 'Sisk', 'Olla', 'Nimmet', 'Pirrin', 'Ressa', 'Yule', 'Wiffa'],
    hail: (form) => `Stomper! You carry a drowning at your belt. My ${form} walks free, and it will answer for the ones you hold.`,
    beaten: 'The Song keeps your name now, Tallfolk.', wander: () => 'Nothing here is lost. We only have not finished listening to it.',
  },
  windsworn: {
    plural: 'the Windsworn', walks: 'all', more: 0, title: 'the Aerie', meshes: ['windsworn-male-a'], roles: RESERVED,
    names: ['Trask', 'Kerr', 'Sket', 'Arrik', 'Vael', 'Hesk', 'Corrah', 'Teyr', 'Skaal', 'Irrik'],
    hail: (form) => `Sealer! I judge you by what walks beside you. My ${form} goes unbound. Show me what your cages are worth.`,
    beaten: 'You can fight, Sealer. That is not the same as being right.', wander: () => 'You want to know a keeper, look at what stays with them unasked.',
  },
  mirefolk: {
    plural: 'the Mirefolk', walks: 'none', more: 1, title: 'the Patient', meshes: ['mirefolk-male-a', 'mirefolk-female-a'], roles: RESERVED,
    names: ['Oolum', 'Mudge', 'Sollo', 'Brack', 'Umma', 'Gurrin', 'Hobb', 'Ness', 'Ploom', 'Durro'],
    hail: (form) => `Softskin. My ${form} needs the exercise and you look like coin. Shall we?`,
    beaten: 'A fair trade. The herd needed thinning anyway.', wander: () => 'The water comes up, the water goes down. Sit a while.',
  },
  bonewardens: {
    plural: 'the Bonewardens', walks: 'lead', more: 0, title: 'the Hush', meshes: ['bonewardens-male-a', 'bonewardens-female-a'], roles: RESERVED,
    names: ['Brund', 'Hegg', 'Sigrun', 'Oddna', 'Thole', 'Marrow', 'Ysra', 'Kolbe', 'Vigga', 'Halm'],
    hail: (form) => `Stand, Brief one. My ${form} is holy and older than your name. Show it what you are.`,
    beaten: 'It has seen you now. That is more than most of the Brief can say.', wander: () => 'Speak softly here. The snow remembers who was loud.',
  },
}

/** Each people who trains, as the list honour is read over. */
export const TRAINER_PEOPLES = Object.keys(PEOPLES)
