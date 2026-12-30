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

  // Quanto testo sopra un campo si guarda per ritrovare quello che c'era: in una chat, i messaggi arrivati dopo.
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
  // campi, dei pulsanti o di Filo. `basta`: le lettere oltre cui non si sale; `posto`: vedi postoDi.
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
  const diTestata = (p) => { const t = p.closest('header, [role="banner"]'); return !!t && !t.closest('main, article, section, [role="main"], [role="region"], [role="dialog"]'); };
  const postoDi = (el) => livelliDi(el, SOPRA_LETTERE, { basta: SOPRA_LETTERE, posto: true });

  // Il gesto dopo cui è comparsa la casella, 0 se è nata con la pagina: aperta dopo, può essere la risposta a un messaggio,
  // e il suo nome da solo non dice quale (#3377).
  const N = global.SN_NASCITA_CAMPI;
  const aperta = (el) => (N ? N.dellaCasella(el, R.chiavePagina) : 0);

  // Le scritte, i campi e i pulsanti della pagina in fila, come li legge livelliDi: [{ riga, t, lato }], [{ el, gruppo }] o
  // [{ tasto, lato }].
  const gruppoDi = (el) => `${tagDi(el)}|${tipoDi(el)}`;
  function filaDi(radice = document, out = [], prof = 0) {
    const w = document.createTreeWalker(radice, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => {
      if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
      const campo = /^(INPUT|TEXTAREA)$/.test(n.tagName) || n.isContentEditable;
      if (campo && (!eEditor(n) || E.eRadice(n))) out.push({ el: n, gruppo: gruppoDi(n) });
      if (n.tagName === 'BUTTON') out.push({ tasto: true, lato: n.closest(LATO) });
      if (n.shadowRoot && prof < 8 && !campo) filaDi(n.shadowRoot, out, prof + 1);
      return campo || n.matches(NON_CONTESTO) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
    });
    while (w.nextNode()) {
      const t = w.currentNode;
      const riga = R.riga(t.nodeValue);
      if (riga && t.parentElement) out.push({ riga, t, lato: t.parentElement.closest(LATO) });
    }
    return out;
  }
  // A quale messaggio risponde la casella, per R.stessaRisposta.
  function rispostaDi(el, fila, gesto) {
    const qui = fila.findIndex((x) => x.el === el);
    if (qui < 0) return null;
    const suo = (x) => x.t && (!x.lato || x.lato.contains(el));
    const sopra = fila.slice(0, qui).filter(suo);
    const ultima = fila.slice(0, qui).findLastIndex(suo);
    const gruppo = gruppoDi(el);
    let taglio = sopra.length;
    if (gesto) while (taglio > 0 && N.delTesto(sopra[taglio - 1].t) >= gesto) taglio--;
    const righe = sopra.slice(0, taglio).map((x) => x.riga);
    const blocco = sopra.slice(taglio).map((x) => x.riga);
    // Scritte e pulsanti fino alla prima scritta nata con la casella; più pulsanti di fila contano uno.
    const conTasti = (da) => da.filter((x) => suo(x) || (x.tasto && (!x.lato || x.lato.contains(el)))).map((x) => (x.tasto ? R.TASTO : x.riga))
      .filter((x, i, l) => x !== R.TASTO || l[i - 1] !== R.TASTO);
    const fine = taglio < sopra.length ? fila.indexOf(sopra[taglio]) : qui;
    return {
      righe, blocco, testa: blocco[0] || '', unico: R.quanteUniche(righe, fila.filter(suo).map((x) => x.riga)),
      elenco: blocco.length > 0 && righe.includes(blocco[0]), tratto: R.trattoDi(conTasti(fila.slice(0, fine)), conTasti(fila)),
      fra: fila.slice(ultima + 1, qui).filter((x) => x.gruppo === gruppo).length,
    };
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
    const gesto = aperta(el);
    return R.firmaPulita({
      tag, tipo, id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine, contesto: contestoDi(el),
      sola: solaDi(el, nomiDi(tuttiICampi()), gesto > 0), livelli: R.postoDaTenere(postoDi(el), tag), risposta: rispostaDi(el, filaDi(), gesto),
    });
  }

  // La firma per l'abbinamento: contesto, gemelle e testo sopra costano un giro nella pagina, e si calcolano solo se li
  // chiede. `pagina` (fotoPagina) è comune a chi ne fa più d'una.
  const fotoPagina = () => ({ tutti: tuttiICampi(), nomi: null, fila: null });
  function firmaPigra(el, ordine, pagina) {
    const firma = R.firmaPulita({ tag: tagDi(el), tipo: tipoDi(el), id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine });
    if (!firma) return null;
    const pigro = (k, fai) => { let v = null; Object.defineProperty(firma, k, { enumerable: true, get: () => (v ??= fai()) }); };
    pigro('contesto', () => R.contestoPulito(contestoDi(el)));
    pigro('sola', () => solaDi(el, (pagina.nomi ??= nomiDi(pagina.tutti)), false));
    pigro('livelli', () => postoDi(el));
    pigro('sopra', () => inFila(firma.livelli));
    pigro('risposta', () => rispostaDi(el, (pagina.fila ??= filaDi()), aperta(el)));
    return firma;
  }
  function haGemello(el, pagina) {
    const io = firmaPigra(el, 0, pagina);
    return pagina.tutti.some((x) => x !== el && eEditor(x) && R.gemelli(io, firmaPigra(x, 0, pagina)));
  }
  // Il campo sta ancora dove stava quando si è presa la firma: stesso messaggio, stessa conversazione.
  const alSuoPosto = (el, firma) => R.stessoPosto(firma, { livelli: postoDi(el) });

  global.SN_FIRMA_CAMPI = {
    eEditor, tagDi, tipoDi, nomeDi, etichettaDi, tuttiICampi, contestoDi, firmaDi, firmaPigra, fotoPagina, haGemello, alSuoPosto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
