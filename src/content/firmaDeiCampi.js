// Come si riconosce un campo della pagina fra gli altri, oggi e dopo una ricarica: che tipo è, come si chiama, cosa c'è
// sopra (#2378). Legge soltanto; le regole che confrontano le firme stanno in src/shared/testoDeiCampi.js, e chi segue i
// campi in src/content/testoDeiCampi.js.

(function (global) {
  'use strict';
  if (global.SN_FIRMA_CAMPI) return;
  if (!/^https?:$/.test(location.protocol)) return;
  const R = global.SN_TESTO_CAMPI;
  const E = global.SN_EDITOR_SITO;
  if (!R || !E) return;

  // Quanto testo sopra un editor si guarda per ritrovare quello che c'era: in una chat, i messaggi arrivati dopo.
  const SOPRA_LETTERE = 20000;

  const eEditor = (el) => el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA';
  const tagDi = (el) => (eEditor(el) ? R.EDITOR : el.tagName.toLowerCase());
  const tipoDi = (el) => (el.tagName === 'INPUT' ? String(el.getAttribute('type') || 'text').toLowerCase() : '');
  // Un editor non ha un nome di modulo: lo fa il segno che il sito gli dà per ritrovarlo.
  const nomeDi = (el) => (eEditor(el) ? el.getAttribute('data-testid') || el.getAttribute('name') || '' : el.getAttribute('name') || '');

  function etichettaDi(el) {
    let t = el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
    if (!t && eEditor(el)) {
      t = el.getAttribute('aria-placeholder') || el.getAttribute('data-placeholder') || '';
      const ids = !t && (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
      if (ids && ids.length) {
        try {
          const radice = el.getRootNode();
          t = ids.map((id) => (radice.getElementById ? radice.getElementById(id) : document.getElementById(id))?.textContent || '').join(' ');
        } catch (_) {}
      }
    }
    if (!t && !eEditor(el)) { try { const l = el.labels && el.labels[0]; if (l) t = l.textContent || ''; } catch (_) {} }
    return String(t).replace(/\s+/g, ' ').trim();
  }

  function tuttiICampi(radice = document, out = [], prof = 0) {
    try {
      for (const el of radice.querySelectorAll('input, textarea, [contenteditable]')) {
        if (!eEditor(el) || E.eRadice(el)) out.push(el);
      }
      if (prof < 8) for (const n of radice.querySelectorAll('*')) if (n.shadowRoot) tuttiICampi(n.shadowRoot, out, prof + 1);
    } catch (_) {}
    return out;
  }

  // Il testo che precede la casella, dal più vicino, salendo finché basta (#2378.1): fra più caselle con lo stesso nome
  // dice a quale messaggio rispondeva. Un pezzo per ogni riquadro che la contiene, dal più interno. Mai il testo dei
  // campi, dei pulsanti o di Filo. `tetto` più largo: tutto il testo che precede nel riquadro dove basta, non oltre.
  const NON_CONTESTO = 'input, textarea, select, option, button, script, style, noscript, template, [data-sn-ui]';
  function livelliDi(el, tetto = R.CONTESTO_LETTERE, { basta = R.CONTESTO_LETTERE, posto = false } = {}) {
    const nodi = tetto >= SOPRA_LETTERE ? 5000 : 500;
    const livelli = [];
    let lettere = 0;
    let ref = el;
    for (let livello = 0; livello < 16 && lettere < basta; livello++) {
      const su = ref.parentNode;
      if (!su || su.nodeType === 9) break;
      const pezzi = [];
      try {
        const w = document.createTreeWalker(su, NodeFilter.SHOW_TEXT);
        w.currentNode = ref;
        for (let t = w.previousNode(), giri = 0; t && giri < nodi && lettere < tetto; t = w.previousNode(), giri++) {
          const p = t.parentElement;
          const s = String(t.nodeValue || '').replace(/\s+/g, ' ').trim();
          if (!s || !p || p.isContentEditable || p.closest(NON_CONTESTO)) continue;
          const lato = posto && p.closest(LATO);
          if (lato && !lato.contains(el)) continue;
          pezzi.push(posto && diTestata(p) ? `${R.TESTATA}${s}` : s);
          lettere += s.replace(/[^\p{L}]/gu, '').length;
        }
      } catch (_) {}
      if (pezzi.length) livelli.push(pezzi.reverse().join(posto ? ` ${R.STACCO} ` : ' '));
      ref = su.nodeType === 11 ? su.host : su;
      if (!ref || ref === document.documentElement) break;
    }
    return livelli;
  }
  const inFila = (livelli) => [...livelli].reverse().join(' ');
  const contestoDi = (el) => inFila(livelliDi(el));
  // Il posto del campo, per R.stessoPosto: abbastanza da comprendere il nome in cima a una conversazione ancora vuota.
  // La navigazione a fianco è la stessa per tutti; la testata del sito anche, ma in una chat può portare il nome.
  const LATO = 'nav, aside, [role="navigation"], [role="complementary"]';
  const POSTO_LETTERE = 200;
  const diTestata = (p) => { const t = p.closest('header, [role="banner"]'); return !!t && !t.closest('main, article, section, [role="main"], [role="region"], [role="dialog"]'); };
  const postoDi = (el, tetto = POSTO_LETTERE) => livelliDi(el, tetto, { basta: POSTO_LETTERE, posto: true });

  // Le caselle che la pagina aveva prima del primo gesto dell'utente, e dove stavano: una nata o spostata dopo può essere
  // la risposta aperta sotto un messaggio, e il suo nome da solo non dice quale (#3377). Una foto sola, al primo gesto.
  let nate = null;
  function catena(el) {
    const out = [];
    for (let n = el.parentNode || el.host; n; n = n.parentNode || n.host) out.push(n);
    return out;
  }
  function fotografa(e) {
    if (nate || !e.isTrusted) return;
    nate = new WeakMap();
    for (const el of tuttiICampi()) nate.set(el, catena(el));
  }
  for (const tipo of ['pointerdown', 'keydown']) window.addEventListener(tipo, fotografa, true);
  function aperta(el) {
    if (!nate) return false;
    const prima = nate.get(el);
    const ora = catena(el);
    return !prima || prima.length !== ora.length || prima.some((n, i) => n !== ora[i]);
  }

  // Quale nome della casella basta a riconoscerla, contate le altre della pagina.
  function nomiDi(campi) {
    return new Map(campi.map((x) => [x, { tag: tagDi(x), tipo: tipoDi(x), id: x.id || '', nome: nomeDi(x), etichetta: etichettaDi(x) }]));
  }
  function solaDi(el, nomi, nata) {
    const mio = nomi.get(el);
    return mio ? R.solaFra(mio, [...nomi.values()].filter((x) => x !== mio), nata) : '';
  }

  function firmaDi(el) {
    const ed = eEditor(el);
    const tag = tagDi(el);
    const tipo = tipoDi(el);
    let ordine = 0;
    try {
      const radice = el.getRootNode();
      for (const x of radice.querySelectorAll(ed ? '[contenteditable]' : tag)) {
        if (x === el) break;
        if (ed ? E.eRadice(x) : tipoDi(x) === tipo) ordine++;
      }
    } catch (_) {}
    return R.firmaPulita({
      tag, tipo, id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine, contesto: contestoDi(el),
      sola: solaDi(el, nomiDi(tuttiICampi()), aperta(el)), ...(ed ? { livelli: postoDi(el) } : {}),
    });
  }

  // La firma per l'abbinamento: contesto, gemelle e testo sopra costano un giro nella pagina, e si calcolano solo se li
  // chiede. `pagina` (fotoPagina) è comune a chi ne fa più d'una.
  const fotoPagina = () => ({ tutti: tuttiICampi(), nomi: null });
  function firmaPigra(el, ordine, pagina) {
    const firma = R.firmaPulita({ tag: tagDi(el), tipo: tipoDi(el), id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine });
    if (!firma) return null;
    const pigro = (k, fai) => { let v = null; Object.defineProperty(firma, k, { enumerable: true, get: () => (v ??= fai()) }); };
    pigro('contesto', () => R.contestoPulito(contestoDi(el)));
    pigro('sola', () => solaDi(el, (pagina.nomi ??= nomiDi(pagina.tutti)), false));
    if (eEditor(el)) {
      pigro('livelli', () => postoDi(el, SOPRA_LETTERE));
      pigro('sopra', () => inFila(firma.livelli));
    }
    return firma;
  }
  function haGemello(el, pagina) {
    const io = firmaPigra(el, 0, pagina);
    return pagina.tutti.some((x) => x !== el && eEditor(x) && R.gemelli(io, firmaPigra(x, 0, pagina)));
  }
  // Un editor sta ancora dove stava quando si è presa la firma: stesso messaggio, stessa conversazione.
  const alSuoPosto = (el, firma) => !eEditor(el) || R.stessoPosto(firma, { livelli: postoDi(el, SOPRA_LETTERE) });
  // Un riquadro chiuso e riaperto senza ricaricare, casella o editor. Uno che nasce a un clic si riconosce solo da quello
  // che ha appena sopra: la risposta al commento accanto ha intorno quasi le stesse cose.
  function riaperto(el, livelli, sola) {
    const qui = { livelli: postoDi(el, SOPRA_LETTERE) };
    return R.stessoPosto({ livelli }, qui) && (!!sola || R.stessoVicino({ livelli }, qui));
  }

  global.SN_FIRMA_CAMPI = {
    eEditor, tagDi, tipoDi, nomeDi, etichettaDi, tuttiICampi, contestoDi, firmaDi, firmaPigra, fotoPagina, haGemello, alSuoPosto,
    postoDi, riaperto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
