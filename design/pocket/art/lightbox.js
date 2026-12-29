// Clicking a picture on a concept-art page opens it over the page; a click or Escape closes it, and the page never moves.
// Modified clicks keep the browser's own behaviour, such as opening a new tab. Pages load it as a classic script so that they also work straight from disk.
{
  let overlay = null
  const close = () => { overlay.remove(); overlay = null }
  addEventListener('click', (e) => {
    if (overlay) { e.preventDefault(); e.stopPropagation(); close(); return }
    if (e.metaKey || e.ctrlKey || e.shiftKey || !e.target.matches('figure img, .view img')) return
    e.preventDefault()
    overlay = Object.assign(document.createElement('div'), { className: 'lightbox qa-lightbox' })
    overlay.style.cssText = 'position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; background: rgba(0, 0, 0, .9); cursor: zoom-out'
    const img = Object.assign(new Image(), { src: e.target.src })
    img.style.cssText = 'width: 100vw; height: 100vh; object-fit: contain'
    overlay.append(img)
    document.body.append(overlay)
  }, true)
  addEventListener('keydown', (e) => { if (overlay && e.key === 'Escape') close() })
}
