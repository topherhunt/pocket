# Terrain v14: layer 4 as a deform brush

v14 keeps v13's layers 1 to 3 (macro, land, coast) and replaces layer 4 with the deform brush Topher agreed in `00-requirements.md` "v13 reviewed". It adds buttes to the canyon. Code: `src/v14/` (`sculpt.js` is layer 4), `scripts/v14-bake.mjs`, `v14.html`.

## Layer 4: sculpt

`buildSculpt` analyses the coast layer's land once, at bake time, on a 4 m lattice, and writes `sculpt.bin`. `makeSculpt` reads it back as the ground `G(x, z)`, which the plan uses for the rooms and joined layers. G starts from the coast land. It only lowers ground, except for a fill of at most 0.8 m when flattening a room, and fills under path beds where a bed runs above the land.

- **Rooms.** Walkable ground has slope under 25 degrees and is closed and then opened by one cell. Pieces of it smaller than 1500 m² are dropped. Each piece is split into rooms about 100 m across, grown from jittered-lattice centres. A room is the land gently flattened toward its own blur: `D = -0.55 * (h - blur)`, clamped to -3..+0.8 m. It keeps its roll and never becomes a plane. Swamp is left alone.
- **Paths.** A multi-source Dijkstra runs from the room centres over a 16-connected lattice. A step's cost grows with the square of its grade past 0.2 and with steep land. In the canyon, land over 45 degrees costs 25 times as much, so paths keep to tops and slot floors and never climb a mesa. Each room is linked to its neighbours by a minimum spanning tree. A loop is added where a link costs at most 400, the way round is over 3 times the link plus 150, and no other loop lies within 250 m. Each line is traced back to both room centres and has its corners cut. Its bed is graded to at most 0.3 and leans into the cross-slope, with a half width of 1 to 3 m that wanders.
- **Path falloff.** Every path within 16 m cuts its own falloff. Where its bed lies less than about 1.5 m under the land the falloff is a bank at 25 degrees. Where the bed lies 4 m or more under the land it is a rock cut at 72 degrees whose lip wanders. Where the bed is above the land it is a fill at 0.7.
- **Rock steps.** Land between 25 and about 50 degrees that is neither room nor path becomes broken rock steps. The step height is 5 to 11 m, and each tread keeps 0.3 of the fall. Every 18 m block sets its stair off on its own, and steps cover only about half of that band, in patches, so risers never run far on a level line. Steps under about 5 m fall within one or two 4 m tile samples and read as painted stripes. Per-biome weights are in `STEPW`; the canyon and the swamp get none.
- **Cliffs.** `cliffAt` is the land's own slope over about 45 degrees. `field.js` lays crags and blocks there, away from paths. The crags are keyed on the land rather than the built ground, so that step risers do not get crags on every tread.

Seed 1 gives 372 rooms in 57 pieces and 385 paths (28 of them loops), about 41 km in all. 70% of the 5.0 km² of land is walkable. The analysis takes about 4 s, `G` costs about 5.5 µs, and `sculpt.bin` is 4.3 MB.

## Canyon buttes (layer 2)

`world.js` `butte` grows mesas out of the canyon's tablelands, like the jungle's pillars but larger. They sit on a 120 m cell lattice, domain-warped by 20 m, and about 70% of cells carry one.

- **Shape.** A butte is 16 to 36 m in radius, with a lumpy outline. Its flat top stands 26 to 62 m over the guide at its site. Its wall is a 4:1 cliff of at most 30 m (`CLIFF[1]`, the canyon cliff limit), over a 1.3 talus.
- **Tiers and lobes.** Half of the buttes carry a narrower tier 14 to 30 m higher on top. Half have a lower lobe grown into their side.
- **Fading.** Buttes fade out within about 80 m of the patch edge and 110 m of the sea. Each comes down 6 m short of its cell border, so a border never cuts one off in a straight wall.

The tablelands' steps were raised from 24 to 34 m apart, and their cliffs from 9-28 to 16-30 m.

## Not built yet

- **Joined layer.** Bridges and ladders only where each side reaches 5+ rooms, a pit gets a ramp cut or a fill, and a heightfield walk gate. Joined bakes the same as rooms for now.
- **Unlinked butte tops.** A butte's top is a room that no path reaches. It becomes a bridge or ladder end once the joined layer exists.
- **Dead code.** `plan.js` still holds v13's room carver, which the sculpted layers skip.
