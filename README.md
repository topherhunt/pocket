# Pocket

**You wake on a beach, in the wreck of your ship, holding a talisman that isn't yours. Inside it is a creature that just lost its person. Inland, past the dark wall of the forest, a snow-capped mountain stands over everything.**

![Green hills and dunes above a blue bay, with red mesas, grey cliffs and a snowy massif across the water](docs/screenshot-v11a-terrain.jpg)

Pocket is an open-world, co-op Pokemoid for WebVR: a creature-taming RPG you play on foot, in a headset, in the browser, with a friend beside you. There is nothing to install. It is being built for the Meta Quest 2 and also runs on a desktop.

The island is old and enormous, and the creatures were here first.

- **An island to get lost on.** Forest, swamp, jungle, desert, canyon and snow share one continuous island, with caverns running beneath them all. What you can see, you can try to reach. The way there is rarely the way it looks.
- **150 quirky creatures to fight and  befriend.** A six-legged elk with a blossoming tree for antlers. A moth with the face of a fox. A crab hauling a ruined stone tower through the bog. They hunt, nest, migrate and defend their young.
- **Respect, not just capture.** A creature joins you because of how you fought it and how you treat it. Fights are turn by turn, decided by preparation and judgment across nine elements whose matchups you can reason out: water puts out fire, roots split rock, wind scatters spores.
- **Bring a friend.** You share one world and see the same creatures doing the same things. Walk up to your friend's fight and join it. Your assistance might tip the odds... or the noise might draw something else out of the trees.
- **Six peoples, each with their own culture, values, and reasons to distrust you.** The Windsworn think sealing a creature into a Pocket is slavery. The Mirefolk think mercy is weakness. The leafkin would like to know what's in your bag. Each has its own language to learn, and each remembers who you walked in with.
- **A door at the summit.** Something red and black is seeping up through the island and turning its creatures wrong. Everyone has a theory. Everyone is holding one true piece of the answer.

## Where it stands

Pocket is in active development and isn't ready to play through yet. Everything above describes the game being built; this is what exists today.

| Piece | State |
| --- | --- |
| The main story | Playable in a rough form. An automated player can get from the wreck to the Vault; balance, pacing and many quests are still to come |
| Creatures | 149 of the 150 forms are modelled, animated and in the game |
| Co-op | Shared creatures and joinable wild fights pass their automated tests. Joining trainer fights isn't built |
| The island | Being resculpted. The screenshot is the new terrain in its own viewer; the game still runs on an earlier island |
| Quest 2 performance | The tuning pass for the new game client hasn't started |

The story, peoples, creatures and rules live in the [world bible](design/pocket/README.md). It contains spoilers.

## Getting started

You need Node.js 22 or later and npm.

```sh
git clone <this repo>
cd pocket-game
npm install
npm start
```

The first `npm start` bakes the island, which takes about 6 minutes and about 350 MB of disk. Later starts take a few seconds unless the world's sources changed. It serves plain HTTP on `localhost:6271`, which other machines on the network can't reach.

- **Desktop:** open `http://localhost:6271/`.
- **Quest, over USB:** enable developer mode, run `adb reverse tcp:6271 tcp:6271`, open `http://localhost:6271` in Quest Browser and press Enter VR.
- **Quest, deployed:** open the deployed page in Quest Browser and press Enter VR.

| Action | Desktop | Quest |
| --- | --- | --- |
| Move | WASD or arrow keys | Left stick |
| Look, turn | Drag the mouse | Your head; right stick to turn |
| Teleport | Hold `T` to aim, release to go | Hold the right stick forward to aim, release to go |
| Choose in a panel | `1` to `9`, or `E` for the first option | Point and pull the right trigger |
| Gather what's in reach | `E` | Right trigger |
| Tend your creatures | `C` | Choose them in a panel |
| Fly over the island | Space to take off and rise, Shift to descend, double-tap Space to land | Desktop only |

### Playing together locally

```sh
npm install --prefix server   # once
npm run relay                 # in one terminal
npm start                     # in another
```

Then open `http://localhost:6271/?room=beach&relay=ws://localhost:3004/ws` in each browser. Any room name works, and everyone with the same name shares a world. For a headset, also run `adb reverse tcp:3004 tcp:3004`.

### Seeing the new terrain

```sh
node scripts/v11-bake.mjs coast 1 coast
```

With the dev server running, open `http://localhost:6271/v11?w=coast`. This is the current build of the terrain, a revision later than the one in the screenshot.

### Everyday commands

| Command | What it does |
| --- | --- |
| `npm start`, `npm run dev` | Bake the island if it's stale, then serve on `localhost:6271` |
| `npm run build` | Production build into `dist/`. Run it after every code change to confirm nothing broke |
| `npm run preview` | Serve the built `dist/` |
| `npm run check` | The main gate suite: roughly 130 headless Node scripts |
| `npm run check-game` | The gates for the game client |
| `npm run check-<name>` | A single gate, for the ones with a shortcut (`check-net`, `check-weather`, `check-towns`, ...); otherwise `node scripts/check-<name>.mjs` |
| `npm run relay` | Start the multiplayer relay on port 3004 |
| `npm run deploy` | Bake, build and publish to the VPS |

A few gates (terrain, sim, village, roads) assert wall-clock timings and can flake on a loaded machine. Re-run a red one alone before assuming a regression.

## How it's built

WebXR, three.js and WebGL2, deployed as static files plus a small WebSocket relay. The island is baked ahead of time and streamed in tiles. The relay passes messages between players and puts shared fights in order; each client works out the results for itself.

Four constraints decide arguments (full text in [`DESIGN.md`](DESIGN.md)):

1. **Quest 2 is the only target.** It is both the budget and the measurement device. Stronger hardware is a quality multiplier in `src/budget.js`, never a parallel plan.
2. **Draw calls are the limit, more than triangles.** A frame aims for about 350k triangles, and anything repeated is instanced. See [`design/05-rendering.md`](design/05-rendering.md).
3. **The simulation imports no three.js.** The game's rules and state run in plain Node, so gates and the automated player can exercise them without a browser.
4. **Nothing counts as done until a gate script asserts it.** A gate that cannot fail is not a gate; see [`design/lessons.md`](design/lessons.md).

## Where things live

| Path | What is there |
| --- | --- |
| `src/game/` | The game client served at `/`: boot, VR and desktop input, world streaming, play, networking, the automated player |
| `src/pocket/` | The rules: elements, combat, respect, taming, eggs, evolution, trust, languages, quests |
| `src/v5/`, `src/world/` | The island the game runs on today, and the format it is baked into |
| `src/v11/` | The new terrain, viewed at `/v11`. Earlier versions stay runnable beside it |
| `src/v2/`, `src/sim/` | Systems carried over from Aurora, the engine Pocket grew out of |
| `src/budget.js` | The triangle and draw-call budget, and the quality multiplier |
| `scripts/` | The `check-*` gates, bakes, probes and `trace-report.mjs` |
| `tools/` | Offline asset pipelines: creatures, peoples, props, trees, buildings, music, voice |
| `server/` | The WebSocket relay |
| `devops/` | VPS deploy scripts (Caddy, systemd, rsync); see [`devops/README.md`](devops/README.md) |
| `design/` | The design docs. The game itself is in [`design/pocket/`](design/pocket/README.md) |
| `public/` | Shipped assets, and the baked islands (gitignored) |
| `tmp/` | Gitignored scratch space for probes and source assets |

### Bench pages

Every `.html` file at the repo root other than `index.html` is a page of its own, for judging one thing the game can't show well: twenty seeds of a tree side by side, a shader on an empty sky, a whole island from the air. Drop a file in and it is live at `/<name>` with no config. Start with `/assets`, which shows every creature, person and prop. Others include `/gen-rock`, `/gen-building`, `/gen-grass`, `/map` and `/test-aurora`. The catalogue is in [`design/17-workflow.md`](design/17-workflow.md).

Several generator benches call paid services through dev-server endpoints, and need keys in a gitignored `.env` at the repo root:

```sh
OPENROUTER_API_KEY=...   # image generation (character sheets, creature and prop candidates)
TRIPO_API_KEY=...        # image-to-3D (creatures, trees, props)
```

The game needs neither key. These benches spend real money per click, and they do not work from a static build.

### Optional tooling

- **Blender** for `npm run props` and `npm run props:layers`. It is found on `PATH`, or at `/Applications/Blender.app/Contents/MacOS/Blender`, or via the `BLENDER` environment variable.
- **A VPS** for deployment: copy `devops/deploy.env.example` to `devops/deploy.env`, fill it in, then run `bash devops/host-setup.sh` (once per host), `bash devops/provision.sh` (once per app) and `npm run deploy`.

## Working on it

[`AGENTS.md`](AGENTS.md) holds the working rules, for people and for coding agents. The quickest way to get oriented is to run `claude` in the repo root and ask it something like "how does taming work?" or "add a gate for X".

There are two sets of design docs, and both are indexes, so load the one or two files you need rather than the folder:

- **The game:** [`design/pocket/README.md`](design/pocket/README.md). [`00-requirements.md`](design/pocket/00-requirements.md) holds every ruling and wins over any other doc there.
- **The engine:** [`DESIGN.md`](DESIGN.md). Source comments cite `DESIGN.md §N`, where `§N` resolves to `design/NN-*.md`. Read [`design/lessons.md`](design/lessons.md) for the failure modes this project keeps re-learning.

Docs hold current truth: when a fact changes, rewrite the sentence that is wrong rather than appending a note. Work that was built, measured and reverted is recorded in `design/history/`.

## License

No license has been chosen yet.
