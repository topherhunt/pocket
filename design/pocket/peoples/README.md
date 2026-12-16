# Peoples: one sheet each

Each sheet gives a people's body and scale, dress by biome, what they carry, how they move, how they show anger, welcome and grief, their glyph script, their NPC types with each one's job in the systems, and what the engine needs. Lore, stance and settlements are bible §5; the sheets cite it rather than restate it. Concept art: `../art/peoples/`. Anything marked **(proposal)** has not been seen by Topher.

- [Humans](humans.md)
- [Leafkin](leafkin.md)
- [Windsworn](windsworn.md)
- [Mirefolk](mirefolk.md)
- [Bonewardens](bonewardens.md)
- [Rememberers](rememberers.md)
- [Villages](villages.md): the look of every village, human and nonhuman, being redesigned step by step
- [Settlements and dwellings](dwellings.md): where each nonhuman people lives on the island and how its houses look

## Scale, for doors and rooms (proposal)

| People | Standing height | Eye height as met | Door | Skeleton |
|---|---|---|---|---|
| Humans | 1.75 m man, 1.65 m woman | 1.6 m | 2.0 m | human |
| Leafkin | 0.9-1.1 m | 0.9 m | 1.2 m, often a gap under a root | their own (§30, in engine) |
| Windsworn | 2.1-2.3 m | 2.0 m | 2.6 m, and ledges they hop | own legs: talons, reversed ankle |
| Mirefolk | 1.8-1.9 m, tail 1.2 m | 1.7 m | 2.2 m, wide enough to turn a tail | human plus a tail chain (to check) |
| Bonewardens | 2.7-2.9 m | 2.6 m | 3.4 m slab doors | human, scaled |
| Rememberers | 2.1 m upright, 1.6 m as they stoop | 1.5 m | 2.2 m | human plus tentacles (open) |

## Reading a people at a glance

Trust is read off NPCs before any number shows (bible §5), so every people gets three postures the player can tell apart at 20 m without a word: **anger**, **welcome** and **grief**. Each is authored as a clip on that people's skeleton (`tools/creatures/anim/clips/<rig>/`), never retargeted. The sheets name the clips; the human ones go first, since Bonewardens and Rememberers reuse that skeleton and may share clips where the gesture is the same.

## Glyph scripts (proposal)

Only the nonhuman peoples have scripts; humans speak the player's language. Each script fills fixed cells so a revealed word replaces its glyphs in place (bible §5 Languages). Hues are chosen to stay apart from each other and from the UI's own colours.

| People | Script | Hue |
|---|---|---|
| Leafkin | bark-scratch dots and hooks, like grub trails | moss green |
| Windsworn | slanted feather strokes, one stroke per syllable | canyon rust |
| Mirefolk | knotted-cord curls, read like a tally | swamp teal |
| Bonewardens | carved angular runes, the triangles on their doors and staves | frost blue |
| Rememberers | concentric grooves made to be read by touch | the pale violet of their eyes |
