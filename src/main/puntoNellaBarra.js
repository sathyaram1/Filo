// Da un punto dello schermo alla barra delle schede: l'unico posto dove si fa questo conto, e il clic ripetuto lì.
// Lo usano il puntatore fuori dal documento della barra (#428), il bordo del menu (#2382) e la cornice (#3059).

'use strict';

// Coordinate CSS della barra da un punto dello schermo in DIP.
function nellaBarra(dip, win) {
  if (!dip || !Number.isFinite(dip.x) || !Number.isFinite(dip.y) || !win || win.isDestroyed()) return null;
  const c = win.getContentBounds();
  const z = win.webContents.getZoomFactor() || 1;
  return { x: (dip.x - c.x) / z, y: (dip.y - c.y) / z };
}

function copertaDaUnaVista(win, x, y) {
  try {
    return win.contentView.children.some((v) => {
      if (typeof v.getVisible === 'function' && !v.getVisible()) return false;
      const r = v.getBounds();
      return r.width > 0 && r.height > 0 && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
    });
  } catch (_) { return true; }
}

// Sopra una pagina no: un clic vero dato a un sito è un gesto regalato
// (patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md).
function ripetiClic(win, dip, { button = 'left', clickCount = 1 } = {}) {
  const p = nellaBarra(dip, win);
  if (!p) return false;
  // sendInputEvent vuole i punti della vista, prima dello zoom.
  const z = win.webContents.getZoomFactor() || 1;
  const x = Math.round(p.x * z);
  const y = Math.round(p.y * z);
  const c = win.getContentBounds();
  if (x < 0 || y < 0 || x >= c.width || y >= c.height || copertaDaUnaVista(win, x, y)) return false;
  const wc = win.webContents;
  try {
    wc.sendInputEvent({ type: 'mouseMove', x, y });
    wc.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount });
    wc.sendInputEvent({ type: 'mouseUp', x, y, button, clickCount });
  } catch (_) { return false; }
  return true;
}

module.exports = { nellaBarra, ripetiClic };
