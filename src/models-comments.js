// Review comments in models.html and the concept sheets: one per asset or clip, kept in localStorage under the page's
// <html data-comments> key and copied out as JSON for a session to act on.

const KEY = document.documentElement.dataset.comments
if (!KEY) throw new Error('models-comments: the page sets no <html data-comments> key')
const ICON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 4h16v11H9l-5 4z"/></svg>'

// Read afresh every time, so two open tabs never overwrite each other's comments.
const read = () => JSON.parse(localStorage.getItem(KEY) ?? '{}')
// Comments kept per LOD, under asset|clip|lod, join the one comment of their asset or clip.
{
  const kept = {}
  for (const [k, { lod, ...c }] of Object.entries(read())) {
    const key = keyOf(c)
    kept[key] = kept[key] && k !== key ? { ...kept[key], text: `${kept[key].text}\n\n${c.text}` } : c
  }
  localStorage.setItem(KEY, JSON.stringify(kept))
}
const holders = new WeakMap() // a button that stands for others too -> which comments are theirs
const copyButtons = document.querySelectorAll('.qa-copy-comments')

function keyOf(on) { return `${on.asset}|${on.clip ?? ''}` }

function refresh() {
  const all = read(), n = Object.keys(all).length
  for (const b of copyButtons) { b.textContent = `Copy comments (${n})`; b.disabled = n === 0 }
  for (const b of document.querySelectorAll('.comment-btn')) mark(b, all)
}

function mark(button, all) {
  const c = all[button.dataset.key], holds = holders.get(button), inside = !c && holds ? Object.values(all).filter(holds) : []
  button.classList.toggle('has-comment', !!c)
  button.classList.toggle('has-inner', inside.length > 0)
  button.title = c ? c.text : inside.length ? inside.map((i) => `${i.clip}: ${i.text}`).join('\n\n') : `Comment on ${button.dataset.what}`
}

function write(all) {
  localStorage.setItem(KEY, JSON.stringify(all))
  refresh()
}

async function copyAll() {
  const all = read(), n = Object.keys(all).length
  try { await navigator.clipboard.writeText(JSON.stringify(Object.values(all), null, 2)) } catch (err) {
    alert(`The comments were not copied: ${err.message}`)
    throw err
  }
  if (!confirm(`Copied ${n} comment${n === 1 ? '' : 's'} as JSON. Clear ${n === 1 ? 'it' : 'them'} here too?`)) return
  for (const p of document.querySelectorAll('.comment-panel')) p.remove()
  const now = read()
  for (const k of Object.keys(all)) if (now[k]?.at === all[k].at) delete now[k]
  write(now)
}
for (const b of copyButtons) b.addEventListener('click', copyAll)

/** The comment button for a `.view`'s corner. `on` is what the comment is about, { asset, clip? }; `what` names it to the reader. With `holds`, it is half filled while it has no comment of its own but some comment passes `holds`. */
export function commentButton(on, what, holds) {
  const key = keyOf(on)
  const button = document.createElement('button')
  button.className = 'comment-btn qa-comment'
  button.innerHTML = ICON
  Object.assign(button.dataset, { key, what })
  if (holds) holders.set(button, holds)
  mark(button, read())
  button.addEventListener('click', () => {
    const open = button.parentElement.querySelector('.comment-panel')
    if (open) return open.remove()
    const panel = commentPanel(key, on, what), text = panel.querySelector('textarea')
    button.after(panel)
    text.focus()
    text.setSelectionRange(text.value.length, text.value.length)
  })
  keepIn(button)
  return button
}

function commentPanel(key, on, what) {
  const panel = document.createElement('div')
  panel.className = 'comment-panel'
  const text = document.createElement('textarea')
  text.className = 'qa-comment-text'
  text.placeholder = `Comment on ${what}`
  text.value = read()[key]?.text ?? ''
  const done = document.createElement('button')
  done.className = 'qa-comment-done'
  done.textContent = 'Done'
  panel.append(text, done)
  text.addEventListener('input', () => {
    const all = read(), t = text.value.trim()
    if (t) all[key] = { ...on, text: t, at: new Date().toISOString() }
    else delete all[key]
    write(all)
  })
  text.addEventListener('keydown', (e) => {
    e.stopPropagation()
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) panel.remove()
  })
  done.addEventListener('click', () => panel.remove())
  keepIn(panel)
  return panel
}

// A tile opens on a click and a detail view turns, zooms and resets on the rest, so none of these may leave the comment.
function keepIn(el) {
  for (const type of ['click', 'dblclick', 'pointerdown', 'wheel']) el.addEventListener(type, (e) => e.stopPropagation())
}

refresh()
