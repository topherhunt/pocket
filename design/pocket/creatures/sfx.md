# Creature sound effects

Every one of the 150 roster forms has a hero clip (its call, cry or roar) and one or two shared clips chosen by anatomy. The sounds are ElevenLabs sound-generation output, trimmed and normalised by ffmpeg into `public/sounds/creatures/`.

## Files

- `tools/sfx/manifest.json` holds the prompts. `shared` is the 34 anatomy sounds (wing flaps, scuttles, hoof stamps, splashes, bites, faint thuds, and so on). `creatures` maps each roster id (the lowercased stage name, as in `tools/concept/mesh-sources.json`) to its `hero` prompt and its `shared` ids.
- `tools/sfx/generate.mjs` makes the raw mp3s in `tools/sfx/work/` (gitignored). Heroes are `<id>.mp3`, shared clips `shared-<id>.mp3`. It never re-fetches an existing file.
- `tools/sfx/spend.jsonl` is the spend ledger, one `{id, credits}` row per paid call, written before the audio is saved.
- `tools/sfx/postprocess.mjs` writes `public/sounds/creatures/*.mp3` (mono, 64 kbps, loudnorm to -16 LUFS, leading and trailing silence trimmed) and `public/sounds/creatures/index.json`.
- `scripts/check-creature-sfx.mjs` is the gate: every roster form has a non-empty hero clip, every shared clip the index names exists, and the folder is under 6 MB.

## Regenerating

    node tools/sfx/generate.mjs --dry    # count missing files and estimated credits; no calls
    node tools/sfx/generate.mjs          # paid: stops before the 20,000-credit cap
    node tools/sfx/postprocess.mjs
    node scripts/check-creature-sfx.mjs

Generation runs three calls at a time and retries once on 429 or 5xx. The prompt text in the manifest is the sound alone; `generate.mjs` appends the shared "close-mic'd, isolated, no background, no music" clause. Editing a prompt does not regenerate its clip: delete the work file first.

## Cost

The dry run estimates about 3,000 credits for all 184 clips (302 s of audio at 10 credits per second). The estimate is the brief's rate, not a quoted price; the real charge is whatever the `character-cost` header reports, and that is what `spend.jsonl` records.

## Checks

postprocess.mjs rejects a clip shorter than 0.2 s or longer than 3 s, or one whose peak is at or below -30 dB. A rejected clip is regenerated once by deleting its work file and rerunning generate.mjs.
