// C'è qualcosa a schermo in questo documento, adesso? Lo chiede haDisegnato.js a ogni fotogramma. Cosa lo stile nasconde lo
// dice la regola della lettura (visibilePagina.js); qui stanno solo il foglio bianco, la finestra e ciò che non è arrivato.
'use strict';

const { regoleVisibilita } = require('../main/services/visibilePagina.js');

const [CONTA, SALTA_TUTTO, GUARDA_DENTRO] = [1, 2, 3];
const LATI = ['Top', 'Right', 'Bottom', 'Left'];
const PUNTI = [0.5, 0.02, 0.98];
const COLORI = /(?:rgba?|color|(?:ok)?lab|(?:ok)?lch)\([^()]*\)/g;
const FORME = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan']);
const A_PUNTI = new Set(['img', 'canvas', 'video']);
// Li disegna il sistema, senza dirlo nello stile.
const DEL_SISTEMA = new Set(['object', 'embed', 'progress', 'meter']);
const CAMPI_DEL_SISTEMA = new Set(['checkbox', 'radio', 'range', 'color', 'file']);
// Chromium tiene invisibile un testo col carattere in arrivo per questo tempo, poi usa un ripiego.
const CARATTERE_ATTESO_MS = 3000;
const LATO_PROVA = 128;

const caratteri = new WeakMap();

// Lo sfondo di uno stile non ha un elemento a cui chiedere se è arrivato. Si apre da qui solo ciò che non esce dal
// computer: questo mondo non segue la CSP della pagina, e una richiesta che lei vieta partirebbe lo stesso.
const APRIBILE = /^(?:data|blob):/i;
const immagini = new Map();
function immagineDi(indirizzo) {
  if (!immagini.has(indirizzo)) {
    const i = new Image();
    i.src = indirizzo;
    immagini.set(indirizzo, i);
  }
  return immagini.get(indirizzo);
}

// Un fondo bianco è uguale al foglio vuoto: chi guarda non vede ancora la pagina.
const siDistingue = (c) => Boolean(c) && 255 - (255 - Math.min(c.r, c.g, c.b)) * c.a < 250;

// Un'immagine o una tela contano se hanno messo un punto che non è bianco. Di quelle prese da un altro sito i punti non si
// possono leggere: arrivate, contano.
function haPunti(el) {
  if (el.naturalWidth === 0) return false;
  const prova = new OffscreenCanvas(LATO_PROVA, LATO_PROVA).getContext('2d', { willReadFrequently: true });
  prova.fillStyle = '#fff';
  prova.fillRect(0, 0, LATO_PROVA, LATO_PROVA);
  prova.imageSmoothingQuality = 'medium';
  try { prova.drawImage(el, 0, 0, LATO_PROVA, LATO_PROVA); } catch (_) { return false; }
  try {
    const { data } = prova.getImageData(0, 0, LATO_PROVA, LATO_PROVA);
    for (let i = 0; i < data.length; i += 4) if (Math.min(data[i], data[i + 1], data[i + 2]) < 250) return true;
    return false;
  } catch (_) { return true; }
}

function qualcosaInVista(win) {
  const { px, stile, colore, spento, testoInvisibile } = regoleVisibilita();
  const siVedeIlColore = (s) => siDistingue(colore(s));

  // Il carattere scelto dal sito non è arrivato, e al suo posto Chromium non mostra ancora niente.
  const inAttesaDelCarattere = (cs, testo) => {
    const insieme = win.document.fonts;
    if (!insieme || !insieme.size) return false;
    let arrivato = true;
    try { arrivato = insieme.check(`${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, testo.slice(0, 200)); } catch (_) {}
    if (arrivato) return false;
    const ora = win.performance.now();
    for (const f of insieme) {
      if (f.status !== 'loading' || !/^(auto|block)$/.test(f.display) || !cs.fontFamily.includes(f.family.replace(/^["']|["']$/g, ''))) continue;
      if (!caratteri.has(f)) caratteri.set(f, ora);
      if (ora - caratteri.get(f) < CARATTERE_ATTESO_MS) return true;
    }
    return false;
  };

  // La voce del browser su ciò che la pagina ha scaricato: nasce a scarico finito, e la pagina non se la può scrivere. Di
  // un altro sito l'esito non lo dice (0): finita, conta.
  const scaricato = (indirizzo) => {
    const altrove = new URL(indirizzo).origin !== win.origin;
    return win.performance.getEntriesByName(indirizzo, 'resource')
      .some(({ responseStatus: esito }) => (esito ? esito < 400 : altrove));
  };

  // Un gradiente vale per i suoi colori, un'immagine quando è arrivata.
  const sfondoArrivato = (s) => {
    if (s === 'none') return false;
    if ((s.replace(/url\("(?:[^"\\]|\\.)*"\)/g, '').match(COLORI) || []).some(siVedeIlColore)) return true;
    return [...s.matchAll(/url\("((?:[^"\\]|\\.)*)"\)/g)].some(([, u]) => {
      const indirizzo = u.replace(/\\(.)/g, '$1');
      return APRIBILE.test(indirizzo) ? haPunti(immagineDi(indirizzo)) : scaricato(indirizzo);
    });
  };

  // In uno dei punti provati il rettangolo sta nella finestra, nessuno lo ritaglia e nessuno sfondo pieno gli sta sopra.
  const allaLuce = (el, cs, r) => {
    const [l, t] = [Math.max(r.left, 0), Math.max(r.top, 0)];
    const [w, h] = [Math.min(r.right, win.innerWidth) - l, Math.min(r.bottom, win.innerHeight) - t];
    if (!(w > 0.5 && h > 0.5)) return false;
    if (cs.pointerEvents === 'none') return true;
    const radice = el.getRootNode();
    // Una forma sottile si colpisce di rado: per lei vale il disegno che la contiene.
    const disegno = el.ownerSVGElement && el.closest('svg:not(svg svg)');
    return PUNTI.some((fx) => PUNTI.some((fy) => {
      const pila = radice.elementsFromPoint(l + w * fx, t + h * fy);
      const mio = pila.findIndex((x) => x === el || x === disegno);
      return mio >= 0 && !pila.slice(0, mio).some((x) => {
        const s = stile(x);
        const c = colore(s.backgroundColor);
        return Boolean(c) && c.a >= 0.9 && px(s.opacity) >= 0.9;
      });
    }));
  };

  const testoInVista = (el, cs) => {
    let testo = '';
    let rettangoli = null;
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType !== 3 || !/\S/.test(n.data)) continue;
      testo ||= n.data;
      const zona = win.document.createRange();
      zona.selectNodeContents(n);
      rettangoli = [...(rettangoli || []), ...zona.getClientRects()].slice(0, 20);
    }
    // Un testo bianco si legge solo sopra qualcosa che si vede già da sé.
    return Boolean(rettangoli) && siVedeIlColore(cs.webkitTextFillColor || cs.color) && !testoInvisibile(cs, el)
      && !inAttesaDelCarattere(cs, testo) && rettangoli.some((r) => allaLuce(el, cs, r));
  };

  const dipinge = (el, cs, nome) => {
    if (nome === 'video' && el.controls) return true;
    // Al posto di un'immagine rotta Chromium mette la sua icona, se ci sta e la pagina non l'ha detta decorativa.
    if (nome === 'img' && el.src && el.complete && !el.naturalWidth && el.getAttribute('alt') !== '') return el.clientWidth >= 16 && el.clientHeight >= 16;
    if (FORME.has(nome) && el.ownerSVGElement) return [cs.fill, cs.stroke].some((s) => /^url\(/.test(s) || siVedeIlColore(s));
    if (nome === 'image' || nome === 'use') return Boolean(el.ownerSVGElement);
    if (DEL_SISTEMA.has(nome) || (nome === 'input' && CAMPI_DEL_SISTEMA.has(el.type) && cs.appearance !== 'none')) return true;
    if ((nome === 'input' || nome === 'textarea') && (el.value || el.placeholder) && siVedeIlColore(cs.color)) return true;
    return siVedeIlColore(cs.backgroundColor) || sfondoArrivato(cs.backgroundImage)
      || LATI.some((lato) => px(cs[`border${lato}Width`]) > 0 && siVedeIlColore(cs[`border${lato}Color`]));
  };

  const giudica = (el) => {
    const cs = stile(el);
    // Per la lettura una dissolvenza in attesa è testo da leggere; a schermo non c'è ancora.
    if (spento(cs) || px(cs.opacity) <= 0.05) return SALTA_TUTTO;
    if (el.shadowRoot && cerca(el.shadowRoot)) return CONTA;
    if (cs.visibility !== 'visible' || (cs.display !== 'contents' && !el.checkVisibility({ opacityProperty: true }))) return GUARDA_DENTRO;
    const nome = el.localName;
    // Il fondo di <html> e di <body> riempie la finestra, qualunque sia la loro misura.
    const foglio = el === win.document.documentElement || el === win.document.body;
    const luce = () => (foglio
      ? allaLuce(win.document.documentElement, cs, { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight })
      : allaLuce(el, cs, el.getBoundingClientRect()));
    if (dipinge(el, cs, nome) && luce()) return CONTA;
    if (A_PUNTI.has(nome) && luce() && haPunti(el)) return CONTA;
    return testoInVista(el, cs) ? CONTA : GUARDA_DENTRO;
  };

  const cerca = (radice) => Boolean(win.document.createTreeWalker(radice, 1, { acceptNode: giudica }).nextNode());

  const html = win.document.documentElement;
  if (!html) return false;
  const primo = giudica(html);
  return primo === CONTA || (primo === GUARDA_DENTRO && cerca(html));
}

module.exports = { qualcosaInVista };
