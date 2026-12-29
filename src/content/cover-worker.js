// Works out squares of cover off the page's thread. It is sent the looks once, as `{ looks }`, then `{ id, brief }` for each square (cover-brief.js), and answers each with `{ id, list }`.
import { squareFrom } from './cover-brief.js'

let looks = null
self.onmessage = ({ data }) => {
  if (data.looks) { looks = data.looks; return }
  const list = squareFrom(data.brief, looks)
  self.postMessage({ id: data.id, list }, [list.buffer])
}
