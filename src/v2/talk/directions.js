// Townsfolk giving directions (design/pocket/systems/town-names.md, Directions): a route from layers/routes.js `RoadRoutes.plan` said as the road out, each fork and the side the trail leaves on. Pure text; PocketHost decides who says it and when. Three-free.

// What each kind of place is called in a sentence, and what a speaker says of it first.
const PLACE = {
  labyrinth: { path: 'labyrinth path', intro: ['There is an old maze out that way nobody has emptied yet.', 'Folk say there is a maze out there that still holds its treasure.', 'Have you heard of the maze beyond the town? Nobody has taken what it keeps.'] },
  hermit: { path: 'hermit\'s footpath', intro: ['A hermit keeps a hut well off the roads.', 'There is a hermit out there who keeps to himself.', 'An old recluse lives off the road, and he knows more than he says.'] },
}

/** The exit clause with its point target, `{ exit, turns, side, metres, dest }` from RoadRoutes.plan and `names` the town names by index: `{ text, toward }`. `roll` picks the intro and the wording. */
export function directions(plan, names, roll) {
  const place = PLACE[plan.dest.kind]
  const intro = place.intro[roll % place.intro.length]
  const turns = plan.turns.map((t) => `take the ${t.dir} road${t.town === null ? '' : ` toward ${names[t.town]}`}`)
  const out = `head out of town to the ${plan.exit.dir}`
  const pace = `about ${plan.metres} paces on`
  const tail = `the ${place.path} will be on your ${plan.side}, ${pace}`
  const way = turns.length === 0 ? `${out} and follow the road, and ${tail}` : `${out}, then ${turns.join(', then ')}, and ${tail}`
  return { text: `${intro} ${way[0].toUpperCase()}${way.slice(1)}.`, toward: { x: plan.exit.x, z: plan.exit.z, label: `the ${plan.exit.dir} road` } }
}
