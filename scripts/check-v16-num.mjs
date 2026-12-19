// The v16 island is built twice, by the bake in node and by the browser near the camera, so everything it is made from must come out the same to the last bit in both: no Math function that engines round their own way (src/v16/num.js has the replacements).
//
//   node scripts/check-v16-num.mjs
import { readFileSync } from 'node:fs'

const LOOSE = /Math\.(?:a?sinh?|a?cosh?|a?tanh?|atan2|expm?1?|log(?:2|10|1p)?|cbrt|pow|random)\b|\*\*\s*(?:\d*\.\d+|[a-zA-Z(])/
let bad = 0
for (const f of ['plan', 'world', 'rivers', 'column', 'field', 'noise', 'num', 'nets', 'tile', 'paint']) {
  readFileSync(`src/v16/${f}.js`, 'utf8').split('\n').forEach((line, i) => {
    const hit = line.replace(/(^|\s)\/\/.*|^\s*\/\*\*.*|^\s*\*.*/, '').match(LOOSE)
    if (hit) { bad++; console.log(`  FAIL  src/v16/${f}.js:${i + 1}: ${hit[0]}`) }
  })
}
console.log(bad ? `${bad} calls an engine may round its own way` : 'ok: v16 is built from arithmetic every engine agrees on')
process.exit(bad ? 1 : 0)
