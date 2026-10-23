// The item icon atlas (public/items/atlas.jpg, packed by tools/items/atlas.mjs): 64 px cells in the catalog's order, cell order in atlas.json. Loads once; draw() paints nothing until the image lands, and `onLoad` says when to redraw.

export class ItemIcons {
  constructor(onLoad) {
    this.cells = null
    this.image = null
    this.onLoad = onLoad
    this.load()
  }

  async load() {
    const meta = await (await fetch('/items/atlas.json')).json()
    const image = new Image()
    image.src = '/items/atlas.jpg'
    await image.decode()
    this.cells = { size: meta.cell, cols: meta.cols, at: new Map(meta.ids.map((id, i) => [id, i])) }
    this.image = image
    this.onLoad()
  }

  /** The icon of item `id` drawn `size` px square at (x, y) of `ctx`; false while the atlas is still loading. */
  draw(ctx, id, x, y, size) {
    if (this.cells === null) return false
    const i = this.cells.at.get(id)
    if (i === undefined) throw new Error(`ItemIcons: no icon for ${id}`)
    const c = this.cells.size
    ctx.drawImage(this.image, (i % this.cells.cols) * c, Math.floor(i / this.cells.cols) * c, c, c, x, y, size, size)
    return true
  }
}
