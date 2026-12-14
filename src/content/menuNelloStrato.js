// Il menu del tasto destro nello strato di Filo sopra la scheda (#1054, acceso di serie da #1055): qui restano il
// contesto e le funzioni delle voci, tenute per numero; nel documento entra solo la riserva, se lo strato non disegna.
// Regole: patterns/il-menu-del-tasto-destro-sta-in-uno-strato-sopra-la-scheda.md

(function (global) {
  'use strict';

  const Menu = global.SN_MENU;
  const D = global.SN_MENU_DESCRITTO;
  const MSG = global.SN_MSG && global.SN_MSG.MSG;
  if (!Menu || !D || !MSG || typeof chrome === 'undefined' || !chrome.runtime) return;

  // Lo chiede il preload al main, una volta, e di nuovo dopo un cambio delle impostazioni.
  function acceso() {
    try { return typeof global.SN_STRATO_MENU_ACCESO === 'function' && global.SN_STRATO_MENU_ACCESO() === true; } catch (_) { return false; }
  }

  // Lo strato disegna in qualche decina di ms (le misure stanno nel pattern in testa al file); oltre questo tempo, o a
  // un suo no, il menu si apre nella pagina come prima del passo 4 (#1055).
  const RISERVA_MS = 1500;

  const locale = {
    open: Menu.open,
    close: Menu.close,
    openLinkSubmenu: Menu.openLinkSubmenu,
    refreshIconRow: Menu.refreshIconRow,
    isSubMenuOpen: Menu.isSubMenuOpen,
    isOpen: Menu.isOpen,
    testoNascosto: Menu.testoNascosto,
    trascinaDaFuori: Menu.trascinaDaFuori,
  };

  // Le sezioni che si riempiono dopo (spiegazioni) e le righe di correzione nascono in un documento senza finestra:
  // il sito non lo raggiunge, e un'immagine scritta lì dentro non si scarica. Lo strato ne riceve una copia pulita.
  let inerte = null;
  function documentoInerte() {
    if (!inerte) inerte = document.implementation.createHTMLDocument('');
    return inerte;
  }

  // Un bottone dello strato passato a una voce (l'ancora della griglia «Altro…» o del campo del collegamento, #1434): qui
  // è solo il suo segno.
  class Ancora {
    constructor(segno) { this.segno = String(segno); }
  }

  let corrente = null;
  let contatore = 0;

  // Nella griglia a icone (#2555) Incolla e la sua cronologia li fa il main con lo strato: l'icona arriva senza le
  // funzioni della pagina, col segno che lo strato riconosce.
  const perLoStrato = (lista) => (Array.isArray(lista) ? lista : []).map((x) => (x && x.cronologia
    ? { ...x, onClick: null, cronologia: null, $incolla: true } : x));

  function nuovoId() {
    contatore += 1;
    return `${Date.now().toString(36)}-${contatore}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function invia(tipo, dati) {
    try {
      return Promise.resolve(chrome.runtime.sendMessage({ type: tipo, ...dati })).catch(() => null);
    } catch (_) { return Promise.resolve(null); }
  }

  function opDi(m) {
    return {
      speciale(v) {
        if (typeof v === 'function') { m.funzioni.push(v); return { $fn: m.funzioni.length - 1 }; }
        if (v instanceof Ancora) return { $ancora: v.segno };
        if (v && typeof v === 'object' && typeof v.nodeType === 'number') return null;
        return undefined;
      },
    };
  }

  function aggiorna(m, cosa, dati) {
    if (corrente !== m) return;
    invia(MSG.STRATO_MENU_AGGIORNA, { id: m.id, cosa, ...dati });
  }

  // `riserva`: il menu passa alla pagina, e chi l'ha aperto saprà della chiusura da lì.
  function pulisci(m, { riserva = false } = {}) {
    if (!m) return;
    for (const fn of m.pulizie.splice(0)) { try { fn(); } catch (_) {} }
    if (!riserva && typeof m.alChiudere === 'function') { try { m.alChiudere(); } catch (_) {} }
    m.alChiudere = null;
    if (corrente === m) corrente = null;
  }

  function riserva(m, opzioni) {
    if (corrente !== m) return;
    invia(MSG.STRATO_MENU_CHIUDI, { id: m.id });
    pulisci(m, { riserva: true });
    try { locale.open(opzioni); } catch (e) { console.error(e); }
  }

  // Una sezione che cresce dopo: ogni cambio diventa una copia del suo HTML, spedita allo strato al fotogramma dopo.
  function montaInline(m, n, it, dopoSeparatore) {
    const doc = documentoInerte();
    const radice = doc.createElement('div');
    let sep = null;
    if (dopoSeparatore) {
      sep = doc.createElement('div');
      sep.className = 'sn-menu-sep';
      radice.appendChild(sep);
    }
    const el = doc.createElement('div');
    el.className = 'sn-menu-inline';
    if (it.subject) el.dataset.subject = String(it.subject);
    if (it.content) el.textContent = String(it.content);
    radice.appendChild(el);
    m.inline.set(n, el);
    let inAttesa = false;
    const spedisci = () => {
      inAttesa = false;
      if (corrente !== m) return;
      aggiorna(m, 'inline', {
        n,
        classi: el.className,
        html: el.innerHTML,
        via: el.parentNode !== radice,
        sepVia: !!sep && sep.parentNode !== radice,
      });
    };
    const mo = new MutationObserver(() => {
      if (inAttesa) return;
      inAttesa = true;
      setTimeout(spedisci, 16);
    });
    mo.observe(radice, { childList: true, subtree: true, characterData: true, attributes: true });
    m.pulizie.push(() => { try { mo.disconnect(); } catch (_) {} });
    return el;
  }

  // Il contorno del testo selezionato e l'altezza di una sua riga, in px di questo documento: lo strato apre il menu
  // accanto, senza coprirlo (#1450). In un'area di testo i pezzi della selezione non si misurano: niente contorno.
  function contornoDellaSelezione() {
    try {
      const campo = document.activeElement;
      if (campo && campo.matches && campo.matches('input, textarea') && campo.selectionStart !== campo.selectionEnd) {
        if (campo.localName !== 'input') return null;
        const r = campo.getBoundingClientRect();
        return r.width > 0 && r.height > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height, riga: r.height } : null;
      }
      const g = window.getSelection();
      if (!g || g.isCollapsed || !g.rangeCount) return null;
      let su = Infinity, giu = -Infinity, sx = Infinity, dx = -Infinity;
      const altezze = [];
      for (let i = 0; i < g.rangeCount; i++) {
        for (const r of g.getRangeAt(i).getClientRects()) {
          if (!(r.width > 0 && r.height > 0)) continue;
          su = Math.min(su, r.top); giu = Math.max(giu, r.bottom); sx = Math.min(sx, r.left); dx = Math.max(dx, r.right);
          altezze.push(r.height);
        }
      }
      if (!altezze.length) return null;
      altezze.sort((a, b) => a - b);
      return { x: sx, y: su, w: dx - sx, h: giu - su, riga: altezze[Math.floor(altezze.length / 2)] };
    } catch (_) { return null; }
  }

  function apri(opzioni) {
    const items = Array.isArray(opzioni && opzioni.items) ? opzioni.items : [];
    if (corrente) chiudi();
    const m = { id: nuovoId(), funzioni: [], pulizie: [], inline: new Map(), montaggi: [], sezioni: 0,
      alChiudere: opzioni && typeof opzioni.alChiudere === 'function' ? opzioni.alChiudere : null };
    corrente = m;
    // La pagina che scorre chiude il menu normale, come nel documento: lo strato non scorre con lei e resterebbe sopra un
    // punto che non è più quello cliccato.
    if (!(opzioni && opzioni.keepOnScroll)) {
      const scorsoDopo = Menu.fotoDelloScorrimento(Number(opzioni && opzioni.x) || 0, Number(opzioni && opzioni.y) || 0);
      const scorre = (e) => { if (corrente === m && scorsoDopo(e)) chiudi(); };
      window.addEventListener('scroll', scorre, true);
      m.pulizie.push(() => window.removeEventListener('scroll', scorre, true));
    }
    const op = opDi(m);
    const voci = [];
    items.forEach((it, i) => {
      if (!it || typeof it !== 'object') return;
      const prima = items[i - 1];
      if (it.type === 'inline') {
        const n = m.sezioni++;
        voci.push({ type: 'inline', subject: it.subject ? String(it.subject) : '', content: it.content ? String(it.content) : '', $inline: n });
        m.montaggi.push(() => {
          const el = montaInline(m, n, it, !!prima && prima.type === 'separator');
          if (typeof it.onMount !== 'function') return;
          const via = it.onMount(el);
          if (typeof via === 'function') m.pulizie.push(via);
        });
        return;
      }
      if (it.type === 'correction') {
        const { onMount, ...resto } = it;
        const n = voci.length;
        voci.push({ ...D.descrivi(resto, op), $corr: n });
        if (typeof onMount === 'function') {
          m.montaggi.push(() => {
            const aggiornaRiga = (props) => {
              const { onMount: _o, ...p } = props || {};
              aggiorna(m, 'correzione', { n, props: D.descrivi(p, op) });
            };
            const via = onMount(documentoInerte().createElement('div'), aggiornaRiga);
            if (typeof via === 'function') m.pulizie.push(via);
          });
        }
        return;
      }
      // La griglia a icone (#2555): l'icona Incolla, come la voce, la fa il main con lo strato.
      if (it.type === 'row') {
        voci.push(D.descrivi({ ...it, items: perLoStrato(it.items), altro: it.altro ? { ...it.altro, items: perLoStrato(it.altro.items) } : null }, op));
        return;
      }
      voci.push(D.descrivi(it, op));
    });
    // Il punto del tasto destro qui e lo zoom: lo strato ci riporta i contorni degli oggetti (#2555), che sono in px di
    // questo documento.
    let zoom = 1;
    try { zoom = (Number(global.SN_ZOOM_PAGINA?.percentuale?.()) || 100) / 100; } catch (_) {}
    const origine = { x: Number(opzioni && opzioni.x) || 0, y: Number(opzioni && opzioni.y) || 0, zoom };
    // Lo strato non ha disegnato (muto, il tasto destro non visto dal main): il menu si apre nella pagina. Chiuso
    // dall'utente prima di comparire: niente.
    let risposto = false;
    const attesa = setTimeout(() => { if (!risposto) riserva(m, opzioni); }, RISERVA_MS);
    // Aperto da Maiusc+F10 o dal tasto Menu: nello strato il fuoco parte dalla prima voce, come nella pagina (#1295).
    let tastiera = false;
    try { tastiera = Menu.daTastiera() === true; } catch (_) {}
    const selezione = opzioni && opzioni.selezione ? contornoDellaSelezione() : null;
    invia(MSG.STRATO_MENU_APRI, { id: m.id, menu: { items: voci, keepOnScroll: !!(opzioni && opzioni.keepOnScroll), origine, tastiera, ...(selezione ? { selezione } : {}) } })
      .then((r) => {
        risposto = true;
        clearTimeout(attesa);
        if (corrente !== m || (r && r.ok && r.mostrato)) return;
        if (r && r.chiuso) pulisci(m); else riserva(m, opzioni);
      });
    for (const fn of m.montaggi.splice(0)) { try { fn(); } catch (e) { console.error(e); } }
  }

  function chiudi() {
    const m = corrente;
    if (!m) return;
    invia(MSG.STRATO_MENU_CHIUDI, { id: m.id });
    pulisci(m);
  }

  // Una voce scelta nello strato ha appena dato il fuoco alla scheda: copia e schermo intero lo chiedono al documento.
  function fuocoPronto(ms = 400) {
    try { if (document.hasFocus()) return Promise.resolve(); } catch (_) { return Promise.resolve(); }
    return new Promise((fatto) => {
      const fine = () => { clearTimeout(t); window.removeEventListener('focus', fine, true); fatto(); };
      const t = setTimeout(fine, ms);
      window.addEventListener('focus', fine, true);
    });
  }

  async function esegui(msg) {
    const m = corrente;
    if (!m || msg.id !== m.id) return;
    if (msg.inline != null) {
      const el = m.inline.get(Number(msg.inline));
      const b = el && D.trova(el, msg.cammino);
      // Un collegamento scritto dal modello lo apre la porta delle uscite, come nella pagina: qui non c'è una finestra
      // che lo segua.
      if (b && b.matches && b.matches('a.filo-md-link') && global.SN_POPUP && global.SN_POPUP.apriCollegamento) {
        global.SN_POPUP.apriCollegamento(b, { sfondo: msg.sfondo === true });
        return;
      }
      // Il clic vero l'ha visto il main sullo strato: qui è di Filo, e i tasti che rifiutano i clic finti lo accettano.
      if (b && typeof b.dispatchEvent === 'function') {
        const ev = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });
        try { global.SN_FILO_UI?.nostro?.(ev); } catch (_) {}
        b.dispatchEvent(ev);
      }
      return;
    }
    const fn = m.funzioni[Number(msg.n)];
    if (typeof fn !== 'function') return;
    const args = D.ricostruisci(Array.isArray(msg.args) ? msg.args : [], { ancora: (s) => new Ancora(s) });
    if (msg.chiude) await fuocoPronto();
    try { fn(...args); } catch (e) { console.error(e); }
  }

  async function incolla(msg) {
    const m = corrente;
    if (!m || msg.id !== m.id) return;
    const A = global.SN_ACTIONS;
    if (!A) return;
    await fuocoPronto();
    try {
      if (msg.voce && typeof msg.voce === 'object') await A.pasteHistoryEntry(msg.voce, { giaInCima: true });
      else await A.pasteFromClipboard({ testo: String(msg.testo || ''), immagine: String(msg.immagine || '') });
    } catch (e) { console.error(e); }
  }

  // Esc nella scheda chiude il menu dello strato anche quando il tasto non è passato dal main (gli strumenti di prova lo
  // consegnano dritto alla pagina). Dichiarato preso, come fa il menu nella pagina: lo schermo intero resta (#514).
  document.addEventListener('keydown', (e) => {
    if (!corrente || !e.isTrusted || e.key !== 'Escape') return;
    chiudi();
    e.preventDefault();
    e.stopPropagation();
  }, true);

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === MSG.STRATO_MENU_ESEGUI) { esegui(msg); return; }
    if (msg.type === MSG.STRATO_MENU_INCOLLA) { incolla(msg); return; }
    if (msg.type === MSG.STRATO_MENU_CHIUSO && corrente && msg.id === corrente.id) { pulisci(corrente); return; }
    // L'interruttore in Preferenze (#1055): la risposta del main si richiede, e il menu aperto dall'altra parte si chiude.
    if (msg.type === MSG.SETTINGS_UPDATED) {
      const prima = acceso();
      try { global.SN_STRATO_MENU_ACCESO?.dimentica?.(); } catch (_) {}
      if (acceso() === prima) return;
      if (corrente) chiudi();
      if (locale.isOpen()) locale.close();
    }
  });

  // Il menu nella pagina vale finché è aperto anche a strato acceso: è la riserva, o era aperto prima dell'interruttore.
  const nellaPagina = () => !acceso() || (!corrente && locale.isOpen());

  Menu.open = (o) => { if (o) Menu.misuraLeAzioni(o.items);
    if (!acceso()) return locale.open(o);
    if (locale.isOpen()) locale.close();
    return apri(o);
  };
  Menu.close = () => {
    if (corrente) chiudi();
    if (locale.isOpen()) locale.close();
  };
  // La griglia in cima e il campo del collegamento (#1434, #2555): le voci restano qui, lo strato li disegna.
  Menu.openLinkSubmenu = (ancora, opts) => {
    if (!(ancora instanceof Ancora)) return locale.openLinkSubmenu(ancora, opts);
    const m = corrente;
    if (!m) return;
    aggiorna(m, 'collegamento-apri', { ancora: ancora.segno, opts: D.descrivi(opts || {}, opDi(m)) });
  };
  Menu.refreshIconRow = (items, o) => {
    if (!corrente) return locale.refreshIconRow(items, o);
    aggiorna(corrente, 'riga', {
      items: D.descrivi(perLoStrato(items), opDi(corrente)), vuota: !!(o && o.vuota),
      altro: D.descrivi(perLoStrato(o && o.altro), opDi(corrente)),
    });
  };
  Menu.isSubMenuOpen = () => (corrente ? false : locale.isSubMenuOpen());
  Menu.isOpen = () => !!corrente || locale.isOpen();
  // Il testo di un'immagine descritta nello strato è testo e basta: lì non c'è un sito che lo cerchi.
  Menu.testoNascosto = (labelEl, btnEl, s) => {
    if (labelEl && inerte && labelEl.ownerDocument === inerte) {
      labelEl.textContent = String(s == null ? '' : s);
      if (btnEl) btnEl.setAttribute('aria-label', String(s == null ? '' : s));
      return;
    }
    locale.testoNascosto(labelEl, btnEl, s);
  };
  // Un'icona portata dalla barra laterale sopra il menu aperto (#871, #1434): il gesto è della barra, lo strato la posa.
  Menu.trascinaDaFuori = (d) => {
    if (nellaPagina()) return locale.trascinaDaFuori(d);
    if (!d) return false;
    // Nessun menu aperto: l'icona lasciata qui dalla barra non va da nessuna parte (#1471), come nella pagina.
    if (!corrente) {
      if (d.fase === 'rilascia') {
        try { global.SN_POPUP?.conta?.({ misura: 'gesto', gesto: 'trascinamento', da: 'icona_barra', a: 'nessuna', esito: 'annullato' }); } catch (_) {}
      }
      return false;
    }
    aggiorna(corrente, 'fuori', {
      fase: String(d.fase || ''), icona: String(d.id || ''), x: Number(d.x) || 0, y: Number(d.y) || 0,
      svg: typeof d.icon === 'string' ? d.icon : '',
    });
    return true;
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
