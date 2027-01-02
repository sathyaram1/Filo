// La barra laterale disegnata (#871, #4318): lo stato lo tiene il main, qui si disegna e si riportano i
// gesti. Solo gesti veri (isTrusted): la vista è sua, ma la regola non costa niente.
// Regole: patterns/globale-nella-barra-contestuale-nel-tasto-destro.md

(function () {
  'use strict';

  const api = window.barra;
  window.SN_RILASCIO_VISTA?.ascolta(document, { percorsoDi: api.percorsoDelFile, manda: (voci) => api.rilascio({ voci }) });
  const ICONS = window.SN_ICONS || {};
  const $ = (id) => document.getElementById(id);
  const root = document.documentElement;
  const pannello = $('pannello');
  const nav = $('nav');
  const fondo = $('fondo');
  const elenco = $('elenco');

  const SUGGERIMENTO_MS = 350;
  const SOGLIA_TRASCINA = 4;
  const SPAZIO_FRA_VOCI = 2;
  const AVVISO_MS = 3000;
  const NON_CI_STA = 'In barra, non ci sta in questa finestra';

  const svg = (nome, px) => (typeof ICONS[nome] === 'function' ? ICONS[nome](px) : '');

  let stato = { aperta: false, icone: [], elenco: null };
  let eraAperta = false;
  let trascina = null;

  // ── tema ─────────────────────────────────────────────────────────────────
  let varsScritte = [];
  function applicaTema(vars) {
    for (const k of varsScritte) root.style.removeProperty(k);
    varsScritte = [];
    for (const [k, v] of Object.entries(vars || {})) {
      if (!/^--[a-z][a-z0-9-]*$/.test(k) || typeof v !== 'string' || !v) continue;
      root.style.setProperty(k, v);
      varsScritte.push(k);
    }
  }

  // ── il bordo a barra chiusa ──────────────────────────────────────────────
  const carta = window.SN_CARTA_SINISTRA.crea({
    apri: (d) => api.apri(d),
    fuori: (v) => api.carta({ fuori: v }),
    menu: (d) => api.menu(d),
  });
  api.onPuntatore((d) => carta.puntatore(d));
  const riquadro = window.SN_BARRA_RIQUADRO.crea({ nodo: $('riquadro'), svg, comando: (d) => api.comando(d), app: (id) => api.app({ id }) });

  // ── puntatore dentro e fuori ─────────────────────────────────────────────
  pannello.addEventListener('pointerenter', (e) => { if (e.isTrusted) api.dentro(); });
  pannello.addEventListener('pointerleave', (e) => {
    if (!e.isTrusted || trascina) return;
    nascondiSuggerimento();
    api.fuori();
  });
  const mio = (e) => !!trascina || !!(e.target && e.target.closest && e.target.closest('#pannello, #elenco, #riquadro, .pd-cartellino, .pd-carta'));
  // Il margine trasparente dell'ombra (e le fasce sopra e sotto il pannello) è della pagina: i gesti che ci
  // cadono tornano alla scheda, e un clic lì, arrivato alla pagina, chiude la barra come ogni clic sulla pagina.
  window.SN_VUOTO.collega({
    inoltra: (gesto) => api.inoltra(gesto),
    onCursore: api.onCursore,
    // La rotella sulla carta scorre la pagina: la carta si clicca, non si scorre.
    proprio: (e, tipo) => mio(e) && !(tipo === 'rotella' && !stato.aperta),
    // Aperta, la vista tocca tre bordi della finestra e solo a destra c'è la pagina; la carta l'ha anche sopra e sotto.
    versoLaPagina: (e) => e.clientX >= innerWidth - 1 || (!stato.aperta && (e.clientY <= 0 || e.clientY >= innerHeight - 1)),
  });
  // Un clic fuori dal riquadro rapido lo chiude, tranne sulla sua voce, che lo commuta da sé.
  document.addEventListener('pointerdown', (e) => {
    if (!e.isTrusted || !stato.riquadro || !pannello.contains(e.target)) return;
    const b = e.target.closest('.ico[data-id]');
    if (!b || b.dataset.id !== stato.riquadro.quale) api.riquadro();
  }, true);

  // Il tasto destro: le scelte le compone il main.
  function menuDi(el, dati) {
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!e.isTrusted) return;
      e.stopPropagation();
      nascondiSuggerimento();
      api.menu({ x: Math.round(e.clientX), y: Math.round(e.clientY), ...(typeof dati === 'function' ? dati() : dati) });
    });
  }
  // Il vuoto fra le voci dà le scelte della barra stessa (chiudi, lucchetto, regola), come la carta.
  menuDi(pannello, { vuoto: true });
  menuDi(elenco, { piu: true });

  // ── suggerimenti ─────────────────────────────────────────────────────────
  // L'etichetta vive quanto il puntatore sull'icona, a barra aperta e con l'icona ferma (#1201).
  let suggTimer = null;
  let suggDi = null;
  // `ridetto`: lo stesso puntatore, l'icona cambiata dal clic; per i contatori non è un nome letto di nuovo.
  function programmaSuggerimento(el, { ridetto = false } = {}) {
    nascondiSuggerimento();
    suggDi = el;
    suggTimer = setTimeout(() => {
      suggTimer = null;
      // Chiusa nel frattempo, o la vista stretta sotto il puntatore: nessun pointerleave lo direbbe.
      if (!el.isConnected || trascina || !stato.aperta || !el.matches(':hover')) { suggDi = null; return; }
      const r = el.getBoundingClientRect();
      const nellElenco = el.classList.contains('cosa');
      const testo = nellElenco ? suggerimentoDiCosa(el) : el.dataset.sugg || el.getAttribute('aria-label') || '';
      if (!testo) return;
      // L'id della voce: il main conta se il nome letto diventa un clic (#1471).
      api.suggerimento({
        testo,
        x: Math.round(nellElenco ? r.left + 8 : pannello.getBoundingClientRect().right + 8),
        y: Math.round(nellElenco ? r.bottom + 2 : r.top + r.height / 2 - 11),
        id: el.dataset.id || el.dataset.comando || '', ridetto,
      });
    }, SUGGERIMENTO_MS);
  }
  // `lasciato`: il puntatore è uscito dall'icona; premuta, il clic che segue è ancora una scelta fatta leggendo.
  function nascondiSuggerimento({ lasciato = false } = {}) {
    if (suggTimer) { clearTimeout(suggTimer); suggTimer = null; }
    suggDi = null;
    api.suggerimento({ testo: '', lasciato });
  }
  // Il nome sta già sotto l'icona: qui solo ciò che non si vede.
  function suggerimentoDiCosa(b) {
    const it = b.voce;
    const nome = b.querySelector('.nome');
    if (it.inBarra && nascosta(it.id)) return NON_CI_STA;
    if (it.spenta && it.motivo) return it.motivo;
    if (it.suggerimento) return it.suggerimento;
    const tagliato = nome && nome.scrollHeight > nome.clientHeight + 1;
    return tagliato || it.tasto ? `${it.etichetta}${it.tasto ? ` (${it.tasto})` : ''}` : '';
  }

  // ── le voci ──────────────────────────────────────────────────────────────
  function bottone(classe) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = classe;
    b.addEventListener('pointerenter', (e) => { if (e.isTrusted) programmaSuggerimento(b); });
    b.addEventListener('pointerleave', () => { if (suggDi === b) nascondiSuggerimento({ lasciato: true }); });
    b.addEventListener('pointerdown', () => { if (suggDi === b) nascondiSuggerimento(); });
    return b;
  }

  const oraDiAdesso = () => new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const giornoDiOggi = () => new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });

  // Il disegno di una voce: la sua icona, la foto, la pila, o l'ora scritta (nell'elenco un orologio).
  function disegno(it, nellElenco) {
    if (it.batteria) {
      const P = window.SN_PILA;
      const l = it.batteria.livello;
      const t = P.tono(l);
      return P.svg(it.batteria) + (nellElenco ? '' : `<span class="${t === 'ambra' || t === 'rosso' ? t : ''}">${P.conosciuto(l) ? `${Math.round(l)}%` : '–'}</span>`);
    }
    if (it.ora && !nellElenco) return `<span>${oraDiAdesso()}</span>`;
    return svg(it.icona, nellElenco ? 24 : 20);
  }

  function aspetto(b, it) {
    const nellElenco = b.classList.contains('cosa');
    const detto = b.dataset.sugg || b.getAttribute('aria-label') || '';
    b.voce = it;
    b.dataset.id = it.id;
    b.dataset.icona = it.icona || '';
    b.setAttribute('aria-label', it.etichetta);
    // Spenta, il suggerimento dice perché.
    const sugg = it.ora ? giornoDiOggi() : it.spenta && it.motivo ? it.motivo : it.suggerimento || (it.tasto ? `${it.etichetta} (${it.tasto})` : '');
    if (sugg) b.dataset.sugg = sugg;
    else delete b.dataset.sugg;
    b.setAttribute('aria-disabled', it.spenta ? 'true' : 'false');
    b.classList.toggle('accesa', !!it.accesa);
    b.classList.toggle('ascolta', !!it.ascolta);
    b.classList.toggle('punto', !!it.risposta);
    if (it.ascolta) b.setAttribute('aria-pressed', 'true');
    else b.removeAttribute('aria-pressed');
    if (nellElenco) b.classList.toggle('ev-dentro', !!it.inBarra);
    else { b.classList.toggle('ora', !!it.ora); b.classList.toggle('batteria', !!it.batteria); }
    const html = disegno(it, nellElenco);
    const chiave = `${it.immagine || ''}|${html}|${nellElenco ? it.etichetta : ''}`;
    if (b.chiave !== chiave) {
      b.chiave = chiave;
      b.innerHTML = html;
      if (it.immagine) {
        const img = document.createElement('img');
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        if (it.id === 'profilo') img.className = 'avatar';
        img.onerror = () => { const s = document.createElement('span'); s.innerHTML = html; img.replaceWith(...s.childNodes); };
        img.src = it.immagine;
        b.replaceChildren(img);
      }
      if (nellElenco) {
        const nome = document.createElement('span');
        nome.className = 'nome ev-nome';
        nome.textContent = it.etichetta;
        b.append(nome);
      }
    }
    SN_MOTO.inCorso(b, it.inCorso === true);
    // Il clic ha cambiato cosa fa l'icona (Aiuto → Parla): il puntatore ancora sopra lo legge subito.
    const ora = b.dataset.sugg || b.getAttribute('aria-label') || '';
    if (detto && ora !== detto && !nellElenco && b.isConnected && b.matches(':hover') && !trascina) programmaSuggerimento(b, { ridetto: true });
  }

  function nuovaVoce(it, nellElenco) {
    const b = bottone(nellElenco ? 'cosa ev-voce' : 'ico');
    b.addEventListener('click', (e) => {
      if (!e.isTrusted || b.getAttribute('aria-disabled') === 'true') return;
      // Scelta nell'elenco: i contatori la tengono a parte (#1471).
      api.azione({ id: it.id, daAltro: nellElenco, y: Math.round(b.getBoundingClientRect().top) });
    });
    menuDi(b, { id: it.id, elenco: nellElenco });
    b.addEventListener('pointerdown', (e) => iniziaTrascina(e, b));
    // L'etichetta di un'azione della pagina dipende dalla pagina («Traduci» o «Mostra originale»): si richiede al passaggio.
    if (it.pagina) b.addEventListener('pointerenter', (e) => { if (e.isTrusted) api.chiedi(); });
    if (it.id === 'volume') {
      b.addEventListener('wheel', (e) => {
        if (!e.isTrusted || !b.voce.volume) return;
        e.preventDefault();
        riquadro.rotella(e, b.voce.volume);
      }, { passive: false });
    }
    aspetto(b, it);
    return b;
  }

  const spazio = document.createElement('div');
  spazio.className = 'spazio';
  const voci = new Map();
  let firma = '';
  const bottoniInBarra = () => [...nav.querySelectorAll('.ico[data-id]')];
  const nascosta = (id) => !!voci.get(id)?.classList.contains('nascosta');

  // Sostituisce i figli tenendo il fuoco dov'era: spostare un nodo glielo toglie.
  function componi(contenitore, figli) {
    const fuoco = document.activeElement;
    contenitore.replaceChildren(...figli);
    if (fuoco && fuoco !== document.activeElement && contenitore.contains(fuoco)) fuoco.focus();
  }

  function disegnaBarra(icone, anima) {
    const nuova = icone.map((i) => `${i.zona}:${i.id}`).join('|');
    let arrivata = null;
    if (nuova !== firma) {
      firma = nuova;
      const ids = new Set(icone.map((i) => i.id));
      for (const id of [...voci.keys()]) if (!ids.has(id)) voci.delete(id);
      for (const it of icone) {
        if (voci.has(it.id)) continue;
        const b = nuovaVoce(it, false);
        voci.set(it.id, b);
        if (!anima) continue;
        b.classList.add('nuova');
        // Tolta subito dopo: rimessa nella colonna o tornata in vista, la voce si rianimerebbe da sé.
        b.addEventListener('animationend', (e) => { if (e.animationName === 'posa') b.classList.remove('nuova'); });
        arrivata = it;
      }
      const di = (zona) => icone.filter((i) => i.zona === zona).map((i) => voci.get(i.id));
      componi(nav, [...di('bar'), spazio, ...di('basso')]);
      if (suggDi && !suggDi.isConnected) nascondiSuggerimento();
    }
    for (const it of icone) { const b = voci.get(it.id); b.dataset.zona = it.zona; aspetto(b, it); }
    stringi();
    if (arrivata && nascosta(arrivata.id)) avvisa('Non ci sta in questa finestra: è nel «+»');
  }

  // Senza posto si nascondono prima le voci in alto, dal basso, poi quelle in fondo; la prima resta. La disposizione
  // salvata non cambia, e tornano da sole.
  function stringi() {
    const tutte = bottoniInBarra();
    for (const b of tutte) b.classList.remove('nascosta');
    if (!stato.aperta || !nav.clientHeight) return;
    const alte = tutte.filter((b) => b.dataset.zona === 'bar');
    const basse = tutte.filter((b) => b.dataset.zona === 'basso');
    const altezza = new Map(tutte.map((b) => [b, b.offsetHeight + SPAZIO_FRA_VOCI]));
    let serve = [...altezza.values()].reduce((a, n) => a + n, 0);
    const inOrdine = alte.length ? [...alte.slice(1).reverse(), ...basse] : basse.slice(1);
    for (const b of inOrdine) {
      if (serve <= nav.clientHeight) break;
      b.classList.add('nascosta');
      serve -= altezza.get(b);
    }
    segnaRisposta();
    misura();
  }
  new ResizeObserver(() => { if (!trascina) stringi(); }).observe(nav);

  // Filo ha risposto e «Chiedi a Filo» non si vede nella barra: il pallino sta sul «+».
  function segnaRisposta() {
    const aiuto = voci.get('help');
    piu.classList.toggle('punto', !!stato.risposta && (!aiuto || aiuto.classList.contains('nascosta')));
  }

  let avvisoTimer = null;
  function avvisa(testo) {
    const r = piu.getBoundingClientRect();
    clearTimeout(avvisoTimer);
    api.suggerimento({ testo, x: Math.round(pannello.getBoundingClientRect().right + 8), y: Math.round(r.top + r.height / 2 - 11), ridetto: true });
    avvisoTimer = setTimeout(() => { if (!suggDi) api.suggerimento({ testo: '' }); }, AVVISO_MS);
  }

  // Dove sono le voci in vista, per src/shared/postoInBarra.js: qui per la linea, nel main per l'icona portata dalla fila
  // del tasto destro (#1434).
  const inVista = () => [...nav.children].filter((b) => b === spazio || (b.dataset.id && !b.classList.contains('nascosta')));
  function misure() {
    const nascoste = bottoniInBarra().filter((b) => b.dataset.zona === 'bar' && b.classList.contains('nascosta')).map((b) => b.dataset.id);
    return inVista().map((b) => {
      const r = b.getBoundingClientRect();
      const dove = { alto: Math.round(r.top), basso: Math.round(r.bottom) };
      return b === spazio ? { ...dove, vuoto: true, nascoste } : { ...dove, id: b.dataset.id, zona: b.dataset.zona };
    });
  }
  const misura = () => api.misure({ icone: misure() });

  // L'ora scritta cambia al minuto.
  (function batti() {
    const b = voci.get('ora');
    if (b) aspetto(b, b.voce);
    setTimeout(batti, 60000 - (Date.now() % 60000) + 50);
  })();

  // ── il «+» e il lucchetto: gli unici fermi ───────────────────────────────
  const piu = bottone('ico piu');
  piu.dataset.comando = 'piu';
  piu.setAttribute('aria-label', 'Tutte le voci');
  piu.setAttribute('aria-expanded', 'false');
  piu.innerHTML = svg('plus', 20);
  piu.addEventListener('click', (e) => { if (e.isTrusted) api.elenco({ aperto: !stato.elenco }); });
  menuDi(piu, { piu: true });

  const lucchetto = bottone('ico lucchetto');
  lucchetto.dataset.comando = 'lucchetto';
  lucchetto.addEventListener('click', (e) => { if (e.isTrusted) api.lucchetto(); });
  menuDi(lucchetto, { lucchetto: true });
  fondo.append(piu, lucchetto);
  let firmaLucchetto = '';
  function disegnaLucchetto(s) {
    const b = s.bloccata === true;
    const f = `${b}|${s.tastoLucchetto || ''}`;
    if (f === firmaLucchetto) return;
    firmaLucchetto = f;
    const nome = b ? 'Sblocca' : 'Tieni aperta';
    lucchetto.setAttribute('aria-label', nome);
    lucchetto.dataset.sugg = s.tastoLucchetto ? `${nome} (${s.tastoLucchetto})` : nome;
    lucchetto.setAttribute('aria-pressed', b ? 'true' : 'false');
    lucchetto.innerHTML = svg(b ? 'lock' : 'lockOpen', 18);
    // Il clic ha cambiato cosa fa: il puntatore ancora sopra lo legge subito.
    if (lucchetto.matches(':hover') && !trascina) programmaSuggerimento(lucchetto, { ridetto: true });
  }

  // ── l'elenco di tutte le voci, nella pagina ──────────────────────────────
  const cose = new Map();
  let firmaElenco = '';
  function disegnaElenco(gruppi) {
    piu.setAttribute('aria-expanded', gruppi ? 'true' : 'false');
    elenco.hidden = !gruppi;
    if (!gruppi) { firmaElenco = ''; cose.clear(); elenco.replaceChildren(); return; }
    const nuova = gruppi.map((g) => `${g.nome}:${g.voci.map((v) => v.id).join(',')}`).join('|');
    const tutte = gruppi.flatMap((g) => g.voci);
    if (nuova !== firmaElenco) {
      firmaElenco = nuova;
      for (const it of tutte) if (!cose.has(it.id)) cose.set(it.id, nuovaVoce(it, true));
      componi(elenco, gruppi.map((g) => {
        const s = document.createElement('section');
        const h = document.createElement('h2');
        h.className = 'ev-titolo';
        h.textContent = g.nome;
        const gr = document.createElement('div');
        gr.className = 'griglia ev-griglia';
        gr.append(...g.voci.map((it) => cose.get(it.id)));
        s.append(h, gr);
        return s;
      }));
    }
    for (const it of tutte) aspetto(cose.get(it.id), it);
  }

  // ── tastiera ─────────────────────────────────────────────────────────────
  const daScorrere = () => [...pannello.querySelectorAll('.ico:not(.nascosta)')];
  pannello.addEventListener('keydown', (e) => {
    const lista = daScorrere();
    const i = lista.indexOf(document.activeElement);
    let j = -1;
    if (e.key === 'ArrowDown') j = i < 0 ? 0 : Math.min(lista.length - 1, i + 1);
    else if (e.key === 'ArrowUp') j = i < 0 ? 0 : Math.max(0, i - 1);
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = lista.length - 1;
    if (j < 0) return;
    e.preventDefault();
    lista[j].focus();
  });
  // Nell'elenco su e giù vanno alla riga dopo, nella colonna più vicina.
  elenco.addEventListener('keydown', (e) => {
    const lista = [...elenco.querySelectorAll('.cosa')];
    const i = lista.indexOf(document.activeElement);
    if (i < 0) return;
    let j = -1;
    if (e.key === 'ArrowRight') j = Math.min(lista.length - 1, i + 1);
    else if (e.key === 'ArrowLeft') j = Math.max(0, i - 1);
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const giu = e.key === 'ArrowDown';
      const q = lista[i];
      const righe = lista.filter((b) => (giu ? b.offsetTop > q.offsetTop : b.offsetTop < q.offsetTop));
      if (righe.length) {
        const riga = giu ? righe[0].offsetTop : righe[righe.length - 1].offsetTop;
        const vicina = righe.filter((b) => b.offsetTop === riga).sort((a, b) => Math.abs(a.offsetLeft - q.offsetLeft) - Math.abs(b.offsetLeft - q.offsetLeft))[0];
        j = lista.indexOf(vicina);
      }
    }
    if (j < 0) return;
    e.preventDefault();
    lista[j].focus();
  });

  // ── trascinare: si riordina, e fra la barra e l'elenco si mette e si toglie ──
  const segno = document.createElement('div');
  segno.className = 'segno';

  function mostraSegno(y, id) {
    const d = window.SN_POSTO_IN_BARRA.posto(misure(), y, id);
    const nodi = inVista();
    const davanti = nodi[d.indice];
    const sopra = nodi.slice(0, d.indice).reverse().find((el) => el !== spazio && el.dataset.id !== id);
    const riga = davanti && davanti !== spazio ? davanti.offsetTop - 2 : sopra ? sopra.offsetTop + sopra.offsetHeight : 0;
    segno.style.top = `${Math.max(0, Math.min(nav.clientHeight - 2, riga))}px`;
    if (segno.parentNode !== nav) nav.append(segno);
    return d;
  }

  function iniziaTrascina(e, b) {
    if (!e.isTrusted || e.button !== 0) return;
    const partenza = { x: e.clientX, y: e.clientY };
    const id = b.dataset.id;
    const dallElenco = b.classList.contains('cosa');
    const inBarra = () => (voci.has(id) ? voci.get(id) : null);
    let fantasma = null;
    // Dove cadrebbe adesso: un posto nella barra, 'secondary' (l'elenco o il «+»), o null.
    let dove = null;
    // Fuori dal pannello, con l'elenco chiuso, l'icona va al menu del tasto destro aperto sulla scheda, che la posa nella
    // sua fila (#1434).
    let fuori = false;
    let raf = 0;
    let ultimo = null;
    try { b.setPointerCapture(e.pointerId); } catch (_) {}

    const muovi = (ev) => {
      if (!ev.isTrusted) return;
      if (!trascina) {
        if (Math.hypot(ev.clientX - partenza.x, ev.clientY - partenza.y) < SOGLIA_TRASCINA) return;
        trascina = { id };
        nascondiSuggerimento();
        b.classList.add('trascinata');
        const r = b.getBoundingClientRect();
        fantasma = b.cloneNode(true);
        fantasma.classList.remove('trascinata', 'punto');
        fantasma.classList.add('fantasma');
        const [largo, alto] = dallElenco ? [42, 38] : [r.width, r.height];
        fantasma.style.width = `${largo}px`;
        fantasma.mezzo = { x: largo / 2, y: alto / 2 };
        document.body.append(fantasma);
      }
      ev.preventDefault();
      fantasma.style.left = `${ev.clientX - fantasma.mezzo.x}px`;
      fantasma.style.top = `${ev.clientY - fantasma.mezzo.y}px`;
      const nellaColonna = ev.clientX <= pannello.getBoundingClientRect().right;
      const sulPiu = nellaColonna && ev.clientY >= piu.getBoundingClientRect().top;
      const esce = !nellaColonna && !stato.elenco;
      if (nellaColonna && !sulPiu) dove = mostraSegno(ev.clientY, id);
      else { segno.remove(); dove = esce ? null : { target: 'secondary', beforeId: null }; }
      piu.classList.toggle('mira', sulPiu && !!inBarra());
      fantasma.classList.toggle('fuori', esce);
      if (esce || fuori) {
        ultimo = { fase: esce ? 'muovi' : 'annulla', id, x: Math.round(ev.clientX), y: Math.round(ev.clientY) };
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (ultimo) api.trascinaFuori(ultimo); ultimo = null; });
      }
      fuori = esce;
    };

    const fine = (ev, annullato) => {
      b.removeEventListener('pointermove', muovi);
      b.removeEventListener('pointerup', su);
      b.removeEventListener('pointercancel', annulla);
      window.removeEventListener('keydown', esc, true);
      try { b.releasePointerCapture(e.pointerId); } catch (_) {}
      if (!trascina) return;
      if (raf) { cancelAnimationFrame(raf); raf = 0; ultimo = null; }
      segno.remove();
      piu.classList.remove('mira');
      if (fantasma) { fantasma.remove(); fantasma = null; }
      b.classList.remove('trascinata');
      trascina = null;
      const x = Math.round(ev.clientX || 0);
      const y = Math.round(ev.clientY || 0);
      if (annullato) {
        if (fuori) api.trascinaFuori({ fase: 'annulla', id, x, y });
        api.annullato({ id });
      } else if (dove) {
        const q = inBarra();
        const ordine = (stato.icone || []).filter((i) => i.zona === dove.target).map((i) => i.id);
        const dopo = ordine[ordine.indexOf(id) + 1] || null;
        const giaLi = dove.target === 'secondary' ? !q : ordine.includes(id) && (dove.beforeId === id || dove.beforeId === dopo);
        if (!giaLi) api.posa({ id, target: dove.target, beforeId: dove.beforeId });
      } else if (!dallElenco) {
        // Il menu aperto la prende, o il main la conta come lasciata nel vuoto.
        api.trascinaFuori({ fase: 'rilascia', id, x, y });
      }
      // Il clic che segue il rilascio non è un clic sull'icona.
      const ingoia = (ce) => { ce.stopPropagation(); ce.preventDefault(); };
      window.addEventListener('click', ingoia, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', ingoia, true), 50);
      // Lo stato arrivato durante il gesto aspettava: ridisegnare avrebbe tolto il nodo sotto il puntatore.
      disegna();
      if (!pannello.matches(':hover')) api.fuori();
    };
    const su = (ev) => { if (ev.isTrusted) fine(ev, false); };
    const annulla = (ev) => fine(ev, true);
    const esc = (ev) => { if (ev.key === 'Escape') fine(ev, true); };
    b.addEventListener('pointermove', muovi);
    b.addEventListener('pointerup', su);
    b.addEventListener('pointercancel', annulla);
    window.addEventListener('keydown', esc, true);
  }

  api.onErrore(() => SN_MOTO.errore());

  // ── lo stato dal main ────────────────────────────────────────────────────
  function disegna() {
    if (trascina) return;
    disegnaBarra(Array.isArray(stato.icone) ? stato.icone : [], eraAperta && !!stato.aperta);
    disegnaElenco(Array.isArray(stato.elenco) ? stato.elenco : null);
    riquadro.stato(stato.riquadro);
    posaRiquadro();
  }
  // Accanto alla sua voce, o al «+» se in barra non si vede.
  function posaRiquadro() {
    if (!stato.riquadro) return;
    const q = stato.riquadro.quale;
    riquadro.posa((voci.has(q) && !nascosta(q) ? voci.get(q) : piu).getBoundingClientRect().top);
  }
  window.addEventListener('resize', posaRiquadro);

  api.onStato((s) => {
    const eraElenco = !!stato.elenco;
    stato = s || { aperta: false, icone: [] };
    applicaTema(stato.tema);
    root.classList.toggle('aperta', !!stato.aperta);
    // Bloccata accanto alla pagina: una colonna della finestra, non una carta sopra la pagina.
    root.classList.toggle('accanto', !!stato.spinge);
    disegnaLucchetto(stato);
    if (!stato.aperta && eraAperta) nascondiSuggerimento();
    disegna();
    // Un'icona trascinata dalla fila del tasto destro (#1434): dove cadrebbe.
    if (!trascina) { if (stato.trascinamento && stato.mira) mostraSegno(stato.mira.y, stato.trascinamento); else segno.remove(); }
    carta.stato(stato);
    if (stato.fuoco) {
      const primo = stato.riquadro ? riquadro.primo() : stato.elenco ? elenco.querySelector('.cosa') : eraElenco ? piu : daScorrere().find((b) => b.getAttribute('aria-disabled') !== 'true');
      if (primo) primo.focus();
    }
    eraAperta = !!stato.aperta;
  });
  api.pronta();
})();
