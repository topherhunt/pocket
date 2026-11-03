// The six biome classes in the order every grid and graph numbers them. Three-free; the v3 generator classifies into them (src/v3/biomes.js) and the game reads them without importing the generator.
export const BIOMES = [
  // Linear RGB on the scale chunk-mesh-v2's palette uses (its grass is 0.048, 0.088, 0.03): the flat ground colour of each class until its props exist to tell it apart.
  { id: 'snow', name: 'snow', colour: [0.150, 0.160, 0.170], map: [196, 206, 214] },
  { id: 'forest', name: 'forest', colour: [0.038, 0.084, 0.026], map: [56, 112, 48] },
  { id: 'jungle', name: 'jungle', colour: [0.018, 0.072, 0.020], map: [20, 90, 40] },
  { id: 'swamp', name: 'swamp', colour: [0.048, 0.062, 0.032], map: [86, 96, 56] },
  { id: 'canyon', name: 'canyon', colour: [0.140, 0.068, 0.034], map: [176, 96, 52] },
  { id: 'desert', name: 'desert', colour: [0.420, 0.335, 0.175], map: [222, 198, 130] },
]
