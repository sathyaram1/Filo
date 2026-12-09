// I commenti già caricati nella pagina per l'Aiuto (#3018), anche fuori schermo e con le risposte aperte: `leggi` gira
// nella pagina, `perModello` nel main, che non si fida di quello che arriva. Non scorre e non scarica commenti nuovi.
// Prove: tests/unit/commentiPagina.test.mjs e tests/aiuto-commenti.spec.mjs.

(function (global) {
  'use strict';

  // Ottanta commenti lunghi: sta in ~11.000 token, e la stima accanto all'interruttore la fa su questo tetto.
  const TETTO_CARATTERI = 40000;
  const MAX_COMMENTI = 3000;
  const MAX_TESTO = 3000;
  const MAX_CAMPO = 120;

  // Un commento per forma di sito: `testo` e `autore` cercati dentro il commento, mai dentro una sua risposta annidata.
  const FORME = [
    {
      // YouTube, video e Shorts: le risposte aperte stanno in ytd-comment-replies-renderer.
      sel: 'ytd-comment-view-model, ytd-comment-renderer',
      testo: '#content-text', autore: '#author-text', voti: '#vote-count-middle', quando: '#published-time-text',
      risposta: (el) => !!el.closest('ytd-comment-replies-renderer'),
    },
    {
      sel: 'shreddit-comment',
      testo: '[slot="comment"]', attrAutore: 'author', attrVoti: 'score',
      risposta: (el) => Number(el.getAttribute('depth')) > 0,
    },
    {
      sel: '[itemtype$="schema.org/Comment"], [role="comment"]',
      testo: '[itemprop="text"]', autore: '[itemprop="author"]', quando: 'time, [itemprop="dateCreated"]',
    },
  ];
  const TUTTE = FORME.map((f) => f.sel).join(', ');

  const pulito = (s, max) => (typeof s === 'string' || typeof s === 'number' ? String(s) : '').replace(/\s+/g, ' ').trim().slice(0, max);

  function dentro(el, sel) {
    try {
      for (const x of el.querySelectorAll(sel)) if (x.closest(TUTTE) === el) return x;
    } catch (_) {}
    return null;
  }

  function testoDi(el, sel) {
    const x = sel ? dentro(el, sel) : null;
    return x ? x.textContent : '';
  }

  // Il testo del commento senza quello delle sue risposte annidate (forma generica senza itemprop).
  function testoProprio(el) {
    let s = '';
    const visita = (n) => {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) s += c.nodeValue;
        else if (c.nodeType === 1 && !c.matches(TUTTE) && !/^(SCRIPT|STYLE|BUTTON)$/.test(c.tagName)) visita(c);
        if (s.length > MAX_TESTO * 2) return;
      }
    };
    visita(el);
    return s;
  }

  // Negli Shorts le schede scorse restano nel documento: contano solo i commenti di quella in vista.
  function nellaSchedaAttiva(el) {
    const reel = el.closest && el.closest('ytd-reel-video-renderer');
    return !reel || reel.hasAttribute('is-active');
  }

  function totaleDichiarato(doc) {
    try {
      const n = Array.from(doc.querySelectorAll('ytd-comments-header-renderer #count, #comments-button .yt-spec-button-shape-with-label__label'))
        .find(nellaSchedaAttiva);
      return n ? pulito(n.textContent, 40) : '';
    } catch (_) { return ''; }
  }

  function leggi(doc) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d || !d.querySelectorAll) return null;
    const commenti = [];
    // Oltre il tetto i commenti si contano soltanto: il modello saprà quanti ne restano fuori, senza portarli nel messaggio.
    let altri = 0;
    let caratteri = 0;
    let nodi = [];
    try { nodi = Array.from(d.querySelectorAll(TUTTE)); } catch (_) { return null; }
    for (const el of nodi) {
      if (el.closest('.sn-sidebar') || !nellaSchedaAttiva(el)) continue;
      const f = FORME.find((x) => el.matches(x.sel));
      if (!f) continue;
      const testo = pulito(f.testo ? (testoDi(el, f.testo) || testoProprio(el)) : testoProprio(el), MAX_TESTO + 1);
      if (!testo) continue;
      if (caratteri > TETTO_CARATTERI || commenti.length >= MAX_COMMENTI) { altri++; continue; }
      caratteri += testo.length + 40;
      const genitore = el.parentElement && el.parentElement.closest(TUTTE);
      commenti.push({
        autore: pulito(f.attrAutore ? el.getAttribute(f.attrAutore) : testoDi(el, f.autore), MAX_CAMPO),
        testo,
        voti: pulito(f.attrVoti ? el.getAttribute(f.attrVoti) : testoDi(el, f.voti), 20),
        quando: pulito(testoDi(el, f.quando), 40),
        risposta: f.risposta ? f.risposta(el) : !!genitore,
      });
    }
    let youtube = false;
    // Solo la pagina di un video: altrove su YouTube non ci sono commenti da aspettare.
    try {
      youtube = /(^|\.)youtube\.com$/.test(String(d.location.hostname)) && /^\/(watch$|shorts\/)/.test(String(d.location.pathname));
    } catch (_) {}
    if (!commenti.length && !youtube) return null;
    return { commenti, altri, totale: totaleDichiarato(d), youtube };
  }

  // Quello che arriva dalla pagina è un dato qualunque: si tengono solo stringhe, coi loro tetti. Oltre il tetto si dice
  // quanti commenti restano fuori: mai un taglio muto.
  function perModello(grezzi, { tetto = TETTO_CARATTERI } = {}) {
    if (!grezzi || typeof grezzi !== 'object') return null;
    const lista = Array.isArray(grezzi.commenti) ? grezzi.commenti.slice(0, MAX_COMMENTI) : [];
    const righe = [];
    let usati = 0;
    let presi = 0;
    for (const c of lista) {
      if (!c || typeof c !== 'object') continue;
      let testo = pulito(c.testo, MAX_TESTO + 1);
      if (!testo) continue;
      if (testo.length > MAX_TESTO) testo = `${testo.slice(0, MAX_TESTO)} [… commento tagliato qui]`;
      const meta = [pulito(c.autore, MAX_CAMPO) || 'anonimo'];
      const voti = pulito(c.voti, 20);
      if (voti) meta.push(`${voti} mi piace`);
      const quando = pulito(c.quando, 40);
      if (quando) meta.push(quando);
      const riga = `${c.risposta === true ? '    ↳ ' : '- '}${meta.join(' · ')}: ${testo}`;
      if (usati + riga.length + 1 > tetto) break;
      righe.push(riga);
      usati += riga.length + 1;
      presi++;
    }
    const altri = Number.isInteger(grezzi.altri) && grezzi.altri > 0 ? Math.min(grezzi.altri, 1e6) : 0;
    const validi = lista.filter((c) => c && typeof c === 'object' && pulito(c.testo, 1)).length + altri;
    return {
      testo: righe.join('\n'),
      presi,
      caricati: validi,
      fuori: validi - presi,
      totale: pulito(grezzi.totale, 40),
      youtube: grezzi.youtube === true,
    };
  }

  global.SN_COMMENTI_PAGINA = { leggi, perModello, TETTO_CARATTERI, MAX_TESTO };
})(typeof globalThis !== 'undefined' ? globalThis : self);
