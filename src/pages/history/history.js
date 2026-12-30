// Pagina cronologia AI: lista, ricerca, filtro per tipo, cancellazione.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const Storage = window.SN_STORAGE;
  const Const = window.SN_CONST;

  function $(id) { return document.getElementById(id); }

  let items = [];

  async function load() {
    const settings = await Storage.getSettings();
    window.SN_PAGE_THEME = settings.theme;
    window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);

    document.title = I18n.t('history_title');
    $('title').textContent = I18n.t('history_title');
    $('search').placeholder = I18n.t('history_search_placeholder');
    $('clear').textContent = I18n.t('history_clear');
    $('empty').textContent = I18n.t('history_empty');

    await leggi();
    // Ricaricata col dettaglio aperto, la pagina lo riapre.
    const id = idDallIndirizzo();
    if (id) mostraDettaglio(id, false);
  }

  async function leggi() {
    const r = await chrome.runtime.sendMessage({ type: MSG.GET_HISTORY });
    items = r?.items || [];
    dettagli.clear();
    buildFilterOptions();
    render();
    preparaRicerca();
  }

  // La prima lettera della ricerca non deve comporre il testo di migliaia di voci: lo si fa mentre la pagina è ferma.
  function preparaRicerca() {
    if (typeof requestIdleCallback !== 'function') return;
    const lista = items;
    let i = 0;
    const passo = (scadenza) => {
      while (i < lista.length && scadenza.timeRemaining() > 1) { if (lista[i]) haystackOf(lista[i]); i++; }
      if (i < lista.length && lista === items) requestIdleCallback(passo);
    };
    requestIdleCallback(passo);
  }
  // Un backup importato in un'altra scheda porta voci sue: compaiono senza riaprire la pagina (#1256).
  try {
    chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === MSG.DATI_IMPORTATI) leggi().catch(() => {}); });
  } catch (_) {}

  // Il menu "filtra per tipo" elenca solo i tipi presenti, e per ETICHETTA, non
  // per codice: più codici interni portano lo stesso nome (#481), e la voce deve
  // tenere tutte le righe che mostrano quel nome.
  function buildFilterOptions() {
    const sel = $('filter');
    const current = sel.value;
    const seen = new Set();
    for (const it of items) {
      if (it && it.action) seen.add(formatActionLabel(it.action));
    }
    seen.delete('');
    const labels = [...seen].sort((x, y) => x.localeCompare(y, 'it'));

    sel.innerHTML = '';
    const all = document.createElement('option');
    all.value = '';
    all.textContent = I18n.t('history_filter_all');
    sel.appendChild(all);
    for (const label of labels) {
      const opt = document.createElement('option');
      opt.value = label;
      opt.textContent = label;
      sel.appendChild(opt);
    }
    sel.value = seen.has(current) ? current : '';
  }

  function render() {
    const q = ($('search').value || '').trim().toLowerCase();
    const filter = $('filter').value;
    const list = $('list');
    list.innerHTML = '';

    let filtered = items;
    if (filter) filtered = filtered.filter((it) => it && it.action && formatActionLabel(it.action) === filter);
    if (q) {
      filtered = filtered.filter((it) => {
        // Cerca SOLO sui testi che la voce mostra davvero — non su
        // JSON.stringify(it.input), che infilava nell'ago i NOMI dei campi
        // interni del payload (selection, userMessage, title, url…) e la
        // punteggiatura JSON, facendo "trovare" parole che l'utente non vede
        // da nessuna parte. Qui usiamo l'input formattato come in lista,
        // l'etichetta dell'azione, il modello, l'output e l'origine.
        return haystackOf(it).includes(q);
      });
    }

    shown = filtered;
    drawn = 0;
    if (!filtered.length) {
      showEmpty();
      return;
    }
    $('empty').hidden = true;
    drawMore();
  }

  // Distingui "cronologia realmente vuota" da "nessun risultato per la
  // ricerca/filtro": mostrare il testo di vuoto assoluto durante una
  // ricerca fa credere che la cronologia sia stata cancellata.
  function showEmpty() {
    const q = ($('search').value || '').trim();
    const empty = $('empty');
    if (fondo) fondo.hidden = true;
    empty.hidden = true;
    if (aperta) return;
    if (items.length && q) empty.textContent = I18n.t('history_no_results');
    else if (items.length && $('filter').value) empty.textContent = I18n.t('history_no_results_filter');
    else empty.textContent = I18n.t('history_empty');
    empty.hidden = false;
  }

  // La cronologia non ha tetto (#1065): disegnarla tutta a ogni apertura e a ogni lettera della ricerca
  // blocca la pagina per secondi con qualche migliaio di voci. Si disegna un lotto, il resto mentre si scorre.
  const LOTTO = 100;
  let shown = [];
  let drawn = 0;
  let fondo = null;

  function drawMore() {
    const frag = document.createDocumentFragment();
    const fine = Math.min(shown.length, drawn + LOTTO);
    for (; drawn < fine; drawn++) frag.appendChild(renderItem(shown[drawn]));
    $('list').appendChild(frag);
    if (!fondo) return;
    fondo.hidden = drawn >= shown.length || !!aperta;
    // Una finestra alta può avere il fondo ancora in vista dopo il lotto: l'osservatore non riscatta da solo.
    if (!fondo.hidden) { osservatore.unobserve(fondo); osservatore.observe(fondo); }
  }

  const osservatore = new IntersectionObserver((voci) => {
    if (voci.some((v) => v.isIntersecting) && drawn < shown.length) drawMore();
  }, { rootMargin: '1200px 0px' });

  // Il testo in cui cerca una voce si compone una volta sola, non a ogni lettera per ogni voce.
  const haystacks = new WeakMap();
  function haystackOf(it) {
    let h = haystacks.get(it);
    if (h === undefined) {
      h = [
        formatActionLabel(it.action),
        formatInput(it.input),
        it.output || '',
        it.origin || '',
        it.model || '',
        // Quello che la riga mostra si deve poter cercare: l'host che ha servito e il segno di fornitore non ammesso.
        it.servedBy || '',
        it.policyViolation ? I18n.t('history_policy_violation') : '',
      ].join(' ').toLowerCase();
      haystacks.set(it, h);
    }
    return h;
  }

  function renderItem(it) {
    const wrap = document.createElement('div');
    wrap.className = 'sn-history-item';

    const meta = document.createElement('div');
    meta.className = 'sn-history-meta';
    const left = document.createElement('span');
    // Chi ha davvero servito la risposta: rende verificabile la politica sui fornitori.
    const via = it.servedBy ? ` • via ${it.servedBy}` : '';
    left.textContent = `${formatActionLabel(it.action)} • ${it.model || ''}${via} • ${formatDate(it.timestamp)}`;
    meta.appendChild(left);
    // Servita da un fornitore non ammesso: la voce lo dice, non solo il log.
    if (it.policyViolation) {
      const warn = document.createElement('span');
      warn.className = 'sn-history-policy-warn';
      warn.textContent = I18n.t('history_policy_violation');
      warn.title = I18n.t('history_policy_violation_title');
      left.appendChild(warn);
    }
    const right = document.createElement('span');
    right.className = 'sn-history-meta-right';
    // Quanta parte del prompt il fornitore ha riusato: è il modo di vedere se tenere le
    // istruzioni fisse in testa funziona — se resta a zero, non funziona.
    const inTok = Number(it.usage?.promptTokens) || 0;
    if (inTok > 0) {
      const reused = Number(it.usage?.cachedPromptTokens) || 0;
      const pct = Math.round((reused / inTok) * 100);
      const chip = document.createElement('span');
      chip.className = 'sn-history-reuse';
      chip.textContent = I18n.t('history_reuse', String(pct));
      // Le scritture le riportano i modelli coi punti di cache espliciti: dicono che la richiesta dopo potrà riusare.
      const written = Number(it.usage?.cacheWriteTokens) || 0;
      chip.title = (reused > 0
        ? I18n.t('history_reuse_title', formatTokens(reused), formatTokens(inTok))
        : I18n.t('history_reuse_none_title', formatTokens(inTok)))
        + (written > 0 ? ` ${I18n.t('history_cache_written', formatTokens(written))}` : '');
      right.appendChild(chip);
    }
    // Tempi del turno: inizio del ragionamento, prima parola (o prima azione nominata), fine.
    // Solo per le richieste in diretta che li hanno misurati.
    const tm = it.timing;
    if (tm && Number(tm.totalMs) > 0) {
      const fmt = (ms) => (ms == null ? '—' : window.SN_NUMERI.secondi(ms));
      const first = tm.firstTextMs != null ? tm.firstTextMs : tm.firstToolMs;
      const chip = document.createElement('span');
      chip.className = 'sn-history-timing';
      // L'attesa prima della richiesta (stato del computer, limite della settimana) la vive chi aspetta: compare per prima (#1097.1).
      const prima = tm.preparazioneMs != null;
      chip.textContent = (prima ? I18n.t('history_timing_prep', fmt(tm.preparazioneMs)) : '')
        + I18n.t('history_timing', fmt(tm.firstReasoningMs), fmt(first), fmt(tm.totalMs));
      chip.title = I18n.t('history_timing_title')
        + (prima ? `\n${I18n.t('history_timing_prep_title', fmt(tm.preparazioneMs), fmt(tm.sistemaMs), fmt(tm.saldoMs))}` : '');
      right.appendChild(chip);
    }

    const cost = document.createElement('span');
    cost.textContent = it.costEur ? window.SN_NUMERI.euro(it.costEur, 4) : '—';
    right.appendChild(cost);

    // Compare all'hover per non appesantire la lista.
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'sn-history-remove';
    remove.textContent = I18n.t('history_remove');
    remove.title = I18n.t('history_remove_title');
    remove.addEventListener('click', (e) => {
      e.stopPropagation();
      rimuovi(it);
    });
    right.appendChild(remove);
    nodi.set(it, wrap);

    // Clic: il dettaglio con la conversazione intera (#847). Passandoci sopra lo si chiede già: è una lettura del disco.
    wrap.tabIndex = 0;
    wrap.draggable = true;
    // Sul testo il gesto seleziona, come su ogni pagina; si trascina dalla riga in cima o dai bordi. Va deciso prima
    // della pressione (nel mousedown arriva tardi), e il clic che chiude una selezione non apre il dettaglio.
    wrap.addEventListener('mouseover', (e) => {
      if (e.buttons) return;
      wrap.draggable = !(e.target.closest && e.target.closest('.sn-history-input, .sn-history-output, .sn-muted'));
    });
    wrap.addEventListener('click', () => { if (!selezioneSotto(wrap)) apriDettaglio(it.id); });
    wrap.addEventListener('mouseenter', () => { chiediDettaglio(it.id); });
    wrap.addEventListener('contextmenu', (e) => menuVoce(e, it, e.clientX, e.clientY, wrap));
    wrap.addEventListener('keydown', (e) => {
      if (e.target !== wrap) return;
      if (e.key === 'Enter') { e.preventDefault(); apriDettaglio(it.id); }
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        const r = wrap.getBoundingClientRect();
        menuVoce(e, it, r.left, r.bottom, wrap);
      }
    });
    wrap.addEventListener('dragstart', (e) => trascina(e, it));

    meta.appendChild(right);
    wrap.appendChild(meta);

    if (it.input) {
      const inp = document.createElement('div');
      inp.className = 'sn-history-input';
      inp.textContent = formatInput(it.input);
      wrap.appendChild(inp);
    }

    const out = document.createElement('div');
    out.className = 'sn-history-output';
    out.textContent = it.output || '';
    wrap.appendChild(out);

    if (it.origin) {
      const origin = document.createElement('div');
      origin.className = 'sn-muted';
      origin.style.marginTop = '6px';
      origin.style.fontSize = '11px';
      origin.textContent = it.origin;
      wrap.appendChild(origin);
    }
    return wrap;
  }

  const nodi = new WeakMap(); // voce → il suo nodo nell'elenco

  // Una voce tolta (dall'elenco o dal dettaglio): sparisce dove si vede, senza ridisegnare il resto.
  // Non torna più: si chiede prima (#2556). Vero se è andata via.
  async function rimuovi(it) {
    const ok = await window.SN_CONFIRM_UI.confirm({
      title: I18n.t('history_remove_confirm_title'), text: I18n.t('history_remove_confirm'), okLabel: I18n.t('history_remove'),
    });
    if (ok !== true) return false;
    const r = await chrome.runtime.sendMessage({ type: MSG.REMOVE_HISTORY_ENTRY, id: it.id });
    dettagli.delete(it.id);
    items = r?.items || items.filter((x) => x.id !== it.id);
    preparaRicerca();
    // Un tipo d'azione può essere scomparso del tutto: riallinea il filtro.
    const prima = $('filter').value;
    buildFilterOptions();
    if ($('filter').value !== prima) { render(); return true; }
    // Ridisegnare da capo riporterebbe in cima chi ha scorso fino a questa voce: si toglie solo lei.
    const i = shown.findIndex((x) => x.id === it.id);
    const nodo = i >= 0 ? nodi.get(shown[i]) : null;
    if (i >= 0) { shown = shown.filter((x) => x.id !== it.id); if (i < drawn) drawn--; }
    if (nodo) nodo.remove();
    if (!shown.length && !aperta) showEmpty();
    return true;
  }

  // ── Il dettaglio di una voce (#847) ─────────────────────────────────────
  // Si legge dal disco: l'elenco ha solo un estratto dell'ingresso. Chi lo chiede passando sopra lo trova già pronto;
  // una lettura che non torna si dice, con Riprova, e non resta in memoria.
  const ATTESA_MAX = 10000;
  const dettagli = new Map(); // id → { quando, risposta: Promise }
  function chiediDettaglio(id, { nuova = false } = {}) {
    const c = dettagli.get(id);
    if (c && !nuova && Date.now() - c.quando < 20000) return c.risposta;
    const risposta = Promise.race([
      Promise.resolve(chrome.runtime.sendMessage({ type: MSG.GET_HISTORY_ENTRY, id })),
      new Promise((ok) => setTimeout(() => ok({ ok: false, error: 'timeout' }), ATTESA_MAX)),
    ]).catch(() => ({ ok: false })).then((r) => {
      if (!r || !r.ok) dettagli.delete(id);
      return r || { ok: false };
    });
    dettagli.set(id, { quando: Date.now(), risposta });
    return risposta;
  }

  let aperta = null; // { id, scorrimento, spinto }
  const idDallIndirizzo = () => { const m = /^#voce=(.+)$/.exec(location.hash); return m ? decodeURIComponent(m[1]) : null; };

  // L'indirizzo porta la voce aperta: Indietro (tasto, mouse, Alt+←) torna all'elenco come il tasto della pagina.
  function apriDettaglio(id) {
    if (aperta && aperta.id === id) return;
    history.pushState({ voce: id }, '', `#voce=${encodeURIComponent(id)}`);
    mostraDettaglio(id, true);
  }

  function tornaAllElenco() {
    if (aperta && aperta.spinto) history.back();
    else { history.replaceState(null, '', location.pathname + location.search); chiudiDettaglio(); }
  }

  window.addEventListener('popstate', () => {
    const id = idDallIndirizzo();
    if (id) mostraDettaglio(id, false); else chiudiDettaglio();
  });

  async function mostraDettaglio(id, spinto) {
    const scorre = document.scrollingElement || document.documentElement;
    if (!aperta) {
      // La posizione si ritrova sulla voce, non sul numero: le voci fuori schermo hanno un'altezza stimata.
      const vista = shown.find((x) => x.id === id);
      const nodo = vista && nodi.get(vista);
      aperta = { id, scorrimento: scorre.scrollTop, spinto, nodo, alto: nodo && nodo.isConnected ? nodo.getBoundingClientRect().top : null };
      document.querySelector('.sn-toolbar').hidden = true;
      // L'elenco resta impaginato (alto zero): nascosto del tutto perderebbe l'altezza delle voci già viste.
      $('list').classList.add('sn-history-dietro');
      $('list').inert = true;
      $('empty').hidden = true;
      if (fondo) fondo.hidden = true;
    } else {
      aperta.id = id;
    }
    const box = $('dettaglio');
    box.hidden = false;
    scorre.scrollTop = 0;
    const it = items.find((x) => x.id === id) || null;
    disegnaAttesa(box, it, id);
    const r = await chiediDettaglio(id);
    if (!aperta || aperta.id !== id) return;
    if (r && r.ok && r.voce) disegnaDettaglio(box, it, r.voce);
    else disegnaErrore(box, it, id, r && r.error === 'not_found');
  }

  function chiudiDettaglio() {
    if (!aperta) return;
    const { scorrimento, nodo, alto } = aperta;
    aperta = null;
    $('dettaglio').hidden = true;
    $('dettaglio').innerHTML = '';
    document.querySelector('.sn-toolbar').hidden = false;
    $('list').classList.remove('sn-history-dietro');
    $('list').inert = false;
    if (!shown.length) showEmpty();
    else if (fondo) fondo.hidden = drawn >= shown.length;
    const scorre = document.scrollingElement || document.documentElement;
    scorre.scrollTop = scorrimento;
    if (nodo && nodo.isConnected && alto != null) {
      const allinea = () => { scorre.scrollTop += nodo.getBoundingClientRect().top - alto; };
      allinea();
      requestAnimationFrame(allinea);
      nodo.focus({ preventScroll: true });
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && aperta && !e.defaultPrevented) { e.preventDefault(); tornaAllElenco(); }
  });

  // La riga in cima: torna all'elenco, e cosa si sta guardando. Trascinata in una chat porta la conversazione.
  function testata(box, it, voce) {
    const meta = document.createElement('div');
    meta.className = 'sn-history-meta';
    const titolo = document.createElement('span');
    titolo.className = 'sn-history-dettaglio-titolo';
    const indietro = document.createElement('button');
    indietro.type = 'button';
    indietro.className = 'sn-history-back';
    indietro.textContent = '←';
    indietro.title = I18n.t('history_back');
    indietro.setAttribute('aria-label', I18n.t('history_back'));
    indietro.addEventListener('click', tornaAllElenco);
    titolo.appendChild(indietro);
    const t = it || (voce && voce.turni[0]) || null;
    const nome = document.createElement('span');
    nome.textContent = t ? `${formatActionLabel(t.action)} • ${t.model || ''} • ${formatDate(t.timestamp)}` : '';
    titolo.appendChild(nome);
    if (voce) {
      titolo.draggable = true;
      titolo.addEventListener('dragstart', (e) => trascina(e, it, voce));
      titolo.addEventListener('contextmenu', (e) => {
        if (selezioneSotto(titolo)) return;
        apriMenu(e, e.clientX, e.clientY, [{ label: I18n.t('history_copy'), onClick: () => copia(scrittaDi(voce)) }], titolo);
      });
    }
    meta.appendChild(titolo);
    const costo = document.createElement('span');
    const somma = voce ? voce.turni.reduce((n, x) => n + (Number(x.costEur) || 0), 0) : Number(it && it.costEur) || 0;
    costo.textContent = somma ? window.SN_NUMERI.euro(somma, 4) : '—';
    meta.appendChild(costo);
    box.appendChild(meta);
    return indietro;
  }

  function disegnaAttesa(box, it, id) {
    box.innerHTML = '';
    testata(box, it, null).focus({ preventScroll: true });
    const attesa = document.createElement('div');
    attesa.className = 'sn-muted';
    attesa.textContent = I18n.t('history_detail_loading');
    box.appendChild(attesa);
    box.dataset.id = id;
  }

  function disegnaErrore(box, it, id, sparita) {
    box.innerHTML = '';
    testata(box, it, null);
    const riga = document.createElement('div');
    riga.className = 'sn-muted';
    riga.textContent = I18n.t(sparita ? 'history_detail_gone' : 'history_detail_failed');
    box.appendChild(riga);
    if (sparita) return;
    const riprova = document.createElement('button');
    riprova.type = 'button';
    riprova.className = 'sn-btn sn-btn-secondary';
    riprova.style.marginTop = '10px';
    riprova.textContent = I18n.t('history_detail_retry');
    riprova.addEventListener('click', () => { chiediDettaglio(id, { nuova: true }); mostraDettaglio(id, aperta ? aperta.spinto : false); });
    box.appendChild(riprova);
  }

  function disegnaDettaglio(box, it, voce) {
    box.innerHTML = '';
    const indietro = testata(box, it, voce);
    const primo = voce.turni[0] || {};
    const inizio = document.createElement('div');
    if (primo.selezione) inizio.appendChild(fraseCon(primo.selezione, primo.frase));
    else {
      const testo = [primo.seguito ? '' : primo.domanda, primo.title, primo.url].filter(Boolean).join('\n');
      if (testo) {
        const inp = document.createElement('div');
        inp.className = 'sn-history-input';
        inp.textContent = testo;
        inizio.appendChild(inp);
      }
    }
    box.appendChild(inizio);
    let cercata = null;
    for (const t of voce.turni) {
      const turno = document.createElement('div');
      turno.className = 'sn-history-turno';
      if (t.seguito && t.domanda) {
        const d = document.createElement('div');
        d.className = 'sn-history-domanda';
        d.textContent = t.domanda;
        turno.appendChild(d);
      }
      const out = document.createElement('div');
      out.className = 'sn-history-output';
      out.textContent = t.output || '';
      turno.appendChild(out);
      turno.addEventListener('contextmenu', (e) => menuTurno(e, t, voce, turno));
      box.appendChild(turno);
      if (t.id === voce.id) cercata = turno;
    }
    if (primo.origin) {
      const origine = document.createElement('div');
      origine.className = 'sn-muted';
      origine.style.fontSize = '11px';
      origine.textContent = primo.origin;
      box.appendChild(origine);
    }
    // Aperta da una domanda a metà conversazione: la si mostra, con quello che c'era prima sopra.
    if (cercata && cercata !== box.querySelector('.sn-history-turno')) cercata.scrollIntoView({ block: 'start' });
    indietro.focus({ preventScroll: true });
  }

  // Il testo selezionato dentro la frase che lo conteneva, segnato; se la frase non lo contiene, l'uno sotto l'altra.
  function fraseCon(selezione, frase) {
    const q = document.createElement('blockquote');
    q.className = 'sn-history-frase';
    const segno = (s) => { const m = document.createElement('mark'); m.textContent = s; return m; };
    const fr = frase && frase !== selezione ? frase : '';
    const i = fr ? fr.indexOf(selezione) : -1;
    if (i >= 0) q.append(fr.slice(0, i), segno(selezione), fr.slice(i + selezione.length));
    else {
      q.append(segno(selezione));
      if (fr) q.append('\n\n', fr);
    }
    return q;
  }

  // ── Tasto destro e trascinamento ────────────────────────────────────────
  const scritta = (t) => [t.selezione, t.frase && t.frase !== t.selezione ? t.frase : '', t.seguito ? t.domanda : (t.selezione ? '' : t.domanda), t.output]
    .filter(Boolean).join('\n\n');
  const scrittaDi = (voce) => voce.turni.map(scritta).join('\n\n');
  const scrittaLeggera = (it) => [formatInput(it.input || {}), it.output || ''].filter(Boolean).join('\n\n');

  function copia(testo) {
    try { navigator.clipboard.writeText(testo); } catch (_) {}
  }

  // Con del testo selezionato sotto il puntatore il tasto destro resta quello di Filo per il testo.
  function selezioneSotto(nodo) {
    const s = window.getSelection();
    return !!(s && !s.isCollapsed && String(s).trim() && nodo.contains(s.anchorNode));
  }

  function apriMenu(e, x, y, voci, elemento) {
    const I = window.SN_MENU_ICONS;
    if (!I || !I.apriVoci) return;
    e.preventDefault();
    I.apriVoci({ x, y, voci, elemento });
  }

  function menuVoce(e, it, x, y, nodo) {
    if (selezioneSotto(nodo)) return;
    apriMenu(e, x, y, [
      { label: I18n.t('history_open'), onClick: () => apriDettaglio(it.id) },
      { label: I18n.t('history_copy'), onClick: async () => {
        const r = await chiediDettaglio(it.id);
        copia(r && r.ok && r.voce ? scrittaDi(r.voce) : scrittaLeggera(it));
      } },
      { label: I18n.t('history_remove'), onClick: () => rimuovi(it) },
    ], nodo);
  }

  function menuTurno(e, t, voce, nodo) {
    if (selezioneSotto(nodo)) return;
    apriMenu(e, e.clientX, e.clientY, [
      { label: I18n.t('history_copy'), onClick: () => copia(scritta(t)) },
      { label: I18n.t('history_remove'), onClick: async () => {
        if (!(await rimuovi(items.find((x) => x.id === t.id) || { id: t.id }))) return;
        const resto = voce.turni.filter((x) => x.id !== t.id);
        if (!resto.length) { tornaAllElenco(); return; }
        // Il dettaglio resta aperto sui turni rimasti.
        voce.turni = resto;
        if (voce.id === t.id) voce.id = resto[0].id;
        disegnaDettaglio($('dettaglio'), items.find((x) => x.id === voce.id) || null, voce);
      } },
    ], nodo);
  }

  // In una chat di Filo arriva col nome in grassetto e il contenuto all'hover (filo_design § drag).
  function trascina(e, it, voce = null) {
    if (!e.dataTransfer) return;
    const base = voce ? voce.turni[0] || {} : null;
    const etichetta = formatActionLabel((base || it || {}).action);
    const cosa = truncate(base ? (base.selezione || base.domanda || base.title || '') : formatInput((it && it.input) || {}), 60);
    const rif = { titolo: cosa ? `${etichetta}: ${cosa}` : etichetta, testo: voce ? scrittaDi(voce) : scrittaLeggera(it) };
    window.SN_TRASCINO_INTERNO?.parte(e.dataTransfer, 'riferimento', rif);
    e.dataTransfer.setData('text/plain', `${rif.titolo}\n\n${rif.testo}`);
    e.dataTransfer.effectAllowed = 'copy';
  }

  function formatActionLabel(a) {
    return Const.actionLabel(a);
  }

  function formatInput(input) {
    if (typeof input === 'string') return truncate(input, 400);
    const sel = input.selection || input.userMessage || input.title || input.url || '';
    return truncate(sel, 400);
  }

  function truncate(s, n) {
    if (!s) return '';
    s = String(s);
    return s.length > n ? s.slice(0, n) + '…' : s;
  }

  function formatDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('it-IT');
  }

  function formatTokens(n) {
    return Number(n || 0).toLocaleString('it-IT', { useGrouping: true });
  }

  document.addEventListener('DOMContentLoaded', () => {
    fondo = document.createElement('div');
    fondo.className = 'sn-history-fondo';
    fondo.hidden = true;
    fondo.style.height = '1px';
    $('list').after(fondo);
    osservatore.observe(fondo);
    load();
    $('search').addEventListener('input', render);
    $('filter').addEventListener('change', render);
    $('clear').addEventListener('click', async () => {
      const text = I18n.t('history_clear_confirm');
      const ok = window.SN_CONFIRM_UI
        ? await window.SN_CONFIRM_UI.confirm({ title: I18n.t('history_clear'), text, okLabel: I18n.t('history_clear') })
        : window.confirm(text); // fallback se il modulo non è caricato
      if (!ok) return;
      await chrome.runtime.sendMessage({ type: MSG.CLEAR_HISTORY });
      items = [];
      // Svuotando la cronologia spariscono tutti i tipi: riallinea il menu, o resterebbero
      // opzioni per dati che non esistono più.
      buildFilterOptions();
      render();
    });
    $('openArchive').addEventListener('click', () => {
      chrome.tabs.create({ url: 'filo://quaderno/quaderno.html' });
    });
    $('openHome').addEventListener('click', () => {
      // #252 — indirizzo canonico: una sola scheda per "Aperti per dopo".
      chrome.tabs.create({ url: 'filo://home/home.html' });
    });
    $('openOptions').addEventListener('click', () => chrome.runtime.openOptionsPage());
  });
})();
