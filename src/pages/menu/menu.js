// Lo strato del menu del tasto destro sopra la scheda (#1053): disegna con src/content/menu.js il menu che il content
// script descrive (#1054) e rimanda al main le voci scelte. Da qui non si legge né si tocca la pagina sotto.
// Regole: patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md
(() => {
  'use strict';
  const api = window.strato;
  const ancora = document.getElementById('ancora');
  const Menu = globalThis.SN_MENU;
  const D = globalThis.SN_MENU_DESCRITTO;
  const Clip = globalThis.SN_CLIPBOARD;
  if (!api || !ancora || !Menu || !D) return;
  let seq = 0;
  let m = null;
  // Una voce chiude il menu e subito dopo dice cosa fare: le due cose arrivano al main come una sola.
  let chiusoOra = false;
  let zitto = false;
  // I riquadri delle spiegazioni stanno fuori dal menu: si chiudono con lui.
  const spiegazioni = new Set();
  function staccaSpiegazioni() {
    for (const fn of spiegazioni) { try { fn(); } catch (_) {} }
    spiegazioni.clear();
  }

  Menu.allaChiusura(() => {
    staccaSpiegazioni();
    if (zitto || !m) return;
    chiusoOra = true;
    const s = seq;
    queueMicrotask(() => { if (chiusoOra) { chiusoOra = false; api.fuori(s); } });
  });

  // La ricerca nella cronologia degli appunti fatta nello strato: il main la conta come quella nella pagina (#1461).
  // Così i gesti del menu (#1471): il riquadro «Altro…», il nome letto su un'icona, un trascinamento finito nel vuoto.
  globalThis.SN_MENU_CONTA = (evento) => {
    if (!evento) return;
    if (evento.misura === 'gesto') { api.chiedi('conta', { ...evento }); return; }
    if (evento.misura !== 'ricerca') return;
    api.chiedi('conta', { pannello: evento.pannello, esito: evento.esito, attesaMs: evento.attesaMs, posizione: evento.posizione });
  };

  function chiedi(canale, dati = {}) {
    if (!m) return;
    const chiude = chiusoOra;
    chiusoOra = false;
    api.chiedi(canale, { seq, id: m.id, ...dati, chiude, resta: chiude && Menu.inConferma() });
  }

  function segno(el) {
    let s = m.segni.get(el);
    if (!s) {
      s = `a${m.ancore.size + 1}`;
      m.segni.set(el, s);
      m.ancore.set(s, el);
    }
    return s;
  }

  // Una voce del content script: la si chiama per numero. Chi apre un pannello passa il bottone, che qui diventa il suo
  // segno; mentre la risposta viaggia la stessa voce non riparte (hover e clic sullo stesso «Altro…»).
  const chiamata = (n) => Object.assign((...args) => {
    if (!m) return;
    const conAncora = args.some((a) => a instanceof Element);
    if (conAncora) {
      const t = m.inVolo.get(n);
      if (t && Date.now() - t < 1000) { chiusoOra = false; return; }
      m.inVolo.set(n, Date.now());
    }
    const op = { speciale: (v) => (v instanceof Element ? { $ancora: segno(v) } : undefined) };
    chiedi('esegui', { n, args: D.descrivi(args, op) });
  }, { n });

  // ── quello che arriva dalla scheda non diventa codice qui ───────────────
  const SVG_VIETATI = new Set(['script', 'foreignobject', 'use', 'image', 'a', 'iframe', 'style', 'animate', 'set', 'animatemotion', 'animatetransform']);
  function pulisciIcona(s) {
    if (typeof s !== 'string' || !/^<svg[\s>]/.test(s)) return s;
    let doc;
    try { doc = new DOMParser().parseFromString(s, 'image/svg+xml'); } catch (_) { return ''; }
    const radice = doc.documentElement;
    if (!radice || radice.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) return '';
    for (const el of [radice, ...radice.querySelectorAll('*')]) {
      if (SVG_VIETATI.has(el.nodeName.toLowerCase())) { el.remove(); continue; }
      for (const a of [...el.attributes]) {
        const nome = a.name.toLowerCase();
        if (nome.startsWith('on') || nome.endsWith('href') || /url\s*\(/i.test(a.value)) el.removeAttribute(a.name);
      }
    }
    return new XMLSerializer().serializeToString(radice);
  }

  const TAG = new Set(['div', 'span', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'small', 'mark', 'code', 'pre', 'kbd',
    'sub', 'sup', 'ul', 'ol', 'li', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'table', 'thead', 'tbody',
    'tfoot', 'tr', 'th', 'td', 'caption', 'del', 'ins', 'abbr', 'button', 'a', 'img', 'template']);
  // Le parole spiegate (#2388) portano il loro numero e la spiegazione sta in un <template>, ripulito come il resto.
  // data-tono: il giallo di un avviso dubbio sul link, che senza diventa rosso come un pericolo sicuro (#725.3).
  const ATTR = new Set(['class', 'title', 'aria-label', 'aria-hidden', 'role', 'hidden', 'data-subject', 'data-tono', 'dir', 'lang',
    'colspan', 'rowspan', 'tabindex', 'data-spiega', 'data-spiega-def', 'data-termine', 'data-tipo']);
  // Un disegno del modello entra solo come immagine data:, che non esegue niente e non carica indirizzi.
  const IMG_SRC = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml)[;,]/i;
  // Un elemento che non passa diventa uno span vuoto, non sparisce: i cammini dei bottoni restano quelli del content script.
  function pulisciIn(radice) {
    for (const el of [...radice.querySelectorAll('*')]) {
      if (!radice.contains(el)) continue;
      const tag = el.localName;
      if (!TAG.has(tag) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') {
        const vuoto = document.createElement('span');
        el.replaceWith(vuoto);
        continue;
      }
      for (const a of [...el.attributes]) {
        const nome = a.name.toLowerCase();
        if (tag === 'img' && (nome === 'alt' || (nome === 'src' && IMG_SRC.test(a.value)))) continue;
        if (!ATTR.has(nome)) el.removeAttribute(a.name);
      }
      if (tag === 'button') el.type = 'button';
      if (tag === 'template') pulisciIn(el.content);
    }
  }
  function pulisciHtml(html) {
    const t = document.createElement('template');
    t.innerHTML = String(html || '');
    pulisciIn(t.content);
    return t.content;
  }

  const classi = (s, base) => [base, ...String(s || '').split(/\s+/).filter((c) => /^[\w-]+$/.test(c) && c !== base)].join(' ');

  function applicaInline(n, d) {
    const el = m && m.inline.get(n);
    if (!el) { if (m) m.attese.set(`i${n}`, d); return; }
    if (d.via) {
      const prima = el.previousElementSibling;
      if (d.sepVia && prima && prima.classList.contains('sn-menu-sep')) prima.remove();
      el.remove();
      return;
    }
    const subject = el.dataset.subject;
    el.className = classi(d.classi, 'sn-menu-inline');
    if (subject) el.dataset.subject = subject;
    el.replaceChildren(pulisciHtml(d.html));
  }

  function applicaCorrezione(n, d) {
    const update = m && m.correzioni.get(n);
    if (!update) { if (m) m.attese.set(`c${n}`, d); return; }
    // La scheda ha risposto: «Controlla» dopo un controllo non riuscito riprova subito.
    m.inVolo.clear();
    update(voce(D.ricostruisci(d.props || {}, { funzione: chiamata })));
  }

  function voce(v) {
    if (Array.isArray(v)) return v.map(voce);
    if (!v || typeof v !== 'object' || typeof v === 'function') return v;
    for (const k of Object.keys(v)) {
      if (k === 'icon') v[k] = pulisciIcona(v[k]);
      else if (v[k] && typeof v[k] === 'object') v[k] = voce(v[k]);
    }
    return v;
  }

  // I contorni degli oggetti (#2555) arrivano in px del documento della scheda: qui si portano nei px dello strato, dal
  // punto del tasto destro visto dai due lati.
  function porta(r) {
    const o = m && m.origine;
    return o && r && [r.x, r.y, r.w, r.h].every(Number.isFinite)
      ? { x: m.punto.x + (r.x - o.x) * o.zoom, y: m.punto.y + (r.y - o.y) * o.zoom, w: r.w * o.zoom, h: r.h * o.zoom } : null;
  }

  function contorni(v) {
    if (!m || !m.origine) return v;
    const giro = (x) => {
      if (Array.isArray(x)) { x.forEach(giro); return; }
      if (!x || typeof x !== 'object') return;
      for (const k of Object.keys(x)) {
        if (k === 'bersaglio' && Array.isArray(x[k])) x[k] = x[k].map(porta).filter(Boolean);
        else if (x[k] && typeof x[k] === 'object') giro(x[k]);
      }
    };
    giro(v);
    return v;
  }

  // L'icona Incolla della griglia: come la voce, la fa il main, e il suo menu è la cronologia che lo strato ha dal main.
  function incollaNellaGriglia(lista, cronologia) {
    const chiave = (e) => (Clip ? Clip.chiave(e) : '');
    for (const x of Array.isArray(lista) ? lista : []) {
      if (!x || !x.$incolla) continue;
      x.onClick = () => chiedi('incolla');
      x.cronologia = {
        history: cronologia,
        forme: (m && m.forme) || [],
        onForma: (forma) => chiedi('incolla', { forma: String(forma || '') }),
        onPick: (e) => chiedi('scegli', { chiave: chiave(e) }),
        onRemove: (e) => chiedi('togli', { chiave: chiave(e) }),
        onRestore: (e, posto) => chiedi('rimetti', { chiave: chiave(e), posto }),
        onClear: () => chiedi('svuota'),
      };
    }
    return lista;
  }

  function costruisci(lista, cronologia) {
    const items = contorni(voce(D.ricostruisci(Array.isArray(lista) ? lista : [], { funzione: chiamata })));
    return items.filter((it) => it && typeof it === 'object').map((it) => {
      if (it.type === 'row') {
        incollaNellaGriglia(it.items, cronologia);
        if (it.altro) incollaNellaGriglia(it.altro.items, cronologia);
        return it;
      }
      if (it.type === 'inline' && Number.isInteger(it.$inline)) {
        const n = it.$inline;
        return {
          type: 'inline', subject: it.subject || '', content: it.content || '',
          onMount: (el) => {
            m.inline.set(n, el);
            // Le parole spiegate della sezione (#2388): «Spiegami di più» lo fa il content script, che ha la selezione;
            // la copia la scrive il main, appunti e cronologia come il Copia del menu.
            const stacca = globalThis.SN_SPIEGAZIONI?.attacca(el, {
              chiedi: (_testo, _parola, termine) => chiedi('esegui', { inline: n, piu: String(termine || '') }),
              copia: (testo) => chiedi('copia', { testo: String(testo || '') }),
            });
            if (typeof stacca === 'function') spiegazioni.add(stacca);
            // La rotella e Ctrl (Cmd) su un collegamento della spiegazione lo aprono dietro, come nella pagina.
            const premuto = (e) => {
              if (e.type === 'auxclick' && e.button !== 1) return;
              const b = e.target.closest && e.target.closest('button, a, [role="button"]');
              const cammino = b && el.contains(b) ? D.cammino(el, b) : null;
              if (!cammino) return;
              e.preventDefault();
              e.stopPropagation();
              chiedi('esegui', { inline: n, cammino, sfondo: e.type === 'auxclick' || e.ctrlKey || e.metaKey });
            };
            el.addEventListener('click', premuto);
            el.addEventListener('auxclick', premuto);
            const d = m.attese.get(`i${n}`);
            if (d) { m.attese.delete(`i${n}`); applicaInline(n, d); }
          },
        };
      }
      if (it.type === 'correction' && Number.isInteger(it.$corr)) {
        const n = it.$corr;
        return {
          ...it,
          onMount: (_wrap, update) => {
            m.correzioni.set(n, update);
            const d = m.attese.get(`c${n}`);
            if (d) { m.attese.delete(`c${n}`); applicaCorrezione(n, d); }
          },
        };
      }
      return it;
    });
  }

  function applicaTema(tema, tokens) {
    let t = tema === 'dark' || tema === 'light' ? tema : null;
    if (!t) { try { t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch (_) { t = 'light'; } }
    document.documentElement.dataset.snTheme = t;
    try { globalThis.SN_THEME_TOKENS?.applyToDocument(document, tokens && typeof tokens === 'object' ? tokens : {}); } catch (_) {}
  }

  function chiudiZitto() {
    zitto = true;
    try { Menu.close(); } finally { zitto = false; }
    chiusoOra = false;
  }

  api.onMostra((d) => {
    if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return;
    chiudiZitto();
    seq = Number(d.seq) || 0;
    ancora.style.left = `${d.x}px`;
    ancora.style.top = `${d.y}px`;
    ancora.hidden = false;
    m = null;
    if (!d.menu || typeof d.menu.id !== 'string') return;
    m = {
      id: d.menu.id, ancore: new Map(), segni: new WeakMap(), inline: new Map(), correzioni: new Map(),
      attese: new Map(), inVolo: new Map(), restaAperto: !!d.menu.keepOnScroll,
      punto: { x: d.x, y: d.y }, cronologia: [], combinazioni: d.combinazioni && typeof d.combinazioni === 'object' ? d.combinazioni : {},
      origine: d.menu.origine && [d.menu.origine.x, d.menu.origine.y].every(Number.isFinite)
        ? { x: d.menu.origine.x, y: d.menu.origine.y, zoom: Number(d.menu.origine.zoom) > 0 ? Number(d.menu.origine.zoom) : 1 } : null,
    };
    applicaTema(d.tema, d.tokens);
    window.SN_TASTI.usaSceltePrese(d.tastiPresi);
    const cronologia =Array.isArray(d.cronologia) ? d.cronologia.filter((e) => e && typeof e === 'object') : [];
    m.cronologia = cronologia;
    m.forme = Array.isArray(d.forme) ? d.forme.filter((f) => typeof f === 'string') : [];
    const questo = m;
    // Su un testo selezionato il menu si apre accanto, entro le righe dal punto scelte nelle Preferenze (#1450).
    const sel = porta(d.menu.selezione);
    const riga = sel && m.origine ? Number(d.menu.selezione.riga) * m.origine.zoom : 0;
    const accanto = sel && riga > 0 && d.righeSelezione > 0 ? { sel, distanza: d.righeSelezione * riga } : null;
    const disegna = () => {
      if (m !== questo) return;
      Menu.open({ x: d.x, y: d.y, items: costruisci(d.menu.items, cronologia), keepOnScroll: !!d.menu.keepOnScroll, tastiera: d.menu.tastiera === true, accanto });
      // Senza questa risposta il main dichiara lo strato guasto e lo ricrea (#1056).
      if (Menu.isOpen()) api.disegnato(seq);
      m.disegnato = true;
      if (m.attese.has('riga')) applicaRiga(m.attese.get('riga'));
      if (typeof d.menu.premi === 'string') premiLIcona(d.menu.premi);
    };
    // Lo strato era nascosto grande zero: finché la pagina non ha la misura della scheda, il menu si poserebbe nell'angolo.
    quandoMisura(d.w, d.h, disegna);
  });

  // Arrivata prima del disegno (lo strato aspetta ancora la sua misura) aspetta, o la griglia resterebbe quella di partenza.
  function applicaRiga(d) {
    if (!m.disegnato) { m.attese.set('riga', d); return; }
    Menu.refreshIconRow(incollaNellaGriglia(costruisci(d.items, m.cronologia), m.cronologia), {
      vuota: d.vuota === true, altro: incollaNellaGriglia(costruisci(d.altro, m.cronologia), m.cronologia),
    });
  }

  // Aperto da una combinazione di tasti (#2556) sull'icona che apre una scelta: la scelta è già aperta.
  function premiLIcona(verbo) {
    const b = document.querySelector(`.sn-menu-griglia [data-sn-verbo="${CSS.escape(verbo)}"]`);
    if (!b) return;
    if (b.closest('.sn-menu-altro')?.hidden) document.querySelector('.sn-menu-griglia .sn-menu-row-overflow')?.click();
    b.click();
  }

  function quandoMisura(w, h, fn) {
    const giusta = () => !(w > 0 && h > 0) || (Math.abs(window.innerWidth - w) <= 1 && Math.abs(window.innerHeight - h) <= 1);
    if (giusta()) { fn(); return; }
    let fatto = false;
    const via = () => {
      if (fatto) return;
      fatto = true;
      window.removeEventListener('resize', guarda);
      clearTimeout(t);
      fn();
    };
    const guarda = () => { if (giusta()) via(); };
    const t = setTimeout(via, 500);
    window.addEventListener('resize', guarda);
  }

  api.onAggiorna((d) => {
    if (!m || !d || d.id !== m.id) return;
    if (d.cosa === 'inline' && Number.isInteger(d.n)) applicaInline(d.n, d);
    else if (d.cosa === 'correzione' && Number.isInteger(d.n)) applicaCorrezione(d.n, d);
    else if (d.cosa === 'riga') applicaRiga(d);
    else if (d.cosa === 'fuori') {
      // L'anteprima finisce in innerHTML: passa solo un SVG ripulito, il resto come testo.
      const ic = pulisciIcona(String(d.svg || ''));
      const icon = /^<svg[\s>]/.test(ic) ? ic : ic.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      Menu.trascinaDaFuori({ fase: String(d.fase || ''), id: String(d.icona || ''), x: Number(d.x) || 0, y: Number(d.y) || 0, icon });
    } else if (d.cosa === 'collegamento-apri') {
      m.inVolo.clear();
      const el = m.ancore.get(String(d.ancora || ''));
      // Arrivata tardi, con un altro pannello già aperto dall'utente: vale quello.
      if (!el || !el.isConnected) return;
      const opts = D.ricostruisci(d.opts || {}, { funzione: chiamata });
      Menu.openLinkSubmenu(el, { valore: String(opts.valore || ''), onApplica: opts.onApplica });
    }
  });

  api.onVia(() => {
    chiudiZitto();
    m = null;
    seq = 0;
    ancora.hidden = true;
  });

  // Con una spiegazione aperta Esc chiude lei e non il menu (#2388): il main, che vede il tasto per primo, lo passa qui.
  let spiegazioneAperta = false;
  new MutationObserver(() => {
    const ora = !!(m && document.querySelector('.filo-spiega-riquadro, .filo-spiega-menu'));
    if (ora === spiegazioneAperta) return;
    spiegazioneAperta = ora;
    api.chiedi('spiegazione', { seq, aperta: ora });
  }).observe(document.body, { childList: true });

  // La cronologia degli appunti si cerca scrivendo, e l'indirizzo di un collegamento si scrive (#1434): aperte, lo strato
  // prende la tastiera.
  let cerca = null;
  new MutationObserver(() => {
    const c = m ? document.querySelector('.sn-menu-history-search-input, .sn-menu-link-campo') : null;
    if (c && c !== cerca) chiedi('tastiera');
    cerca = c;
  }).observe(document.documentElement, { childList: true });

  // La pila degli avvisi della barra sta sotto lo strato: il main sa così dove sono i pannelli, per nasconderla lì e
  // fermarne i tempi (#1288, #1719). Pannelli e sottomenu si posano per qualche frame: si seguono per mezzo secondo.
  // Un timer e non requestAnimationFrame: a strato nascosto il frame non arriva, e il giro resterebbe preso.
  let ultimeZone = '';
  let zoneFino = 0;
  let giroZone = 0;
  function segnalaZone() {
    zoneFino = Date.now() + 500;
    if (giroZone) return;
    const giro = () => {
      giroZone = 0;
      if (!m || !seq) { ultimeZone = ''; return; }
      const zone = [...document.querySelectorAll('.sn-menu')].map((el) => el.getBoundingClientRect())
        .filter((r) => r.width >= 1 && r.height >= 1)
        .map((r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }));
      const firma = `${seq}:${JSON.stringify(zone)}`;
      if (firma !== ultimeZone) { ultimeZone = firma; api.zone(seq, zone); }
      if (Date.now() < zoneFino) giroZone = setTimeout(giro, 16);
    };
    giroZone = setTimeout(giro, 0);
  }
  new MutationObserver(segnalaZone).observe(document.documentElement, { childList: true });
  window.addEventListener('resize', segnalaZone);

  // Le icone trascinate dalla fila verso la barra laterale: i px dello strato sono quelli della scheda (#871, #1434). Il
  // gesto e quale icona può andare nella barra li decide menu.js, lo stesso della pagina.
  Menu.setPonteBarra((d) => api.barra(d));

  // Il menu di un'icona (#2556): legge le combinazioni arrivate col menu e scrive dal main. L'uso si conta anche subito
  // dopo la chiusura, prima che la voce parta: non passa da `chiedi`, che prenderebbe per sé il «chiude».
  const alMain = async (dati) => {
    if (!m) return null;
    const questo = m;
    try {
      const r = await api.icona({ seq, id: questo.id, ...dati });
      if (r && r.ok && r.combinazioni) questo.combinazioni = r.combinazioni;
      return r;
    } catch (_) { return null; }
  };
  Menu.setPonteIcona({
    combinazioni: () => (m && m.combinazioni) || {},
    assegna: (azione, valore, chiudendo) => alMain({ op: 'combinazione', azione, valore, chiudendo: chiudendo === true }),
    registra: (attivo) => { alMain({ op: 'registra', attivo: attivo === true }); },
    blocca: (icona, si) => alMain({ op: 'blocca', icona, si: si === true }),
    uso: (contesto, icona) => { if (m) api.chiedi('uso', { seq, id: m.id, contesto, icona }); },
  });
  Menu.setPostoScheda((on) => { if (m) api.chiedi('posto', { seq, id: m.id, on: on === true }); });

  // Fuori dal menu c'è solo lo strato vuoto: chiude, e se il clic è un tasto destro (sul Mac anche Ctrl+clic) il main
  // apre lì il menu nuovo sulla scheda.
  const vuoto = (t) => t === document.documentElement || t === document.body || t === ancora;
  const fuori = (e) => {
    if (!seq || !vuoto(e.target)) return;
    e.preventDefault();
    api.fuori(seq, { clic: { x: e.clientX, y: e.clientY, button: e.button, ctrl: e.ctrlKey, meta: e.metaKey } });
  };
  document.addEventListener('pointerdown', fuori, true);
  // La rotella passa sotto in tutti e due i casi: il menu di una selezione o di una parola resta mentre la pagina scorre,
  // quello normale si chiude e la pagina scorre già da questo giro (#1054.2).
  document.addEventListener('wheel', (e) => {
    if (!seq || !vuoto(e.target)) return;
    e.preventDefault();
    const rotella = { x: e.clientX, y: e.clientY, dx: e.deltaX, dy: e.deltaY };
    if (m && m.restaAperto) api.chiedi('rotella', { seq, id: m.id, ...rotella });
    else api.fuori(seq, { rotella });
  }, { capture: true, passive: false });
  document.addEventListener('contextmenu', (e) => e.preventDefault(), true);
})();
