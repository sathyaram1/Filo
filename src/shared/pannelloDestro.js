// Il pannello di destra di un'app di Filo, nella sua pagina (#1433): striscia sul bordo, elementi scelti, «+» col
// catalogo, trascinamenti, lucchetto. Gli elementi li disegna l'app; quali sono e come li conserva il main.
// Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

(function (global) {
  'use strict';

  const LARGHEZZA = 272;
  // La forma stretta (#3490): le sole icone, e quanto occupa con un elenco aperto accanto a loro.
  const STRETTA = 52;
  const CON_ELENCO = 332;
  // Sotto questo foglio libero il lucchetto non tiene aperto il pannello: spinto, il testo andrebbe a capo a ogni parola.
  const MIN_FOGLIO = 320;
  // Una griglia di app sta accanto a una foto, che piccola si vede ancora intera.
  const MIN_ACCANTO_ALLA_GRIGLIA = 120;
  // Chi parte da un elemento e si muove meno di così sta cliccando, non trascinando.
  const SOGLIA_TRASCINA = 5;

  const MSG = () => (global.SN_MSG && global.SN_MSG.MSG) || {};
  const icona = (nome, size = 16) => (global.SN_ICONS && global.SN_ICONS[nome] ? global.SN_ICONS[nome](size) : '');
  const manda = (msg) => {
    try { return Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => null); } catch (_) { return Promise.resolve(null); }
  };
  const opzioniDi = (v) => (global.SN_CONST && global.SN_CONST.opzioniPannelloDestro
    ? global.SN_CONST.opzioniPannelloDestro(v)
    : { spinta: true, attesaMs: 250, uscitaMs: 400, striscia: true, bloccato: false });

  // opts: { app, elementi: { [id]: { disegna(host), icona?(size), voci?() → [{ etichetta, fa }] } }, scorrimento() → el,
  //         appartiene?(target) → bool (riquadri dell'app aperti dal pannello), riquadroAperto?() → bool, suCambio?(api),
  //         mossa?(evento: 'aggiunto' | 'tolto' | 'spostato', id), tieniAperto?: bool, spento?: nasce spento }
  // Un'app che nel catalogo ha `griglia` riempie il pannello con la griglia di grigliaPannello.js, e i suoi `elementi` sono
  // le definizioni scritte lì. In più: menu, avviso, lasciata? (com'è là), subito?() → la barra rientra senza aspettare.
  // In un catalogo `stretta` l'elemento non si disegna: { icona(size), fa(), acceso?() → bool, voci?() }.
  // Un pannello per pagina, ma l'app può cambiare (`cambiaApp`, #2347): una foto scelta nell'Editor porta i suoi strumenti,
  // e l'app '' lo spegne (striscia e bordo compresi) finché non serve, come nella home senza una foto ingrandita.
  function crea(opts) {
    const P = global.SN_PANNELLI_APP;
    let app = String(opts && opts.app || '');
    let cat = P && P.catalogo(app);
    if (!cat) return null;
    let definiti = opts.elementi || {};
    opts = { ...opts };
    let spento = !!opts.spento;
    let griglia = null;
    let premuto = false;
    const aGriglia = () => !!cat.griglia;
    const minimo = () => (aGriglia() ? MIN_ACCANTO_ALLA_GRIGLIA : MIN_FOGLIO);
    let stato = P.normalizza(app, null);
    let opzioni = opzioniDi(null);
    let aperto = false;
    let motivo = '';
    let dentro = false;
    let espanso = false;
    let bordo = false;
    let risposta = false;
    let timerUscita = null;
    let menuEl = null;
    let trascina = null;
    // `tieniAperto`: in quest'app il pannello nasce aperto (la tabella, #3495). Chi lo sblocca lo sblocca solo qui, e resta
    // sbloccato: l'impostazione comune del lucchetto è delle altre app.
    const CHIAVE_SCIOLTO = `pd-sciolto-${app}`;
    let fisso = false;
    if (opts.tieniAperto) { try { fisso = localStorage.getItem(CHIAVE_SCIOLTO) !== '1'; } catch (_) { fisso = true; } }
    // Il lucchetto di una griglia è suo, e sta coi suoi posti: chi tiene ferma la barra della foto non blocca i documenti.
    const bloccato = () => (aGriglia() ? stato.bloccato : opzioni.bloccato || fisso);
    // L'elenco aperto accanto alle icone, nella forma stretta: { id, nodo, alChiudere, daSolo }. Uno alla volta.
    let elenco = null;
    let appenaMosso = false;
    const inStretta = () => !!cat.stretta;
    const larghezza = () => {
      if (aGriglia()) return global.SN_GRIGLIA_PANNELLO.LARGHEZZA;
      if (!inStretta()) return LARGHEZZA;
      return elenco || espanso ? CON_ELENCO : STRETTA;
    };
    const nodi = new Map();
    const html = document.documentElement;

    // ── il DOM ──────────────────────────────────────────────────────────────
    const striscia = document.createElement('div');
    striscia.className = 'pd-striscia';
    const pannello = document.createElement('aside');
    pannello.className = 'pd-pannello';
    const etichetta = () => cat.etichetta || `Strumenti dell'${cat.nome}`;
    pannello.setAttribute('aria-label', etichetta());
    pannello.innerHTML = `
      <div class="pd-fianco" hidden></div>
      <div class="pd-testa">
        <button type="button" class="pd-lucchetto"></button>
      </div>
      <div class="pd-corpo">
        <div class="pd-elementi" role="list"></div>
        <button type="button" class="pd-piu"></button>
        <div class="pd-catalogo" role="list" hidden></div>
      </div>`;
    const lucchetto = pannello.querySelector('.pd-lucchetto');
    const elencoEl = pannello.querySelector('.pd-elementi');
    const piu = pannello.querySelector('.pd-piu');
    const catalogoEl = pannello.querySelector('.pd-catalogo');
    const fianco = pannello.querySelector('.pd-fianco');
    const corpo = pannello.querySelector('.pd-corpo');
    document.body.appendChild(striscia);
    document.body.appendChild(pannello);
    // Nella forma stretta il catalogo del «+» sta di fianco alle icone, dove si aprono gli elenchi.
    function forma() {
      const s = inStretta();
      html.style.setProperty('--pd-larghezza', `${larghezza()}px`);
      html.classList.toggle('pd-griglia', aGriglia() && !spento);
      html.classList.toggle('pd-stretta', s);
      html.classList.toggle('pd-spento', spento);
      const casa = s ? fianco : corpo;
      if (catalogoEl.parentElement !== casa) casa.appendChild(catalogoEl);
      fianco.hidden = !s || !(elenco || espanso);
    }
    forma();

    const tasto = () => (global.SN_TASTI ? global.SN_TASTI.etichettaPannello() : 'Ctrl+\\');
    const siScrive = (t) => !!(t && t.nodeType === 1 && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
    // Un clic dove non si scrive lascia il cursore della pagina dov'è: gli strumenti lavorano sulla sua selezione.
    for (const el of [striscia, pannello]) el.addEventListener('mousedown', (e) => { if (!siScrive(e.target)) e.preventDefault(); });

    // ── posa: a sinistra della barra di scorrimento, e dell'Aiuto se è aperto lì ──
    // largo: quanto l'Aiuto occupa dal bordo destro; sotto: quanto è alta, dal fondo, la sua casella quando è ridotto.
    function aiutoADestra() {
      const nessuno = { largo: 0, ridotto: false, sotto: 0 };
      const a = document.querySelector('html > .sn-sidebar');
      if (!a || a.classList.contains('sn-sidebar-nascosta')) return nessuno;
      const r = a.getBoundingClientRect();
      if (!r.width || r.right < window.innerWidth - 420) return nessuno;
      const ridotto = a.classList.contains('sn-sidebar-collapsed');
      return {
        largo: Math.max(0, window.innerWidth - r.left + 8),
        ridotto,
        sotto: ridotto ? Math.max(0, Math.round(window.innerHeight - r.top + 8)) : 0,
      };
    }
    function barraDiScorrimento() {
      const sc = opts.scorrimento && opts.scorrimento();
      if (!sc) return 0;
      const r = sc.getBoundingClientRect();
      return Math.max(0, Math.round(window.innerWidth - (r.left + sc.clientLeft + sc.clientWidth)));
    }
    let accanto = 0;
    let riserva = 0;
    let ridotto = false;
    let stretto = false;
    let aiutoSpinge = false;
    // Un elenco aperto si usa guardando il foglio: finché c'è, il pannello tiene come col lucchetto.
    const tenuto = () => bloccato() || !!elenco;
    const tiene = () => tenuto() && !stretto && !spento;
    // Quanto, dal bordo destro, il puntatore attraversa (l'Aiuto accanto) per arrivare al pannello: il main lo sa.
    let transito = 0;
    function posa() {
      const barra = barraDiScorrimento();
      const a = aiutoADestra();
      // Ridotto alla casella l'Aiuto non occupa la colonna: striscia e pannello stanno sul bordo, sopra la casella (#1433.2).
      ridotto = a.ridotto;
      const aiuto = ridotto ? 0 : a.largo;
      accanto = Math.max(0, aiuto - barra);
      riserva = Math.max(0, a.largo - barra);
      html.style.setProperty('--pd-barra', `${barra}px`);
      html.style.setProperty('--pd-destra', `${Math.max(barra, aiuto)}px`);
      html.style.setProperty('--pd-sotto', `${a.sotto}px`);
      html.classList.toggle('pd-accanto', aiuto > barra);
      html.classList.toggle('pd-sopra-casella', a.sotto > 0);
      const eraStretto = stretto;
      stretto = window.innerWidth - Math.max(barra, aiuto) - larghezza() < minimo();
      aiutoSpinge = riserva > 0 && window.innerWidth - Math.max(barra, a.largo) >= minimo();
      if (stretto !== eraStretto && tenuto()) {
        // Bloccato in una finestra stretta si comporta da sbloccato, e torna a tenere aperto appena c'è spazio.
        if (stretto && aperto && !dentro && !elenco) chiudi();
        else if (!stretto && !aperto) apri('bloccato');
        else disegnaStato();
      }
      spingi();
      const t = accanto ? Math.round(aiuto) : 0;
      if (t !== transito) { transito = t; riferisci(); }
    }
    const nelTransito = (t) => !!(accanto && t && t.nodeType === 1 && t.closest && t.closest('html > .sn-sidebar'));
    // Una regola sola: il foglio fa posto a ciò che sta fisso a destra, l'Aiuto aperto (anche ridotto, così un clic non
    // risistema il testo) e il pannello bloccato. Sotto MIN_FOGLIO l'Aiuto torna sopra il foglio, come il lucchetto.
    // Con l'Aiuto ridotto il pannello bloccato prende la sua colonna: il foglio si stringe del solo pannello.
    let spinta = 0;
    function spingi() {
      const spinge = aperto && tiene();
      const prima = spinta;
      spinta = spinge && ridotto ? larghezza() : (spinge ? larghezza() : 0) + (aiutoSpinge ? riserva : 0);
      html.style.setProperty('--pd-spinta', `${spinta}px`);
      // Una foto non si stringe col CSS: la sua pagina la rimisura.
      if (spinta !== prima) avvisaApp();
    }
    window.addEventListener('resize', posa);
    try {
      const guardaAiuto = new MutationObserver(posa);
      guardaAiuto.observe(html, { childList: true });
      const segui = () => {
        const a = document.querySelector('html > .sn-sidebar');
        if (a && !a.dataset.pdSeguita) {
          a.dataset.pdSeguita = '1';
          guardaAiuto.observe(a, { attributes: true, attributeFilter: ['class', 'style'] });
          if (typeof ResizeObserver === 'function') new ResizeObserver(posa).observe(a);
          // L'Aiuto entra scivolando: misurato a metà, la striscia resterebbe sotto di lui.
          for (const ev of ['transitionend', 'animationend']) a.addEventListener(ev, (e) => { if (e.target === a) posa(); });
        }
      };
      new MutationObserver(segui).observe(html, { childList: true });
      segui();
    } catch (_) {}

    // ── gli elementi scelti, al loro posto: chi resta è lo stesso nodo ───────
    function nodoDi(id) {
      let n = nodi.get(id);
      if (n) return n;
      if (inStretta()) return iconaDi(id);
      n = document.createElement('section');
      n.className = 'pd-elemento';
      n.dataset.elemento = id;
      n.setAttribute('role', 'listitem');
      n.innerHTML = `<span class="pd-maniglia" title="Trascina per spostare">⠿</span><div class="pd-contenuto"></div>`;
      const host = n.querySelector('.pd-contenuto');
      try { definiti[id] && definiti[id].disegna(host); } catch (e) { console.warn('[Filo] elemento del pannello', id, e); }
      n.querySelector('.pd-maniglia').addEventListener('mousedown', (e) => iniziaTrascina(e, id, 'elenco', n));
      // Espanso il pannello si dispone: ogni strumento si prende da dove lo si afferra, i suoi comandi aspettano.
      n.addEventListener('mousedown', (e) => { if (espanso) iniziaTrascina(e, id, 'elenco', n); });
      n.addEventListener('contextmenu', (e) => {
        if (e.target.closest('input, textarea')) return;
        e.preventDefault();
        apriMenu(e.clientX, e.clientY, vociElemento(id), n);
      });
      nodi.set(id, n);
      return n;
    }

    // La forma stretta: l'icona fa il suo clic, e si trascina sempre, senza passare dal «+».
    function iconaDi(id) {
      const n = document.createElement('button');
      n.type = 'button';
      n.className = 'pd-strumento';
      n.dataset.elemento = id;
      n.title = P.nome(app, id);
      n.setAttribute('aria-label', n.title);
      try { n.innerHTML = definiti[id].icona(19); } catch (_) {}
      n.addEventListener('mousedown', (e) => iniziaTrascina(e, id, 'elenco', n));
      n.addEventListener('click', () => esegui(id));
      n.addEventListener('contextmenu', (e) => { e.preventDefault(); apriMenu(e.clientX, e.clientY, vociElemento(id), n); });
      nodi.set(id, n);
      return n;
    }
    function esegui(id) {
      if (appenaMosso) return;
      if (espanso) { espanso = false; disegnaElenco(); forma(); posa(); }
      try { definiti[id].fa(); } catch (e) { console.warn('[Filo] strumento del pannello', id, e); }
      disegnaAccesi();
    }
    function disegnaAccesi() {
      if (!inStretta()) return;
      for (const [id, n] of nodi) {
        let su = !!(elenco && elenco.id === id);
        try { su = su || !!(definiti[id].acceso && definiti[id].acceso()); } catch (_) {}
        n.classList.toggle('pd-acceso', su);
        n.setAttribute('aria-pressed', su ? 'true' : 'false');
      }
    }

    // Indice, miniature, risultati: lo stesso posto accanto alle icone, uno alla volta. `daSolo`: il pannello si è aperto
    // per lui, e con lui si richiude.
    function mostraElenco({ id, nodo, alChiudere = null }) {
      if (!inStretta() || spento) return;
      const daSolo = elenco ? elenco.daSolo : !aperto;
      if (elenco) togliElenco();
      espanso = false;
      elenco = { id, nodo, alChiudere, daSolo };
      fianco.insertBefore(nodo, fianco.firstChild);
      disegnaElenco();
      forma();
      if (!aperto) apri('elenco');
      else { posa(); disegnaStato(); }
      disegnaAccesi();
    }
    function togliElenco() {
      const e = elenco;
      elenco = null;
      if (!e) return null;
      e.nodo.remove();
      try { e.alChiudere && e.alChiudere(); } catch (_) {}
      return e;
    }
    function chiudiElenco() {
      const e = togliElenco();
      if (!e) return;
      forma();
      posa();
      disegnaAccesi();
      if (aperto && e.daSolo && !bloccato() && !dentro) chiudi();
      else { if (motivo === 'elenco') motivo = 'clic'; disegnaStato(); riferisci(); }
    }

    function disegnaElenco() {
      if (aGriglia()) {
        if (spento) return;
        if (!griglia) griglia = creaGriglia();
        griglia.disegna(stato.griglia);
        return;
      }
      const voluti = stato.elementi.filter((id) => definiti[id]);
      for (const [id, n] of nodi) if (!voluti.includes(id)) { n.remove(); nodi.delete(id); }
      voluti.forEach((id, i) => {
        const n = nodoDi(id);
        if (elencoEl.children[i] !== n) elencoEl.insertBefore(n, elencoEl.children[i] || null);
      });
      disegnaCatalogo();
      piu.innerHTML = espanso ? icona('close', 16) || '×' : icona('plus', 16) || '+';
      piu.title = espanso ? 'Fatto' : 'Tutti gli strumenti';
      piu.setAttribute('aria-expanded', espanso ? 'true' : 'false');
      pannello.classList.toggle('pd-espanso', espanso);
      catalogoEl.hidden = !espanso;
      elencoEl.classList.toggle('pd-vuoto', !voluti.length);
      disegnaAccesi();
    }

    function disegnaCatalogo() {
      const fuori = cat.elementi.filter((e) => definiti[e.id] && !stato.elementi.includes(e.id));
      const prima = [...catalogoEl.children].map((n) => n.dataset.elemento).join('|');
      if (prima === fuori.map((e) => e.id).join('|')) return;
      catalogoEl.innerHTML = '';
      for (const e of fuori) {
        const v = document.createElement('div');
        v.className = 'pd-voce';
        v.dataset.elemento = e.id;
        v.tabIndex = 0;
        v.setAttribute('role', 'listitem');
        // Nella forma stretta il nome c'è già e il clic usa lo strumento: si aggiunge trascinandolo, o dal tasto destro.
        if (inStretta()) v.addEventListener('click', () => esegui(e.id));
        else v.title = `Aggiungi «${e.nome}» al pannello`;
        const ic = definiti[e.id].icona ? definiti[e.id].icona(16) : '';
        v.innerHTML = `<span class="pd-voce-icona"></span><span class="pd-voce-nome"></span>`;
        v.querySelector('.pd-voce-icona').innerHTML = ic;
        v.querySelector('.pd-voce-nome').textContent = e.nome;
        v.addEventListener('mousedown', (ev) => iniziaTrascina(ev, e.id, 'catalogo', v));
        v.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (inStretta()) esegui(e.id); else metti(e.id); } });
        v.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          apriMenu(ev.clientX, ev.clientY, [{ etichetta: 'Aggiungi al pannello', fa: () => metti(e.id) }], v);
        });
        catalogoEl.appendChild(v);
      }
      if (!fuori.length) {
        const n = document.createElement('div');
        n.className = 'pd-catalogo-pieno';
        n.textContent = 'Ci sono già tutti.';
        catalogoEl.appendChild(n);
      }
    }

    // ── la griglia di app, per chi ne ha una ─────────────────────────────────
    function creaGriglia() {
      return global.SN_GRIGLIA_PANNELLO.crea({
        pannello, app, menu: opts.menu,
        definizione: (id) => definiti[id] || null,
        mossa: (m) => api.mossa(m),
        bloccato,
        blocca: (si) => blocca(si),
        preferenze,
        tieni: () => { if (!aperto) apri('tasto'); else motivo = 'tasto'; },
        cambiata: () => { if (aperto && !restaAperto()) programmaUscita(); avvisaApp(); },
        avviso: (t, o) => opts.avviso && opts.avviso(t, o),
        lasciata: (id, x, y) => !!(opts.lasciata && opts.lasciata(id, x, y)),
      });
    }

    // ── le mosse passano dal main, che le annuncia a ogni pagina ─────────────
    function applica(r) {
      if (r && r.ok && r.stato) conStato(r.stato);
      return r;
    }
    function conStato(s) {
      const tenuto = bloccato();
      stato = P.normalizza(app, s);
      disegnaElenco();
      if (tenuto !== bloccato()) {
        if (tiene() && !aperto) { apri('bloccato'); return; }
        // Sbloccata da un'altra parte: da qui in poi se ne va da sola, come aperta con un clic.
        if (tenuto && motivo === 'bloccato') motivo = 'clic';
        disegnaStato();
      }
      avvisaApp();
    }
    function aggiungi(id, primaDi = null) {
      return manda({ type: MSG().PANNELLO_APP_MODIFICA, app, op: 'posa', id, primaDi }).then(applica);
    }
    function togli(id) {
      return manda({ type: MSG().PANNELLO_APP_MODIFICA, app, op: 'togli', id }).then(applica);
    }
    function configura(id, config) {
      return manda({ type: MSG().PANNELLO_APP_MODIFICA, app, op: 'configura', id, config }).then(applica);
    }
    // Le mosse dell'utente in questo pannello, per i contatori dell'app: non quelle che annuncia il main né quelle
    // che chiede l'app stessa, che le conta da sé.
    function metti(id, primaDi = null) {
      try { opts.mossa && opts.mossa(stato.elementi.includes(id) ? 'spostato' : 'aggiunto', id); } catch (_) {}
      return aggiungi(id, primaDi);
    }
    function leva(id) {
      try { opts.mossa && opts.mossa('tolto', id); } catch (_) {}
      return togli(id);
    }
    function sposta(id, verso) {
      const l = stato.elementi;
      const i = l.indexOf(id);
      if (i < 0) return;
      if (verso < 0 && i > 0) metti(id, l[i - 1]);
      else if (verso > 0 && i < l.length - 1) metti(id, l[i + 2] || null);
    }

    // Nella forma stretta un'icona trascinata su un'altra ne prende il posto, e l'altra il suo.
    function scambia(a, b) {
      const l = stato.elementi;
      const i = Math.min(l.indexOf(a), l.indexOf(b));
      const j = Math.max(l.indexOf(a), l.indexOf(b));
      if (i < 0 || i === j) return;
      metti(l[i], l[j + 1] || null).then(() => (l[i + 1] !== l[j] ? aggiungi(l[j], l[i + 1]) : null));
    }

    function vociElemento(id) {
      const l = stato.elementi;
      const i = l.indexOf(id);
      const voci = [];
      try { for (const v of (definiti[id].voci ? definiti[id].voci() : [])) voci.push(v); } catch (_) {}
      if (i > 0) voci.push({ etichetta: 'Sposta su', fa: () => sposta(id, -1) });
      if (i >= 0 && i < l.length - 1) voci.push({ etichetta: 'Sposta giù', fa: () => sposta(id, 1) });
      voci.push({ etichetta: 'Togli dal pannello', fa: () => leva(id) });
      return voci;
    }

    // ── trascinare: dentro, fuori, e fra gli elementi (dal pannello espanso) ─
    function iniziaTrascina(e, id, da, nodo) {
      if (e.button !== 0 || (da === 'elenco' && !espanso && !inStretta())) return;
      e.preventDefault();
      appenaMosso = false;
      trascina = { id, da, nodo, x0: e.clientX, y0: e.clientY, partito: false, fantasma: null, primaDi: undefined };
      document.addEventListener('mousemove', muoviTrascina, true);
      document.addEventListener('mouseup', fineTrascina, true);
    }
    function dovePosa(x, y) {
      const r = pannello.getBoundingClientRect();
      const sopraElenco = x >= r.left && x <= r.right && y >= r.top
        && y <= Math.max(elencoEl.getBoundingClientRect().bottom + 24, piu.getBoundingClientRect().bottom);
      if (!sopraElenco || (inStretta() && x < corpo.getBoundingClientRect().left)) return { fuori: true };
      const figli = [...elencoEl.children].filter((n) => n !== trascina.nodo);
      if (inStretta() && trascina.da === 'elenco') {
        const r0 = trascina.nodo.getBoundingClientRect();
        if (y >= r0.top && y <= r0.bottom) return { fermo: true };
        for (const n of figli) {
          const b = n.getBoundingClientRect();
          if (y >= b.top && y <= b.bottom) return { primaDi: n.dataset.elemento, scambia: true };
        }
      }
      for (const n of figli) {
        const b = n.getBoundingClientRect();
        if (y < b.top + b.height / 2) return { primaDi: n.dataset.elemento };
      }
      return { primaDi: null };
    }
    function muoviTrascina(e) {
      const t = trascina;
      if (!t) return;
      if (!t.partito) {
        if (Math.hypot(e.clientX - t.x0, e.clientY - t.y0) < SOGLIA_TRASCINA) return;
        t.partito = true;
        t.fantasma = document.createElement('div');
        t.fantasma.className = 'pd-fantasma';
        t.fantasma.innerHTML = `<span class="pd-voce-icona"></span><span></span>`;
        t.fantasma.firstChild.innerHTML = definiti[t.id] && definiti[t.id].icona ? definiti[t.id].icona(16) : '';
        t.fantasma.lastChild.textContent = P.nome(app, t.id);
        document.body.appendChild(t.fantasma);
        t.nodo.classList.add('pd-in-volo');
        html.classList.add('pd-trascina');
      }
      t.fantasma.style.left = `${e.clientX + 10}px`;
      t.fantasma.style.top = `${e.clientY + 6}px`;
      const d = dovePosa(e.clientX, e.clientY);
      t.dove = d;
      for (const n of elencoEl.querySelectorAll('.pd-mira')) n.classList.remove('pd-mira');
      elencoEl.classList.toggle('pd-mira-fondo', !d.fuori && !d.fermo && d.primaDi === null);
      if (!d.fuori && d.primaDi) nodi.get(d.primaDi)?.classList.add('pd-mira');
      t.fantasma.classList.toggle('pd-toglie', t.da === 'elenco' && d.fuori);
    }
    function fineTrascina() {
      const t = trascina;
      trascina = null;
      document.removeEventListener('mousemove', muoviTrascina, true);
      document.removeEventListener('mouseup', fineTrascina, true);
      if (!t) return;
      html.classList.remove('pd-trascina');
      for (const n of elencoEl.querySelectorAll('.pd-mira')) n.classList.remove('pd-mira');
      elencoEl.classList.remove('pd-mira-fondo');
      t.nodo.classList.remove('pd-in-volo');
      if (t.fantasma) t.fantasma.remove();
      // Un clic su una voce del catalogo la mette in fondo: chi non trascina arriva allo stesso posto.
      if (!t.partito) { if (t.da === 'catalogo' && !inStretta()) metti(t.id); return; }
      appenaMosso = true;
      setTimeout(() => { appenaMosso = false; }, 0);
      const d = t.dove || { fuori: true };
      if (d.fermo) return;
      if (d.scambia) scambia(t.id, d.primaDi);
      else if (t.da === 'catalogo' && !d.fuori) metti(t.id, d.primaDi);
      else if (t.da === 'elenco' && d.fuori) leva(t.id);
      else if (t.da === 'elenco') metti(t.id, d.primaDi);
    }

    // ── menu proprio (patterns/menu-contestuale-proprio-nelle-pagine-filo-preventdefault.md) ──
    let menuIcone = false;
    function chiudiMenu() {
      if (!menuEl) return;
      menuEl.remove();
      menuEl = null;
      document.removeEventListener('mousedown', fuoriDalMenu, true);
    }
    function fuoriDalMenu(e) { if (menuEl && !menuEl.contains(e.target)) chiudiMenu(); }
    function apriMenu(x, y, voci, elemento) {
      chiudiMenu();
      if (!voci.length) return;
      // A icone come il tasto destro di Filo (#2555); il riquadro qui sotto dove il menu di Filo non c'è.
      const I = window.SN_MENU_ICONS;
      if (I && I.apriVoci && I.apriVoci({
        x, y, elemento, alChiudere: () => { menuIcone = false; },
        voci: voci.map((v) => ({ label: v.etichetta, onClick: () => { try { v.fa(); } catch (_) {} } })),
      })) { menuIcone = true; return; }
      const m = document.createElement('div');
      m.className = 'sn-select-pop pd-menu';
      m.setAttribute('role', 'menu');
      for (const v of voci) {
        const o = document.createElement('div');
        o.className = 'sn-select-option';
        o.setAttribute('role', 'menuitem');
        o.textContent = v.etichetta;
        o.addEventListener('click', () => { chiudiMenu(); try { v.fa(); } catch (_) {} });
        m.appendChild(o);
      }
      document.body.appendChild(m);
      const w = m.offsetWidth;
      const h = m.offsetHeight;
      m.style.left = `${Math.max(4, Math.min(x, window.innerWidth - w - 4))}px`;
      m.style.top = `${Math.max(4, Math.min(y, window.innerHeight - h - 4))}px`;
      menuEl = m;
      setTimeout(() => { if (menuEl === m) document.addEventListener('mousedown', fuoriDalMenu, true); }, 0);
    }

    function scriviOpzioni(parziale) {
      return manda({ type: MSG().UPDATE_SETTINGS, settings: { pannelloDestro: parziale } });
    }
    function vociStriscia() {
      return [
        { etichetta: 'Apri il pannello degli strumenti', fa: () => apri('clic') },
        { etichetta: opzioni.striscia ? 'Nascondi la striscia sul bordo' : 'Mostra la striscia sul bordo', fa: () => scriviOpzioni({ striscia: !opzioni.striscia }) },
        { etichetta: opzioni.spinta ? 'Non aprirlo spingendo sul bordo' : 'Aprilo spingendo sul bordo', fa: () => scriviOpzioni({ spinta: !opzioni.spinta }) },
        { etichetta: 'Regola il pannello…', fa: preferenze },
      ];
    }
    function preferenze() { manda({ type: MSG().OPEN_URL, url: 'filo://preferences/preferences.html#sec-pannello' }); }

    // ── aperto, chiuso, bloccato ────────────────────────────────────────────
    function riferisci() {
      manda({ type: MSG().PANNELLO_APP_STATO, app: spento ? '' : app, aperto, dentro, motivo, transito });
    }
    function disegnaStato() {
      const spinge = aperto && tiene();
      html.classList.toggle('pd-aperto', aperto);
      html.classList.toggle('pd-bloccato', spinge);
      html.classList.toggle('pd-senza-striscia', !opzioni.striscia);
      spingi();
      pannello.setAttribute('aria-hidden', aperto ? 'false' : 'true');
      pannello.inert = !aperto;
      striscia.classList.toggle('pd-bordo', bordo && !aperto);
      striscia.classList.toggle('pd-risposta', risposta);
      striscia.title = `Strumenti (${tasto()})`;
      lucchetto.innerHTML = icona(bloccato() ? 'lock' : 'lockOpen', 16);
      lucchetto.title = bloccato() ? 'Sblocca: si apre sopra la pagina' : 'Tieni aperto';
      lucchetto.setAttribute('aria-pressed', bloccato() ? 'true' : 'false');
      lucchetto.classList.toggle('pd-acceso', bloccato());
      if (griglia && aGriglia()) griglia.disegnaPiede();
    }

    function apri(perche = 'clic') {
      if (spento) return;
      fermaUscita();
      const gia = aperto;
      aperto = true;
      if (!gia || perche === 'tasto' || perche === 'bloccato') motivo = perche;
      if (!gia) dentro = false;
      if (risposta) rispostaInAttesa(false);
      posa();
      disegnaStato();
      riferisci();
      avvisaApp();
    }
    function chiudi() {
      fermaUscita();
      chiudiMenu();
      if (!aperto) return;
      aperto = false;
      motivo = '';
      dentro = false;
      espanso = false;
      togliElenco();
      if (aGriglia()) griglia.riposa(); else disegnaElenco();
      forma();
      disegnaStato();
      riferisci();
      avvisaApp();
    }
    function commuta(perche = 'clic') { if (aperto) chiudi(); else apri(perche); }

    function fermaUscita() { if (timerUscita) { clearTimeout(timerUscita); timerUscita = null; } }
    // La striscia è sua: aperto con un clic, il pannello scivola sotto il puntatore fermo, che resta sopra di lei.
    // Anche il menu a icone aperto dai suoi strumenti (#2555): sceglierci una voce non chiude il pannello.
    const suoi = (t) => !!(t && t.nodeType === 1 && (t === striscia || pannello.contains(t) || (menuEl && menuEl.contains(t))
      || (menuIcone && !!t.closest && !!t.closest('.sn-menu')) || (aGriglia() && griglia && griglia.contiene(t)) || (opts.appartiene && opts.appartiene(t))));
    // L'unica regola per l'uscita del puntatore: non chiude chi ci sta lavorando (dentro, un trascinamento, un menu, la
    // tastiera in un suo campo); il tasto, la chat e il lucchetto lo tengono finché si clicca fuori.
    // Un cursore o una spunta toccati restano a fuoco, ma lì non si scrive niente.
    const scriveQui = () => siScrive(document.activeElement) && !document.activeElement.matches('input[type="range"], input[type="checkbox"]') && suoi(document.activeElement);
    const subito = () => !!(opts.subito && opts.subito());
    const restaAperto = () => dentro || tiene() || (!subito() && (motivo === 'tasto' || motivo === 'chat')) || !!trascina || !!menuEl || scriveQui()
      || premuto || !!(aGriglia() && griglia && griglia.occupata());
    function programmaUscita() {
      if (timerUscita || restaAperto()) return;
      timerUscita = setTimeout(() => {
        timerUscita = null;
        if (aperto && !restaAperto()) chiudi();
      }, subito() ? 0 : opzioni.uscitaMs);
    }
    // Un cursore in mano esce dal pannello senza lasciarlo.
    document.addEventListener('pointerdown', (e) => { premuto = aperto && suoi(e.target); }, true);
    for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { premuto = false; }, true);

    // Un riquadro suo che si chiude sotto il puntatore fermo (Salva, Annulla) lascia sotto di lui il foglio: non è
    // un'uscita finché il puntatore non si muove (#1433.1).
    let fermoA = null;
    const fermo = (e) => !!fermoA && e.clientX === fermoA.x && e.clientY === fermoA.y;
    function sopra(e) {
      if (suoi(e.target)) {
        fermoA = { x: e.clientX, y: e.clientY };
        fermaUscita();
        if (!dentro) { dentro = true; riferisci(); }
        return;
      }
      if (fermo(e)) return;
      fermoA = null;
      if (nelTransito(e.target)) {
        // Sopra l'Aiuto accanto si passa per andare al pannello o venirne: si chiude uscendo sul foglio o con un clic.
        fermaUscita();
        if (dentro) { dentro = false; riferisci(); }
      } else if (dentro || motivo === 'clic' || subito()) {
        dentro = false;
        programmaUscita();
      }
    }
    document.addEventListener('mouseover', (e) => { if (aperto) sopra(e); }, true);
    document.addEventListener('mousemove', (e) => {
      if (!aperto) return;
      if (suoi(e.target)) fermoA = { x: e.clientX, y: e.clientY };
      else if (fermoA && !fermo(e)) sopra(e);
    }, true);
    // Il puntatore esce dalla pagina (verso il bordo, la fila delle schede, fuori dalla finestra).
    document.addEventListener('mouseout', (e) => {
      if (aperto && !e.relatedTarget && dentro) { dentro = false; programmaUscita(); }
    }, true);
    // Un clic sulla pagina, barra di scorrimento compresa, chiude il pannello che non è bloccato.
    document.addEventListener('mousedown', (e) => {
      if (!aperto || tiene() || e.button !== 0) return;
      if (suoi(e.target) || e.target === striscia) return;
      chiudi();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !aperto || (tiene() && !elenco) || e.defaultPrevented) return;
      if (menuEl) { chiudiMenu(); return; }
      if (opts.riquadroAperto && opts.riquadroAperto()) return;
      if (elenco) { chiudiElenco(); return; }
      chiudi();
    });

    striscia.addEventListener('click', () => apri('clic'));
    striscia.addEventListener('contextmenu', (e) => { e.preventDefault(); apriMenu(e.clientX - 220, e.clientY, vociStriscia(), striscia); });
    lucchetto.addEventListener('click', () => blocca(!bloccato()));
    function blocca(b) {
      if (aGriglia()) {
        stato = { ...stato, bloccato: b };
        motivo = b ? 'bloccato' : 'clic';
        disegnaStato();
        avvisaApp();
        manda({ type: MSG().PANNELLO_APP_MODIFICA, app, op: 'blocca', bloccato: b }).then(applica);
        return;
      }
      const comune = opzioni.bloccato;
      if (opts.tieniAperto) {
        fisso = b;
        try { localStorage.setItem(CHIAVE_SCIOLTO, b ? '0' : '1'); } catch (_) {}
      }
      if (!opts.tieniAperto || !b) opzioni = { ...opzioni, bloccato: b };
      if (b) motivo = 'bloccato';
      disegnaStato();
      avvisaApp();
      if (opzioni.bloccato !== comune) scriviOpzioni({ bloccato: opzioni.bloccato });
    }
    pannello.querySelector('.pd-testa').addEventListener('contextmenu', (e) => {
      if (e.target.closest('.pd-lucchetto')) return;
      e.preventDefault();
      apriMenu(e.clientX, e.clientY, [
        { etichetta: bloccato() ? 'Sblocca il pannello' : 'Tieni aperto il pannello', fa: () => lucchetto.click() },
        { etichetta: 'Chiudi il pannello', fa: () => chiudi() },
        { etichetta: 'Regola il pannello…', fa: preferenze },
      ], pannello);
    });
    piu.addEventListener('click', () => {
      espanso = !espanso;
      if (espanso && elenco) togliElenco();
      disegnaElenco();
      if (inStretta()) { forma(); posa(); disegnaStato(); }
    });

    function rispostaInAttesa(v) {
      if (risposta === !!v) return;
      risposta = !!v;
      disegnaStato();
      manda({ type: MSG().RISPOSTA_IN_ATTESA, fonte: 'app', attesa: risposta });
    }

    let api = null;
    function avvisaApp() { try { opts.suCambio && opts.suCambio(api); } catch (_) {} }

    function impostazioni(v) {
      const prima = bloccato();
      opzioni = opzioniDi(v);
      // Bloccato altrove (Preferenze, la chat): resta aperto e spinge anche qui.
      if (tiene() && !prima && !aperto) apri('bloccato');
      disegnaStato();
      if (prima !== bloccato()) avvisaApp();
    }

    chrome.runtime.onMessage.addListener((msg) => {
      const M = MSG();
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === M.PANNELLO_APP_CAMBIATO && msg.app === app && msg.stato) {
        conStato(msg.stato);
      } else if (msg.type === M.PANNELLO_APP_COMANDO) {
        if (spento) return;
        if (msg.azione === 'apri') apri(String(msg.motivo || 'clic'));
        else if (msg.azione === 'commuta') commuta(String(msg.motivo || 'tasto'));
        else if (msg.azione === 'chiudi') {
          // Chi se ne va senza entrare lo chiude solo se non è bloccato; il tasto e la chat lo chiudono comunque.
          if (msg.motivo === 'uscita' && restaAperto()) return;
          chiudi();
        } else if (msg.azione === 'bordo') { bordo = !!msg.acceso; disegnaStato(); }
      } else if (msg.type === M.SETTINGS_UPDATED && msg.settings) {
        impostazioni(msg.settings.pannelloDestro);
      }
    });

    // Gli strumenti dell'app di prima escono (i loro nodi sono suoi), quelli nuovi entrano al loro posto; aperto e
    // lucchetto restano: chi teneva il pannello aperto vede subito gli strumenti nuovi.
    function cambiaApp(nuova, elementi = {}, extra = {}) {
      const n = String(nuova || '');
      const c = n ? P.catalogo(n) : null;
      if (n && !c) return false;
      if (trascina) fineTrascina();
      chiudiMenu();
      togliElenco();
      for (const nodo of nodi.values()) nodo.remove();
      nodi.clear();
      espanso = false;
      definiti = elementi || {};
      opts = { ...opts, ...extra };
      if (griglia) { griglia.via(); griglia = null; }
      spento = !c;
      if (spento) {
        forma();
        aperto = false; motivo = ''; dentro = false;
        disegnaStato();
        riferisci();
        avvisaApp();
        return true;
      }
      const cambia = n !== app;
      app = n;
      cat = c;
      if (cambia) stato = P.normalizza(app, null);
      pannello.setAttribute('aria-label', etichetta());
      forma();
      disegnaElenco();
      if (tiene() && !aperto) apri('bloccato');
      // Aperta perché l'altra app la teneva ferma: qui vale il lucchetto di questa.
      else if (aperto && motivo === 'bloccato' && !tiene()) chiudi();
      else { disegnaStato(); posa(); riferisci(); avvisaApp(); }
      const chiesta = app;
      manda({ type: MSG().PANNELLO_APP_LEGGI, app }).then((r) => (app === chiesta && !spento ? applica(r) : null));
      return true;
    }

    api = {
      get app() { return spento ? '' : app; },
      cambiaApp,
      apri, chiudi, commuta, aggiungi, togli, configura, rispostaInAttesa, posa, mostraElenco, chiudiElenco,
      elencoAperto: () => (elenco ? elenco.id : ''),
      aggiorna: disegnaAccesi,
      aperto: () => aperto,
      bloccato,
      espanso: () => espanso,
      // Di quanto il contenuto deve stringersi, in px della pagina.
      spinta: () => spinta,
      // Il lucchetto lo sta tenendo davvero: in una finestra stretta bloccato() resta vero, ma si comporta da sbloccato.
      tiene,
      griglia: () => (aGriglia() ? griglia : null),
      stato: () => stato,
      mossa: (m) => manda({ ...m, type: MSG().PANNELLO_APP_MODIFICA, app }).then(applica),
      elementi: () => stato.elementi.slice(),
      config: (id) => ({ ...(stato.config[id] || {}) }),
      host: (id) => { const n = nodi.get(id); return n ? n.querySelector('.pd-contenuto') : null; },
      nodo: pannello,
      striscia,
    };

    disegnaElenco();
    disegnaStato();
    posa();
    if (fisso && tiene()) apri('bloccato');
    else riferisci();
    Promise.resolve(global.SN_STORAGE && global.SN_STORAGE.getSettings ? global.SN_STORAGE.getSettings() : null)
      .then((s) => impostazioni(s && s.pannelloDestro)).catch(() => {});
    manda({ type: MSG().PANNELLO_APP_LEGGI, app }).then(applica);
    return api;
  }

  global.SN_PANNELLO_DESTRO = Object.freeze({ crea, LARGHEZZA });
})(typeof globalThis !== 'undefined' ? globalThis : this);
