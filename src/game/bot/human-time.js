// What the bot's instant choices would cost a person, in seconds: the sim spends these on the game clock, so its minutes are human minutes and dusk and dawn fall where a player would meet them (design/pocket/systems/playtest-sim.md, Human time). Estimates, not measurements: retune when a playtest gives real ones.

export const WALK_MPS = 3

export const HUMAN = {
  open: 4, // a fight's staging and first look
  close: 5, // the win or loss panel, read and dismissed
  levelUp: 3, // each level gained, on top
  decide: 4, // choosing for one of her creatures, each round
  firstLook: 4, // once a fight, sizing up who she faces
  act: 2, // one combatant's action on screen
  tame: 6, // the kneel and its result
  flee: 3, // the chase
  bed: 8,
  shop: 20,
  buy: 3,
  brew: 10,
  hail: 8, // a trainer's call read and answered
  talk: 20, // a conversation with its reply read
}

/** Seconds one fight round takes: she decides for `mine` creatures and all `acting` combatants play out. */
export const roundSeconds = (mine, acting) => HUMAN.decide * mine + HUMAN.act * acting
