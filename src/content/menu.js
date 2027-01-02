// Menu contestuale custom, disegnato come HTML nello strato del menu (src/pages/menu/) o in un documento di Filo: mai
// nel documento di un sito (#1056), quindi qui niente difese contro la pagina. Posizionamento con flip vicino ai bordi.

(function (global) {
  'use strict';

  const I18n = global.SN_I18N;
  const isSvgIcon = global.SN_ICONS_UTIL?.isSvgIcon
    || ((s) => typeof s === 'string' && s.startsWith('<svg'));

  // Le SVG sono compilate in src/shared/icons.js e non contengono mai dati utente: per questo
  // innerHTML qui è sicuro. Glifi unicode ed emoji vanno in textContent.
  function setIconContent(el, value) {
    if (value == null) { el.textContent = ''; return; }
    if (isSvgIcon(value)) el.innerHTML = value;
    else el.textContent = value;
  }

  function menuHost() {
    return document.fullscreenElement || document.documentElement;
  }

  // Uno zoom del foglio di stile sul contenitore (html { zoom: 1.5 }) moltiplicherebbe le misure del menu, che sono
  // quelle dello schermo: il pezzo lo annulla.
  function annullaZoom(el, host) {
    const z = Number(host.currentCSSZoom) || 1;
    if (z === 1) el.style.removeProperty('zoom');
    else el.style.setProperty('zoom', String(1 / z), 'important');
  }

  // Il menu non si disegna mai nel documento di un sito (#1056): i gesti sulle voci non hanno una pagina da cui tenersi
  // fuori (#586.2 lo chiudeva solo per il menu nella pagina).
  function monta(el) {
    const host = menuHost();
    annullaZoom(el, host);
    return host.appendChild(el);
  }

  let activeMenu = null;

  // Shift+F10 e il tasto Menu aprono il menu da tastiera (#1295): si usa con frecce, Tab, Home/Fine, Invio e la prima
  // lettera, e chiuso il fuoco torna dov'era.
  let tastoMenuAlle = 0;
  try {
    document.addEventListener('keydown', (e) => {
      if (e.isTrusted && (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey))) tastoMenuAlle = Date.now();
    }, true);
  } catch (_) {}
  const daTastiera = () => Date.now() - tastoMenuAlle < 1000;

  const scrivibile = (n) => !!n && n.nodeType === 1 && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));
  function vociDaTastiera(root) {
    return [...root.querySelectorAll('button')].filter((b) => !b.disabled && !b.classList.contains('sn-disabled')
      && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden');
  }
  const etichettaDi = (b) => String(((b.querySelector('.sn-menu-label') || b).textContent) || '').trim()
    .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // La voce più vicina nella riga sopra o sotto (`verso` 1 giù, -1 su), in una griglia di icone o in una lista.
  function vicinaInVerticale(voci, i, verso) {
    if (i < 0) return verso > 0 ? 0 : voci.length - 1;
    const r = voci[i].getBoundingClientRect();
    const cx = r.left + r.width / 2;
    let meglio = -1, dy = Infinity, dx = Infinity;
    voci.forEach((b, j) => {
      if (j === i) return;
      const q = b.getBoundingClientRect();
      const d = (q.top + q.height / 2 - (r.top + r.height / 2)) * verso;
      if (d < 4) return;
      const ddx = Math.abs(q.left + q.width / 2 - cx);
      if (d < dy - 4 || (Math.abs(d - dy) <= 4 && ddx < dx)) { meglio = j; dy = d; dx = ddx; }
    });
    if (meglio >= 0) return meglio;
    return verso > 0 ? 0 : voci.length - 1;
  }

  // Il tasto singolo di un'icona (#2555): vale anche per quelle dietro il «+», mostrato nella riga del nome.
  function tastoDellIcona(root, k) {
    const c = String(k || '').toLowerCase();
    if (!/^[a-z0-9]$/.test(c)) return null;
    return [...root.querySelectorAll('[data-sn-tasto]')].find((b) => b.dataset.snTasto === c && b.dataset.snDisabled !== '1') || null;
  }

  // Vero se il tasto l'ha usato il menu.
  function tastoNelMenu(e, m) {
    const attivo = document.activeElement;
    // La cronologia degli appunti ha il suo campo e le sue frecce: lì il menu non si prende i tasti. Nelle varianti e
    // nei valori di un'icona le frecce si muovono fra le voci, e a sinistra si torna all'icona.
    const inSub = nelSub(attivo);
    if (inSub && m.subHost) return false;
    const root = inSub ? m.subRoot : m.root;
    const dentro = root.contains(attivo);
    if (dentro && scrivibile(attivo)) return false;
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const k = e.key;
    if (inSub && k === 'ArrowLeft') {
      const torna = m.subAnchor;
      closeSubmenu();
      if (torna && torna.isConnected) { try { torna.focus({ preventScroll: true }); } catch (_) {} }
      return true;
    }
    // Il menu dell'icona col fuoco, dalla tastiera: il tasto Menu o Maiusc+F10.
    if (!inSub && dentro && (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) && menuDellIcona.has(attivo)) {
      // Per chiamata diretta, mai con un evento: uno script del sito ne fabbricherebbe uno uguale.
      menuDellIcona.get(attivo)?.();
      return true;
    }
    if (!inSub && k.length === 1) {
      const b = tastoDellIcona(root, k);
      if (b && esecutori.has(b)) { esecutori.get(b)(); return true; }
    }
    const voci = vociDaTastiera(root);
    if (!voci.length) return false;
    const i = dentro ? voci.indexOf(attivo) : -1;
    const vai = (j) => { const b = voci[(j + voci.length) % voci.length]; try { b.focus({ preventScroll: false }); } catch (_) { b.focus(); } };
    const inGriglia = i >= 0 && !!voci[i].closest('.sn-menu-griglia');
    if (k === 'ArrowDown') { vai(inGriglia || i < 0 ? vicinaInVerticale(voci, i, 1) : i + 1); return true; }
    if (k === 'ArrowUp') { vai(inGriglia || i < 0 ? vicinaInVerticale(voci, i, -1) : i - 1); return true; }
    if (k === 'ArrowRight' && (inGriglia || i < 0)) { vai(i + 1); return true; }
    if (k === 'ArrowLeft' && (inGriglia || i < 0)) { vai(i < 0 ? voci.length - 1 : i - 1); return true; }
    if (!dentro && !m.tastiera) return false;
    if (k === 'Home') { vai(0); return true; }
    if (k === 'End') { vai(voci.length - 1); return true; }
    if (k === 'Tab') { vai(e.shiftKey ? (i < 0 ? voci.length - 1 : i - 1) : i + 1); return true; }
    if (k.length === 1 && k.trim()) {
      const c = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      for (let n = 1; n <= voci.length; n++) {
        const j = ((i < 0 ? -1 : i) + n) % voci.length;
        if (etichettaDi(voci[j]).startsWith(c)) { vai(j); return true; }
      }
      return true;
    }
    return false;
  }

  // ── Il box come pannello in cui si cerca una voce, per i contatori (#1461) ──────────────────────────────────────
  // Dall'apertura alla prima scelta, a che posto era la voce fra quelle in vista (prima il pannello, poi il
  // sottomenu), o chiuso senza scegliere. Escono solo esiti e numeri, nella pagina e nello strato.
  const VOCI = '.sn-menu-item, .sn-menu-split-main, .sn-menu-correction-main, .sn-menu-row-btn, .sn-menu-history-item';
  function contaNelMenu(evento) {
    try {
      if (global.SN_POPUP && typeof global.SN_POPUP.conta === 'function') global.SN_POPUP.conta(evento);
      else if (typeof global.SN_MENU_CONTA === 'function') global.SN_MENU_CONTA(evento);
    } catch (_) {}
  }
  const contaBox = (ev) => contaNelMenu({ misura: 'ricerca', pannello: 'tasto-destro', ...ev });
  // I gesti del menu (#1471): il nome letto su un'icona, il riquadro «Altro…», un'icona trascinata e lasciata nel vuoto.
  const contaGesto = (gesto, campi) => contaNelMenu({ misura: 'gesto', gesto, ...campi });
  const lettura = global.SN_GESTI ? global.SN_GESTI.lettore((ev) => contaNelMenu(ev)) : { mostrato() {}, clic() {}, via() {} };
  // Una voce che fa un'azione del catalogo delle capacità la nomina con `azione` (#1461): si misura qui, dal clic alla
  // fine del suo lavoro, per ogni menu che passa da open, nella pagina e nello strato. Una voce non si misura due volte.
  const MISURATE = new WeakSet();
  let azioneInCorso = null;
  function misuraLeAzioni(items) {
    for (const it of Array.isArray(items) ? items : []) {
      if (!it || typeof it !== 'object' || MISURATE.has(it)) continue;
      MISURATE.add(it);
      for (const k of ['items', 'subItems', 'varianti']) if (Array.isArray(it[k])) misuraLeAzioni(it[k]);
      if (it.altro && Array.isArray(it.altro.items)) misuraLeAzioni(it.altro.items);
      if (typeof it.azione !== 'string' || !it.azione) continue;
      for (const campo of ['onClick', 'onPickHistory']) {
        const fa = it[campo];
        if (typeof fa !== 'function') continue;
        it[campo] = function (...args) {
          const voce = { id: it.azione, t0: Date.now(), apre: false };
          // Una voce che apre una scheda la passa al main con l'azione (`apre`): lì finisce a pagina caricata.
          const fine = () => { if (!voce.apre) contaNelMenu({ misura: 'azione', id: it.azione, fineMs: Date.now() - voce.t0 }); };
          const prima = azioneInCorso;
          azioneInCorso = voce;
          let r;
          try { r = fa.apply(this, args); } catch (e) { fine(); throw e; } finally { azioneInCorso = prima; }
          if (r && typeof r.then === 'function') r.then(fine, fine); else fine();
          return r;
        };
      }
    }
    return items;
  }
  function vociInVista(pannello) {
    if (!pannello) return [];
    return [...pannello.querySelectorAll(VOCI)].filter((b) => !b.classList.contains('sn-menu-row-overflow')
      && !b.classList.contains('sn-menu-history-gone') && b.getClientRects().length > 0);
  }
  function sceltaNelMenu(voce) {
    const r = activeMenu && activeMenu.ricerca;
    if (!r || r.scelta) return;
    r.scelta = true;
    const principali = vociInVista(activeMenu.root);
    let i = principali.indexOf(voce);
    if (i < 0 && activeMenu.subRoot && activeMenu.subRoot.contains(voce)) {
      const j = vociInVista(activeMenu.subRoot).indexOf(voce);
      i = j < 0 ? -1 : principali.length + j;
    }
    contaBox({ esito: 'scelta', attesaMs: Date.now() - r.t0, posizione: i >= 0 ? i + 1 : null });
  }
  // In cattura, prima che la voce chiuda il menu. Nella cronologia degli appunti la scelta la segna la riga stessa.
  function sceltaDalClic(e) {
    if (!activeMenu) return;
    const percorso = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    const voce = percorso.find((n) => n && n.nodeType === 1 && typeof n.matches === 'function' && n.matches(VOCI));
    if (!voce || voce.matches('.sn-menu-history-item')) return;
    if (voce.disabled || voce.dataset.snDisabled === '1' || voce.closest('.sn-disabled')) return;
    if (voce.classList.contains('sn-menu-row-overflow')) return;
    if (!activeMenu.root.contains(voce) && !(activeMenu.subRoot && activeMenu.subRoot.contains(voce))) return;
    sceltaNelMenu(voce);
  }

  // Il menu chiuso di cui resta l'immagine finché l'icona premuta mostra la conferma (#3136): non riceve più niente.
  let fantasma = null;
  function togliFantasma() {
    if (!fantasma) return;
    clearTimeout(fantasma.tempo);
    fantasma.root.remove();
    fantasma = null;
  }

  function close({ resta = false } = {}) {
    togliFantasma();
    try { dismissTooltip(); } catch (_) {}
    Anteprima?.via();
    lettura.via();
    clearSubCloseTimer();
    if (activeMenu) {
      if (activeMenu.ricerca && !activeMenu.ricerca.scelta) contaBox({ esito: 'vuota' });
      activeMenu.ricerca = null;
      document.removeEventListener('click', sceltaDalClic, true);
      const torna = activeMenu.opener;
      const eraDentro = activeMenu.root.contains(document.activeElement);
      if (resta) {
        const { root } = activeMenu;
        if (eraDentro) document.activeElement.blur();
        root.style.pointerEvents = 'none';
        fantasma = { root, tempo: setTimeout(togliFantasma, Forma().RESTA_MS) };
      } else activeMenu.root.remove();
      if (eraDentro && torna && torna.isConnected && typeof torna.focus === 'function') {
        try { torna.focus({ preventScroll: true }); } catch (_) {}
      }
      staccaSub();
      document.removeEventListener('mousedown', activeMenu.onDocClick, true);
      document.removeEventListener('keydown', activeMenu.onKey, true);
      window.removeEventListener('scroll', activeMenu.onScroll, true);
      window.removeEventListener('resize', activeMenu.onResize, true);
      try { activeMenu.cleanupZoom?.(); } catch (_) {}
      try { activeMenu.cleanups?.forEach((fn) => { try { fn(); } catch (_) {} }); } catch (_) {}
      activeMenu = null;
      try { allaChiusura?.(); } catch (_) {}
    }
    try { global.SN_POPUP?.sottoIlMenu?.(false); } catch (_) {}
    // Le zone dove posare un'icona si registrano di nuovo alla prossima apertura.
    Trascina?.viaLeZone();
  }

  // Lo strato sopra la scheda (#1054) sa così che il menu si è chiuso da sé: una voce, un clic fuori, Esc.
  let allaChiusura = null;

  // La cronologia degli appunti si segna anche come `subHost`: è il pannello che ha il campo di ricerca e le sue frecce.
  function staccaSub() {
    if (!activeMenu) return;
    const allaChiusuraSub = activeMenu.subAllaChiusura;
    activeMenu.subAllaChiusura = null;
    try { if (typeof allaChiusuraSub === 'function') allaChiusuraSub(); } catch (_) {}
    try { (activeMenu.subHost || activeMenu.subRoot)?.remove(); } catch (_) {}
    activeMenu.subRoot = null;
    activeMenu.subHost = null;
  }

  function nelSub(t) {
    const s = activeMenu && (activeMenu.subHost || activeMenu.subRoot);
    return !!(s && t && s.contains(t));
  }

  function closeSubmenu() {
    if (!activeMenu?.subRoot) return;
    Anteprima?.via();
    staccaSub();
    activeMenu.subAnchor = null;
    activeMenu.subMode = null;
    activeMenu.subLocked = false;
    activeMenu.subOwner = null;
  }

  let subCloseTimer = null;
  function clearSubCloseTimer() { if (subCloseTimer) { clearTimeout(subCloseTimer); subCloseTimer = null; } }

  function setupArrowSubmenu(arrow, openFn, cleanups) {
    const openHere = () => {
      openFn();
      if (activeMenu) activeMenu.subOwner = arrow;
    };
    arrow.addEventListener('mouseenter', () => {
      clearSubCloseTimer();
      // L'hover su una nuova freccetta chiude il sotto-menu già aperto, anche se «pinnato»:
      // altrimenti si resta bloccati su quello senza poter esplorare gli altri.
      if (activeMenu?.subRoot && activeMenu.subOwner !== arrow) {
        activeMenu.subLocked = false;
        closeSubmenu();
      }
      if (!activeMenu?.subRoot) openHere();
    });
    arrow.addEventListener('mouseleave', () => {
      if (activeMenu?.subLocked) return;
      clearSubCloseTimer();
      subCloseTimer = setTimeout(() => closeSubmenu(), 500);
    });
    arrow.addEventListener('click', (e) => {
      e.stopPropagation();
      clearSubCloseTimer();
      if (activeMenu?.subRoot && activeMenu.subOwner === arrow) {
        activeMenu.subLocked = true;
      } else {
        if (activeMenu?.subRoot) closeSubmenu();
        openHere();
        if (activeMenu) activeMenu.subLocked = true;
      }
    });
    cleanups.push(() => clearSubCloseTimer());
  }

  function attachSubmenuHover(sub) {
    sub.addEventListener('mouseenter', () => clearSubCloseTimer());
    sub.addEventListener('mouseleave', () => {
      if (activeMenu?.subLocked) return;
      clearSubCloseTimer();
      subCloseTimer = setTimeout(() => closeSubmenu(), 500);
    });
  }

  // Geometria condivisa col riquadro della risposta (src/shared/overlayPlacement.js). Il
  // tetto d'altezza serve anche dentro un riquadro, o le voci in fondo restano tagliate.
  const Place = global.SN_PLACE;

  // `keep: true` = il menu è già a schermo e ha cambiato altezza: si parte dalla posa corrente, non
  // dal cursore.
  // La griglia si chiude con una riga sottile solo se sotto c'è qualcosa che si vede (una spiegazione).
  function confineDellaGriglia(root) {
    const g = root.querySelector(':scope > .sn-menu-griglia');
    if (!g) return;
    let seguito = false;
    for (let n = g.nextElementSibling; n && !seguito; n = n.nextElementSibling) seguito = n.getClientRects().length > 0;
    g.classList.toggle('sn-menu-griglia-con-seguito', seguito);
  }

  // Un separatore si vede solo fra due voci visibili (#2782.2), e la regola vive solo qui, sulle voci disegnate in ordine
  // vero (#2782.3): l'elenco passa i separatori com'è. Si ricalcola a ogni posa, perché le righe compaiono dopo.
  function separatoriFraVoci(root) {
    let prima = null;
    let inSospeso = null;
    for (const n of root.children) {
      if (n.classList.contains('sn-menu-sep')) {
        n.classList.remove('sn-menu-sep-a-vuoto');
        if (n.style.display === 'none') continue;
        if (prima !== 'voce') { n.classList.add('sn-menu-sep-a-vuoto'); continue; }
        prima = 'sep';
        inSospeso = n;
        continue;
      }
      if (n.getClientRects().length === 0) continue;
      prima = n.classList.contains('sn-menu-griglia') ? null : 'voce';
      inSospeso = null;
    }
    if (inSospeso) inSospeso.classList.add('sn-menu-sep-a-vuoto');
  }

  function confini(root) {
    separatoriFraVoci(root);
    confineDellaGriglia(root);
  }

  function place(root, x, y, opts) {
    confini(root);
    const keep = !!(opts && opts.keep);
    const { scale } = Place.applyCap(root);
    const vw = window.innerWidth, vh = window.innerHeight;
    // Con la riga del nome al passaggio, sopra il menu deve restare il posto per lei: se manca, nasce più in basso.
    const perIlNome = altezzaDelNome(root);

    let p = opts && opts.accanto ? posaAccanto(root, x, y, opts.accanto, { scale, vw, vh, perIlNome }) : null;
    if (!p) {
      let from = null;
      if (keep) {
        const l = parseFloat(root.style.left);
        const t = parseFloat(root.style.top);
        if (Number.isFinite(l) && Number.isFinite(t)) from = { left: l, top: t };
      }
      p = Place.computeOffset({
        x, y,
        visW: root.offsetWidth * scale,
        visH: root.offsetHeight * scale,
        vw, vh, from,
      });
      if (perIlNome && p.top < perIlNome + 8) p.top = perIlNome + 8;
    }
    const primaLeft = parseFloat(root.style.left);
    const primaTop = parseFloat(root.style.top);
    root.style.left = `${p.left}px`;
    root.style.top = `${p.top}px`;
    // L'etichetta si toglie solo se il menu si è mosso davvero: un menu che cresce restando fermo non deve farla
    // sparire a chi la sta leggendo (#500).
    const mosso = (Number.isFinite(primaTop) && Math.abs(p.top - primaTop) > 0.5)
      || (Number.isFinite(primaLeft) && Math.abs(p.left - primaLeft) > 0.5);
    if (mosso) dismissTooltip();
    repositionSub();
  }

  // La spiegazione arriva a menu già posato: la sua altezza si stima dal posto che il testo selezionato occupa nella
  // pagina, fino alla più alta vista coi modelli veri. Un lato che ne mostra meno di metà fa leggere da una feritoia (#4316).
  const SPIEGAZIONE_ALTA = 430;
  function altezzaCheServe(root, sel, scale) {
    const el = root.querySelector('.sn-menu-inline[data-subject="text"]');
    if (!el) return 0;
    const ora = el.offsetHeight * scale;
    const attesa = Math.min(SPIEGAZIONE_ALTA * scale, (sel.w * sel.h) / (root.offsetWidth * scale));
    return root.offsetHeight * scale - ora + Math.max(ora, attesa) / 2;
  }

  // Il menu su un testo selezionato, accanto e non sopra (#1450): il lato si sceglie alla prima posa e si tiene, e un
  // menu che cresce oltre il lato libero scorre dentro. `lato: 'punto'`: alla prima posa stava al punto, e lì resta.
  function posaAccanto(root, x, y, a, { scale, vw, vh, perIlNome }) {
    if (a.lato === 'punto') return null;
    const serve = a.lato ? 0 : altezzaCheServe(root, a.sel, scale);
    const misura = () => Place.accantoAllaSelezione({
      x, y, visW: root.offsetWidth * scale, visH: root.offsetHeight * scale, vw, vh, serve,
      sel: a.sel, distanza: a.distanza, lato: a.lato, sopraIlMenu: perIlNome,
    });
    let p = misura();
    if (!p) { a.lato = 'punto'; return null; }
    a.lato = p.lato;
    if (root.offsetHeight * scale > p.limite) {
      Place.applyCap(root, { limit: p.limite / scale });
      p = misura() || p;
    }
    return p;
  }

  // 'anchor': a fianco della voce che l'ha aperto, a sinistra se a destra non ci sta.
  // 'edge': attaccato al bordo del menu, così si leggono come un pezzo solo.
  function computeSubOffset({ aTop, aLeft, aRight, mLeft, mRight, w, h, vw, vh, mode }) {
    const edge = mode === 'edge';
    let left = edge ? mRight - 2 : aRight + 4;
    if (left + w + 8 > vw) left = edge ? Math.max(4, mLeft - w + 2) : Math.max(4, aLeft - w - 4);
    let top = aTop;
    if (top + h + 8 > vh) top = Math.max(8, vh - h - 8);
    return { left, top };
  }

  // Misura ADESSO dove si trova l'ancora: chiamabile quante volte serve, anche mentre il menu si
  // muove.
  function placeSub(sub, anchorEl, mode) {
    const a = anchorEl.getBoundingClientRect();
    const m = ((activeMenu && activeMenu.root) || anchorEl).getBoundingClientRect();
    const p = computeSubOffset({
      aTop: a.top, aLeft: a.left, aRight: a.right,
      mLeft: m.left, mRight: m.right,
      w: sub.offsetWidth, h: sub.offsetHeight,
      vw: window.innerWidth, vh: window.innerHeight,
      mode,
    });
    sub.style.left = `${p.left}px`;
    sub.style.top = `${p.top}px`;
  }

  // Il menu si muove sotto un pannello già posato: se il pannello resta fermo si stacca
  // dalla freccetta. Segue la sua ancora e si chiude quando esce dal bordo (#500).
  function repositionSub() {
    if (!activeMenu || !activeMenu.subRoot || !activeMenu.subAnchor) return;
    const sub = activeMenu.subRoot;
    const anchor = activeMenu.subAnchor;
    const root = activeMenu.root;
    if (root && root.contains(anchor)) {
      const a = anchor.getBoundingClientRect();
      const r = root.getBoundingClientRect();
      // Metà ancora fuori = ancora persa: meglio chiudere che appendersi a una
      // scheggia di bottone mezza tagliata dal bordo.
      const centro = a.top + a.height / 2;
      if (centro < r.top || centro > r.bottom) { closeSubmenu(); return; }
    }
    placeSub(sub, anchor, activeMenu.subMode);
  }

  // L'evento «scroll» arriva al fotogramma dopo lo scorrimento: quello di uno scorrimento finito prima dell'apertura (la
  // pagina portata sotto il puntatore appena prima del tasto destro) non sposta niente sotto il menu, e non lo chiude (#2452).
  // Conta solo lo scorrimento che l'utente fa a menu aperto: quello che Filo o la pagina finiscono da soli (la colonna
  // che sale dopo il «+», la chat che segue la risposta) non ha un gesto davanti, e il menu resta; premere una voce non
  // è un gesto di scorrimento (#2798.1). Quale gesto conta lo dice src/content/gestoDiScorrimento.js.
  // `suo`: il riquadro di chi chiede. L'elenco o il campo che scorre lì dentro non lo chiude (#2586.2).
  function fotoDelloScorrimento(x, y, suo = null) {
    const gesti = global.SN_SCORRIMENTO_DA_GESTO;
    const posa = (n) => (n && n.nodeType === 1 ? `${n.scrollLeft},${n.scrollTop}` : `${global.scrollX},${global.scrollY}`);
    const foto = new Map([[document, posa(document)]]);
    const scattata = performance.now();
    try {
      for (let n = document.elementFromPoint(x, y); n; n = n.parentElement) foto.set(n, posa(n));
    } catch (_) {}
    return function scorsoDopo(e) {
      const t = e && e.target;
      if (suo && t && t.nodeType && suo.contains(t)) return false;
      const chi = t && t.nodeType === 1 && t !== document.documentElement && t !== document.scrollingElement ? t : document;
      if (gesti && !gesti.daGesto(chi, scattata)) return false;
      return !foto.has(chi) || foto.get(chi) !== posa(chi);
    };
  }

  // items: { type: 'item'|'separator'|'row'|'inline'|'paste', label, shortcut, disabled,
  // onClick, items? }. 'row' è la fila di icone in cima (#1434), 'inline' mostra contenuto dinamico, 'paste' apre la
  // cronologia.
  // `alChiudere`: chi ha aperto il menu vuole sapere quando si chiude, da sé o con una voce.
  // `tastiera`: aperto da Maiusc+F10 in un altro documento (la scheda sotto lo strato, #1055.1).
  // `accanto`: { sel, distanza } del testo selezionato, dallo strato (#1450).
  function open({ x, y, items, keepOnScroll, alChiudere, tastiera: daUnTasto, accanto }) {
    misuraLeAzioni(items);
    const vicino = accanto && accanto.sel && accanto.distanza > 0 ? { sel: accanto.sel, distanza: accanto.distanza, lato: null } : null;
    close();
    const tastiera = daTastiera() || daUnTasto === true;
    tastoMenuAlle = 0;
    const opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : null;
    // Da tastiera il punto può mancare: il menu nasce sotto l'elemento che ha il fuoco.
    if (tastiera && opener && !(x > 0 || y > 0)) {
      try { const r = opener.getBoundingClientRect(); x = r.left + 8; y = r.bottom; } catch (_) {}
    }
    const scorsoDopo = fotoDelloScorrimento(x, y);
    const root = document.createElement('div');
    root.className = 'sn-menu';
    global.SN_FILO_UI?.mark(root);
    root.setAttribute('role', 'menu');
    root.dataset.snTheme = document.documentElement.dataset.snTheme || '';

    const cleanups = [];
    if (typeof alChiudere === 'function') cleanups.push(alChiudere);
    // Le sezioni che si riempiono più tardi si guardano da vicino, così la rimisura parte appena il
    // testo cambia.
    const crescite = [];

    // La fila sta sempre in cima, anche quando chi apre mette altro davanti (le correzioni del correttore).
    for (const it of [...items.filter((x) => x && x.type === 'row'), ...items.filter((x) => !x || x.type !== 'row')]) {
      if (it.type === 'row') {
        root.appendChild(costruisciGriglia(it, cleanups));
        continue;
      }
      if (it.type === 'separator') {
        const sep = document.createElement('div');
        sep.className = 'sn-menu-sep';
        // `hidden` permette al chiamante di nascondere il separatore in tandem
        // con una correction nascosta (vedi gestione 'correction' hidden).
        if (it.hidden) {
          sep.style.display = 'none';
          sep.dataset.snHiddenSep = '1';
        }
        root.appendChild(sep);
        continue;
      }
      if (it.type === 'inline') {
        const el = document.createElement('div');
        el.className = 'sn-menu-inline';
        // Di cosa parla il riquadro deve restare lo stesso da qualunque punto della scheda lo si
        // apra (#444), ed è leggibile già prima che arrivi la risposta.
        if (it.subject) el.dataset.subject = it.subject;
        if (it.content) el.textContent = it.content;
        root.appendChild(el);
        // Questa sezione cresce quando arriva la spiegazione: guardare il contenuto è più corto
        // del ResizeObserver, e chi la riempie non deve saperlo (#500).
        crescite.push(el);
        if (typeof it.onMount === 'function') {
          try {
            const cleanup = it.onMount(el);
            if (typeof cleanup === 'function') cleanups.push(cleanup);
          } catch (e) { console.error(e); }
        }
        continue;
      }
      if (it.type === 'correction') {
        // Bottone composito: a sinistra la parola corretta (clic = applica), a destra una freccetta
        // col sotto-menu (dizionario, correggi automaticamente, gestisci correttore).
        const wrap = document.createElement('div');
        wrap.className = 'sn-menu-correction';
        keepPageFocus(wrap);
        if (it.disabled) wrap.classList.add('sn-disabled');
        if (it.loading) wrap.classList.add('sn-menu-correction-loading');
        if (it.id) wrap.id = it.id;

        // `hidden`: riga in display:none per riservare lo slot e rivelarlo con update(). Evita
        // il flash «Cerco una correzione…» prima di sapere se la parola è sbagliata.
        if (it.hidden) {
          wrap.style.display = 'none';
        }

        renderCorrection(wrap, it, cleanups);

        // Espone un updater al chiamante (per quando la correzione arriva async).
        if (typeof it.onMount === 'function') {
          try {
            const update = (newProps) => {
              if (!wrap.parentElement) return;
              if (newProps.remove) {
                const next = wrap.nextElementSibling;
                if (next?.classList.contains('sn-menu-sep')) next.remove();
                wrap.remove();
                confini(root);
                return;
              }
              if (Object.prototype.hasOwnProperty.call(newProps, 'hidden')) {
                const hide = !!newProps.hidden;
                wrap.style.display = hide ? 'none' : '';
                // Solidale con il separatore successivo se è stato a sua volta
                // inserito come hidden (data-sn-hidden-sep).
                const sib = wrap.nextElementSibling;
                if (sib?.dataset?.snHiddenSep === '1') {
                  sib.style.display = hide ? 'none' : '';
                }
              }
              renderCorrection(wrap, { ...it, ...newProps }, cleanups);
              confini(root);
            };
            const cleanup = it.onMount(wrap, update);
            if (typeof cleanup === 'function') cleanups.push(cleanup);
          } catch (e) { console.error(e); }
        }

        root.appendChild(wrap);
        continue;
      }
      if (it.type === 'split') {
        // Bottone generico: corpo cliccabile più freccetta col sotto-menu di varianti (subItems) —
        // «Spiega ▸ approfondisci», «Detta ▸ scegli modello».
        const wrap = document.createElement('div');
        wrap.className = 'sn-menu-split';
        if (it.disabled) wrap.classList.add('sn-disabled');

        const main = document.createElement('button');
        main.type = 'button';
        main.className = 'sn-menu-split-main';
        main.disabled = !!it.disabled;
        if (it.icon) {
          const ic = document.createElement('span');
          ic.className = 'sn-menu-split-icon';
          setIconContent(ic, it.icon);
          main.appendChild(ic);
        }
        const lbl = document.createElement('span');
        lbl.className = 'sn-menu-label';
        lbl.textContent = it.label;
        main.appendChild(lbl);
        if (it.shortcut) {
          const sc = document.createElement('span');
          sc.className = 'sn-menu-shortcut';
          sc.textContent = it.shortcut;
          main.appendChild(sc);
        }
        if (!it.disabled) {
          main.addEventListener('click', () => {
            close();
            try { it.onClick && it.onClick(); } catch (e) { console.error(e); }
          });
        }

        const arrow = document.createElement('button');
        arrow.type = 'button';
        arrow.className = 'sn-menu-split-arrow';
        arrow.title = it.arrowTitle || '';
        arrow.textContent = '▸';
        setupArrowSubmenu(arrow, () => openGenericSubmenu(arrow, it.subItems || []), cleanups);

        wrap.appendChild(main);
        wrap.appendChild(arrow);
        root.appendChild(wrap);
        continue;
      }
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'sn-menu-item';
      if (it.disabled) el.classList.add('sn-disabled');
      // Icona opzionale a sinistra dell'etichetta (stringa SVG dalle icone Filo).
      if (it.icon) {
        const ic = document.createElement('span');
        ic.className = 'sn-menu-item-icon';
        setIconContent(ic, it.icon);
        el.appendChild(ic);
        el.classList.add('sn-has-icon');
      }
      const lbl = document.createElement('span');
      lbl.className = 'sn-menu-label';
      lbl.textContent = it.label;
      el.appendChild(lbl);
      if (it.shortcut) {
        const sc = document.createElement('span');
        sc.className = 'sn-menu-shortcut';
        sc.textContent = it.shortcut;
        el.appendChild(sc);
      }
      if (it.tag) {
        const tag = document.createElement('span');
        tag.className = 'sn-menu-tag';
        tag.textContent = it.tag;
        el.appendChild(tag);
      }
      if (!it.disabled) {
        el.addEventListener('click', () => {
          close();
          try { it.onClick && it.onClick(); } catch (e) { console.error(e); }
        });
      }
      if (it.primaDaTastiera) el.dataset.snPrima = '1';
      root.appendChild(el);
    }

    if (items.some((x) => x && x.type === 'row' && x.sopra)) root.style.zIndex = '2147483647';
    monta(root);
    try { global.SN_POPUP?.sottoIlMenu?.(true); } catch (_) {}

    // I clic non attraversano il confine di un riquadro: chi ha un menu aperto dall'altra
    // parte non saprebbe di doverlo chiudere, e la regola è un menu solo (#405).
    try {
      const nested = window.top !== window.self || (window.frames && window.frames.length > 0);
      const T = global.SN_MSG?.MSG?.CLOSE_OTHER_MENUS;
      if (nested && T) Promise.resolve(chrome.runtime.sendMessage({ type: T })).catch(() => {});
    } catch (_) {}

    // Compensazione zoom (così il menu non scala con Ctrl+/-)
    const cleanupZoom = (global.SN_POPUP?.attachZoomCompensation || (() => () => {}))(root);

    place(root, x, y, { accanto: vicino });

    // Posato, il menu non ha l'altezza definitiva: le sezioni dinamiche crescono quando
    // arriva la spiegazione, e misurando una volta sola l'ultima voce finiva tagliata (#500).
    const riposa = () => place(root, x, y, { keep: true, accanto: vicino });
    cleanups.push(Place.observeGrowth(root, riposa));
    // Le sezioni che si riempiono dopo si guardano da vicino: la mutazione arriva subito,
    // senza il ciclo di disegno; più richieste nello stesso fotogramma fanno una misura sola.
    if (crescite.length && typeof MutationObserver === 'function') {
      let inAttesa = false;
      const mo = new MutationObserver(() => {
        if (inAttesa) return;
        inAttesa = true;
        const giro = () => { inAttesa = false; if (root.isConnected) riposa(); };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(giro);
        else setTimeout(giro, 16);
      });
      for (const el of crescite) mo.observe(el, { childList: true, subtree: true, characterData: true });
      cleanups.push(() => { try { mo.disconnect(); } catch (_) {} });
    }

    // La conferma che il menu apre (lo svuotamento della cronologia) sta nello stesso documento dello strato: i gesti
    // fatti per risponderle non chiudono il menu, o la risposta non trova più a chi andare (#3094).
    const inConferma = () => !!(activeMenu && activeMenu.root === root && activeMenu.inConferma);
    const onDocClick = (e) => {
      if (inConferma()) return;
      if (root.contains(e.target)) return;
      if (nelSub(e.target)) return;
      // La spiegazione di una parola del menu (#2388) si apre fuori dal suo riquadro, ma è sua.
      if (e.target && e.target.closest && e.target.closest('.filo-spiega-riquadro, .filo-spiega-menu')) return;
      close();
    };
    const onKey = (e) => {
      if (inConferma()) return;
      if (e.key !== 'Escape') {
        if (activeMenu && activeMenu.root === root && tastoNelMenu(e, activeMenu)) { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      close();
      // Quel tasto l'abbiamo usato noi: dichiararlo è ciò che tiene lo schermo
      // intero acceso mentre il menu si chiude (#514).
      e.preventDefault();
      e.stopPropagation();
    };
    const onScroll = (e) => {
      // Lo scroll DENTRO il menu non deve chiuderlo: il listener è in capture su window e vede
      // anche i discendenti, quindi la rotella sulla cronologia chiudeva il box.
      const t = e && e.target;
      if (t && t.nodeType === 1) {
        if (root.contains(t)) {
          // Il menu ha scorso sotto al pannello ancorato: la freccetta si è spostata e il pannello
          // va con lei, o si chiude se è uscita dal bordo (#500).
          try { dismissTooltip(); } catch (_) {}
          repositionSub();
          return;
        }
        if (nelSub(t)) return;
      }
      if (keepOnScroll || !scorsoDopo(e)) return;
      close();
    };
    // La finestra che si accorcia è lo stesso difetto dall'altro verso: il fondo del menu
    // finisce oltre il bordo. Si rifà il conto della posa invece di chiuderlo (#500).
    const onResize = () => {
      if (!root.isConnected) return;
      riposa();
    };

    document.addEventListener('mousedown', onDocClick, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize, true);

    activeMenu = {
      root, onDocClick, onKey, onScroll, onResize, cleanupZoom, cleanups,
      subRoot: null, subHost: null, subAnchor: null, subMode: null, opener, tastiera,
      ricerca: { t0: Date.now(), scelta: false },
    };
    document.addEventListener('click', sceltaDalClic, true);
    contaBox({ esito: 'aperta' });
    if (tastiera) {
      const voci = vociDaTastiera(root);
      const prima = voci.find((b) => b.dataset.snPrima === '1') || voci[0];
      if (prima) { try { prima.focus({ preventScroll: true }); } catch (_) {} }
    }
  }

  // Il mousedown non deve spostare il fuoco dal campo al bottone: il punto in cui si
  // scriveva, e la parola selezionata dal correttore, sparirebbero prima dell'azione.
  function keepPageFocus(el) {
    el.addEventListener('mousedown', (e) => { e.preventDefault(); });
  }

  // `cleanups` va passato esplicitamente: renderCorrection sta a livello di modulo e non
  // chiude sullo scope di open, o il menu di correzione solleva un errore.
  function renderCorrection(wrap, props, cleanups = []) {
    wrap.innerHTML = '';
    wrap.classList.toggle('sn-menu-correction-loading', !!props.loading);
    wrap.classList.toggle('sn-disabled', !!props.disabled);

    // Il perché sta sotto la proposta, nella stessa voce (#2782): `perche` = { segno, righe: [{ testo, citazione }] }.
    const perche = props.perche && Array.isArray(props.perche.righe) ? props.perche : null;
    wrap.classList.remove('sn-menu-correction-errore', 'sn-menu-correction-suggerimento');
    if (perche) wrap.classList.add(perche.segno === 'errore' ? 'sn-menu-correction-errore' : 'sn-menu-correction-suggerimento');
    const motivo = () => {
      const el = document.createElement('div');
      el.className = 'sn-menu-segno';
      for (const r of perche.righe) {
        if (!r || !r.testo || (r.testo === props.label && !r.citazione)) continue;
        const riga = document.createElement('div');
        if (r.citazione) riga.className = 'sn-menu-segno-citazione';
        riga.textContent = r.testo;
        el.appendChild(riga);
      }
      return el.childNodes.length ? el : null;
    };
    if (!props.label && perche) {
      const solo = motivo();
      if (solo) { solo.classList.add('sn-menu-segno-solo'); wrap.appendChild(solo); }
      return;
    }

    const main = document.createElement('button');
    main.type = 'button';
    main.className = 'sn-menu-correction-main';
    main.disabled = !!(props.disabled || props.loading);
    const lbl = document.createElement('span');
    lbl.className = 'sn-menu-label';
    lbl.textContent = props.label || '';
    main.appendChild(lbl);
    const sotto = perche && motivo();
    if (sotto) { main.classList.add('sn-menu-correction-con-motivo'); main.appendChild(sotto); }
    if (!props.loading && !props.disabled && typeof props.onClick === 'function') {
      main.addEventListener('click', () => {
        close();
        try { props.onClick(); } catch (e) { console.error(e); }
      });
    }
    wrap.appendChild(main);

    // `senzaFreccia`: una riga che non ha niente da approfondire non apre un riquadro vuoto.
    if (!props.loading && !props.senzaFreccia) {
      const arrow = document.createElement('button');
      arrow.type = 'button';
      arrow.className = 'sn-menu-correction-arrow';
      arrow.textContent = '▸';
      setupArrowSubmenu(arrow, () => openGenericSubmenu(arrow, props.subItems || []), cleanups);
      wrap.appendChild(arrow);
    }
  }

  // Sotto-menu generico (lista di {label, onClick, bersaglio?}). Si ancora a `anchorEl`. Da tastiera il fuoco entra
  // nella prima voce; passando su una voce che ha un `bersaglio` il suo oggetto si contorna nella pagina.
  function openGenericSubmenu(anchorEl, items) {
    if (!activeMenu) return;
    if (activeMenu.subRoot) staccaSub();
    const sub = document.createElement('div');
    sub.className = 'sn-menu sn-menu-sub';
    global.SN_FILO_UI?.mark(sub);
    sub.dataset.snTheme = document.documentElement.dataset.snTheme || '';

    if (!items || items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'sn-menu-empty';
      empty.textContent = '—';
      sub.appendChild(empty);
    } else {
      for (const sit of items) {
        if (sit.type === 'separator') {
          const sep = document.createElement('div');
          sep.className = 'sn-menu-sep';
          sub.appendChild(sep);
          continue;
        }
        if (sit.type === 'nodo') { if (sit.el) sub.appendChild(sit.el); continue; }
        if (sit.type === 'info') {
          // Riga informativa: testo non cliccabile (es. spiegazione di un errore blu).
          const info = document.createElement('div');
          info.className = 'sn-menu-info';
          info.textContent = sit.label || '';
          sub.appendChild(info);
          continue;
        }
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sn-menu-item';
        // Come per la riga di correzione: agire da qui non deve togliere il
        // fuoco (e quindi il punto in cui si scriveva) al campo sottostante.
        keepPageFocus(b);
        if (sit.disabled) b.classList.add('sn-disabled');
        const lbl = document.createElement('span');
        lbl.className = 'sn-menu-label';
        lbl.textContent = sit.label || '';
        b.appendChild(lbl);
        if (!sit.disabled) {
          b.addEventListener('click', () => {
            close();
            try { sit.onClick && sit.onClick(); } catch (e) { console.error(e); }
          });
        }
        if (Anteprima && (sit.bersaglio || sit.schedaNuova)) {
          b.addEventListener('mouseenter', () => Anteprima.passa(sit));
          b.addEventListener('focus', () => Anteprima.passa(sit));
          b.addEventListener('mouseleave', () => Anteprima.via());
        }
        sub.appendChild(b);
      }
    }

    monta(sub);
    const cleanupZoom = (global.SN_POPUP?.attachZoomCompensation || (() => () => {}))(sub);
    activeMenu.cleanups.push(cleanupZoom);
    activeMenu.subRoot = sub;
    activeMenu.subAnchor = anchorEl;
    activeMenu.subMode = 'anchor';

    separatoriFraVoci(sub);
    placeSub(sub, anchorEl, 'anchor');
    attachSubmenuHover(sub);
    if (activeMenu.root.contains(document.activeElement)) {
      const prima = sub.querySelector('button:not(.sn-disabled)');
      if (prima) { try { prima.focus({ preventScroll: true }); } catch (_) {} }
    }
  }

  // Il testo di una voce della cronologia (password e testi di altri siti) non diventa MAI un nodo di testo nel
  // documento del sito: la ricerca del browser (window.find) attraversa anche lo shadow chiuso e leggerebbe un
  // nodo lettera per lettera (#589.8). Lo rendiamo come contenuto generato da una proprietà posata sull'elemento
  // dentro lo shadow chiuso — glifi, non testo cercabile — e il nome accessibile sta in un attributo, che la
  // ricerca non trova e che il sito non legge oltre il confine dello shadow chiuso.
  function cssString(s) {
    let out = '"';
    for (const ch of String(s)) {
      const c = ch.codePointAt(0);
      if (ch === '"' || ch === '\\') out += '\\' + ch;
      else if (c < 0x20 || c === 0x7f) out += '\\' + c.toString(16) + ' ';
      else out += ch;
    }
    return out + '"';
  }
  function testoNascosto(labelEl, btnEl, s) {
    labelEl.classList.add('sn-menu-gentesto');
    labelEl.style.setProperty('--sn-gentesto', cssString(s));
    if (btnEl) btnEl.setAttribute('aria-label', s);
  }

  // «Incolla come» (#2557): le altre forme che gli appunti hanno adesso, sopra la cronologia.
  function righeIncollaCome(forme, onForma) {
    const F = global.SN_FORME;
    const note = F && onForma ? (Array.isArray(forme) ? forme : []).filter((f) => F.nome(f)) : [];
    if (!note.length) return null;
    const gruppo = document.createElement('div');
    gruppo.className = 'sn-menu-come';
    for (const f of note) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-menu-item';
      b.dataset.snForma = f;
      keepPageFocus(b);
      const lbl = document.createElement('span');
      lbl.className = 'sn-menu-label';
      lbl.textContent = F.nome(f);
      b.appendChild(lbl);
      b.addEventListener('click', () => {
        sceltaNelMenu(b);
        close();
        try { onForma(f); } catch (e) { console.error(e); }
      });
      gruppo.appendChild(b);
    }
    const sep = document.createElement('div');
    sep.className = 'sn-menu-sep';
    gruppo.appendChild(sep);
    return gruppo;
  }

  // Il menu dell'icona Incolla: le altre forme e la cronologia. `handlers`: { onPick, onRemove, onRestore, onClear, forme,
  // onForma, coda }.
  function openSubmenu(anchorEl, entries, handlers = {}) {
    const { onPick, onRemove, onRestore, onClear } = handlers;
    if (!activeMenu) return;
    if (activeMenu.subRoot) staccaSub();
    const sub = document.createElement('div');
    sub.className = 'sn-menu sn-menu-sub';
    sub.dataset.snTheme = document.documentElement.dataset.snTheme || '';
    const come = righeIncollaCome(handlers.forme, handlers.onForma);
    if (come) sub.appendChild(come);

    if (!entries || entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'sn-menu-empty';
      empty.textContent = I18n.t('toast_clipboard_empty');
      sub.appendChild(empty);
    } else {
      sub.classList.add('sn-menu-history-sub');

      const list = document.createElement('div');
      list.className = 'sn-menu-history-list';

      // Come si legge una voce: la decide il modulo condiviso della cronologia
      // appunti, così menu e pagina della Sicurezza non divergono.
      const Clip = global.SN_CLIPBOARD;
      const searchTextOf = (entry) => Clip.etichetta(entry).replace(/\s+/g, ' ').trim();

      // noResults = nessuna corrispondenza nella ricerca; emptyMsg = l'utente ha rimosso tutte le
      // voci. Creati prima così i gestori possono riferirli.
      const noResults = document.createElement('div');
      noResults.className = 'sn-menu-empty';
      noResults.textContent = I18n.t('menu_paste_no_results');
      noResults.style.display = 'none';
      const emptyMsg = document.createElement('div');
      emptyMsg.className = 'sn-menu-empty';
      emptyMsg.textContent = I18n.t('toast_clipboard_empty');
      emptyMsg.style.display = 'none';

      const searchWrap = document.createElement('div');
      searchWrap.className = 'sn-menu-history-search';
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'sn-menu-history-search-input';
      input.placeholder = I18n.t('menu_paste_search');
      input.setAttribute('aria-label', input.placeholder);

      let clearWrap = null;

      // La ricerca nella cronologia, per i contatori (#1461): conta da quando ci si scrive o si sceglie una voce, con
      // l'attesa dall'apertura e la posizione fra le voci in vista; chiusa senza scelta, è una ricerca a vuoto.
      const ricerca = { t0: Date.now(), iniziata: false, scelta: false };
      const contaRicerca = (ev) => contaNelMenu({ misura: 'ricerca', pannello: 'incolla', ...ev });
      const iniziaRicerca = () => {
        if (ricerca.iniziata) return;
        ricerca.iniziata = true;
        contaRicerca({ esito: 'aperta' });
      };
      const sceltaFatta = (row) => {
        iniziaRicerca();
        ricerca.scelta = true;
        const vive = [...list.querySelectorAll('.sn-menu-history-item')]
          .filter((r) => r.style.display !== 'none' && !r.classList.contains('sn-menu-history-gone'));
        const i = vive.indexOf(row);
        contaRicerca({ esito: 'scelta', attesaMs: Date.now() - ricerca.t0, posizione: i >= 0 ? i + 1 : null });
        sceltaNelMenu(row);
      };
      activeMenu.subAllaChiusura = () => { if (ricerca.iniziata && !ricerca.scelta) contaRicerca({ esito: 'vuota' }); };

      // Quando l'utente rimuove l'ultima voce: mostra lo stato vuoto e nascondi
      // ricerca/svuota (non c'è più nulla da cercare o svuotare). Le righe già
      // tolte restano a schermo barrate, quindi non contano.
      const refreshEmptyState = () => {
        const vuota = !list.querySelector('.sn-menu-history-item:not(.sn-menu-history-gone)');
        if (vuota) noResults.style.display = 'none';
        emptyMsg.style.display = vuota ? '' : 'none';
        searchWrap.style.display = vuota ? 'none' : '';
        if (clearWrap) clearWrap.style.display = vuota ? 'none' : '';
      };

      // La rimozione deve valere anche per la LISTA che il menu tiene in mano,
      // non solo per la riga a schermo. `entries` è lo stesso array che il menu
      // padre ripassa a ogni riapertura del sotto-menu (la cronologia viene
      // letta una volta sola, quando si apre il menu del tasto destro): se
      // togliamo solo il nodo dal DOM, basta che il sotto-menu si richiuda
      // (mouse fuori) e si riapra perché la voce appena rimossa RICOMPAIA — la
      // rimozione è avvenuta davvero sul disco, ma la UI dice il contrario, e su
      // una password copiata è la bugia peggiore possibile. Quindi la togliamo
      // anche di lì, così le due viste restano d'accordo.
      // Si dimenticano tutte le voci con la stessa chiave: chi tiene la
      // cronologia su disco le toglie tutte insieme (le gemelle che lascia
      // «Importa dati»), e il menu deve dire lo stesso.
      const forgetEntry = (entry) => {
        if (!Array.isArray(entries)) return;
        const k = Clip.chiave(entry);
        for (let i = entries.length - 1; i >= 0; i--) {
          if (Clip.chiave(entries[i]) === k) entries.splice(i, 1);
        }
      };

      // Quante voci VIVE la ricerca sta mostrando IN QUESTO MOMENTO: le righe
      // già tolte restano a schermo barrate ma non contano più. Si conta
      // guardando la lista invece di tenere un numero a parte che qualcuno deve
      // ricordarsi di aggiornare: quel numero partiva da zero e nessuno lo
      // toccava finché non scrivevi nel campo di ricerca, così la conferma
      // dello svuotamento parlava di una ricerca mai scritta (#256).
      // Ritorna null quando NON c'è nessuna ricerca in corso: è il modo di dire
      // "della ricerca non parlarne".
      const visibiliVive = () => {
        if (!input.value.trim()) return null;
        let n = 0;
        for (const b of list.querySelectorAll('.sn-menu-history-item')) {
          if (b.style.display === 'none') continue;
          if (b.classList.contains('sn-menu-history-gone')) continue;
          n++;
        }
        return n;
      };

      // Il filtro si riapplica dopo una rimozione: togliendo l'unica voce trovata la lista
      // resterebbe muta invece di dire che quella ricerca non ha più risultati.
      const applyFilter = () => {
        const q = input.value.trim().toLowerCase();
        let visible = 0;
        for (const b of list.querySelectorAll('.sn-menu-history-item')) {
          const match = !q || (b.dataset.snSearch || '').includes(q);
          b.style.display = match ? '' : 'none';
          if (match && !b.classList.contains('sn-menu-history-gone')) visible++;
        }
        noResults.style.display = visible === 0 ? '' : 'none';
      };

      // Dove va il fuoco dopo aver tolto una voce col tasto Invio: sulla "×"
      // della prima voce ancora viva DOPO quella tolta (a scorrere in giù, poi
      // in su), e se non ne resta nessuna sul campo di ricerca. Le righe tolte
      // e quelle nascoste dal filtro si saltano: non sono cose che si possono
      // premere.
      const fuocoDopoRimozione = (rowTolta) => {
        const righe = [...list.querySelectorAll('.sn-menu-history-item')];
        const i = righe.indexOf(rowTolta);
        const utile = (r) => r
          && r.style.display !== 'none'
          && !r.classList.contains('sn-menu-history-gone')
          && r.querySelector('.sn-menu-history-remove');
        const candidate = [...righe.slice(i + 1), ...righe.slice(0, Math.max(i, 0)).reverse()];
        const prossima = candidate.find(utile);
        const target = prossima
          ? prossima.querySelector('.sn-menu-history-remove')
          : input;
        try { target.focus({ preventScroll: true }); } catch (_) { try { target.focus(); } catch (__) {} }
      };

      const daMostrare = [];
      entries.forEach((entry) => {
        // Riga = zona "incolla" (a sinistra) + "×" rimuovi (a destra). Sono due
        // bottoni fratelli, non annidati: il "×" non fa scattare l'incolla.
        const row = document.createElement('div');
        row.className = 'sn-menu-history-item';
        row.dataset.snSearch = searchTextOf(entry).toLowerCase();
        row.dataset.snKey = Clip.chiave(entry);

        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sn-menu-item sn-menu-history-paste';
        if (entry.type === 'image') {
          const icon = document.createElement('span');
          icon.className = 'sn-menu-history-icon';
          const iconaGenerica = () => {
            const img = global.SN_ICONS?.image;
            if (img) icon.innerHTML = img(16);
            else icon.textContent = '🖼';
          };
          // Due immagini copiate diverse con la stessa iconcina e la stessa
          // parola "Immagine" si leggono uguali: con la "×" accanto, che
          // cancella per sempre, non si sa quale delle due si sta buttando. La
          // miniatura c'è già nella pagina della Sicurezza ed è quella che
          // toglie il dubbio. Se la pagina ospite vieta le immagini `data:`
          // (CSP), l'`onerror` rimette l'iconcina di prima.
          iconaGenerica();
          if (entry.dataUrl) {
            daMostrare.push({ dataUrl: entry.dataUrl, posto: icon, metti: (src) => {
              const thumb = document.createElement('img');
              thumb.className = 'sn-menu-history-thumb';
              thumb.alt = '';
              thumb.addEventListener('error', iconaGenerica);
              thumb.src = src;
              icon.replaceChildren(thumb);
            } });
          }
          const desc = document.createElement('span');
          desc.className = 'sn-menu-label';
          testoNascosto(desc, b, Clip.etichetta(entry));
          b.appendChild(icon);
          b.appendChild(desc);
        } else {
          const lbl = document.createElement('span');
          lbl.className = 'sn-menu-label';
          const mostrato = Clip.etichetta(entry);
          testoNascosto(lbl, b, mostrato.length > 40 ? mostrato.slice(0, 40) + '…' : mostrato);
          b.appendChild(lbl);
        }
        const da = Clip.origine(entry);
        if (da) b.title = I18n.t('security_clipboard_da').replace('%s', () => da);
        b.addEventListener('click', () => {
          sceltaFatta(row);
          close();
          try { onPick && onPick(entry); } catch (e) { console.error(e); }
        });
        row.appendChild(b);

        if (onRemove) {
          const rm = document.createElement('button');
          rm.type = 'button';
          rm.className = 'sn-menu-history-remove';
          rm.textContent = '×';
          rm.title = I18n.t('menu_paste_remove');
          rm.setAttribute('aria-label', I18n.t('menu_paste_remove'));
          // Tolta, la × diventa «Rimetti» finché il menu è aperto (#2556): il secondo clic di un doppio clic non conta.
          let toltaAlle = 0;
          const rimetti = () => {
            if (!onRestore || Date.now() - toltaAlle < 500) return;
            const righe = [...list.querySelectorAll('.sn-menu-history-item')];
            const posto = righe.slice(0, righe.indexOf(row)).filter((r) => !r.classList.contains('sn-menu-history-gone')).length;
            try { onRestore(entry, posto); } catch (e) { console.error(e); return; }
            if (Array.isArray(entries)) entries.splice(posto, 0, entry);
            row.classList.remove('sn-menu-history-gone');
            b.disabled = false;
            rm.textContent = '×';
            rm.title = I18n.t('menu_paste_remove');
            rm.setAttribute('aria-label', I18n.t('menu_paste_remove'));
            applyFilter();
            refreshEmptyState();
          };
          rm.addEventListener('click', (ev) => {
            ev.stopPropagation();
            if (row.classList.contains('sn-menu-history-gone')) { rimetti(); return; }
            toltaAlle = Date.now();
            try { onRemove(entry); } catch (e) { console.error(e); }
            forgetEntry(entry);
            // La riga NON sparisce: resta al suo posto barrata finché il
            // sotto-menu è aperto. Toglierla ricompattava la lista e faceva
            // salire di una posizione tutte quelle sotto, così il secondo clic
            // di un doppio clic colpiva la voce vicina e la cancellava anche
            // lei, per sempre e senza dirlo.
            // Chi ha premuto col TASTO INVIO non deve restare senza niente
            // sotto le dita: disabilitare il bottone che ha il fuoco lo
            // rimanda al corpo della pagina, e per togliere la voce dopo
            // toccherebbe ricominciare il giro col tabulatore. Il fuoco passa
            // alla "×" della prima voce ancora viva dopo questa, o al campo di
            // ricerca se non ne resta nessuna.
            // `detail === 0` distingue Invio/Barra dal clic del mouse: col
            // mouse il fuoco non si sposta, o comparirebbe un anello di fuoco
            // sulla riga vicina a ogni clic.
            // Nello shadow chiuso (#589.8) il documento vede solo l'ospite: il fuoco si chiede alla radice del bottone.
            const avevaFuoco = ev.detail === 0 && rm.getRootNode().activeElement === rm;
            for (const gemella of list.querySelectorAll('.sn-menu-history-item')) {
              if (gemella.dataset.snKey !== row.dataset.snKey) continue;
              gemella.classList.add('sn-menu-history-gone');
              // Di due voci uguali se ne rimette una: la × della gemella resta spenta.
              const conRimetti = !!onRestore && gemella === row;
              gemella.querySelectorAll('button').forEach((x) => { x.disabled = !(conRimetti && x === rm); });
            }
            if (onRestore) {
              rm.innerHTML = global.SN_ICONS.undo(14);
              rm.title = I18n.t('menu_paste_restore');
              rm.setAttribute('aria-label', I18n.t('menu_paste_restore'));
            }
            applyFilter();
            refreshEmptyState();
            if (avevaFuoco) fuocoDopoRimozione(row);
          });
          row.appendChild(rm);
        }
        list.appendChild(row);
      });
      list.appendChild(noResults);
      list.appendChild(emptyMsg);
      sub.appendChild(list);
      Clip.miniatureInFila(daMostrare);

      // Mentre l'utente cerca, non far chiudere il sotto-menu (mouse fuori).
      input.addEventListener('focus', () => {
        if (activeMenu) activeMenu.subLocked = true;
        clearSubCloseTimer();
      });
      input.addEventListener('blur', () => { if (activeMenu) activeMenu.subLocked = false; });
      input.addEventListener('input', applyFilter);
      input.addEventListener('input', iniziaRicerca);
      searchWrap.appendChild(input);
      sub.appendChild(searchWrap);

      // Svuota cronologia: azione distruttiva → conferma prima di eseguire.
      if (onClear) {
        clearWrap = document.createElement('div');
        clearWrap.className = 'sn-menu-history-clear';
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'sn-menu-item sn-menu-history-clear-btn';
        const cl = document.createElement('span');
        cl.className = 'sn-menu-label';
        cl.textContent = I18n.t('menu_paste_clear');
        clearBtn.appendChild(cl);
        // Non chiudere il sotto-menu mentre è aperto il popup di conferma.
        clearBtn.addEventListener('mousedown', () => {
          if (activeMenu) activeMenu.subLocked = true;
          clearSubCloseTimer();
        });
        clearBtn.addEventListener('click', async () => {
          const Ui = global.SN_CONFIRM_UI;
          const menu = activeMenu;
          if (menu) menu.inConferma = true;
          let ok = true;
          try {
            // La conferma dice QUANTE voci spariscono, e se la ricerca ne sta
            // nascondendo una parte lo dichiara: con un filtro attivo la lista
            // ne mostrava una e lo svuotamento le portava via tutte.
            const testo = Clip.testoConferma(
              Array.isArray(entries) ? entries.length : 0,
              visibiliVive(),
            );
            ok = Ui
              ? await Ui.confirm({ title: I18n.t('menu_paste_clear'), text: testo })
              : false;
          } catch (_) { ok = false; }
          if (menu) menu.inConferma = false;
          if (activeMenu) activeMenu.subLocked = false;
          if (!ok) return;
          try { onClear(); } catch (e) { console.error(e); }
          // Come in forgetEntry: la lista in mano al menu non deve sopravvivere allo svuotamento.
          if (Array.isArray(entries)) entries.length = 0;
          close();
        });
        clearWrap.appendChild(clearBtn);
        sub.appendChild(clearWrap);
      }

      setTimeout(() => { try { input.focus({ preventScroll: true }); } catch (_) {} }, 0);
    }
    // `coda`: le voci dell'icona Incolla che non sono da incollare (combinazione, blocca, spiegazione), anche a cronologia vuota.
    if (handlers && Array.isArray(handlers.coda) && handlers.coda.length) {
      const coda = document.createElement('div');
      coda.className = 'sn-menu-coda';
      coda.append(...handlers.coda);
      sub.appendChild(coda);
    }

    monta(sub);
    // Compensazione zoom anche per il sub-menu
    const cleanupZoom = (global.SN_POPUP?.attachZoomCompensation || (() => () => {}))(sub);
    activeMenu.cleanups.push(cleanupZoom);
    activeMenu.subRoot = sub;
    activeMenu.subHost = sub;

    // La cronologia incolla è ATTACCATA al bordo del menu con un leggero overlap, non
    // ancorata alla freccetta con un gap: si leggono come un pezzo solo.
    activeMenu.subAnchor = anchorEl;
    activeMenu.subMode = 'edge';
    placeSub(sub, anchorEl, 'edge');
    attachSubmenuHover(sub);
  }

  // L'indirizzo di un collegamento sul testo selezionato: un campo ancorato all'icona, Invio lo mette. Il menu resta
  // aperto finché si scrive; `onApplica(indirizzo)` parte a menu chiuso, col fuoco rimesso dove si scriveva.
  function openLinkSubmenu(anchorEl, { valore = '', onApplica } = {}) {
    if (!activeMenu) return;
    if (activeMenu.subRoot) staccaSub();
    const sub = document.createElement('div');
    sub.className = 'sn-menu sn-menu-sub sn-menu-link';
    global.SN_FILO_UI?.mark(sub);
    sub.dataset.snTheme = document.documentElement.dataset.snTheme || '';
    const campo = document.createElement('input');
    campo.type = 'text';
    campo.className = 'sn-menu-link-campo';
    campo.spellcheck = false;
    campo.setAttribute('autocomplete', 'off');
    campo.placeholder = I18n.t('fila_link_indirizzo');
    campo.setAttribute('aria-label', I18n.t('fila_link_indirizzo'));
    campo.value = String(valore || '');
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'sn-menu-link-ok';
    ok.setAttribute('aria-label', I18n.t('fila_link'));
    setIconContent(ok, global.SN_ICONS?.check ? global.SN_ICONS.check(16) : '✓');
    const applica = () => {
      const v = campo.value;
      close();
      try { onApplica && onApplica(v); } catch (er) { console.error(er); }
    };
    ok.addEventListener('click', (e) => { e.stopPropagation(); applica(); });
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); applica(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSubmenu(); }
    });
    sub.append(campo, ok);
    monta(sub);
    const cleanupZoom = (global.SN_POPUP?.attachZoomCompensation || (() => () => {}))(sub);
    activeMenu.cleanups.push(cleanupZoom);
    activeMenu.subRoot = sub;
    activeMenu.subAnchor = anchorEl;
    // Attaccato al bordo del menu, all'altezza della fila: accanto all'icona coprirebbe le altre della fila.
    activeMenu.subMode = 'edge';
    activeMenu.subLocked = true;
    placeSub(sub, anchorEl, 'edge');
    attachSubmenuHover(sub);
    try { campo.focus({ preventScroll: true }); campo.select(); } catch (_) {}
  }

  // Dentro il menu un'icona non ha il fumetto vicino al puntatore, che coprirebbe le icone accanto: il nome sta nella
  // riga del nome (#2555, filo_design.txt § hover). Il fumetto resta per chi lo chiede da fuori (la griglia «Altro…»).
  function dismissTooltip() {
    global.SN_SUGGERIMENTO?.nascondi?.();
  }
  function attachTooltip(el, text) {
    if (!text) return;
    el.setAttribute('data-tip', text);
    el.addEventListener('sn-fumetto-mostrato', () => {
      if (el.dataset.snIconId) lettura.mostrato(el.dataset.snIconId, 'menu');
    });
    el.addEventListener('mouseleave', () => lettura.via());
  }

  // Chi apre un pannello sostando sopra durante un trascinamento, e chi esegue l'icona del tasto singolo: chiamati da qui.
  const apritori = new WeakMap();
  const esecutori = new WeakMap();
  const menuDellIcona = new WeakMap();
  const disegniDelPiu = new WeakMap();

  // Un tasto destro dentro il menu aperto (sui siti lo smista il ponte del preload prima che arrivi al bottone): su
  // un'icona apre il suo menu, altrove (anche su una voce di quel menu) non fa niente. Vero se il clic era nel menu.
  function tastoDestroDentro(e) {
    if (!activeMenu || !e || !e.isTrusted) return false;
    const percorso = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    const dentro = percorso.some((n) => n === activeMenu.root || (activeMenu.subRoot && n === activeMenu.subRoot));
    if (!dentro) return false;
    try { e.preventDefault(); } catch (_) {}
    const b = percorso.find((n) => n && n.nodeType === 1 && menuDellIcona.has(n));
    if (b) menuDellIcona.get(b)();
    return true;
  }

  // I conti che danno l'ordine alle icone (#2556): una coppia (tipo di menu, icona).
  let ponteUso = null;
  function usata(contesto, id) {
    if (!contesto || !id || !ponteUso) return;
    try { ponteUso(String(contesto), String(id)); } catch (_) {}
  }

  // Il suggerimento di un'icona nomina anche il suo tasto, se ne ha uno (`tasto`, chiesto a SN_TASTI).
  function conTasto(it) { return it.tasto ? `${it.label} (${it.tasto})` : it.label; }

  // Un'icona premuta a menu aperto ne cambia il contenuto: le icone restano dove sono, o il secondo clic cadrebbe su
  // quella accanto.
  function tieniFerme(g) {
    if (!g || !activeMenu || !activeMenu.root.contains(g)) return;
    // Dal centro: l'icona premuta in quel momento è rimpicciolita.
    const sinistra = (el) => { const q = el.getBoundingClientRect(); return q.left + (q.width - el.offsetWidth) / 2; };
    activeMenu.root.style.minWidth = `${activeMenu.root.offsetWidth}px`;
    for (const r of g.querySelectorAll('.sn-menu-row:not([hidden])')) {
      const prima = [...r.children].find((b) => !b.hidden);
      if (!prima || r.style.justifyContent) continue;
      r.style.paddingLeft = `${sinistra(prima) - sinistra(r)}px`;
      r.style.justifyContent = 'start';
    }
  }

  // `tieneAperto`: l'icona lavora dentro il menu (il campo del collegamento, «Controlla») e riceve il bottone come ancora.
  function premi(b, it, chiudi = true) {
    if (it.id) lettura.clic(it.id);
    // Prima di chiudere: dopo, la griglia che dice il tipo di menu non c'è più.
    usata(b.closest('.sn-menu-griglia')?.__snContesto, it.id);
    if (it.tieneAperto) {
      tieniFerme(b.closest('.sn-menu-griglia'));
      try { it.onClick && it.onClick(b); } catch (er) { console.error(er); }
      return;
    }
    if (chiudi) {
      const g = b.closest('.sn-menu-griglia');
      close({ resta: !!(g && g.__snConferma && activeMenu && activeMenu.root.contains(g)) && !!global.SN_MOTO?.conferma(b) });
    }
    try { it.onClick && it.onClick(); } catch (er) { console.error(er); }
  }

  // Un'icona che mette e toglie (Grassetto, l'audio, ripeti) dice com'è adesso: chi preme sa cosa farà.
  function segnaAcceso(b, it) {
    if (typeof it.acceso !== 'boolean') return;
    b.setAttribute('aria-pressed', String(it.acceso));
    b.classList.toggle('sn-menu-btn-acceso', it.acceso);
  }

  // ── La griglia del menu a icone (#2555) ─────────────────────────────────────────────────────────────────────────
  // Una griglia sola: le azioni comuni, il «+» in fondo che apre le rare nello stesso menu, e la riga del nome che dice
  // «nome · oggetto · tasto» dell'icona sotto il puntatore o col fuoco. Il contorno dell'oggetto su cui agirebbe
  // l'icona si disegna sulla pagina mentre ci si passa sopra: è ciò che rende sicura un'icona sola per più oggetti.
  // Cella, righe e riga del nome le dà la forma unica del menu a icone (disposizioneIcone.js), uguale nella finestra.
  const Forma = () => global.SN_DISPOSIZIONE_ICONE;
  function testoDelNome(it) {
    return Forma().rigaDelNome({ nome: it.nome || it.label || '', oggetto: it.oggetto || '', tasto: it.tasto });
  }

  // Come il trascinamento: solo nello strato.
  const Anteprima = global.SN_ANTEPRIMA_ICONA?.crea({ monta }) || null;

  // La prima forma che ci sta nel menu largo quanto le icone (formeDelNome); accorciata, l'intera si legge al passaggio.
  // Accanto al nome solo la combinazione di tasti di sempre (`tasti`): una riga in più spingerebbe il menu (#2782).
  function scriviIlNome(riga, it) {
    riga.classList.remove('sn-menu-nome-riposo');
    const forme = Forma().formeDelNome({ nome: it.nome || it.label || '', oggetto: it.oggetto || '', tasto: it.tasto });
    // La combinazione di tasti resta in ogni forma: il nome nudo con lei fa la larghezza minima (misuraDeiNomi).
    let k = 0;
    for (; k < forme.length; k++) {
      riga.textContent = forme[k];
      if (it.tasti) {
        const n = document.createElement('span');
        n.className = 'sn-menu-nome-nota';
        n.textContent = String(it.tasti);
        riga.appendChild(n);
      }
      if (k === forme.length - 1 || riga.scrollWidth <= riga.clientWidth + 0.5) break;
    }
    const accorciata = k > 0 || riga.scrollWidth > riga.clientWidth + 0.5;
    riga.title = accorciata ? [forme[0], it.tasti].filter(Boolean).join('  ') : '';
  }
  // A riposo «titolo · durata»: si accorcia il titolo, mai la coda (#3069.2). Il testo arriva dalla pagina: solo testo.
  function scriviARiposo(riga, testo) {
    const t = String(testo || '');
    const { testa, coda } = Forma().partiDelRiposo(t);
    riga.textContent = '';
    const a = document.createElement('span');
    a.className = 'sn-menu-nome-testa';
    a.textContent = testa;
    riga.appendChild(a);
    // La coda è testo nudo dopo la testa: nella riga flessibile non si stringe sotto la sua larghezza.
    if (coda) riga.appendChild(document.createTextNode(coda));
    riga.title = t;
    riga.classList.add('sn-menu-nome-riposo');
  }

  function dettoNelNome(griglia, it) {
    const riga = griglia && griglia.querySelector('.sn-menu-nome');
    if (!riga) return;
    if (!griglia.__snSegui) {
      griglia.__snSegui = Forma().seguiIlNome(!!griglia.__snAlPassaggio, {
        apri: () => spostaPerIlNome(griglia, riga, true),
        chiudi: () => spostaPerIlNome(griglia, riga, false),
        scrivi: (voce) => scriviIlNome(riga, voce),
        riposo: () => scriviARiposo(riga, griglia.__snRiposo),
      });
    }
    griglia.__snSegui(it || null);
    fraseDellaVoce(griglia, it && it.nota);
  }

  // «Solo al passaggio» (#3069.3): la riga compare sopra le icone e il menu sale di quanto è alta, così le icone restano
  // dove sono.
  function spostaPerIlNome(g, riga, mostra) {
    if (riga.hidden === !mostra) return;
    const row = g.querySelector('.sn-menu-row:not(.sn-menu-altro)');
    const root = g.closest('.sn-menu');
    if (!row || row.hidden || !root) return;
    const prima = row.getBoundingClientRect().top;
    riga.hidden = !mostra;
    const dopo = row.getBoundingClientRect().top;
    const top = parseFloat(root.style.top);
    if (Number.isFinite(top) && Math.abs(dopo - prima) > 0.1) root.style.top = `${top - (dopo - prima)}px`;
  }
  // Quanto sale il menu quando la riga compare: misurata accesa un istante, senza disegnarla.
  function altezzaDelNome(root) {
    const g = root && root.querySelector('.sn-menu-griglia-al-passaggio');
    const riga = g && g.querySelector('.sn-menu-nome');
    const row = g && g.querySelector('.sn-menu-row:not(.sn-menu-altro)');
    if (!riga || !riga.hidden || !row || row.hidden) return 0;
    const prima = row.getBoundingClientRect().top;
    riga.hidden = false;
    const h = row.getBoundingClientRect().top - prima;
    riga.hidden = true;
    return Math.max(0, h);
  }

  // Una nota che è una frase (un avvertimento prima di scegliere) si legge intera, a capo, in un riquadro attaccato
  // sotto il menu, o sopra se sotto non ci sta: dentro, il menu crescerebbe e scivolerebbe sotto il puntatore (#2782.1).
  function fraseDellaVoce(griglia, testo) {
    const t = String(testo || '').trim();
    let f = griglia.querySelector(':scope > .sn-menu-frase');
    if (!t) { if (f) f.hidden = true; return; }
    if (!f) {
      f = document.createElement('div');
      f.className = 'sn-menu-frase';
      f.setAttribute('role', 'note');
      f.setAttribute('aria-live', 'polite');
      griglia.appendChild(f);
    }
    f.textContent = t;
    f.hidden = false;
    f.classList.remove('sn-menu-frase-sopra', 'sn-menu-frase-destra');
    const r = f.getBoundingClientRect();
    if (r.right > window.innerWidth - 4) f.classList.add('sn-menu-frase-destra');
    if (r.bottom > window.innerHeight - 4) f.classList.add('sn-menu-frase-sopra');
  }

  // Il menu dell'icona (menuDellIcona.js): un sottomenu di testo che resta finché non si sceglie o si clicca altrove.
  function fissaIlSub(b) { if (activeMenu) { activeMenu.subOwner = b; activeMenu.subLocked = true; } }
  function riposaIlSub() {
    const m = activeMenu;
    if (m && m.subRoot && m.subRoot.isConnected && m.subAnchor && m.subAnchor.isConnected) placeSub(m.subRoot, m.subAnchor, m.subMode);
  }
  // La cronologia ha già il suo lavoro da fare alla chiusura: si aggiunge, non si sostituisce.
  function alChiudersiDelSub(fn) {
    if (!activeMenu) return;
    const prima = activeMenu.subAllaChiusura;
    activeMenu.subAllaChiusura = () => { try { prima?.(); } finally { fn(); } };
  }
  const DellIcona = global.SN_MENU_DELL_ICONA?.crea({
    apriLista: (b, voci) => { openGenericSubmenu(b, voci); fissaIlSub(b); },
    apriCronologia: (b, voci, h) => { openSubmenu(b, voci, h); fissaIlSub(b); },
    chiudi: close, riposa: riposaIlSub, alChiudersi: alChiudersiDelSub, nomeDi: testoDelNome, usata, tieniIlFuoco: keepPageFocus,
  }) || null;

  function makeRowButton(sub, opts = {}) {
    const b = document.createElement('button');
    b.type = 'button';
    // Un'icona è una voce del menu come le altre (#2555): stessa classe e stesso ruolo, il disegno è suo.
    b.className = 'sn-menu-row-btn';
    if (sub.kind === 'overflow') b.classList.add('sn-menu-row-overflow');
    else { b.classList.add('sn-menu-item'); b.setAttribute('role', 'menuitem'); }
    if (opts.classeVoce) b.classList.add(...String(opts.classeVoce).split(/\s+/).filter(Boolean));
    // Spenta con una classe: l'attributo `disabled` azzera i pointer event e l'icona non si trascinerebbe più.
    if (sub.disabled) { b.classList.add('sn-menu-btn-disabled'); b.dataset.snDisabled = '1'; }
    segnaAcceso(b, sub);
    if (sub.inCorso) b.setAttribute('data-in-corso', '');
    const valore = sub.valore && typeof sub.valore === 'object' ? sub.valore : null;
    if (valore) {
      // Un'azione con un valore (velocità 1×, dimensione 119%) ha il valore come icona.
      const t = document.createElement('span');
      t.className = 'sn-menu-valore';
      t.textContent = String(valore.testo || '');
      b.appendChild(t);
      b.dataset.snValore = '1';
    } else if (typeof sub.iconaImg === 'string' && /^data:image\/(png|x-icon|vnd\.microsoft\.icon|gif|jpeg|webp|svg\+xml)[;,]/i.test(sub.iconaImg)) {
      const img = document.createElement('img');
      img.className = 'sn-menu-icona-img';
      img.alt = '';
      img.src = sub.iconaImg;
      b.appendChild(img);
    } else {
      setIconContent(b, sub.icon || sub.label);
    }
    // Il nome resta nel bottone per chi legge lo schermo e per chi cerca la voce, senza farsi vedere.
    if (sub.label) {
      b.setAttribute('aria-label', sub.label);
      const lbl = document.createElement('span');
      lbl.className = 'sn-menu-label sn-menu-label-nascosta';
      lbl.textContent = sub.label;
      b.appendChild(lbl);
    }
    if (sub.id) b.dataset.snIconId = sub.id;
    if (sub.tasto) b.dataset.snTasto = String(sub.tasto).toLowerCase();
    if (sub.verbo) b.dataset.snVerbo = String(sub.verbo);
    // La cronologia degli appunti è il menu dell'icona Incolla: le altre cose da incollare.
    const cronologia = sub.cronologia && typeof sub.cronologia === 'object' ? sub.cronologia : null;
    const varianti = (Array.isArray(sub.varianti) && sub.varianti.length > 0) || !!cronologia;
    if (varianti) b.dataset.snVarianti = '1';
    if (sub.kind !== 'overflow') b.setAttribute('aria-haspopup', 'menu');
    const griglia = () => b.closest('.sn-menu-griglia');
    // Il nome letto su un'icona (#1471): chi ci resta sopra un attimo, non chi ci passa.
    let letto = null;
    // Il «+» aperto si chiama come quello che fa: richiude (#3069.4).
    const nomeDelPiu = () => (b.getAttribute('aria-expanded') === 'true' ? sub.labelAperto || sub.label : sub.label);
    const mostra = () => {
      dettoNelNome(griglia(), sub.kind === 'overflow' ? { nome: nomeDelPiu(), tasto: '' } : sub);
      Anteprima?.passa(sub.kind === 'overflow' ? null : sub);
      clearTimeout(letto);
      if (sub.id) letto = setTimeout(() => lettura.mostrato(sub.id, 'menu'), 600);
    };
    const via = () => { clearTimeout(letto); lettura.via(); dettoNelNome(griglia(), null); Anteprima?.via(); };
    b.addEventListener('mouseenter', mostra);
    b.addEventListener('focus', mostra);
    b.addEventListener('mouseleave', () => { if (document.activeElement !== b) via(); });
    b.addEventListener('blur', via);
    if (sub.kind === 'overflow') {
      b.dataset.snDragHoverOpen = '1';
      b.setAttribute('aria-expanded', 'false');
      const disegna = (apri) => {
        b.setAttribute('aria-expanded', String(apri));
        b.classList.toggle('sn-menu-row-overflow-aperto', apri);
        setIconContent(b, global.SN_ICONS?.[apri ? 'collapse' : 'plus']?.(16) || (apri ? '−' : '+'));
        const detto = nomeDelPiu();
        if (detto) {
          b.setAttribute('aria-label', detto);
          const lbl = document.createElement('span');
          lbl.className = 'sn-menu-label sn-menu-label-nascosta';
          lbl.textContent = detto;
          b.appendChild(lbl);
        }
        // Sotto il puntatore il nome cambia subito, non al prossimo passaggio.
        if (b.matches(':hover') || document.activeElement === b) dettoNelNome(griglia(), { nome: detto, tasto: '' });
      };
      disegniDelPiu.set(b, disegna);
      const apriFermo = () => {
        const g = griglia();
        const altro = g && g.querySelector('.sn-menu-altro');
        if (!altro) return;
        const apri = altro.hidden;
        altro.hidden = !apri;
        disegna(apri);
        contaGesto('altro_del_menu', { aperto: apri });
      };
      apritori.set(b, () => { const g = griglia(); if (g && g.querySelector('.sn-menu-altro')?.hidden) apriFermo(); });
      esecutori.set(b, apriFermo);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        apriFermo();
      });
    } else {
      const esegui = () => {
        if (sub.disabled) return;
        if (valore && DellIcona?.apriValori(b, sub, griglia()?.__snContesto || '')) return;
        // Quale icona rara si sceglie dal «+» (#1471): come prima dalla griglia «Altro…».
        if (sub.id && b.closest('.sn-menu-altro')) contaGesto('altro_del_menu', { icona: sub.id });
        premi(b, sub);
      };
      esecutori.set(b, esegui);
      b.addEventListener('click', (e) => {
        if (valore) e.stopPropagation();
        esegui();
      });
      if (valore && typeof valore.passo === 'function') {
        // La rotella sopra l'icona cambia il valore senza aprire niente.
        b.addEventListener('wheel', (e) => {
          if (!e.deltaY) return;
          e.preventDefault();
          e.stopPropagation();
          try { valore.passo(e.deltaY < 0 ? 1 : -1); } catch (er) { console.error(er); }
        }, { passive: false });
      }
      b.addEventListener('contextmenu', (e) => {
        // Il tasto destro su un'icona è il suo menu: mai un menu nuovo sopra quello aperto.
        e.preventDefault();
        e.stopPropagation();
        if (e.isTrusted) apriIlSuoMenu();
      });
      const apriIlSuoMenu = () => {
        const g = griglia();
        return !!DellIcona?.apri(b, sub, { contesto: g ? g.__snContesto : '', chiedi: g ? g.__snChiedi : null });
      };
      menuDellIcona.set(b, apriIlSuoMenu);
    }
    if (sub.draggable && sub.id) Trascina?.attacca(b, { id: sub.id, source: opts.dropTarget || 'row' });
    return b;
  }

  function populateRow(row, items, opts = {}) {
    row.innerHTML = '';
    row.__snRowOpts = opts;
    for (const sub of items) row.appendChild(makeRowButton(sub, opts));
  }

  // La griglia, il blocco del «+» (chiuso di partenza) e la riga del nome. `it.altro`: { items, dropTarget, onDrop }.
  // `it.aspetto`: { icona, colonne } dalle Preferenze.
  function costruisciGriglia(it) {
    const g = document.createElement('div');
    g.className = 'sn-menu-griglia';
    // Senza aspetto, quello di serie delle impostazioni (nello strato arriva sempre dalla scheda).
    const a = it.aspetto && typeof it.aspetto === 'object' && Number.isFinite(it.aspetto.colonne) ? it.aspetto
      : (global.SN_CONST?.opzioniMenuIcone?.({}) || {});
    if (Number.isFinite(a.icona)) {
      g.style.setProperty('--sn-icona', `${a.icona}px`);
      g.style.setProperty('--sn-cella', `${Forma().cellaDelMenu(a.icona)}px`);
    }
    g.__snColonne = Number.isFinite(a.colonne) ? a.colonne : null;
    g.__snRiposo = String(it.oggetto || '');
    g.__snConferma = a.chiusura === 'conferma';
    // «Solo al passaggio» (#3069.3): a riposo niente riga; sopra un'icona il riquadro cresce verso l'alto.
    g.__snAlPassaggio = a.nome === 'passaggio';
    if (g.__snAlPassaggio) g.classList.add('sn-menu-griglia-al-passaggio');
    // Il nome sta sopra le icone, sempre al suo posto (#2782): cambiare testo non sposta le icone né quello che segue.
    const nome = document.createElement('div');
    nome.className = 'sn-menu-nome sn-menu-nome-riposo';
    nome.setAttribute('aria-live', 'polite');
    scriviARiposo(nome, g.__snRiposo);
    if (it.vuota || g.__snAlPassaggio) nome.hidden = true;
    g.appendChild(nome);
    const row = document.createElement('div');
    row.className = 'sn-menu-row';
    row.setAttribute('role', 'group');
    if (it.dropTarget) row.dataset.snDropTarget = it.dropTarget;
    // Senza icone e senza «+» la griglia non si vede: si apre solo per chi porta un'icona dalla barra.
    if (it.vuota) { row.dataset.snVuota = '1'; row.hidden = true; }
    keepPageFocus(row);
    g.appendChild(row);
    const altro = document.createElement('div');
    altro.className = 'sn-menu-row sn-menu-altro';
    altro.setAttribute('role', 'group');
    altro.hidden = true;
    keepPageFocus(altro);
    g.appendChild(altro);
    // La larghezza la danno le icone, al più il nome nudo più lungo (#3069.1): oggetto, tasto e riga a riposo si accorciano.
    const misura = document.createElement('div');
    misura.className = 'sn-menu-nome-misura';
    misura.setAttribute('aria-hidden', 'true');
    g.appendChild(misura);
    g.__snContesto = String(it.contesto || '');
    g.__snChiedi = typeof it.chiedi === 'function' ? it.chiedi : null;
    Anteprima?.imposta({ accesa: a.anteprima, ms: a.anteprimaMs, sfondo: it.sfondo });
    riempiGriglia(g, it);
    if (it.dropTarget) Trascina?.zona(row, { target: it.dropTarget, onDrop: it.onDrop });
    if (it.altro && it.altro.dropTarget) Trascina?.zona(altro, { target: it.altro.dropTarget, onDrop: it.altro.onDrop });
    return g;
  }

  function riempiGriglia(g, it) {
    const row = g.querySelector('.sn-menu-row:not(.sn-menu-altro)');
    const altro = g.querySelector('.sn-menu-altro');
    populateRow(row, it.items || [], { dropTarget: it.dropTarget });
    const rare = it.altro && Array.isArray(it.altro.items) ? it.altro.items : [];
    populateRow(altro, rare, { dropTarget: it.altro && it.altro.dropTarget });
    // Il «+» c'è se ha qualcosa dietro, o durante un trascinamento (posa un'icona fra le rare).
    const piu = row.querySelector('.sn-menu-row-overflow');
    if (piu && !rare.length && !Trascina?.daFuori()) piu.hidden = true;
    const n = Math.max(1, [...row.children].filter((b) => !b.hidden).length);
    g.style.setProperty('--sn-colonne', String(Forma().colonneDelMenu(n, Number(g.__snColonne) || n)));
    misuraDeiNomi(g, [...(it.items || []), ...rare]);
  }

  // Ogni nome nudo (senza oggetto né tasto, con la combinazione di tasti), invisibile e sovrapposto: con poche icone il
  // menu è largo quanto il più lungo, così nome e combinazione si leggono, e passare da un'icona all'altra non lo cambia.
  // I nomi li disegna il CSS da `data-t`: come testo ogni voce si troverebbe due volte (#3127).
  function misuraDeiNomi(g, voci) {
    const misura = g.querySelector(':scope > .sn-menu-nome-misura');
    if (!misura) return;
    misura.textContent = '';
    const nomi = voci.flatMap((s) => (s.kind === 'overflow' ? [{ t: s.label }, { t: s.labelAperto }] : [{ t: s.nome || s.label || '', nota: s.tasti }]));
    for (const x of nomi) {
      if (!x.t) continue;
      const r = document.createElement('div');
      r.dataset.t = String(x.t);
      if (x.nota) {
        const s = document.createElement('span');
        s.className = 'sn-menu-nome-nota';
        s.dataset.t = String(x.nota);
        r.appendChild(s);
      }
      misura.appendChild(r);
    }
  }

  // Ridisegna sul posto, senza chiudere il menu: chi riordina continua a riordinare.
  // `altro`: le icone dietro il «+». Il blocco aperto resta aperto, e l'icona che aveva il fuoco lo riprende: chi gira la
  // rotella su un valore o riordina continua.
  function refreshIconRow(items, { vuota = false, altro = null } = {}) {
    if (!activeMenu) return;
    const g = activeMenu.root.querySelector('.sn-menu-griglia');
    const row = g && g.querySelector('.sn-menu-row:not(.sn-menu-altro)');
    if (!row) return;
    const blocco = g.querySelector('.sn-menu-altro');
    const aperto = !!blocco && !blocco.hidden;
    const fuoco = g.contains(document.activeElement) ? document.activeElement.dataset.snIconId : '';
    riempiGriglia(g, { items, dropTarget: row.dataset.snDropTarget, altro: { items: Array.isArray(altro) ? altro : [], dropTarget: blocco && blocco.dataset.snDropTarget } });
    if (aperto) { const piu = row.querySelector('.sn-menu-row-overflow'); if (piu) disegniDelPiu.get(piu)?.(true); }
    if (vuota) row.dataset.snVuota = '1';
    else delete row.dataset.snVuota;
    row.hidden = !!vuota && !Trascina?.daFuori();
    const nome = g.querySelector('.sn-menu-nome');
    if (nome && (row.hidden || !g.__snAlPassaggio)) nome.hidden = row.hidden;
    if (fuoco) {
      const b = g.querySelector(`[data-sn-icon-id="${CSS.escape(fuoco)}"]`);
      if (b) { try { b.focus({ preventScroll: true }); } catch (_) {} }
    }
    riancoraIlSub(g);
  }

  // Il pannello aperto da un'icona appena ridisegnata (bloccarla, dal suo menu, ridisegna la griglia) resta attaccato al
  // bottone nuovo; se l'icona non c'è più si chiude con lei.
  function riancoraIlSub(g) {
    const vecchio = activeMenu.subAnchor;
    if (!activeMenu.subRoot || !vecchio || vecchio.isConnected) return;
    const { snIconId: id, snVerbo: verbo } = vecchio.dataset;
    const b = id ? g.querySelector(`[data-sn-icon-id="${CSS.escape(id)}"]`)
      : verbo ? g.querySelector(`[data-sn-verbo="${CSS.escape(verbo)}"]:not([data-sn-icon-id])`) : null;
    if (!b || !b.getClientRects().length) { closeSubmenu(); return; }
    if (activeMenu.subOwner === vecchio) activeMenu.subOwner = b;
    activeMenu.subAnchor = b;
    riposaIlSub();
  }

  function isSubMenuOpen() {
    return !!(activeMenu && activeMenu.subRoot && activeMenu.subRoot.isConnected);
  }

  // Il trascinamento sta in menuTrascina.js, che carica solo lo strato: qui, nelle pagine, il menu non si disegna.
  const Trascina = global.SN_MENU_TRASCINA?.crea({
    menu: () => activeMenu, monta, sottomenuAperto: isSubMenuOpen, apriIlPiu: (b) => apritori.get(b)?.(), contaGesto, viaFumetto: dismissTooltip,
  }) || null;

  // Per gli spec: lo shadow root chiuso della cronologia non lo attraversa nessun locator. Sui siti SN_MENU
  // vive nel mondo isolato dei content script, quindi la pagina da qui non passa.
  function statoCronologia() {
    const sub = activeMenu && activeMenu.subHost ? activeMenu.subRoot : null;
    if (!sub || !sub.isConnected) return null;
    const visibile = (el) => !!el && el.getClientRects().length > 0;
    const centro = (el) => {
      if (!visibile(el)) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    };
    const r = sub.getBoundingClientRect();
    const lista = sub.querySelector('.sn-menu-history-list');
    const cerca = sub.querySelector('.sn-menu-history-search-input');
    // Una voce scorsa fuori dalla lista non ha niente da dire: null.
    const nellaLista = (el) => {
      if (!lista) return true;
      const a = el.getBoundingClientRect(), b = lista.getBoundingClientRect();
      return a.bottom > b.top && a.top < b.bottom;
    };
    const svuota = sub.querySelector('.sn-menu-history-clear-btn');
    return {
      forme: [...sub.querySelectorAll('.sn-menu-come .sn-menu-item')].map((b) => ({ forma: b.dataset.snForma, testo: b.textContent, centro: centro(b) })),
      voci: [...sub.querySelectorAll('.sn-menu-history-item')].filter(visibile).map((riga) => ({
        da: riga.querySelector('.sn-menu-history-paste')?.title || '',
        testo: riga.querySelector('.sn-menu-history-paste')?.getAttribute('aria-label') || '',
        incolla: centro(riga.querySelector('.sn-menu-history-paste')),
        rimuovi: centro(riga.querySelector('.sn-menu-history-remove')),
        pronta: [riga.querySelector('.sn-menu-history-paste'), riga.querySelector('.sn-menu-history-remove')]
          .some((b) => b && nellaLista(b)) ? true : null,
        tolta: riga.classList.contains('sn-menu-history-gone'),
        miniatura: riga.querySelector('.sn-menu-history-thumb')?.getAttribute('src') || null,
        fuocoRimuovi: sub.getRootNode().activeElement === riga.querySelector('.sn-menu-history-remove'),
      })),
      vuoto: [...sub.querySelectorAll('.sn-menu-empty')].filter(visibile).map((e) => e.textContent).join(' '),
      cerca: cerca ? {
        centro: centro(cerca), valore: cerca.value, segnaposto: cerca.placeholder, fuoco: sub.getRootNode().activeElement === cerca,
      } : null,
      svuota: centro(svuota),
      riquadro: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
      lista: lista ? {
        centro: centro(lista), scrollTop: lista.scrollTop, scrollHeight: lista.scrollHeight, clientHeight: lista.clientHeight,
      } : null,
      sfondo: getComputedStyle(sub).backgroundColor,
    };
  }

  global.SN_MENU = {
    _test: { cronologia: statoCronologia },
    daTastiera,
    open,
    fotoDelloScorrimento,
    misuraLeAzioni,
    azioneInCorso: () => azioneInCorso,
    close,
    computeCap: Place.computeCap,
    computeOffset: Place.computeOffset,
    computeSubOffset,
    openGenericSubmenu,
    openLinkSubmenu,
    refreshIconRow,
    isSubMenuOpen,
    // Il menu dell'icona e i conti d'uso scrivono dal main; `uso(contesto, id)` conta, il resto è di menuDellIcona.js.
    setPonteIcona: (p) => { ponteUso = p && typeof p.uso === 'function' ? p.uso : null; DellIcona?.setPonte(p); },
    setPostoScheda: (fn) => Anteprima?.setPosto(fn),
    setPonteBarra: (fn) => Trascina?.setPonteBarra(fn),
    trascinaDaFuori: (d) => !!Trascina?.trascinaDaFuori(d),
    closeSubmenu,
    allaChiusura: (fn) => { allaChiusura = typeof fn === 'function' ? fn : null; },
    tastoDestroDentro,
    testoNascosto,
    // C'è un menu aperto adesso? Lo chiede content.js per decidere di chi è
    // l'Esc quando si è a tutto schermo (#514).
    isOpen: () => !!activeMenu,
    inConferma: () => !!fantasma,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
