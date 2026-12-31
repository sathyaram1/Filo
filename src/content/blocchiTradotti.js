// I blocchi che la traduzione della pagina ha riscritto: il testo nostro sullo schermo, quello del sito messo da parte, e
// cosa il sito ci ha scritto dopo. Il tradotto entra come testo, mai come HTML.
// Chi traduce e quando lo decide translatePage.js. Prove: tests/translate-page-riscritture.spec.mjs.

(function (global) {
  'use strict';

  const { testoDaTradurre } = global.SN_CONST;
  const PLACEHOLDER_RE = /\[\[\s*L\s*(\d+)\s*\]\]/g;
  const ELEMENTO = 1;
  const TESTO = 3;

  // el → { el, original: figli del sito, testi: testo del sito messo da parte → com'era, nostri: [{ nodo, testo, dopo }] }.
  // `dopo` è l'elemento che precede un testo nostro (null in testa).
  const blocchi = new Map();
  const daParte = new WeakMap();

  // I figli elemento diventano segnaposto [[Lk]]: il modello traduce solo il testo, e loro restano nodi vivi.
  function inSegnaposto(el) {
    const refs = [];
    let out = '';
    for (const child of el.childNodes) {
      if (child.nodeType === TESTO) out += child.nodeValue;
      else if (child.nodeType === ELEMENTO) out += `[[L${refs.push(child) - 1}]]`;
    }
    return { templated: out.replace(/\s+/g, ' ').trim(), refs };
  }

  // Mette i figli in quest'ordine toccando solo chi non è al suo posto: un elemento spostato perde il cursore, e un
  // riquadro incorporato ricarica.
  function disponi(el, figli) {
    const restano = new Set(figli);
    for (const n of Array.from(el.childNodes)) if (!restano.has(n)) el.removeChild(n);
    let qui = el.firstChild;
    for (const n of figli) {
      if (n === qui) qui = qui.nextSibling;
      else el.insertBefore(n, qui);
    }
  }

  // Torna i testi del sito messi da parte: chi sorveglia la pagina li deve seguire uno per uno, perché un sito moderno
  // aggiorna quelli e non quel che si vede.
  function applica(el, refs, text) {
    const original = Array.from(el.childNodes);
    // Il documento dell'elemento, non il nostro: dentro un riquadro riempito dalla pagina (#407) è un altro.
    const doc = el.ownerDocument || document;
    const figli = [];
    const nostri = [];
    let dopo = null;
    const scrivi = (testo) => {
      if (!testo) return;
      const nodo = doc.createTextNode(testo);
      figli.push(nodo);
      nostri.push({ nodo, testo, dopo });
    };
    const rimasti = new Set(refs);
    const rimetti = (ref) => { rimasti.delete(ref); figli.push(ref); dopo = ref; };
    let last = 0;
    for (const m of text.matchAll(PLACEHOLDER_RE)) {
      scrivi(text.slice(last, m.index));
      const ref = refs[Number(m[1])];
      if (rimasti.has(ref)) rimetti(ref);
      last = m.index + m[0].length;
    }
    scrivi(text.slice(last));
    // I figli che il modello non ha richiamato tornano comunque, in fondo.
    for (const ref of [...rimasti]) rimetti(ref);
    disponi(el, figli);
    el.dataset.snTranslated = '1';
    const testi = new Map(original.filter((n) => n.nodeType === TESTO).map((n) => [n, n.nodeValue]));
    const b = { el, original, testi, nostri };
    blocchi.set(el, b);
    for (const n of testi.keys()) daParte.set(n, b);
    return [...testi.keys()];
  }

  // Il blocco tradotto a cui appartiene un nodo: lui stesso, un suo testo sullo schermo, o uno messo da parte.
  function di(n) {
    const b = blocchi.get(n) || (n.nodeType === TESTO && (blocchi.get(n.parentNode) || daParte.get(n)));
    return b && blocchi.get(b.el) === b ? b : null;
  }

  // Cosa ha scritto il sito nel blocco dopo di noi: `sopra` quello che si vede, `sotto` quello cambiato nei testi messi da
  // parte, che lo schermo non mostra.
  function scrittoDalSito(b) {
    const nostro = new Map(b.nostri.map((x) => [x.nodo, x.testo]));
    let sopra = false;
    for (const n of b.el.childNodes) {
      if (n.nodeType !== TESTO) continue;
      if (nostro.has(n) ? n.nodeValue !== nostro.get(n) : n.nodeValue.trim()) { sopra = true; break; }
    }
    let sotto = false;
    for (const [n, com] of b.testi) if (n.nodeValue !== com && testoDaTradurre(n.nodeValue)) { sotto = true; break; }
    return { sopra, sotto };
  }

  // I figli del blocco come li vuole il sito adesso: i suoi testi al posto dei nostri, e ciò che ha aggiunto, tolto o
  // riscritto dopo la traduzione. Un testo nostro riscritto sta al posto di quello che traduceva.
  function versioneDelSito(b) {
    const { el, original, nostri } = b;
    const adesso = Array.from(el.childNodes);
    const vivo = (n) => n.parentNode === el;
    if (nostri.length && !nostri.some((x) => vivo(x.nodo))) return adesso;
    const posti = new Map();
    const apri = (dopo) => posti.set(dopo, { testi: [], altri: [], scritti: [], prima: [], poi: [] });
    apri(null);
    let qui = null;
    for (const n of original) {
      if (n.nodeType === ELEMENTO) { qui = n; apri(n); } else posti.get(qui)[n.nodeType === TESTO ? 'testi' : 'altri'].push(n);
    }
    const nostro = new Map(nostri.map((x) => [x.nodo, x]));
    const conNostro = new Set();
    qui = null;
    for (const n of adesso) {
      const x = nostro.get(n);
      if (posti.has(n)) qui = n;
      else if (!x) posti.get(qui)[conNostro.has(qui) ? 'poi' : 'prima'].push(n);
      else {
        conNostro.add(qui);
        if (n.nodeValue !== x.testo) posti.get(x.dopo).scritti.push(n);
      }
    }
    const out = [];
    for (const [dopo, p] of posti) {
      if (dopo && vivo(dopo)) out.push(dopo);
      const qua = nostri.filter((x) => x.dopo === dopo);
      const tolti = qua.length > 0 && !qua.some((x) => vivo(x.nodo));
      const testi = p.scritti.length ? p.scritti : tolti ? [] : p.testi;
      const centro = [...testi, ...p.altri];
      if (conNostro.has(dopo) || tolti) out.push(...p.prima, ...centro, ...p.poi);
      else out.push(...centro, ...p.prima);
    }
    return out;
  }

  // Il blocco torna del sito, e si può tradurre di nuovo. Torna i suoi testi.
  function rimetti(b) {
    blocchi.delete(b.el);
    disponi(b.el, versioneDelSito(b));
    delete b.el.dataset.snTranslated;
    return Array.from(b.el.childNodes).filter((n) => n.nodeType === TESTO);
  }

  // A ritroso: i blocchi annidati (un link dentro un paragrafo) prima di chi li ospita.
  function rimettiTutti() {
    for (const b of [...blocchi.values()].reverse()) { try { rimetti(b); } catch (_) {} }
    blocchi.clear();
  }

  global.SN_BLOCCHI_TRADOTTI = {
    PLACEHOLDER_RE, inSegnaposto, applica, di, scrittoDalSito, rimetti, rimettiTutti,
    tutti: () => [...blocchi.values()], quanti: () => blocchi.size,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
