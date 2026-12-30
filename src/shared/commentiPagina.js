// I commenti già caricati nella pagina per l'Aiuto (#3018), anche fuori schermo e con le risposte aperte, o dove non si
// riconoscono il testo già caricato: `leggi` gira nella pagina, `perModello` nel main, che non si fida di quello che arriva.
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

  // ── I componenti del sito (shadow DOM aperto): i commenti di alcuni giornali stanno lì, e nessun selettore ci entra. ──
  const diFilo = (el) => { try { return !!el.closest('.sn-sidebar, [data-sn-ui]'); } catch (_) { return false; } };

  function radiciDi(d) {
    const out = [];
    const visita = (r) => {
      out.push(r);
      for (const el of r.querySelectorAll('*')) if (el.shadowRoot && !diFilo(el)) visita(el.shadowRoot);
    };
    visita(d);
    return out;
  }

  const cercaIn = (radici, sel) => radici.flatMap((r) => Array.from(r.querySelectorAll(sel)));

  function figliDi(n) {
    if (n.shadowRoot && !diFilo(n)) return n.shadowRoot.childNodes;
    if (n.tagName === 'SLOT' && n.assignedNodes) { const a = n.assignedNodes({ flatten: true }); if (a.length) return a; }
    return n.childNodes;
  }

  function sopra(el) {
    if (el.parentElement) return el.parentElement;
    const r = el.getRootNode ? el.getRootNode() : null;
    return (r && r.host) || null;
  }

  function vicinoSopra(el, prova) {
    for (let p = el; p; p = sopra(p)) if (prova(p)) return p;
    return null;
  }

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
      for (const c of figliDi(n)) {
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

  // «40 commenti», «Commenti (40)», «40 thoughts on “Post”» (i titoli di WordPress), scritti da soli in un titolo, un tasto
  // o un contatore. Il numero serve a sapere se la raccolta è arrivata in fondo: uno dubbio (due diversi) non vale niente.
  const NUMERO = '\\d[\\d.,\\s\\u00a0\\u202f]*(?:k|mila|mln|m)?';
  const RE_CONTO = new RegExp(`^\\W*(?:(${NUMERO})\\s*(?:comment(?:s|[io]|aires?)?|thoughts?|responses?)(?:\\s+(?:su|on|to|a|sur)\\b.*)?`
    + `|(?:tutti i |all )?(?:comments?|commenti|commentaires)\\s*[(:·\\[]?\\s*(${NUMERO}))\\W*$`, 'i');
  const SEL_CONTO = 'h1, h2, h3, h4, h5, h6, button, [role="button"], [role="heading"], [role="tab"], summary, a[href^="#"], [class*="comment" i][class*="count" i], [class*="comment" i][class*="title" i], [id*="comment" i][id*="count" i]';

  function totaleGenerico(radici, trovati) {
    const post = cercaIn(radici, 'shreddit-post[comment-count]')[0];
    if (post) return `${pulito(post.getAttribute('comment-count'), 20)} commenti`;
    const suoi = new Set();
    const altri = new Set();
    for (const el of cercaIn(radici, SEL_CONTO)) {
      const testo = pulito(el.textContent, 121);
      const m = testo.length <= 120 && RE_CONTO.exec(testo);
      if (!m || diFilo(el) || vicinoSopra(el, (p) => trovati.has(p))) continue;
      const n = pulito(m[1] || m[2], 20);
      // Un commento solo il sito lo dice anche per ogni articolo consigliato: il numero vale se sta nella sezione dei commenti.
      if (vicinoSopra(el, (p) => contenitore(p))) suoi.add(n);
      else if (!vicinoSopra(el, (p) => /^(NAV|ASIDE)$/.test(p.tagName))) altri.add(n);
    }
    const scelto = suoi.size ? [...suoi][0] : altri.size === 1 ? [...altri][0] : '';
    return scelto ? `${scelto} commenti` : '';
  }

  function totaleDichiarato(d, radici, trovati) {
    try {
      const n = Array.from(d.querySelectorAll('ytd-comments-header-renderer #count, #comments-button .yt-spec-button-shape-with-label__label'))
        .find(nellaSchedaAttiva);
      if (n) return pulito(n.textContent, 40);
      return ospite(d).endsWith('youtube.com') ? '' : totaleGenerico(radici, trovati);
    } catch (_) { return ''; }
  }

  function ospite(d) {
    try { return String(d.location.hostname || '').toLowerCase(); } catch (_) { return ''; }
  }

  // ── Ogni altro sito (#3018 r1): blog, forum, social. Un nodo è «di commento» se una sua classe, il suo id o un suo
  // data-* nomina «comment»; moduli, titoli e contatori no. Il commento è il livello in cui quei nodi si ripetono.
  const SEL_GENERICO = '[class*="comment" i], [id*="comment" i], [data-e2e*="comment" i], [data-testid*="comment" i]';
  const RE_ESCLUSO = /form|respond|composer|editor|input|count|header|title|link|button|toggle|icon|avatar|sort|filter|empty|loading|placeholder|widget|recent|more|navig|pagin|pager|[-_]nav\b/i;
  // Un nome che dice «i commenti» e non «un commento»: da solo, senza commenti dentro, non è un commento da leggere.
  const RE_CONTENITORE = /comments|commenti(?![a-z])|commentaires|comment[-_]?(list|area|section|sezione|panel|tree|feed|stream|region)/i;
  const RE_SINGOLO = /item|entry|single|body|text|content|card|row|level|bubble|node/i;
  // Quello che la sezione vuota scrive al posto dei commenti.
  const RE_NESSUNO = /^\W*((ancora |per ora )?(nessun|0) comment|(non ci sono|non c'è|there are no|no) (ancora |yet )?(nessun )?comment|no comments|(sii|be) (il|the) (primo|first))/i;
  const TAG_FUORI = /^(HTML|BODY|HEAD|SCRIPT|STYLE|NOSCRIPT|TEMPLATE|A|BUTTON|INPUT|TEXTAREA|SELECT|FORM|IMG|SVG|TIME|LABEL)$/i;
  const TAG_SENZA_TESTO = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/i;

  // Dove vale una forma dedicata la lettura generica raccoglierebbe solo rumore. Il Reddit nuovo si riconosce dalla sua
  // app, non dal dominio: old.reddit.com (e www con la preferenza del vecchio) non ce l'ha, e lì vale la generica (#3018.1).
  function haLaSuaForma(d) {
    const host = ospite(d);
    if (/(^|\.)youtube\.com$/.test(host)) return true;
    try { return /(^|\.)reddit\.com$/.test(host) && !!d.querySelector('shreddit-app, shreddit-post, shreddit-comment-tree'); } catch (_) { return false; }
  }

  function nomeDiCommento(el) {
    if (!el || el.nodeType !== 1 || TAG_FUORI.test(el.tagName)) return '';
    const nomi = [
      ...String(el.getAttribute('class') || '').split(/\s+/),
      String(el.getAttribute('data-e2e') || ''), String(el.getAttribute('data-testid') || ''),
      String(el.id || '').replace(/\d+/g, ''),
    ];
    return nomi.find((n) => /comment/i.test(n) && !RE_ESCLUSO.test(n)) || '';
  }

  function firma(el) { return `${el.tagName}|${nomeDiCommento(el)}`; }

  function contenitore(el) {
    const n = nomeDiCommento(el);
    return RE_CONTENITORE.test(n) && !RE_SINGOLO.test(n);
  }

  function genitoreDiCommento(el) {
    const p = sopra(el);
    return p ? vicinoSopra(p, nomeDiCommento) : null;
  }

  // Il testo del nodo senza quello dei nodi in `salta` (le sue risposte), coi blocchi separati da uno spazio.
  function testoSenza(el, salta) {
    let s = '';
    const visita = (n) => {
      for (const c of figliDi(n)) {
        if (s.length > MAX_TESTO * 2) return;
        if (c.nodeType === 3) s += c.nodeValue;
        else if (c.nodeType === 1 && !salta.has(c) && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|BUTTON|TEXTAREA|INPUT|SELECT|SVG)$/i.test(c.tagName)) {
          visita(c);
          s += ' ';
        }
      }
    };
    visita(el);
    return s;
  }

  function generici(radici, aggiungi) {
    let nodi = [];
    try { nodi = cercaIn(radici, SEL_GENERICO).filter((el) => nomeDiCommento(el) && !diFilo(el)); } catch (_) { return; }
    const figli = new Map();
    const cime = [];
    for (const el of nodi) {
      const p = genitoreDiCommento(el);
      if (!p) { cime.push(el); continue; }
      if (!figli.has(p)) figli.set(p, []);
      figli.get(p).push(el);
    }
    // Scende finché trova un livello che si ripete (i commenti); un nodo con parti tutte diverse è un commento solo, se il
    // suo nome non dice che è la sezione. `ripetuto`: el sta in un livello così, quindi è lui un commento anche se vuoto.
    const commentiDi = (el, ripetuto = false) => {
      const sotto = figli.get(el) || [];
      const sezione = !ripetuto && contenitore(el);
      if (!sotto.length) return sezione ? [] : [el];
      // Dentro un commento quelli con la sua stessa forma sono le sue risposte: il commento è lui.
      if (sotto.some((x) => firma(x) === firma(el)) && !sezione) return [el];
      if (sotto.length === 1) return commentiDi(sotto[0], ripetuto);
      const conta = new Map();
      for (const x of sotto) conta.set(firma(x), (conta.get(firma(x)) || 0) + 1);
      const [migliore, n] = [...conta.entries()].sort((a, b) => b[1] - a[1])[0];
      if (n < 2 && !sezione) return [el];
      const presi = sotto.flatMap((x) => {
        const uguali = n >= 2 && firma(x) === migliore;
        if (contenitore(x)) return commentiDi(x, uguali);
        return uguali ? [x] : [];
      });
      if (presi.length || n >= 2 || sotto.some(contenitore)) return presi;
      const soli = sotto.filter((x) => /^comment$|item|entry|single/i.test(nomeDiCommento(x)));
      return soli.length ? soli : [el];
    };
    // Le risposte: i nodi con la stessa forma del commento, annidati dentro di lui.
    const emetti = (el, risposta) => {
      const f = firma(el);
      const risposte = [];
      const cerca = (n) => { for (const x of figli.get(n) || []) { if (firma(x) === f) risposte.push(x); else cerca(x); } };
      cerca(el);
      aggiungi({ autore: '', testo: testoSenza(el, new Set(risposte)), voti: '', quando: '', risposta, generico: true }, el);
      for (const r of risposte) emetti(r, true);
    };
    const primi = cime.flatMap((r) => commentiDi(r));
    if (primi.length === 1 && RE_NESSUNO.test(pulito(testoSenza(primi[0], new Set()), 200))) return;
    for (const c of primi) emetti(c, false);
  }

  // Dove i commenti non si riconoscono (X, Facebook, Instagram, Discourse: nomi generati o parole loro) l'Aiuto riceve
  // il testo già caricato della pagina, anche fuori schermo: una regola che non dipende da come il sito scrive il codice.
  function testoDellaPagina(d, radici, tetto) {
    const corpo = d.body;
    if (!corpo) return null;
    const resa = (el) => { try { return el.getClientRects().length > 0; } catch (_) { return true; } };
    // Un dialogo aperto sopra la pagina (il post di Facebook coi suoi commenti) è quello che l'utente guarda: va in testa,
    // così il tetto non lo lascia fuori; il resto segue, perché un dialogo può anche essere solo l'avviso dei cookie.
    let dialoghi = [];
    try { dialoghi = Array.from(d.querySelectorAll('[aria-modal="true"], dialog[open]')).filter((x) => resa(x) && !diFilo(x)).reverse(); } catch (_) {}
    const conDialogo = (el) => dialoghi.some((x) => el.contains(x));
    const testoDi = (el) => `\n${typeof el.innerText === 'string' ? el.innerText : el.textContent}\n`;
    let s = '';
    const leggiNodo = (c) => {
      if (c.nodeType === 3) { s += c.nodeValue; return; }
      // innerText di un nodo non reso è il suo testo grezzo: quello nascosto non si legge.
      if (c.nodeType !== 1 || TAG_SENZA_TESTO.test(c.tagName) || diFilo(c) || !resa(c) || dialoghi.includes(c)) return;
      if (conDialogo(c)) { for (const f of c.childNodes) leggiNodo(f); return; }
      s += testoDi(c);
    };
    for (const x of dialoghi) s += testoDi(x);
    for (const c of corpo.childNodes) leggiNodo(c);
    // innerText non entra nei componenti: il loro testo si aggiunge in fondo.
    for (const r of radici.slice(1)) for (const c of r.childNodes) if (c.nodeType === 1 || resa(r.host)) leggiNodo(c);
    s = s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return s ? { testo: s.slice(0, tetto), lunghezza: s.length } : null;
  }

  // `tetto` e `massimo` li alza chi raccoglie tutti i commenti (#3063); `suNodo` riceve l'elemento di ognuno.
  function leggi(doc, { tetto = TETTO_CARATTERI, massimo = MAX_COMMENTI, suNodo = null } = {}) {
    const d = doc || (typeof document !== 'undefined' ? document : null);
    if (!d || !d.querySelectorAll) return null;
    const commenti = [];
    // Oltre il tetto i commenti si contano soltanto: il modello saprà quanti ne restano fuori, senza portarli nel messaggio.
    let altri = 0;
    let caratteri = 0;
    const trovati = new Set();
    const aggiungi = (c, el) => {
      const testo = pulito(c.testo, MAX_TESTO + 1);
      if (!testo) return;
      trovati.add(el);
      if (suNodo) suNodo(el);
      if (caratteri > tetto || commenti.length >= massimo) { altri++; return; }
      caratteri += testo.length + 40;
      commenti.push({ ...c, testo });
    };
    let radici = [];
    let nodi = [];
    try { radici = radiciDi(d); nodi = cercaIn(radici, TUTTE); } catch (_) { return null; }
    for (const el of nodi) {
      if (diFilo(el) || !nellaSchedaAttiva(el)) continue;
      const f = FORME.find((x) => el.matches(x.sel));
      if (!f) continue;
      const genitore = sopra(el) && vicinoSopra(sopra(el), (p) => p.matches(TUTTE));
      aggiungi({
        autore: pulito(f.attrAutore ? el.getAttribute(f.attrAutore) : testoDi(el, f.autore), MAX_CAMPO),
        testo: f.testo ? (testoDi(el, f.testo) || testoProprio(el)) : testoProprio(el),
        voti: pulito(f.attrVoti ? el.getAttribute(f.attrVoti) : testoDi(el, f.voti), 20),
        quando: pulito(testoDi(el, f.quando), 40),
        risposta: f.risposta ? f.risposta(el) : !!genitore,
      }, el);
    }
    const conForma = haLaSuaForma(d);
    if (!nodi.length && !conForma) generici(radici, aggiungi);
    const pagina = !commenti.length && !altri && !conForma ? testoDellaPagina(d, radici, tetto) : null;
    // Se è la pagina di un video di YouTube lo decide il main dall'indirizzo della scheda, non la pagina.
    return { commenti, altri, totale: totaleDichiarato(d, radici, trovati),...(pagina ? { pagina } : {}) };
  }

  // Un commento com'è scritto al modello, o '' se non ha testo.
  function rigaDi(c) {
    if (!c || typeof c !== 'object') return '';
    let testo = pulito(c.testo, MAX_TESTO + 1);
    if (!testo) return '';
    if (testo.length > MAX_TESTO) testo = `${testo.slice(0, MAX_TESTO)} [… commento tagliato qui]`;
    // Un commento letto con la forma generica ha l'autore dentro il testo: «anonimo» sarebbe falso.
    const meta = c.generico === true ? [] : [pulito(c.autore, MAX_CAMPO) || 'anonimo'];
    const voti = pulito(c.voti, 20);
    if (voti) meta.push(`${voti} mi piace`);
    const quando = pulito(c.quando, 40);
    if (quando) meta.push(quando);
    return `${c.risposta === true ? '    ↳ ' : '- '}${meta.length ? `${meta.join(' · ')}: ` : ''}${testo}`;
  }

  // Quello che arriva dalla pagina è un dato qualunque: si tengono solo stringhe, coi loro tetti. Oltre il tetto si dice
  // quanti commenti restano fuori: mai un taglio muto.
  // `youtube`: lo decide il main dall'indirizzo della scheda (r4); senza, vale quello scritto in `grezzi`.
  function perModello(grezzi, { tetto = TETTO_CARATTERI, youtube } = {}) {
    if ((!grezzi || typeof grezzi !== 'object') && youtube === true) grezzi = { commenti: [] };
    if (!grezzi || typeof grezzi !== 'object') return null;
    const lista = Array.isArray(grezzi.commenti) ? grezzi.commenti.slice(0, MAX_COMMENTI) : [];
    const righe = [];
    let usati = 0;
    let presi = 0;
    for (const c of lista) {
      const riga = rigaDi(c);
      if (!riga) continue;
      if (usati + riga.length + 1 > tetto) break;
      righe.push(riga);
      usati += riga.length + 1;
      presi++;
    }
    const altri = Number.isInteger(grezzi.altri) && grezzi.altri > 0 ? Math.min(grezzi.altri, 1e6) : 0;
    const validi = lista.filter((c) => c && typeof c === 'object' && pulito(c.testo, 1)).length + altri;
    const suYoutube = typeof youtube === 'boolean' ? youtube : grezzi.youtube === true;
    return {
      testo: righe.join('\n'),
      presi,
      caricati: validi,
      fuori: validi - presi,
      totale: pulito(grezzi.totale, 40),
      youtube: suYoutube,
      pagina: presi || suYoutube ? null : paginaPerModello(grezzi.pagina, tetto),
    };
  }

  // Il testo della pagina al posto dei commenti: a capo tenuti, tetto dichiarato con la lunghezza vera.
  function paginaPerModello(p, tetto) {
    if (!p || typeof p !== 'object' || typeof p.testo !== 'string') return null;
    const testo = p.testo.replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, tetto);
    if (!testo) return null;
    const dichiarata = Number.isInteger(p.lunghezza) ? Math.min(p.lunghezza, 1e9) : 0;
    const lunghezza = Math.max(dichiarata, testo.length);
    return { testo, lunghezza, tagliato: lunghezza > testo.length };
  }

  global.SN_COMMENTI_PAGINA = {
    leggi, perModello, rigaDi, radiciDi, cercaIn, sopra, vicinoSopra, diFilo, contenitore, nomeDiCommento, SEL_GENERICO, TETTO_CARATTERI, MAX_TESTO,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
