# Workstream: peoples and NPCs

**Goal:** what each of the six peoples looks like, wears, carries and does all day, and the NPC types the world needs from each, ready for the character pipelines.

**Read first:** bible §5 (peoples, settlements, names), §4 (testimony table), §1 (cultures are serious); DESIGN §30 (leafkin, already in engine), §27 (creature pipeline, which also makes people), `tools/characters/` (lofted humanoids for village distance).

**Owns:** `design/pocket/art/peoples/`, `tools/concept/peoples.json`, and a `design/pocket/peoples/` folder for per-people sheets once they exist.

## Deliverables, in order

1. **Concept art per people** (manifest `peoples`): a lineup of each people's NPC types, then single portraits where a type needs one. Bodies first: the nonhumans must not read as humans in costume (§1).
2. **Per-people sheet:** body plan and scale against a human; dress and materials by biome; what they carry; how they move and gesture; how they show anger, welcome and grief, since trust is read off NPCs before any number is shown (§5); their script and hue for the language glyphs (§5 Languages).
3. **NPC type list per people**, each with a job in the systems:
   - Humans: villager, tamer (fights you on the road), enchanter, alchemist, creature handler, innkeeper, fisher, wreck-picker, caravan trader (desert).
   - Leafkin: forager, elder, mushroom priest, trickster.
   - Windsworn: aerie sentinel, elder, falconer.
   - Mirefolk: breeder and egg-keeper, paddock hand, trader.
   - Bonewardens: bone-keeper, gardener, gatekeeper.
   - Rememberers: listener, scholar, the hermit who teaches their tongue.
   - Every people: a **stranded stranger** living among another (§5).
4. **The survivor** from the opening (§7): one human, designed as a character rather than a type.
5. Into the engine via `tools/characters/` (village distance) or §27 (close and animated), per type.

## Done when

Topher has seen and reacted to every people's art, and each people has a sheet and a type list that trust-languages and quests can attach dialogue to.

## Depends on / feeds

- Feeds architecture (scale of doors and rooms), trust-languages (who witnesses what), quests (sponsors, strangers).
- Leafkin already exist (§30); keep their engine look unless Topher asks to change it.

## Open questions

- Bible open question 2: no desert or jungle people of their own. The draft gives the desert to human caravan towns and the jungle to the Mirefolk.
- Rememberers are pure black with glowing eyes (§5), so their silhouette and eyes carry everything: how many eyes, and how do eye colour, brightness or blinking show anger, welcome and grief? In engine, their mesh is tinted black and only the eyes are emissive.
