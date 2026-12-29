// Bakes the survey of v19's land into public/world-v19/survey.bin, and the human villages' trial sites into villages.json: node scripts/bake-survey.mjs, about 25 s, after a v19 rebake. Design: design/pocket/27-placing-content.md "The survey".
import { renameSync, writeFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { encodeSurvey } from '../src/content/survey.js'
import { groundPacks } from './lib/content-placement.mjs'
import { surveyLand } from './lib/land-survey.mjs'
import { siteVillages } from './lib/village-sites.mjs'

const packs = groundPacks(), survey = surveyLand(packs), villages = siteVillages(survey)
const write = (name, out, what) => { const path = `public/world-v19/${name}`; writeFileSync(`${path}.part`, out); renameSync(`${path}.part`, path); console.log(`${path}: ${what}, ${(out.length / 1024).toFixed(0)} KB`) }
write('survey.bin', deflateRawSync(encodeSurvey(survey.planes), { level: 9 }), `${survey.graph.rooms.length} rooms`)
write('villages.json', JSON.stringify({ stamps: Object.fromEntries(packs.map((p) => [p.name, p.stamp])), villages }), `${villages.length} human villages`)
for (const v of villages) console.log(`  ${v.id.padEnd(16)} s${v.sector}  ${v.x},${v.z}  ${v.ground} m2 of building ground, ${v.sea} m to the sea, ${v.walk} m from the start; nearest ${v.next.join(' ')} m, on foot ${v.onFoot.join(' ')} m`)
