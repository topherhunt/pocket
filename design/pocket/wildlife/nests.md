# Nests

What a nest looks like. Where one is and how often: [spawn.md](spawn.md); what finding one means: [../systems/eggs.md](../systems/eggs.md). One mesh per creature category, so a nest tells you what kind of creature laid there before you see the egg. Each is open: the egg sits in a bowl you look or lean into, never a burrow or shell to break. The mesh is empty; the family's egg is placed in it, and the nest scaled to the egg (about 3 egg lengths across). Per-family nests are on the wish list ([../maybe-ideas.md](../maybe-ideas.md), Nests per family).

Images: `design/pocket/art/nests-mesh/<id>.jpg` from `tools/concept/nests-mesh.json`; meshes: `tools/nests/mesh.mjs` (TRELLIS, then the §43 remesh to 2000/1000/500 tris on a 512 map) into `tools/creatures/work/nest-<id>/meshes/0-lod<k>.glb`. Shipping them to `public/` waits on the in-engine deliverable that places them. Nest sites are day-seeded and stored nowhere (spawn.md, [renderer.md](renderer.md) "Netplay"): every client derives the same nests from the world seed, the day and the cell.

## Hoards

Half of all nests keep a hoard (`hoardOf`, loot table `nest-hoard`), drawn as a gold cache mound at the nest and picked like any forage spot. Nests move with the day (spawn.md), so a hoard is fixed per day and recorded in `taken` as `hoard<day>`. Nothing lies until the wild creatures' world has loaded.

## Eggs

A nest whose `egg` flag is set (spawn.md) holds one, drawn in the forage draw beside the hoard: as long as its tier (eggs.md), shell-tinted (0xf4efe0), fixed per day and recorded in `taken` as `egg<day>`. `src/pocket/egg-book.js` maps each family to its spot colour (a placeholder from the categories below, with the mammals split into rust predators and moss grazers, and Echowing sky). Every nest, empty or not, is drawn as a flat bowl in the same draw, radius `max(1.5 * egg length, 0.55 m)`, tinted with the family's spot colour and not pickable, so a 12 cm egg's nest still reads at 6-8 m. A guarded nest's egg cannot be picked while its parent (group member 0) stands; once the parent is tamed, fainted or removed, it can. Taking an unguarded nest's egg turns the nearest awake members of that family on her if its reaction is Hunt, Rage or Siege.

## Categories

| Id | Nest | Families |
|---|---|---|
| bird | Woven twig cup lined with down, a few gold-tipped feathers | Bladewing, Stumpowl, Reedpiper, Blossomlance, Sunwake, Strider, Gyreking, Galecrest, Paddlebill |
| mammal | Straw den-bed under a half-hood, fur-lined, blue moonflowers | Bowerstag, Bristleback, Greymane, Weirwright, Thistlehog, Grovebearer, Sedgeback, Nightpelt, Gravelfist, Bloomsloth, Cinderfox, Saltdromad, Mirajack, Ironhorn, Echowing, Ochrelynx, Cinderhound, Shardback, Peakstalker, Rimehorn, Whiteout, Drifthare, Rimebear, Hoarfather, Hollowstalker, Deepdelver |
| reptile | Sandy scrape ringed by banded stones, one carved with a rune | Morrowmaw, Greatcoil, Gorgemaw, Fallback, Thornmaw, Wellshell, Kilnback, Emberkite, Dustcoil, Cliffscuttle |
| amphibian | Cup of glossy red-veined leaves lined with wet moss | Lanternmaw, Dirgetoad, Cinderbog, Jewelback, Kitefrog, Deepolm |
| aquatic | Dished bed of pale pebbles ringed by slate, teal shells | Murkeel, Sandray, Floeseal, Grottoclaw, Undertow, Glintshoal, Pebblefin |
| insect | Open cup of papery comb, a rim of hex cells | Foxmoth, Emberwick, Sapweaver, Rootcrawler, Bogcrusher, Fevercloud, Skimmerstrider, Fogwing, Tuskbeetle, Cutterswarm, Dunemaw, Glassclaw, Sunscarab, Pitmaw, Rimeworm, Lumenmoth, Abyssweaver |
| fungal | Bracket mushrooms cupped into a shelf, glowing spots | Puffcap, Gulletbloom, Peatling, Strangler, Mycelid, Rimecap |
| mineral | Split geode, amethyst and quartz points round the rim | Geodeback, Hoodoo, Dustdevil, Glacite, Icewisp, Lightdrinker, Dripfang, Chimeworm |

Lastwarden, the final boss, has no nest.

## Open questions

- **Every family lays.** Topher's ruling (2026-10-21); the roster's Egg column still says "live young" for 22 families (the mammals above but Grovebearer, Shardback, Whiteout, Hoarfather and Hollowstalker; and Fallback). Their eggs and nest grounds wait on the creatures stream rewriting those Egg entries, after which `habitat.js` gives them a `nest`.
- **Loose fits.** Crab, centipede and worm families are insect nests, the ray and crayfish aquatic, Shardback (pangolin) mammal, Rimecap (snail) fungal. Good enough until per-family nests.
