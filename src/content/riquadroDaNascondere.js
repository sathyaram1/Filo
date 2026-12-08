// «Nascondi questo riquadro» (#576.2): quale riquadro sta sotto il tasto destro e come ritrovarlo alla visita dopo.
// Solo il documento principale; il salvataggio e il foglio di stile li fa il main (services/eccezioniSiti.js).
// Prove: tests/liste-siti-eccezioni.spec.mjs.

(function (global) {
  'use strict';

  // Un nome che si ripete uguale a ogni visita: niente numeri lunghi, codici esadecimali o classi generate dai framework.
  const NOME = /^[A-Za-z][A-Za-z0-9_-]{0,60}$/;
  const GENERATO = /\d{4,}|[0-9a-f]{8,}|^(css|sc|jsx|svelte|emotion|tw)-|__[A-Za-z0-9]{5,}$/i;
  // Nomi e tag che dicono «riquadro da togliere»: vincono sul blocco più vicino.
  const PUBBLICITA = /(^|[-_\s])(ad|ads|adv|advert|advertising|banner|sponsor|sponsored|promo|pubblicita|annuncio|annunci)([-_\s]|$)/i;
  const TAG_RIQUADRO = /^(INS|IFRAME|ASIDE)$/;
  const MIN_L = 60;
  const MIN_A = 40;
  // Più grande di così è l'impaginazione della pagina, non un riquadro.
  const MAX_SCHERMO = 0.6;

  const stabile = (s) => typeof s === 'string' && NOME.test(s) && !GENERATO.test(s);

  function rettangolo(el) {
    try { return el.getBoundingClientRect(); } catch (_) { return null; }
  }

  function bloccoVisibile(el, vista) {
    const r = rettangolo(el);
    if (!r || r.width < MIN_L || r.height < MIN_A) return false;
    return r.width * r.height <= vista * MAX_SCHERMO;
  }

  function pareUnRiquadro(el) {
    let st = null;
    try { st = getComputedStyle(el); } catch (_) { return false; }
    if (!st || /^inline/.test(st.display) && st.display !== 'inline-block') return false;
    const sfondo = st.backgroundImage !== 'none' || !/rgba\(0, 0, 0, 0\)|transparent/.test(st.backgroundColor);
    const bordo = parseFloat(st.borderTopWidth) > 0 || parseFloat(st.borderLeftWidth) > 0 || st.boxShadow !== 'none';
    return sfondo || bordo;
  }

  function nomeDi(el) {
    return `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''} ${el.getAttribute('aria-label') || ''}`;
  }

  // Il riquadro sotto `target`, o null: prima un contenitore di pubblicità, poi il blocco più vicino che si vede come
  // riquadro (sfondo o bordo), poi il blocco più vicino abbastanza grande.
  function scegli(target) {
    let el = target && target.nodeType === 1 ? target : target && target.parentElement;
    if (!el || typeof document === 'undefined') return null;
    const vista = (global.innerWidth || 0) * (global.innerHeight || 0) || Infinity;
    const candidati = [];
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (bloccoVisibile(n, vista)) candidati.push(n);
    }
    if (!candidati.length) return null;
    const pubblicita = candidati.filter((n) => TAG_RIQUADRO.test(n.tagName) || PUBBLICITA.test(nomeDi(n)));
    if (pubblicita.length) return pubblicita[pubblicita.length - 1];
    return candidati.find(pareUnRiquadro) || candidati[0];
  }

  function unico(sel, el) {
    try {
      const tutti = document.querySelectorAll(sel);
      return tutti.length === 1 && tutti[0] === el;
    } catch (_) { return false; }
  }

  function pezzo(el) {
    if (stabile(el.id) && unico(`#${el.id}`, el)) return { testo: `#${el.id}`, ancora: true };
    const tag = el.tagName.toLowerCase();
    if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null;
    const classi = [...el.classList].filter(stabile).slice(0, 3);
    let testo = tag + classi.map((c) => `.${c}`).join('');
    // La posizione solo se il nome non basta fra i fratelli: in una lista che cambia, alla visita dopo è un altro (#1813.1).
    const padre = el.parentElement;
    if (padre) {
      const stessoTag = [...padre.children].filter((x) => x.tagName === el.tagName);
      const uguali = stessoTag.filter((x) => classi.every((c) => x.classList.contains(c)));
      if (uguali.length > 1) testo += `:nth-of-type(${stessoTag.indexOf(el) + 1})`;
    }
    return { testo, ancora: false };
  }

  // Un selettore che alla visita dopo ritrova lo stesso riquadro: dall'elemento verso l'alto finché è unico, fermandosi
  // al primo antenato con un id stabile. '' se non ci si arriva.
  function selettore(el) {
    if (!el || el.nodeType !== 1 || typeof document === 'undefined') return '';
    const pezzi = [];
    for (let n = el, i = 0; n && n.nodeType === 1 && n !== document.documentElement && i < 14; n = n.parentElement, i++) {
      const p = n === document.body ? { testo: 'body', ancora: true } : pezzo(n);
      if (!p) return '';
      pezzi.unshift(p.testo);
      const sel = pezzi.join(' > ');
      if (unico(sel, el) && (p.ancora || pezzi.length >= 2 || n === el)) return sel;
      if (p.ancora) break;
    }
    const sel = pezzi.join(' > ');
    return unico(sel, el) ? sel : '';
  }

  // Le scritte con cui un sito dichiara un annuncio (#1813.2): il resto del testo cambia a ogni visita, la scritta no.
  // Vale solo come pezzo a sé («Offerta · Sponsorizzato», «Sponsorizzato da Marca»), mai dentro una frase di una notizia.
  const SCRITTA_ANNUNCIO = /^(sponsorizzat[oaie]|contenut[oi] sponsorizzat[oi]|pubblicit[àa]|annunci(o)?( pubblicitari(o)?)?|sponsor|sponsored|promoted|promoss[oa]|advertisement|anzeige|publicit[ée]|publicidad|patrocinado)(?=\s|$)/i;
  // Il marchio dopo «da»/«by» ha la maiuscola: «Sponsor da record» è il titolo di una notizia.
  const DEL_MARCHIO = /^\s+(?:da|by|von|par|por)\s+([\p{Lu}\d][^.,;!?]*)$/iu;
  // «AD» maiuscolo sono anche le iniziali di un autore: le parole corte valgono solo come i siti le scrivono, o
  // nell'etichetta del riquadro stesso.
  const SCRITTA_CORTA = /^(Ad|Ads|ad|ads)$/;
  const SEPARATORI = /[\n\r·•|–—]+/;
  const pulisci = (p) => p.replace(/^[\s:()[\]]+|[\s:()[\].]+$/g, '').replace(/\s+/g, ' ');
  function eScritta(t, etichetta) {
    if (SCRITTA_CORTA.test(t) || (etichetta && /^ads?$/i.test(t))) return true;
    const m = t.match(SCRITTA_ANNUNCIO);
    if (!m) return false;
    const resto = t.slice(m[0].length);
    if (!resto) return true;
    const c = resto.match(DEL_MARCHIO);
    return !!c && /^[\p{Lu}\d]/u.test(c[1]) && c[1].trim().split(' ').length <= 4;
  }
  function scrittaAnnuncio(testo, etichetta = false) {
    for (const p of String(testo || '').split(SEPARATORI)) {
      const t = pulisci(p);
      if (t && eScritta(t, etichetta)) return t;
    }
    return '';
  }

  // I pezzi di testo del riquadro in ordine, con le etichette dei suoi elementi; `tutti` false se il riquadro è troppo
  // lungo per leggerlo intero.
  const MAX_NODI = 600;
  function pezziDi(el) {
    const pezzi = [];
    let w = null;
    try { w = document.createTreeWalker(el, 5 /* SHOW_ELEMENT | SHOW_TEXT */); } catch (_) { return { pezzi, tutti: false }; }
    let n = w.currentNode;
    for (let i = 0; n && i < MAX_NODI; n = w.nextNode(), i++) {
      if (n.nodeType === 3) {
        if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentNode && n.parentNode.nodeName)) continue;
        for (const p of String(n.data).split(SEPARATORI)) if (pulisci(p)) pezzi.push(p);
      } else if (n !== el) {
        for (const a of ['aria-label', 'title']) if (n.getAttribute(a)) pezzi.push(n.getAttribute(a));
      }
    }
    return { pezzi, tutti: !n };
  }

  // La scritta da annuncio del riquadro: nella sua etichetta, o in testa o in coda al suo testo, dove gli annunci la
  // portano. In mezzo a un contenuto lungo è l'etichetta di un altro annuncio dentro di lui (#1813.2: l'articolo intero).
  const DAI_BORDI = 2;
  function scrittaDi(el) {
    if (!el || el.nodeType !== 1 || typeof document === 'undefined') return '';
    const propria = scrittaAnnuncio(el.getAttribute('aria-label'), true) || scrittaAnnuncio(el.getAttribute('title'), true);
    if (propria) return propria;
    const { pezzi, tutti } = pezziDi(el);
    const bordi = pezzi.slice(0, DAI_BORDI).concat(tutti ? pezzi.slice(Math.max(DAI_BORDI, pezzi.length - DAI_BORDI)) : []);
    for (const p of bordi) {
      const s = scrittaAnnuncio(p);
      if (s) return s;
    }
    return '';
  }

  // Un riquadro ritrovato dalla scritta ha la misura di un riquadro: più grande è l'impaginazione della pagina.
  function misuraDiRiquadro(el) {
    const r = rettangolo(el);
    const vista = (global.innerWidth || 0) * (global.innerHeight || 0);
    return !r || !vista || (r.width * r.height <= vista * MAX_SCHERMO && r.height <= (global.innerHeight || Infinity));
  }

  // Due parole per riconoscerlo nell'elenco di Sicurezza: la sua etichetta o l'inizio del suo testo. Un annuncio porta
  // davanti la sua scritta, quando nel testo non si legge come pezzo a sé: alla visita dopo lo si ritrova da quella.
  function nota(el) {
    const testo = testoDi(el);
    if (!testo || scrittaAnnuncio(testo)) return testo;
    const s = scrittaDi(el);
    if (!s) return testo;
    const resto = testo.toLowerCase().startsWith(s.toLowerCase()) ? testo.slice(s.length).trim() : testo;
    return (resto ? `${s} · ${resto}` : s).slice(0, 60);
  }

  // Il testo con cui un riquadro si riconosce, la forma di prima di #1813.2: le voci già salvate lo confrontano così.
  function testoDi(el) {
    if (!el || el.nodeType !== 1) return '';
    const etichetta = el.getAttribute('aria-label') || el.getAttribute('title') || '';
    const img = el.querySelector && el.querySelector('img[alt]');
    let testo = etichetta || String(el.innerText || el.textContent || '').trim() || (img && img.alt) || '';
    // Un riquadro incorporato non ha testo suo: lo dice il sito che mostra.
    if (!testo && INCORPORATO.test(el.tagName)) {
      try { testo = `Riquadro di ${new URL(el.getAttribute('src') || el.getAttribute('data') || '', document.baseURI).hostname}`; } catch (_) {}
      if (/^Riquadro di $/.test(testo)) testo = '';
    }
    return testo.replace(/\s+/g, ' ').trim().slice(0, 60);
  }

  // Il riquadro incorporato nel punto (x, y) della pagina, dove l'utente ha usato il tasto destro dentro di lui.
  const INCORPORATO = /^(IFRAME|FRAME|EMBED|OBJECT)$/;
  function incorporatoNelPunto(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || typeof document === 'undefined') return null;
    let sotto = [];
    try { sotto = document.elementsFromPoint(x, y); } catch (_) { return null; }
    return sotto.find((el) => INCORPORATO.test(el.tagName)) || null;
  }

  // I riquadri che si riconoscono dal testo (#1813.1): fra quelli del selettore senza posizione, solo chi ha quel testo,
  // o una scritta da annuncio se la voce ne porta una (#1813.2).
  // Il confronto ignora spazi e maiuscole: a riquadro già nascosto o con un altro a capo il testo letto cambia forma.
  const chiave = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');
  let regole = [];
  const nascosti = new Map();
  let osservatore = null;
  let inCoda = false;
  function applica() {
    inCoda = false;
    for (const r of regole) {
      let tutti = [];
      try { tutti = document.querySelectorAll(r.selettore); } catch (_) { continue; }
      for (const el of tutti) {
        if (nascosti.has(el) || !(r.annuncio ? misuraDiRiquadro(el) && scrittaDi(el) : chiave(testoDi(el)) === r.chiave)) continue;
        nascosti.set(el, [el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')]);
        el.style.setProperty('display', 'none', 'important');
      }
    }
  }
  function pianifica() {
    if (inCoda) return;
    inCoda = true;
    // Prima del disegno se la pagina si vede; una scheda dietro non ha fotogrammi.
    if (document.visibilityState === 'visible' && typeof requestAnimationFrame === 'function') requestAnimationFrame(applica);
    else setTimeout(applica, 100);
  }
  function nascondiPerTesto(nuove) {
    if (typeof document === 'undefined') return;
    for (const [el, [v, p]] of nascosti) {
      if (v) el.style.setProperty('display', v, p); else el.style.removeProperty('display');
    }
    nascosti.clear();
    regole = (Array.isArray(nuove) ? nuove : [])
      .filter((r) => r && typeof r.selettore === 'string' && r.selettore && typeof r.nota === 'string' && chiave(r.nota))
      .map((r) => ({ selettore: r.selettore, chiave: chiave(r.nota), annuncio: !!scrittaAnnuncio(r.nota) }));
    if (osservatore) { osservatore.disconnect(); osservatore = null; }
    if (!regole.length) return;
    try {
      osservatore = new MutationObserver(pianifica);
      osservatore.observe(document, { childList: true, subtree: true, characterData: true });
    } catch (_) {}
    applica();
  }

  global.SN_RIQUADRO_DA_NASCONDERE = { scegli, selettore, nota, incorporatoNelPunto, nascondiPerTesto, scrittaAnnuncio };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_RIQUADRO_DA_NASCONDERE;
})(typeof globalThis !== 'undefined' ? globalThis : self);
