// La griglia delle app della home (#2372, #2781, #4310): i posti, le app grandi con quello che dicono, l'angolo che le
// ridimensiona, il «+» con l'elenco di tutte. Le mosse le decide src/shared/carteHome.js, i dati e i menu li tiene
// dashboard-carte.js, che passa qui i suoi attrezzi (`X`). Regole: patterns/le-carte-della-home-hanno-un-contratto-unico.md
(function (global) {
  'use strict';

  let X = null;
  let C = null;
  const G = () => global.SN_GRIGLIA_APP;
  const Sistema = () => global.SN_DASH_SISTEMA;
  const Coll = () => global.SN_DASH_BARRA_SITI;
  const ICONA_SINISTRA = { crediti: 'hourglass', download: 'download', lavoro: 'sparkles', timer: 'timer', sveglia: 'alarm', avviso: 'bell', ascolto: 'volume', posta: 'mailOpen' };
  // L'altezza oltre la quale una riga di icone è solo aria: da lì in poi si allungano le app che elencano qualcosa.
  const RIGA_MASSIMA = 96;
  const SI_ALLUNGANO = ['editor', 'mazzi', 'chatPura', 'suggerimenti'];

  let altroEl = null;
  let griglia = null;
  let piu = null;
  let ombra = null;
  let elenco = null;
  let aperto = false;
  let ridotta = false;
  let firmaGriglia = '';
  let firmaElenco = '';
  // Le celle delle app grandi, da riempire a ogni disegno: [{ id, w, h, cella }].
  let grandi = [];

  const svg = (nome, px) => { const f = (global.SN_ICONS || {})[nome]; return typeof f === 'function' ? f(px) : ''; };
  const maiuscola = (t) => String(t).charAt(0).toUpperCase() + String(t).slice(1);
  const testoIn = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const layout = () => X.layout() || C.predefinita();
  const nellaGriglia = () => new Set(C.posti(layout()).map((p) => p.id).filter((id) => X.appDi(id)));

  // ===== Un'app grande un posto =====
  function voceApp(v, posto) {
    const cella = X.el('div', 'dash-altro-cella');
    cella.dataset.cella = String(posto);
    const b = X.el('button', 'dash-altro-app');
    const ic = iconaApp(v, b);
    b.appendChild(ic);
    b.appendChild(X.el('span', 'dash-altro-nome', v.titolo));
    const l = v.tasto || v.url ? X.letteraDi(v.id) : null;
    const uso = v.tasto ? X.etichettaUso(v) : v.url ? `Apri ${v.titolo}` : v.titolo;
    // Un collegamento dice dove porta: il suo indirizzo, o il programma che parte.
    b.title = v.collegamento ? indirizzoDi(v.collegamento) : l ? `${uso} · ${l.lettera}${l.lettera}` : uso;
    agganciaApp(b, v, 'vista');
    cella.appendChild(b);
    if (v.id === 'profilo' && X.decoraProfilo) X.decoraProfilo(b, ic);
    return cella;
  }
  const indirizzoDi = (coll) => `${coll.nome}\n${coll.tipo === 'app' ? coll.percorso : coll.url}`;
  function iconaApp(v, b) {
    b.type = 'button';
    b.dataset.id = v.id;
    if (v.tasto) b.dataset.tasto = '1';
    b.setAttribute('aria-label', v.titolo);
    if (!v.collegamento) return X.icona(v.icona, 20);
    b.dataset.collegamento = v.collegamento.tipo;
    const ic = X.el('span', 'dash-carta-ico dash-collegamento-icona');
    ic.setAttribute('aria-hidden', 'true');
    Coll().iconaIn(v.collegamento, ic);
    return ic;
  }

  // Il clic usa l'app, nella griglia e nell'elenco: la stessa strada, con o senza un posto.
  function usa(v, b) {
    if (v.collegamento) Coll().apri(v.collegamento);
    else if (v.tasto) X.usaTasto(v.id, b);
    else if (v.sistema) Sistema().usa(v.id, b);
    else if (v.url) X.apri(v.url);
    else if (v.sinistra) X.rimettiInVista(v);
    // «Filo ti suggerisce» non ha una pagina: usarla è vederla, quindi entra nella griglia o si ingrandisce.
    else if (nellaGriglia().has(v.id)) misura(v.id, 1);
    else X.rimettiInVista(v);
  }

  // `dove`: 'vista' nella griglia, 'fuori' nell'elenco del «+».
  function agganciaApp(b, v, dove) {
    const coll = v.collegamento || null;
    const conta = (come) => X.contaGesto('carta_home', { carta: v.id, colonna: 'altro', come });
    b.addEventListener('click', () => {
      conta('clic');
      usa(v, b);
      if (dove === 'fuori') apri(false);
    });
    if (coll) b.addEventListener('auxclick', (e) => { if (e.button === 1) Coll().apri(coll); });
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      conta('tasto_destro');
      X.apriMenu(e.clientX, e.clientY, vociApp(v, dove, b), b);
    });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        e.preventDefault();
        const r = b.getBoundingClientRect();
        X.apriMenu(r.left + 12, r.bottom, vociApp(v, dove, b), b);
      } else if (e.key === 'Delete' && dove === 'vista') { e.preventDefault(); togli(v); }
    });
    b.draggable = true;
    b.addEventListener('dragstart', (e) => {
      X.chiudiMenu();
      X.prendi({ chiave: v.id, colonna: dove === 'vista' ? 'tasti' : 'altro', sinistra: !!v.sinistra, tasto: !!v.tasto, carta: !!v.carta, sistema: !!v.sistema, el: b });
      e.dataTransfer.effectAllowed = coll ? 'copyMove' : 'move';
      e.dataTransfer.setData('application/x-filo-carta', v.id);
      // Un collegamento portato nella chat o in un altro posto porta il suo indirizzo.
      e.dataTransfer.setData('text/plain', coll ? (coll.tipo === 'app' ? coll.percorso : coll.url) : v.titolo);
      if (coll && coll.tipo === 'sito') e.dataTransfer.setData('text/uri-list', coll.url);
      global.SN_GESTI?.marca(e.dataTransfer, 'carta_home');
    });
    b.addEventListener('dragend', (e) => { X.contaFine(e); X.fineTrascinamento(); });
  }

  // Una voce del computer nel suo posto: il nodo è di dashboard-sistema.js (clic, riquadro, trascinamento in chat), qui
  // si aggiunge solo lo spostamento nella griglia.
  function cellaSistema(v, posto) {
    const cella = X.el('div', 'dash-altro-cella');
    cella.dataset.cella = String(posto);
    const nodo = Sistema().voce(v.id);
    // Il nodo è sempre lo stesso: quello che diceva da grande lo riscrive chi lo riempie (riempiSistema).
    nodo.querySelector('.dash-sis-largo')?.remove();
    cella.appendChild(nodo);
    cella.addEventListener('dragstart', (e) => {
      if (e.target !== nodo || e.defaultPrevented) return;
      X.chiudiMenu();
      X.prendi({ chiave: v.id, colonna: 'tasti', sistema: true, el: nodo, scarto: scarto(nodo, e) });
      // Il riquadro la offre da copiare in chat; qui si può anche spostare.
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('application/x-filo-carta', v.id);
    });
    cella.addEventListener('dragend', () => X.fineTrascinamento());
    return cella;
  }

  // ===== Il tasto destro =====
  // Un passo più grande o più piccola; una voce che non porterebbe a niente non c'è.
  function vociMisura(id) {
    const qui = C.posti(layout()).find((p) => p.id === id);
    if (!qui || C.misureDi(id).length < 2) return [];
    const puo = (passo) => !prova({ tipo: 'misura', carta: id, passo }).errore;
    return [
      ...(puo(1) ? [{ etichetta: 'Più grande', fai: () => misura(id, 1) }] : []),
      ...(puo(-1) ? [{ etichetta: 'Più piccola', fai: () => misura(id, -1) }] : []),
    ];
  }
  const misura = (id, passo) => X.muovi({ tipo: 'misura', carta: id, passo });
  const prova = (mossa) => C.applica(layout(), { ...mossa, spente: X.vociNelPiu() });
  function vociPosto(id) {
    const passo = (verso, etichetta) => (prova({ tipo: 'sposta', carta: id, verso }).errore ? [] : [{ etichetta, fai: () => X.muovi({ tipo: 'sposta', carta: id, verso }) }]);
    return [...passo('prima', 'Sposta prima'), ...passo('dopo', 'Sposta dopo')];
  }
  const TOGLI = 'Togli dalla griglia';
  function togli(v) {
    if (!v.sistema) return X.muovi({ tipo: 'togli', carta: v.id });
    X.siAnnulla(Sistema().imposta(v.id, false));
    X.avviso(X.fraseTolta(v.titolo), { etichetta: 'Annulla', verbo: 'undo', fai: X.annullaAvviso(() => X.rimettiInVista(v)) });
    return Promise.resolve(true);
  }
  // Le voci che ogni app della griglia ha in comune, anche quella disegnata come carta.
  const vociGriglia = (v) => [...vociPosto(v.id), ...vociMisura(v.id)];

  function vociApp(v, dove, b) {
    const i = C.vista(layout()).indexOf(v.id);
    // Un collegamento ha in più le voci sue (aprirlo, rinominarlo, copiarne l'indirizzo, eliminarlo). Eliminato e rimesso
    // dall'avviso, torna nel posto che aveva.
    const suoi = v.collegamento
      ? Coll().vociMenu(v.collegamento, b, (id) => X.muovi(i >= 0 ? { tipo: 'sposta', carta: id, cella: i } : { tipo: 'togli', carta: id }))
      : null;
    const menu = suoi ? [...suoi.prima] : [];
    if (!suoi && v.tasto) menu.push({ etichetta: X.etichettaUso(v), fai: () => usaDalMenu(v, b, dove) });
    else if (!suoi && (v.url || v.sistema)) menu.push({ etichetta: `Apri ${v.titolo}`, fai: () => usaDalMenu(v, b, dove) });
    if (v.id === 'file') menu.push({ etichetta: 'Apri a tutta scheda', fai: () => { X.apriFile({ tutta: true }); if (dove === 'fuori') apri(false); } });
    if (dove === 'vista') menu.push(...vociGriglia(v));
    menu.push(...vociPresenza(v));
    const lettera = X.vociLettera(v.id, v.titolo);
    if (lettera.length) menu.push(null, ...lettera);
    if (suoi) menu.push(null, suoi.ultima);
    return menu;
  }
  function usaDalMenu(v, b, dove) { usa(v, b); if (dove === 'fuori') apri(false); }
  // Metterla nella griglia o toglierla, e per chi tiene le carte sotto anche quelle.
  function vociPresenza(v) {
    if (v.sinistra) return [{ etichetta: 'Rimetti nella home', fai: () => X.rimettiInVista(v) }];
    const sotto = layout().destra.includes(v.id);
    const rimettiSotto = v.carta && !layout().unica && !sotto ? [{ etichetta: 'Rimetti sotto la griglia', fai: () => X.rimettiCarta(v) }] : [];
    if (sotto) return [{ etichetta: 'Togli dalla home', fai: () => X.muovi({ tipo: 'togli', carta: v.id, nelPiu: true }) }];
    if (nellaGriglia().has(v.id)) return [...rimettiSotto, { etichetta: TOGLI, fai: () => togli(v) }];
    const piena = prova({ tipo: v.sistema ? 'aggiungi' : 'sposta', carta: v.id }).errore;
    return [
      piena ? { etichetta: 'La griglia è piena: togli o rimpicciolisci un\'app', verbo: 'add', spenta: true } : { etichetta: 'Metti nella griglia', fai: () => X.rimettiInVista(v) },
      ...rimettiSotto,
    ];
  }

  // ===== Il disegno =====
  function disegna(opz = {}) {
    if ('ridotta' in opz) ridotta = opz.ridotta;
    if (ridotta) aperto = false;
    disegnaGriglia();
    riempi();
    disegnaElenco();
  }

  function disegnaGriglia() {
    const l = layout();
    const app = C.posti(l).map((p) => ({ ...p, v: X.appDi(p.id) })).filter((p) => p.v);
    const f = JSON.stringify([ridotta, !!l.unica, X.lettere(), app.map((p) => [p.id, p.c, p.w, p.h, p.v.titolo])]);
    if (f === firmaGriglia && griglia) return;
    firmaGriglia = f;
    const attivo = document.activeElement && altroEl.contains(document.activeElement) ? document.activeElement : null;
    const fuoco = attivo ? { id: attivo.dataset.id || attivo.dataset.chiave, piu: attivo.id === 'altroPiu' } : null;
    const nuova = X.el('div', 'dash-altro-griglia vista');
    const perCella = new Map(app.map((p) => [p.c, p]));
    const coperte = G().occupate(app);
    grandi = [];
    for (let c = 0; c < C.CELLE; c++) {
      const p = perCella.get(c);
      if (!p && coperte.has(c)) continue;
      nuova.appendChild(posa(p ? cellaApp(p) : cellaVuota(c), p || { c, w: 1, h: 1 }));
    }
    nuova.appendChild(posa(cellaPiu(), { c: C.CELLE, w: 1, h: 1 }));
    ombra = X.el('div', 'dash-altro-ombra');
    ombra.hidden = true;
    nuova.appendChild(ombra);
    griglia = nuova;
    altroEl.replaceChildren(nuova);
    allunga(app, l);
    if (fuoco) {
      const n = fuoco.piu ? piu : altroEl.querySelector(`[data-id="${CSS.escape(fuoco.id || '')}"], [data-chiave="${CSS.escape(fuoco.id || '')}"]`);
      if (n) n.focus({ preventScroll: true });
    }
  }
  function posa(cella, p) {
    cella.style.gridColumn = `${G().colonna(p.c) + 1} / span ${p.w}`;
    cella.style.gridRow = `${G().riga(p.c) + 1} / span ${p.h}`;
    return cella;
  }
  function cellaVuota(c) {
    const vuota = X.el('div', 'dash-altro-cella vuota');
    vuota.dataset.cella = String(c);
    return vuota;
  }
  function cellaApp(p) {
    const { v } = p;
    let cella;
    if (p.w * p.h === 1) cella = v.sistema ? cellaSistema(v, p.c) : voceApp(v, p.c);
    else {
      if (v.sistema) cella = cellaSistema(v, p.c);
      else { cella = X.el('div', 'dash-altro-cella'); cella.dataset.cella = String(p.c); }
      cella.classList.add('grande');
      cella.dataset.misura = `${p.w}x${p.h}`;
      grandi.push({ id: v.id, v, w: p.w, h: p.h, cella });
    }
    cella.dataset.app = v.id;
    if (ridotta && !v.sistema) cella.classList.add('in-attesa');
    if (!ridotta && C.misureDi(v.id).length > 1) cella.appendChild(angolo(v.id, cella));
    return cella;
  }
  // Nella griglia unica le righe arrivano in fondo alla colonna: si allungano fino a una misura comoda, e oltre cresce
  // chi elenca qualcosa. Sotto il minimo la colonna scorre, e la disposizione resta la stessa.
  function allunga(app, l) {
    altroEl.parentElement.classList.toggle('sola', !!l.unica);
    if (!l.unica) return;
    const lunghe = new Set();
    for (const p of app) if (p.h > 1 && SI_ALLUNGANO.includes(p.id)) for (let y = 0; y < p.h; y++) lunghe.add(G().riga(p.c) + y);
    const righe = Math.ceil((C.CELLE + 1) / C.COLONNE);
    griglia.style.setProperty('--dash-righe', righe);
    // Finché lo spazio non basta per tutte, le righe sono uguali: chi elenca qualcosa cresce solo con quello che avanza.
    const pari = `clamp(var(--dash-app-riga), (100% + 2px) / ${righe} - 2px, ${RIGA_MASSIMA}px)`;
    griglia.style.gridTemplateRows = Array.from({ length: righe }, (_, r) => (lunghe.has(r) ? `minmax(${pari}, 1fr)` : pari)).join(' ');
  }

  // ===== Le app grandi: cosa dicono in più =====
  function riempi() {
    for (const g of grandi) {
      if (g.v.sistema) riempiSistema(g);
      else { X.disegnaInCella(g.cella, g.id, g.w, g.h); segueIlResto(g.cella); }
    }
  }
  // Quante voci restano sotto, accanto al titolo; dove lo stato dice già quante sono in tutto non serve.
  let misurate = null;
  function segueIlResto(cella) {
    const lista = cella.querySelector('.dash-carta-voci, .dash-carta-pastiglie');
    if (!lista || lista._resto || cella.querySelector('.dash-carta-stato')) return;
    lista._resto = X.el('span', 'dash-carta-altre');
    lista.before(lista._resto);
    lista.addEventListener('scroll', () => contaIlResto(lista), { passive: true });
    misurate = misurate || new ResizeObserver((visti) => { for (const v of visti) contaIlResto(v.target); });
    misurate.observe(lista);
  }
  function contaIlResto(lista) {
    const fondo = lista.getBoundingClientRect().bottom;
    const sotto = [...lista.children].filter((n) => n.getBoundingClientRect().bottom > fondo + 2);
    testoIn(lista._resto, sotto.length ? `+${sotto.length}` : '');
    lista._resto.title = sotto.map((n) => (n.querySelector('.dash-carta-voce-testo') || n).textContent).join('\n');
  }
  function riempiSistema({ id, cella, w, h }) {
    const nodo = Sistema().voce(id);
    const x = Sistema().descritto(id);
    if (!nodo || !x) return;
    if (id === 'volume') { riempiVolume(cella, x); return; }
    let dice = cella.querySelector('.dash-sis-largo');
    if (!dice) {
      dice = X.el('span', 'dash-sis-largo');
      dice.append(X.el('span', 'dash-sis-largo-primo'), X.el('span', 'dash-sis-largo-poi'));
      nodo.appendChild(dice);
    }
    const [primo, poi] = RIGHE[id](x, w * h > 2);
    testoIn(dice.children[0], primo || '');
    testoIn(dice.children[1], poi || '');
    dice.children[1].hidden = !poi;
    dice.title = [primo, poi].filter(Boolean).join('\n');
  }
  const RIGHE = {
    ora(x, intera) {
      const [giorno, ...data] = x.hover.split(' ');
      if (!intera) return [maiuscola(giorno), data.join(' ')];
      const s = X.prossimaSveglia();
      return [maiuscola(x.hover), s ? `Sveglia ${s}` : ''];
    },
    batteria(x) {
      const m = Sistema().durataBatteria();
      return [x.testo, m ? `${m.tipo === 'carica' ? 'piena fra' : 'ancora'} ${m.testo}` : x.hover];
    },
    rete: (x) => (x.testo ? [x.testo === 'offline' ? 'Offline' : x.testo, x.testo === 'offline' ? '' : x.hover] : [x.hover, '']),
    bluetooth: (x) => [x.spento ? x.hover : 'Bluetooth', x.spento ? '' : (x.dettaglio[1] || x.dettaglio[0]).replace(/^Collegati: /, '')],
  };
  function riempiVolume(cella, x) {
    let c = cella._cursore;
    if (!c) {
      c = global.SN_DASH_VOLUME.cursoreGriglia();
      cella._cursore = c;
      cella.insertBefore(c.el, cella.querySelector('.dash-altro-angolo'));
    }
    c.aggiorna(x);
  }

  // ===== L'angolo che ridimensiona, come nella barra della foto =====
  function angolo(id, cella) {
    const a = X.el('div', 'dash-altro-angolo');
    a.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      cella.firstElementChild.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY }));
    });
    a.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const da = C.posti(layout()).find((p) => p.id === id);
      if (!da) return;
      a.setPointerCapture(e.pointerId);
      X.ferma(true);
      let scelta = null;
      const muove = (ev) => {
        const c = cellaAl(ev.clientX, ev.clientY);
        const w = Math.max(1, G().colonna(c) - G().colonna(da.c) + 1);
        const h = Math.max(1, G().riga(c) - G().riga(da.c) + 1);
        scelta = misuraPer(id, w, h);
        mostraOmbra(scelta && scelta.posto);
      };
      const fine = (ev) => {
        a.removeEventListener('pointermove', muove);
        a.removeEventListener('pointerup', fine);
        a.removeEventListener('pointercancel', fine);
        document.removeEventListener('keydown', esc, true);
        mostraOmbra(null);
        X.ferma(false);
        if (ev && ev.type === 'pointerup' && scelta && (scelta.posto.w !== da.w || scelta.posto.h !== da.h)) {
          const { w, h } = scelta.posto;
          X.muovi({ tipo: 'misura', carta: id, misura: [w, h], passo: w * h < da.w * da.h ? -1 : 1 });
        }
      };
      const esc = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fine(null); } };
      a.addEventListener('pointermove', muove);
      a.addEventListener('pointerup', fine);
      a.addEventListener('pointercancel', fine);
      document.addEventListener('keydown', esc, true);
    });
    return a;
  }
  // La misura più vicina a quella tirata; se lì non entra, la più vicina che entra.
  function misuraPer(id, w, h) {
    const lontana = (m) => Math.abs(m[0] - w) + Math.abs(m[1] - h);
    for (const m of C.misureDi(id).slice().sort((a, b) => lontana(a) - lontana(b))) {
      const r = prova({ tipo: 'misura', carta: id, misura: m });
      if (!r.errore) return { posto: C.posti(r.layout).find((p) => p.id === id) };
    }
    return null;
  }
  function mostraOmbra(p) {
    if (!ombra) return;
    ombra.hidden = !p;
    if (p) posa(ombra, p);
  }

  // ===== Il «+» e l'elenco di tutte le app =====
  // Il «+» è fisso nell'ultimo posto: non si trascina e non si toglie. Aperto diventa la X che chiude.
  function cellaPiu() {
    const cella = X.el('div', 'dash-altro-cella');
    if (ridotta) cella.classList.add('in-attesa');
    piu = X.el('button', 'dash-altro-app dash-altro-piu');
    piu.type = 'button';
    piu.id = 'altroPiu';
    piu.draggable = false;
    piu.setAttribute('aria-controls', 'altroFuori');
    piu.appendChild(X.icona('plus', 20));
    piu.addEventListener('click', () => apri(!aperto));
    piu.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      X.apriMenu(e.clientX, e.clientY, [
        { etichetta: aperto ? 'Chiudi l\'elenco' : 'Tutte le app', fai: () => apri(!aperto) },
        ...vociAggiungi(piu),
        ...X.vociDisposizione(),
      ], piu);
    });
    statoPiu();
    cella.appendChild(piu);
    return cella;
  }
  function statoPiu() {
    piu.setAttribute('aria-expanded', aperto ? 'true' : 'false');
    piu.title = aperto ? 'Chiudi l\'elenco' : 'Tutte le app';
    piu.setAttribute('aria-label', piu.title);
  }
  function apri(si) {
    if (aperto === si) return;
    aperto = si;
    piu.classList.add('gira');
    statoPiu();
    disegnaElenco();
    X.elencoCambiato(aperto);
    if (!aperto && elenco && elenco.contains(document.activeElement)) piu.focus({ preventScroll: true });
  }

  function tutte() {
    const l = layout();
    const mie = (ids) => ids.map(X.appDi).filter(Boolean);
    const voci = C.ID_SISTEMA.filter((id) => Sistema() && Sistema().dice(id)).map((id) => ({ ...C.voceSistema(id), sistema: true }));
    const siti = [...l.griglia, ...l.riposti].filter((id) => C.collegamento(id));
    return [
      ['', [...voci, ...mie([...C.IDS, ...C.ID_TASTI])]],
      ['Siti e programmi', mie(siti)],
      ['Nascoste a sinistra', X.nascosteSinistra().map((v) => ({
        id: v.chiave, titolo: v.tipo === 'crediti' ? 'Uso di Filo' : v.titolo, icona: ICONA_SINISTRA[v.tipo] || 'bell', url: X.urlSinistra(v), sinistra: true,
      }))],
    ].filter(([, v]) => v.length);
  }
  const iconaVoce = (v) => (v.sistema ? (Sistema().descritto(v.id) || {}).icona || v.icona : v.icona);

  function disegnaElenco() {
    if (!elenco) {
      elenco = X.el('section', 'dash-tutte');
      elenco.id = 'altroFuori';
      elenco.setAttribute('aria-label', 'Tutte le app');
      agganciaElenco();
      document.body.appendChild(elenco);
    }
    elenco.hidden = !aperto;
    if (!aperto) { firmaElenco = ''; return; }
    const gruppi = tutte();
    const dentro = nellaGriglia();
    for (const id of layout().destra) dentro.add(id);
    const f = JSON.stringify([X.lettere(), gruppi.map(([n, v]) => [n, v.map((x) => [x.id, x.titolo, iconaVoce(x), dentro.has(x.id)])])]);
    if (f === firmaElenco) return;
    firmaElenco = f;
    const fuoco = elenco.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    const su = elenco.scrollTop;
    elenco.replaceChildren(...gruppi.map(([nome, voci]) => {
      const gruppo = X.el('div', 'dash-tutte-gruppo');
      if (nome) gruppo.appendChild(X.el('h2', 'dash-tutte-nome', nome));
      const righe = X.el('div', 'dash-tutte-voci');
      for (const v of voci) righe.appendChild(voceElenco({ ...v, icona: iconaVoce(v) }, dentro.has(v.id)));
      gruppo.appendChild(righe);
      return gruppo;
    }));
    elenco.scrollTop = su;
    misuraElenco();
    if (fuoco) elenco.querySelector(`[data-id="${CSS.escape(fuoco)}"]`)?.focus({ preventScroll: true });
  }
  function voceElenco(v, dentro) {
    const b = X.el('button', 'dash-altro-app dash-voce-app');
    const ic = iconaApp(v, b);
    b.append(ic, X.el('span', 'dash-voce-nome', v.titolo));
    const segno = X.el('span', 'dash-voce-segno');
    if (dentro) { b.classList.add('dentro'); segno.innerHTML = svg('check', 16); }
    b.appendChild(segno);
    if (v.id === 'profilo' && X.decoraProfilo) X.decoraProfilo(b, ic);
    const l = v.tasto || v.carta ? X.letteraDi(v.id) : null;
    const fa = v.collegamento ? indirizzoDi(v.collegamento) : v.sinistra ? 'Rimetti nella home' : C.cosaFa(v);
    b.title = `${fa}${l ? ` · ${l.lettera}${l.lettera}` : ''}${dentro ? '\nÈ già nella home' : ''}`;
    agganciaApp(b, v, 'fuori');
    return b;
  }
  // L'elenco copre la pagina fino alla colonna delle app, che resta libera per trascinarci dentro.
  function misuraElenco() {
    if (!aperto || !elenco) return;
    const r = altroEl.getBoundingClientRect();
    const z = global.SN_PUNTI_FINESTRA.zoom(elenco);
    const fino = `${Math.max(0, (r.width ? document.documentElement.clientWidth - r.left : 0) / z + 8)}px`;
    // Nella barra a scomparsa le app stanno sopra la pagina: l'elenco ci passa sotto, e non lascia scoperto un pezzo di chat.
    const sopra = !!altroEl.closest('.pd-pannello');
    elenco.style.right = sopra ? '0px' : fino;
    elenco.style.paddingRight = sopra ? `calc(${fino} + 24px)` : '';
  }
  function agganciaElenco() {
    // Un'app della griglia lasciata sull'elenco ne esce.
    elenco.addEventListener('dragover', (e) => {
      const p = X.presa();
      if (!p || p.colonna === 'altro' || p.colonna === 'sinistra') return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      pulisci();
      piu.classList.add('bersaglio');
    });
    elenco.addEventListener('dragleave', (e) => { if (!elenco.contains(e.relatedTarget)) pulisci(); });
    elenco.addEventListener('drop', (e) => {
      const p = X.presa();
      if (!p || p.colonna === 'altro' || p.colonna === 'sinistra') return;
      e.preventDefault();
      metti({ via: true }, e);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !aperto || e.defaultPrevented || X.menuAperto()) return;
      e.preventDefault();
      apri(false);
    });
    global.addEventListener('resize', misuraElenco);
    new ResizeObserver(misuraElenco).observe(altroEl);
  }

  // Un collegamento nuovo (#2711) entra nel primo posto libero, o nel posto `cella` in cui l'utente l'ha chiesto.
  function vociAggiungi(ancora, cella) {
    if (!Coll()) return [];
    return [{ etichetta: 'Aggiungi sito…', fai: () => Coll().chiediSito(ancora, cella) }];
  }

  // ===== Dove si lascia un'app =====
  // Il posto della griglia vista che contiene `nodo`, per gli indirizzi da fuori e le schede dalla fila.
  function cellaSotto(nodo) {
    const c = nodo && nodo.closest ? nodo.closest('.dash-altro-griglia.vista > .dash-altro-cella[data-cella]') : null;
    return c ? { cella: Number(c.dataset.cella), el: c } : { cella: null, el: null };
  }
  // La cella sotto il puntatore, anche dentro un'app grande o nello spazio fra due celle.
  function cellaAl(x, y) {
    const r = griglia.getBoundingClientRect();
    const z = r.width / (griglia.offsetWidth || 1) || 1;
    const s = getComputedStyle(griglia);
    const indice = (v, tracce, gap) => {
      let fine = 0;
      for (let i = 0; i < tracce.length; i++) { fine += parseFloat(tracce[i]) + gap; if (v < fine) return i; }
      return tracce.length - 1;
    };
    const colonna = indice((x - r.left) / z, s.gridTemplateColumns.split(' '), parseFloat(s.columnGap) || 0);
    return indice((y - r.top) / z, s.gridTemplateRows.split(' '), parseFloat(s.rowGap) || 0) * C.COLONNE + colonna;
  }
  // Da quale casella di un'app grande la si è presa: è quella che resta sotto il puntatore.
  function scarto(nodo, e) {
    const cella = nodo.closest('.dash-altro-cella');
    if (!cella || !griglia || !griglia.contains(cella)) return null;
    const qui = Number(cella.dataset.cella);
    const c = cellaAl(e.clientX, e.clientY);
    return { x: Math.max(0, G().colonna(c) - G().colonna(qui)), y: Math.max(0, G().riga(c) - G().riga(qui)) };
  }

  // Dove va quello che si lascia qui: sul «+» lo si mette via; in un posto della griglia ci va, e chi c'era prende quello
  // lasciato. Un posto in cui non entra non si illumina. Una carta di sotto lasciata altrove va nel primo posto libero.
  function dove(e) {
    const p = X.presa();
    if (!p) return null;
    const t = e.target && e.target.closest ? e.target : null;
    if (t && t.closest('.dash-altro-piu')) return p.colonna === 'destra' || p.colonna === 'tasti' ? { via: true } : null;
    if (p.colonna === 'sinistra' || p.sinistra) return null;
    const c = t && t.closest('.dash-altro-griglia.vista') ? cellaAl(e.clientX, e.clientY) : null;
    if (c == null || c >= C.CELLE) return p.colonna === 'destra' ? { mossa: { tipo: 'togli', carta: p.chiave } } : null;
    const l = layout();
    const qui = C.posti(l).find((x) => x.id === p.chiave);
    const w = qui ? qui.w : l.unica ? C.misureDi(p.chiave)[0][0] : 1;
    const s = p.scarto || { x: 0, y: 0 };
    const col = Math.max(0, Math.min(C.COLONNE - w, G().colonna(c) - s.x));
    const cella = Math.max(0, G().riga(c) - s.y) * C.COLONNE + col;
    const mossa = { tipo: p.colonna === 'destra' ? 'togli' : 'sposta', carta: p.chiave, cella };
    const r = prova(mossa);
    if (r.errore) return null;
    return { mossa, posto: C.posti(r.layout).find((x) => x.id === p.chiave) };
  }
  function pulisci() {
    for (const n of altroEl.querySelectorAll('.bersaglio')) n.classList.remove('bersaglio');
    altroEl.classList.remove('bersaglio');
    mostraOmbra(null);
    // I posti di un trascinamento da fuori si vedono finché è sopra la griglia.
    if (!X.presa()) altroEl.classList.remove('trascina');
  }
  function illumina(b) {
    pulisci();
    if (b.via) { piu.classList.add('bersaglio'); return; }
    const p = b.posto;
    if (!p) { altroEl.classList.add('bersaglio'); return; }
    const cella = p.w * p.h === 1 ? griglia.querySelector(`:scope > [data-cella="${p.c}"]`) : null;
    if (cella) cella.classList.add('bersaglio');
    else mostraOmbra(p);
  }
  function metti(b, e) {
    X.contaRilascio(e, 'altro_home');
    const { chiave, colonna, sistema } = X.presa();
    X.fineTrascinamento();
    if (b.via) {
      if (colonna === 'destra') X.muovi({ tipo: 'togli', carta: chiave, nelPiu: true });
      else togli(X.appDi(chiave) || { id: chiave, titolo: C.titoloDi(chiave), sistema });
      return;
    }
    if (sistema) X.muoviVoce(chiave, b.mossa); else X.muovi(b.mossa);
  }

  function aggancia() {
    // Fuori da un'icona, il tasto destro sulla griglia aggiunge un sito (in quel posto, se è vuoto) o cambia tutta la
    // disposizione.
    altroEl.addEventListener('contextmenu', (e) => {
      if (e.target.closest('.dash-altro-app, .dash-carta')) return;
      e.preventDefault();
      const c = cellaSotto(e.target);
      const vuota = c.el && c.el.classList.contains('vuota') ? c : { cella: null, el: null };
      X.apriMenu(e.clientX, e.clientY, [...vociAggiungi(vuota.el || piu, vuota.cella), ...X.vociDisposizione()], vuota.el || altroEl);
    });
    // Un indirizzo, un collegamento o un programma portati da fuori diventano un'app: nel posto in cui li si lascia.
    altroEl.addEventListener('dragover', (e) => {
      if (X.presa() || !Coll() || !Coll().accetta(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      pulisci();
      altroEl.classList.add('trascina');
      const { el } = cellaSotto(e.target);
      (el && !el.classList.contains('grande') ? el : altroEl).classList.add('bersaglio');
    });
    altroEl.addEventListener('drop', (e) => {
      if (X.presa() || !Coll() || !Coll().accetta(e.dataTransfer)) return;
      e.preventDefault();
      e.stopPropagation();
      const { cella } = cellaSotto(e.target);
      X.fineTrascinamento();
      Coll().aggiungiDa(e.dataTransfer, cella);
    });
    altroEl.addEventListener('dragover', (e) => {
      const b = dove(e);
      if (!b) { if (X.presa()) pulisci(); return; }
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      illumina(b);
    });
    altroEl.addEventListener('dragleave', (e) => { if (!altroEl.contains(e.relatedTarget)) pulisci(); });
    altroEl.addEventListener('drop', (e) => {
      const b = dove(e);
      if (!b) return;
      e.preventDefault();
      metti(b, e);
    });
  }

  function init(attrezzi) {
    X = attrezzi;
    C = global.SN_CARTE_HOME;
    altroEl = X.altroEl;
    aggancia();
    // Un dato del computer che cambia si scrive nell'app grande che lo mostra, senza rifare la griglia.
    if (Sistema()) Sistema().quandoDisegna(() => { if (griglia) for (const g of grandi) if (g.v.sistema) riempiSistema(g); });
  }

  global.SN_DASH_GRIGLIA = {
    init, disegna, cellaSotto, scarto, pulisci, vociGriglia, vociPresenza, vociMisura, togli,
    rifai: () => { firmaGriglia = ''; firmaElenco = ''; },
    apriElenco: apri,
    elencoAperto: () => aperto,
    tasto: () => piu,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
