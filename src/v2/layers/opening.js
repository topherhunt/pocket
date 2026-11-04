// The island's opening cove (bible §7; quests/opening.md beat 1): on the shingle of the windward (west-facing) forest coast, its nearest town a forest one a shore walk away.
export const OPENING = {
  biome: 'forest',
  // Metres inland of the coastline: above the tideline, on the shingle.
  coast: [8, 30],
  // Metres to the first village, whose walk is the opening's 10-15 minutes. The near bound is 600, not 1000, while the 1024 m jitter rung is off (island.js JITTER): that coast sits too close to the forest villages. Restore it with the rung.
  village: [600, 1500],
  // How far the coast's inland normal must point east, the westerly's lee.
  windward: 0.5,
  slope: 0.25,
  // Metres no cave mouth or building comes within, for the wreck and its spilled cargo.
  clear: 60,
}
