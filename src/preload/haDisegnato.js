// Il documento ha già messo qualcosa a schermo? Lo chiede page-preload.js a ogni gesto: prima, il clic è per la pagina di
// prima (#3423.1). Regole: patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md.
'use strict';

// Oltre, il main non aspetta più (PAGINA_DI_PRIMA_TENUTA_MS in services/permessiPagine.js): non c'è niente da guardare.
const FINO_A_MS = 6000;
// Un riquadro no: chi ci clicca dentro lo riferisce il preload di quel riquadro, che guarda il suo documento.
const SI_VEDONO_DA_SOLI = new Set(['canvas', 'video', 'svg', 'object', 'embed', 'input', 'button', 'select', 'textarea', 'progress', 'meter', 'hr']);

// Un fondo bianco è uguale al foglio vuoto: chi guarda non vede ancora la pagina.
function siVedeIlColore(colore) {
  const [r, g, b, a = 1] = (String(colore).match(/[\d.]+/g) || []).map(Number);
  return a > 0 && Math.min(r, g, b) < 250;
}

function siVede(el, win) {
  if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  const r = el.getBoundingClientRect();
  const nome = el.localName;
  const radice = nome === 'html' || nome === 'body';
  if (!radice && (!(r.width > 0 && r.height > 0) || r.bottom <= 0 || r.right <= 0 || r.top >= win.innerHeight || r.left >= win.innerWidth)) return false;
  if (SI_VEDONO_DA_SOLI.has(nome)) return nome !== 'input' || el.type !== 'hidden';
  if (nome === 'img') return el.naturalWidth > 0;
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.data)) return true;
  const s = win.getComputedStyle(el);
  if (siVedeIlColore(s.backgroundColor) || s.backgroundImage !== 'none') return true;
  return ['Top', 'Left'].some((lato) => parseFloat(s[`border${lato}Width`]) > 0 && siVedeIlColore(s[`border${lato}Color`]));
}

function qualcosaInVista(radice, win) {
  if (!radice) return false;
  const passi = win.document.createTreeWalker(radice, 1);
  for (let el = radice.nodeType === 1 ? radice : passi.nextNode(); el; el = passi.nextNode()) {
    if (siVede(el, win) || (el.shadowRoot && qualcosaInVista(el.shadowRoot, win))) return true;
  }
  return false;
}

// `requestAnimationFrame` parte solo quando Chromium può disegnare (c'è un corpo, i fogli di stile sono arrivati). Le voci
// `paint` da sole non bastano: dove lo schermo non conferma i fotogrammi arrivano tardi o mai.
function haDisegnato(win) {
  const nato = Date.now();
  let fotogramma = false;
  let gia = false;
  win.requestAnimationFrame(() => { fotogramma = true; });
  const guarda = (w) => {
    try {
      return w.performance.getEntriesByName('first-contentful-paint').length > 0 || (fotogramma && qualcosaInVista(w.document.documentElement, w));
    } catch (_) { return false; }
  };
  // Il documento che la pagina si scrive in un riquadro (`altra`) vale anche col disegno di chi lo contiene.
  return (altra) => (gia ||= Date.now() - nato > FINO_A_MS || guarda(win) || (altra && altra !== win && guarda(altra)));
}

module.exports = { haDisegnato };
