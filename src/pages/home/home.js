// Pagina "Aperti per dopo": la lista con la ricerca, e le «Tolte di recente» (#844.1) da cui una pagina rimossa si rimette.
// Si aggiorna quando l'elenco cambia altrove (#839.3). Ogni scheda ha il suo tasto destro, anche da tastiera; prove:
// tests/home-menu-scheda.spec.mjs e tests/aperti-per-dopo-vivi.spec.mjs.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const Storage = window.SN_STORAGE;

  function $(id) { return document.getElementById(id); }

  let allPages = [];
  let tolte = [];
  // Quale elenco si guarda: resta nell'indirizzo, così una ricarica torna lì.
  let vistaTolte = location.hash === '#tolte';
  // Scheda da evidenziare al primo render: la conferma di «Salva per dopo» apre la pagina
  // con ?highlight=<id> per mostrare dove è finita. Si consuma dopo averla mostrata.
  let highlightId = null;
  // Un doppio clic manda due richieste prima che la prima risponda: una scheda si apre, o si toglie, una volta.
  const inCorso = new Set();

  function readHighlightId() {
    try { return new URLSearchParams(window.location.search).get('highlight') || null; }
    catch (_) { return null; }
  }

  const send = (msg) => chrome.runtime.sendMessage(msg);
  const avviso = (testo, ms) => { try { window.SN_POPUP?.showToast?.(testo, { duration: ms }); } catch (_) {} };

  async function load() {
    const settings = await Storage.getSettings();
    window.SN_PAGE_THEME = settings.theme;
    window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);

    document.title = I18n.t('home_title');
    $('search').placeholder = I18n.t('home_search_placeholder');
    $('openTolte').textContent = I18n.t('home_tolte');
    $('back').textContent = I18n.t('home_back_lista');

    await leggiElenco();
    highlightId = readHighlightId();
    if (highlightId) vistaTolte = false;
    render();
  }

  async function leggiElenco() {
    const [pagesRes, tolteRes] = await Promise.all([
      send({ type: MSG.GET_SAVED_PAGES }),
      send({ type: MSG.GET_PAGINE_TOLTE }),
    ]);
    allPages = pagesRes?.pages || [];
    tolte = tolteRes?.tolte || [];
  }

  // Quello che la pagina mostra di una voce: se non cambia, la lista non si ridisegna sotto gli occhi.
  const firma = (lista) => lista.map((p) => [p.id, p.title, p.url, p.savedAt, p.toltaAt, p.favicon, (p.thumbnail || '').length].join('\u0001')).join('\u0002');

  function vai(tolteSi) {
    vistaTolte = tolteSi;
    try { history.replaceState(null, '', tolteSi ? '#tolte' : location.pathname + location.search); } catch (_) {}
    $('search').value = '';
    closeCtxMenu();
    render();
  }

  // Ridisegnare rifà le schede: chi stava su una scheda col fuoco resta sulla stessa, o su quella che ne prende il
  // posto, invece di ritrovarsi in cima alla pagina (`fuocoSu`: la scheda da prendere, per esempio quella rimessa).
  function render({ fuocoSu = null } = {}) {
    const grid = $('grid');
    const attiva = document.activeElement;
    const fuoco = attiva && grid.contains(attiva) ? attiva.closest('.sn-card') : null;
    const fuocoIdx = fuoco ? [...grid.children].indexOf(fuoco) : -1;
    const fuocoId = fuocoSu || (fuoco && fuoco.dataset.pageId) || null;

    // Le tolte svuotate (rimesse tutte, anche da un'altra finestra) non hanno più niente da mostrare: si torna alla lista.
    if (vistaTolte && !tolte.length) {
      vistaTolte = false;
      try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    }
    const titolo = I18n.t(vistaTolte ? 'home_tolte' : 'home_title');
    $('title').textContent = titolo;
    $('back').hidden = !vistaTolte;
    // Il tasto c'è solo se c'è qualcosa da ritrovare (filo_design: una voce che non può funzionare non compare).
    $('openTolte').hidden = vistaTolte || !tolte.length;
    renderList(vistaTolte ? tolte : allPages);
    disegnati = firma(allPages) + '\u0003' + firma(tolte);

    if (!fuoco && !fuocoSu) return;
    // Chi aveva il fuoco su una scheda rimasta lo tiene dov'era, anche sul suo pulsante.
    if (!fuocoSu && grid.contains(attiva)) return;
    const voci = [...grid.children];
    const stessa = fuocoId && voci.find((el) => el.dataset.pageId === fuocoId);
    const dopo = stessa || voci[Math.min(Math.max(fuocoIdx, 0), voci.length - 1)];
    try { (dopo || $('search'))?.focus(); } catch (_) {}
  }
  let disegnati = '';

  // Le schede si riconciliano, non si rifanno (patterns/una-lista-che-si-rilegge-da-sola-aggiorna-le-righe-al-loro-posto.md):
  // quella con gli stessi dati resta lo stesso nodo, col suo fuoco e il puntatore sopra, mentre altrove cambia la lista.
  function renderList(pages) {
    const q = ($('search').value || '').trim().toLowerCase();
    const grid = $('grid');

    const filtered = q
      ? pages.filter((p) =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.url || '').toLowerCase().includes(q))
      : pages;

    const vecchie = new Map([...grid.children].map((el) => [el.dataset.firma, el]));
    const righe = filtered.map((p) => {
      const f = (vistaTolte ? 't' : 'l') + firma([p]);
      return vecchie.get(f) || marcata(renderCard(p), f);
    });
    // Prima escono le schede che non ci sono più, poi le nuove entrano davanti a quelle rimaste: chi resta non si stacca.
    const restano = new Set(righe);
    for (const el of [...grid.children]) if (!restano.has(el)) el.remove();
    righe.forEach((el, i) => { if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null); });

    if (!filtered.length) {
      // «Nessun risultato» solo se il vuoto dipende dalla ricerca: il testo di vuoto assoluto
      // durante un filtro sembra una lista cancellata.
      $('empty').textContent = q && pages.length
        ? I18n.t('home_no_results')
        : I18n.t(vistaTolte ? 'home_tolte_empty' : 'home_empty');
      $('empty').hidden = false;
      return;
    }
    $('empty').hidden = true;
  }
  const marcata = (el, f) => { el.dataset.firma = f; return el; };

  function renderCard(page) {
    const tolta = vistaTolte;
    const card = document.createElement('div');
    card.className = 'sn-card';
    if (page.id) card.dataset.pageId = page.id;
    card.tabIndex = 0;
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', page.title || page.url || '');

    // Evidenziazione una tantum: l'id si consuma, così ricerche e re-render non la ripetono;
    // data-highlighted resta come traccia dopo l'animazione.
    if (!tolta && highlightId && page.id === highlightId) {
      highlightId = null;
      card.dataset.highlighted = '1';
      card.classList.add('sn-card-highlight');
      requestAnimationFrame(() => {
        try { card.scrollIntoView({ block: 'center', behavior: window.SN_THEME_TOKENS?.scrollBehavior(document) || 'smooth' }); } catch (_) {}
      });
      card.addEventListener('animationend', () => card.classList.remove('sn-card-highlight'), { once: true });
    }

    const thumb = document.createElement('div');
    thumb.className = 'sn-card-thumb';
    if (page.thumbnail) thumb.style.backgroundImage = `url(${JSON.stringify(page.thumbnail)})`;
    card.appendChild(thumb);

    const body = document.createElement('div');
    body.className = 'sn-card-body';
    const title = document.createElement('div');
    title.className = 'sn-card-title';
    title.textContent = page.title || page.url;
    body.appendChild(title);

    const dom = document.createElement('div');
    dom.className = 'sn-card-domain';
    // Solo la copia che Filo tiene dell'icona (#1273): un indirizzo di rete aprirebbe una richiesta a ogni apertura.
    // Senza copia, o se non si carica, il globo: come la home per gli stessi siti.
    const generica = () => {
      const g = document.createElement('span');
      g.className = 'sn-card-ico';
      g.setAttribute('aria-hidden', 'true');
      g.innerHTML = typeof window.SN_ICONS?.globe === 'function' ? window.SN_ICONS.globe(14) : '';
      return g;
    };
    if (/^(filo:\/\/icone\/|data:image\/)/.test(page.favicon || '')) {
      const img = document.createElement('img');
      img.src = page.favicon;
      img.onerror = () => img.replaceWith(generica());
      dom.appendChild(img);
    } else {
      dom.appendChild(generica());
    }
    const span = document.createElement('span');
    try { span.textContent = new URL(page.url).hostname; } catch (_) { span.textContent = page.url; }
    dom.appendChild(span);
    const date = document.createElement('span');
    date.style.marginLeft = 'auto';
    // Fra le tolte conta quando è uscita: è il ricordo con cui la si cerca («quella che ho tolto ieri»).
    date.textContent = formatDate(tolta ? page.toltaAt : page.savedAt);
    dom.appendChild(date);
    body.appendChild(dom);

    card.appendChild(body);

    const actions = document.createElement('div');
    actions.className = 'sn-card-actions';
    const btn = document.createElement('button');
    btn.className = 'sn-card-action';
    btn.type = 'button';
    btn.textContent = I18n.t(tolta ? 'home_rimetti' : 'home_remove');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (tolta) rimettiTolta(page, { daTastiera: e.detail === 0 });
      else rimuovi(page, { daTastiera: e.detail === 0 });
    });
    actions.appendChild(btn);
    card.appendChild(actions);

    // Fra le tolte il clic apre e basta: la pagina resta lì finché non la rimetti.
    const clic = () => apri(page, { tieni: tolta });
    card.addEventListener('click', clic);
    card.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      apriMenuScheda(e.clientX, e.clientY, page, card);
    });
    // Parità con il mouse: Invio/Spazio aprono come il clic, Maiusc+F10 o il tasto Menu come il tasto destro.
    // Solo sulla scheda: Invio sul suo pulsante è del pulsante.
    card.addEventListener('keydown', (e) => {
      if (e.target !== card) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        clic();
      } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const r = card.getBoundingClientRect();
        apriMenuScheda(r.left, r.bottom, page, card);
      }
    });
    return card;
  }

  function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
  }

  // ── Le azioni su una scheda: le stesse dal clic, dal pulsante e dal menu ──

  // `tieni`: si apre e resta in lista; senza, aprirla la toglie (la lista è di cose ancora da vedere).
  async function apri(page, { tieni = false } = {}) {
    if (!tieni && inCorso.has(page.id)) return;
    window.open(page.url, '_blank', 'noopener');
    if (tieni) return;
    inCorso.add(page.id);
    try {
      const r = await send({ type: MSG.CONSUME_SAVED_PAGE, id: page.id });
      allPages = r?.pages || allPages.filter((p) => p.id !== page.id);
      render();
    } finally { inCorso.delete(page.id); }
  }

  async function rimuovi(page, { daTastiera = false } = {}) {
    if (inCorso.has(page.id) || !allPages.some((p) => p.id === page.id)) return;
    inCorso.add(page.id);
    try {
      const r = await send({ type: MSG.REMOVE_SAVED_PAGE, id: page.id });
      allPages = r?.pages || allPages.filter((p) => p.id !== page.id);
      await rileggiTolte();
      render();
      offriAnnulla(page, { daTastiera });
    } finally { inCorso.delete(page.id); }
  }

  async function rileggiTolte() {
    try { tolte = (await send({ type: MSG.GET_PAGINE_TOLTE }))?.tolte || tolte; } catch (_) {}
  }

  async function rimetti(page, { prendiFuoco = false } = {}) {
    const r = await send({ type: MSG.RESTORE_SAVED_PAGE, id: page.id, url: String(page.url || '') });
    if (r?.pages) allPages = r.pages;
    await rileggiTolte();
    const rimessa = allPages.find((p) => p.id === page.id) || allPages.find((p) => p.url === page.url);
    render({ fuocoSu: prendiFuoco && rimessa ? rimessa.id : null });
    return r;
  }

  // Dalle tolte: torna in lista, e l'avviso dice dove è andata (la scheda sparisce da qui sotto gli occhi).
  async function rimettiTolta(page, { daTastiera = false } = {}) {
    if (inCorso.has(page.id)) return;
    inCorso.add(page.id);
    try {
      const r = await rimetti(page);
      const nome = corto(page.title || page.url || '');
      if (!r?.ok) { avviso(r?.sparita ? I18n.t('home_rimetti_sparita', nome) : I18n.t('home_rimetti_failed')); return; }
      avviso(I18n.t(r.gia ? 'home_rimessa_gia' : 'home_rimessa', nome), 3000);
      if (daTastiera && !$('grid').contains(document.activeElement)) $('grid').querySelector('.sn-card')?.focus();
    } finally { inCorso.delete(page.id); }
  }

  // Per sempre lo chiede solo l'utente, dal menu della tolta: è l'unica strada che perde una pagina.
  async function dimentica(page) {
    if (inCorso.has(page.id)) return;
    inCorso.add(page.id);
    try {
      const ok = await window.SN_CONFIRM_UI.confirm({
        title: I18n.t('home_dimentica_title'),
        parti: [I18n.t('home_dimentica_prima'), { citazione: String(page.title || page.url || '') }, I18n.t('home_dimentica_dopo')],
        okLabel: I18n.t('home_menu_dimentica'),
      });
      if (ok !== true) return;
      const r = await send({ type: MSG.DIMENTICA_PAGINA_TOLTA, id: page.id });
      tolte = r?.tolte || tolte.filter((p) => p.id !== page.id);
      render();
    } finally { inCorso.delete(page.id); }
  }

  async function copiaLink(page) {
    try {
      await navigator.clipboard.writeText(page.url);
      avviso(I18n.t('home_link_copied'));
    } catch (_) {
      avviso(I18n.t('home_link_copy_failed'));
    }
  }

  // L'«Annulla» resta più di un avviso semplice, si ferma col puntatore o col fuoco sopra e non lo sfratta un avviso
  // nuovo. Scaduto, la pagina resta fra le «Tolte di recente». Da tastiera il fuoco ci va da sé (in fondo ai Tab,
  // dietro tutte le schede, non lo si raggiungerebbe in tempo); Esc lo riporta all'elenco.
  function offriAnnulla(page, { daTastiera = false } = {}) {
    const P = window.SN_POPUP;
    if (!P?.mountToast) return;
    const el = document.createElement('div');
    el.className = 'sn-toast home-annulla';
    el.setAttribute('role', 'status');
    const testo = document.createElement('span');
    testo.className = 'home-annulla-testo';
    testo.textContent = I18n.t('home_removed', corto(page.title || page.url || ''));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'home-annulla-btn';
    btn.textContent = I18n.t('home_undo');
    el.appendChild(testo);
    el.appendChild(btn);

    let chiuso = false;
    let tempo = null;
    let ritorno = null;
    const chiudi = () => {
      if (chiuso) return;
      chiuso = true;
      if (tempo) { tempo.annulla(); tempo = null; }
      // Chi aveva il fuoco sull'avviso torna all'elenco, non in cima alla pagina.
      if (el.contains(document.activeElement) && ritorno && document.contains(ritorno)) {
        try { ritorno.focus(); } catch (_) {}
      }
      el.dataset.snClosing = '1';
      el.classList.remove('sn-toast-visible');
      setTimeout(() => P.unmountToast(el), window.SN_THEME_TOKENS?.motionMs(250) ?? 250);
    };
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (chiuso) return;
      const prendiFuoco = document.activeElement === btn;
      ritorno = null;
      chiudi();
      rimetti(page, { prendiFuoco }).then((r) => {
        if (r && !r.ok) avviso(r.sparita ? I18n.t('home_rimetti_sparita', corto(page.title || page.url || '')) : I18n.t('home_rimetti_failed'));
      }, () => avviso(I18n.t('home_rimetti_failed')));
    });
    el.addEventListener('click', chiudi);
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      chiudi();
    });
    el.addEventListener('focusin', () => { if (tempo) { tempo.annulla(); tempo = null; } });
    el.addEventListener('focusout', (e) => {
      if (chiuso || el.contains(e.relatedTarget)) return;
      tempo = P.tempoAvviso(undefined, chiudi, { pulsante: true, testo: testo.textContent, azioni: [{ label: btn.textContent }] });
    });
    P.mountToast(el, { sticky: true, chiudi });
    requestAnimationFrame(() => el.classList.add('sn-toast-visible'));
    tempo = P.tempoAvviso(undefined, chiudi, { pulsante: true, testo: testo.textContent, azioni: [{ label: btn.textContent }] });
    if (daTastiera) {
      ritorno = document.activeElement;
      try { btn.focus(); } catch (_) {}
    }
  }

  function corto(s, max = 60) {
    const t = String(s).trim();
    return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
  }

  // ── Menu del tasto destro della scheda ──
  // Menu proprio della pagina: .sn-select-pop alle coordinate del
  // clic, frecce/Tab/Home/Fine/lettera per muoversi, Invio per scegliere, Esc per chiudere e tornare alla scheda.

  function apriMenuScheda(x, y, page, elemento) {
    const voci = vistaTolte
      ? [
        { label: I18n.t('home_rimetti'), run: (o) => rimettiTolta(page, o) },
        { label: I18n.t('home_menu_open'), run: () => apri(page, { tieni: true }) },
        { label: I18n.t('home_menu_copy_link'), run: () => copiaLink(page) },
        { label: I18n.t('home_menu_dimentica'), run: () => dimentica(page) },
      ]
      : [
        { label: I18n.t('home_menu_open'), run: () => apri(page) },
        { label: I18n.t('home_menu_open_keep'), run: () => apri(page, { tieni: true }) },
        { label: I18n.t('home_menu_copy_link'), run: () => copiaLink(page) },
        { label: I18n.t('home_remove'), run: (o) => rimuovi(page, o) },
      ];
    // A icone come il tasto destro di Filo (#2555). Una voce scelta coi tasti (Invio, il tasto singolo) porta il fuoco
    // dove continua la tastiera, come prima.
    const I = window.SN_MENU_ICONS;
    if (!(I && I.apriVoci && I.apriVoci({
      x, y, elemento, voci: voci.map((v) => ({ label: v.label, onClick: () => v.run({ daTastiera: Date.now() - ultimoTasto < 500 }) })),
    }))) openMenuAt(x, y, voci);
    menuDi = page.id;
  }
  // La scheda del menu aperto: se sparisce per un cambio arrivato da altrove, il menu si chiude con lei.
  let menuDi = null;
  let ultimoTasto = 0;
  document.addEventListener('keydown', (e) => { if (e.isTrusted) ultimoTasto = Date.now(); }, true);

  let openMenu = null;
  let fuocoPrimaDelMenu = null;
  // Uno scorrimento finito prima dell'apertura non chiude il menu: la regola è quella del tasto destro (#2452, #2586).
  let scorsoDopo = () => true;
  function onMenuScroll(e) { if (scorsoDopo(e)) closeCtxMenu(); }
  function closeCtxMenu() {
    if (menuDi) { menuDi = null; try { window.SN_MENU?.close?.(); } catch (_) {} }
    if (!openMenu) return;
    const eraDentro = openMenu.contains(document.activeElement);
    openMenu.remove();
    openMenu = null;
    document.removeEventListener('mousedown', onOutsideClick, true);
    document.removeEventListener('keydown', onMenuKeydown, true);
    window.removeEventListener('scroll', onMenuScroll, true);
    window.removeEventListener('resize', closeCtxMenu);
    if (eraDentro && fuocoPrimaDelMenu && document.contains(fuocoPrimaDelMenu)) {
      try { fuocoPrimaDelMenu.focus(); } catch (_) {}
    }
    fuocoPrimaDelMenu = null;
  }
  function onOutsideClick(e) {
    if (openMenu && !openMenu.contains(e.target)) closeCtxMenu();
  }
  const vociMenu = () => (openMenu ? [...openMenu.querySelectorAll('.sn-select-option')] : []);
  function muoviFuocoMenu(passo) {
    const voci = vociMenu();
    if (!voci.length) return;
    const i = voci.indexOf(document.activeElement);
    voci[i < 0 ? (passo > 0 ? 0 : voci.length - 1) : (i + passo + voci.length) % voci.length].focus();
  }
  function onMenuKeydown(e) {
    if (!openMenu) return;
    if (e.key === 'Escape') { e.preventDefault(); closeCtxMenu(); return; }
    const voci = vociMenu();
    const sopra = voci.includes(document.activeElement) ? document.activeElement : null;
    const giu = e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey);
    const su = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey);
    if (giu || su) { e.preventDefault(); muoviFuocoMenu(giu ? 1 : -1); return; }
    if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      if (voci.length) voci[e.key === 'Home' ? 0 : voci.length - 1].focus();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && sopra) { e.preventDefault(); sopra.click(); return; }
    if (e.key.length === 1 && e.key.trim()) {
      const lettera = e.key.toLowerCase();
      const da = voci.indexOf(document.activeElement) + 1;
      const trovata = voci.slice(da).concat(voci.slice(0, da))
        .find((o) => o.textContent.trim().toLowerCase().startsWith(lettera));
      if (trovata) { e.preventDefault(); trovata.focus(); }
    }
  }
  // `items`: [{ label, run }]. Il ripiego quando il menu a icone non c'è.
  function openMenuAt(x, y, items) {
    closeCtxMenu();
    const menu = document.createElement('div');
    scorsoDopo = window.SN_MENU?.fotoDelloScorrimento?.(x, y, menu) || (() => true);
    menu.className = 'sn-select-pop home-ctxmenu';
    menu.setAttribute('role', 'menu');

    for (const it of items) {
      const opt = document.createElement('div');
      opt.className = 'sn-select-option';
      opt.setAttribute('role', 'menuitem');
      opt.tabIndex = -1;
      opt.textContent = it.label;
      // detail 0: la voce l'ha scelta Invio o Spazio, non un clic.
      opt.addEventListener('click', (e) => { closeCtxMenu(); it.run({ daTastiera: e.detail === 0 }); });
      menu.appendChild(opt);
    }

    document.body.appendChild(menu);

    const vw = window.innerWidth, vh = window.innerHeight;
    const w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = `${Math.max(4, Math.min(x, vw - w - 4))}px`;
    menu.style.top = `${Math.max(4, Math.min(y, vh - h - 4))}px`;

    openMenu = menu;
    // Il fuoco entra nel menu, non sulla prima voce: la freccia giù sceglie la
    // prima, e finché nessuna è scelta Invio non fa partire niente per sbaglio.
    fuocoPrimaDelMenu = document.activeElement;
    menu.tabIndex = -1;
    try { menu.focus(); } catch (_) {}
    document.addEventListener('keydown', onMenuKeydown, true);
    // setTimeout: il mousedown che ha aperto il menu non lo deve richiudere subito.
    setTimeout(() => {
      if (openMenu !== menu) return;
      document.addEventListener('mousedown', onOutsideClick, true);
      window.addEventListener('scroll', onMenuScroll, true);
      window.addEventListener('resize', closeCtxMenu);
    }, 0);
  }

  // L'elenco cambia anche da altre strade (un'altra scheda o finestra, la chat, un'importazione): il main lo annuncia e
  // qui si rilegge. Si ridisegna solo se quello che si vede è cambiato, e il menu resta aperto se la sua scheda c'è ancora.
  let rilettura = Promise.resolve();
  function rileggi() {
    rilettura = rilettura.then(async () => {
      await leggiElenco();
      const ora = firma(allPages) + '\u0003' + firma(tolte);
      if (ora === disegnati) return;
      const elenco = vistaTolte ? tolte : allPages;
      if (menuDi && !elenco.some((p) => p.id === menuDi)) closeCtxMenu();
      render();
    }).catch(() => {});
    return rilettura;
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') rileggi(); });
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === MSG.PAGINE_SALVATE_CAMBIATE || msg.type === MSG.DATI_IMPORTATI
        || (msg.type === MSG.TAB_IN_VISTA && msg.inVista)) rileggi();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    load();
    $('search').addEventListener('input', () => render());
    $('openTolte').addEventListener('click', () => vai(true));
    $('back').addEventListener('click', () => vai(false));
    window.addEventListener('hashchange', () => { if ((location.hash === '#tolte') !== vistaTolte) vai(location.hash === '#tolte'); });
    $('openHistory').addEventListener('click', () => {
      // #252 — indirizzo canonico: una sola scheda per "Cronologia AI".
      chrome.tabs.create({ url: 'filo://history/history.html' });
    });
    $('openArchive').addEventListener('click', () => {
      chrome.tabs.create({ url: 'filo://quaderno/quaderno.html' });
    });
    $('openOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());
  });
})();
