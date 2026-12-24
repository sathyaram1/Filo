// Il clic è stato dato quando il documento aveva già messo qualcosa a schermo? Lo chiede page-preload.js a ogni gesto:
// prima, il clic è per la pagina di prima (#3423.1). Regole: patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md.
'use strict';

// Quanto Chromium tiene a schermo la pagina di prima se la nuova non disegna. Il main aspetta fin qui
// (services/permessiPagine.js); il preload guarda un po' di più, perché nasce prima che il main sappia dell'arrivo.
const PAGINA_DI_PRIMA_TENUTA_MS = 4000;
const GUARDA_PER_MS = PAGINA_DI_PRIMA_TENUTA_MS + 2000;
const FRA_DUE_SGUARDI_MS = 50;
// Un riquadro no: chi ci clicca dentro lo riferisce il preload di quel riquadro, che guarda il suo documento.
const SI_VEDONO_DA_SOLI = new Set(['canvas', 'video', 'svg', 'object', 'embed', 'input', 'button', 'select', 'textarea', 'progress', 'meter', 'hr']);

// Un fondo bianco è uguale al foglio vuoto: chi guarda non vede ancora la pagina. Il colore si dipinge su un punto bianco
// e si rilegge: i suoi numeri hanno un senso diverso per ogni notazione (`oklch(1 0 0)` è bianco).
let punto = null;
const colori = new Map();
function siVedeIlColore(colore) {
  if (colori.has(colore)) return colori.get(colore);
  punto ||= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  for (const c of ['#fff', colore]) { punto.fillStyle = c; punto.fillRect(0, 0, 1, 1); }
  const [r, g, b] = punto.getImageData(0, 0, 1, 1).data;
  const si = Math.min(r, g, b) < 250;
  colori.set(colore, si);
  return si;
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

// Conta quando il clic è stato dato, non quando arriva: mentre il sito esegue il suo codice il clic resta in fila, e a
// consegna fatta la pagina è già scritta. Quindi si tiene l'istante del primo disegno, guardando a ogni fotogramma:
// `requestAnimationFrame` parte solo quando Chromium può disegnare (c'è un corpo, i fogli di stile sono arrivati). La voce
// `paint` dà l'istante preciso, ma dove lo schermo non conferma i fotogrammi arriva tardi o mai.
function haDisegnato(win) {
  const adesso = () => win.performance.timeOrigin + win.performance.now();
  const visti = new WeakMap();
  // `w`: anche il documento che la pagina si scrive in un riquadro, che non ha un preload suo.
  const guarda = (w) => {
    if (visti.has(w)) return;
    const stato = { alle: Infinity };
    visti.set(w, stato);
    const fino = adesso() + GUARDA_PER_MS;
    let prossimo = 0;
    const giro = () => {
      try {
        const ora = adesso();
        if (ora >= prossimo) {
          // Dopo il fotogramma, non dentro: quello che la pagina fa prima di finirlo tiene ancora a schermo il vecchio.
          if (qualcosaInVista(w.document.documentElement, w)) {
            win.scheduler.postTask(() => { stato.alle = Math.min(stato.alle, adesso()); }, { priority: 'user-blocking' });
            return;
          }
          // Un documento grande e tutto nascosto non si ripercorre a ogni fotogramma.
          prossimo = adesso() + Math.max(FRA_DUE_SGUARDI_MS, 10 * (adesso() - ora));
        }
        if (ora < fino) w.requestAnimationFrame(giro);
      } catch (_) {}
    };
    try { w.requestAnimationFrame(giro); } catch (_) {}
  };
  const disegnatoAlle = (w) => {
    const stato = visti.get(w);
    if (!stato) return Infinity;
    try {
      const [voce] = w.performance.getEntriesByName('first-contentful-paint');
      if (voce) stato.alle = Math.min(stato.alle, w.performance.timeOrigin + voce.startTime);
    } catch (_) {}
    return stato.alle;
  };
  guarda(win);
  return {
    guarda,
    // Il documento in un riquadro scritto dalla pagina vale anche col disegno di chi lo contiene.
    clic(e) {
      const dato = win.performance.timeOrigin + e.timeStamp;
      console.log(`ZZ ${e.type} ts ${e.timeStamp} ora ${win.performance.now()} win ${disegnatoAlle(win) - win.performance.timeOrigin} suo ${disegnatoAlle(e.currentTarget) - win.performance.timeOrigin} stessa ${e.currentTarget === win} visto ${visti.has(e.currentTarget)} origine ${e.currentTarget.performance.timeOrigin - win.performance.timeOrigin} ${e.currentTarget.innerWidth}x${e.currentTarget.innerHeight} vede ${qualcosaInVista(e.currentTarget.document.documentElement, e.currentTarget)}`);
      return { disegnato: dato >= Math.min(disegnatoAlle(win), disegnatoAlle(e.currentTarget)), da: Math.max(0, adesso() - dato) };
    },
  };
}

module.exports = { haDisegnato, PAGINA_DI_PRIMA_TENUTA_MS };
