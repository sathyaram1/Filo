// La pagina della vista codice dell'Editor (#1435): un file del computer aperto, salvato da solo sul suo percorso,
// col nome in alto, gli strumenti a destra e l'Aiuto. La vista: codice-vista.js; gli strumenti: codice-pannello.js;
// il disco lo tocca solo il main (src/main/services/fileCodice.js).

(function () {
  'use strict';

  const MSG = window.SN_MSG.MSG;
  const L = window.SN_LINGUAGGI_CODICE;
  const V = window.SN_VISTA_CODICE;
  const TASTI = window.SN_TASTI;
  const ICONS = window.SN_ICONS || {};
  const icona = (n, s = 14) => (ICONS[n] ? ICONS[n](s) : '');
  const ATTESA_SALVA_MS = 300;
  const GUARDA_DISCO_MS = 2000;
  const SELEZIONE_MAX = 100_000;

  const area = document.getElementById('codice');
  const docSwitch = document.getElementById('docSwitch');
  const docTitle = document.getElementById('docTitle');
  const docPop = document.getElementById('docPop');
  const saveState = document.getElementById('saveState');
  const avvisoSalva = document.getElementById('avvisoSalva');
  const toasts = document.getElementById('toasts');

  const id = (() => { try { return new URLSearchParams(location.search).get('f') || ''; } catch (_) { return ''; } })();
  const manda = (msg) => {
    try { return Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => null); } catch (_) { return Promise.resolve(null); }
  };
  const urlDi = (fid) => `codice.html?f=${encodeURIComponent(fid)}`;

  // Lo stato del file aperto: lo possiede questa pagina, gli strumenti lo chiedono con file().
  const file = {
    id, nome: '', percorso: '', formato: null, codice: true,
    linguaRiconosciuta: 'testo', linguaScelta: '', rientroRiconosciuto: '  ', rientroScelto: '', comando: '', comandoAMano: true,
  };
  let vista = null;
  let pannello = null;
  let salvato = '';        // il testo che il disco ha adesso, per quanto ne sa la pagina
  let mtimeNoto = 0;
  let timer = 0;
  let salvando = null;
  let fallito = null;
  let selezioneLetta = null;

  // ── scelte del file, ricordate per file e intere ─────────────────────────
  const CHIAVE_SCELTE = `filo.codice.scelte.${id}`;
  const CHIAVE_SOSPESO = `filo.codice.sospeso.${id}`;
  function leggiScelte() { try { return JSON.parse(localStorage.getItem(CHIAVE_SCELTE) || '{}') || {}; } catch (_) { return {}; } }
  function scriviScelte(s) { try { localStorage.setItem(CHIAVE_SCELTE, JSON.stringify(s)); } catch (_) {} }
  const linguaAttiva = () => file.linguaScelta || file.linguaRiconosciuta;
  const rientroAttivo = () => {
    const r = file.rientroScelto;
    return r === 'tab' ? '\t' : r ? ' '.repeat(Number(r)) : file.rientroRiconosciuto;
  };

  // ── avvisi ────────────────────────────────────────────────────────────────
  function avviso(testo, { annulla = null, durata = 6000 } = {}) {
    const t = document.createElement('div');
    t.className = 'ed-toast';
    t.setAttribute('role', 'status');
    const s = document.createElement('span');
    s.textContent = testo;
    t.appendChild(s);
    if (annulla) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ed-toast-action';
      b.textContent = 'Annulla';
      b.addEventListener('click', (e) => { e.stopPropagation(); chiudi(); try { annulla(); } catch (_) {} });
      t.appendChild(b);
    }
    toasts.appendChild(t);
    while (toasts.children.length > 4) toasts.firstChild.remove();
    requestAnimationFrame(() => t.classList.add('show'));
    let tempo = setTimeout(chiudi, durata);
    t.addEventListener('mouseenter', () => clearTimeout(tempo));
    t.addEventListener('mouseleave', () => { tempo = setTimeout(chiudi, 2500); });
    t.addEventListener('click', chiudi);
    function chiudi() { clearTimeout(tempo); t.classList.remove('show'); setTimeout(() => t.remove(), 250); }
  }

  const FRASI_SALVA = {
    permessi: 'Il sistema non lascia scrivere questo file a Filo.',
    solaLettura: 'Il file è di sola lettura.',
    spazio: 'Il disco è pieno.',
    occupato: 'Il file è bloccato da un altro programma.',
    assente: 'La cartella del file non c\'è più.',
    grande: 'Il file è diventato più grande di quanto l\'Editor salva.',
    ignoto: 'Il file non è più nell\'elenco dell\'Editor: riaprilo.',
  };

  // Come nel foglio: «Salvato» si legge un attimo e se ne va, «Non salvato» resta finché lo è.
  let tempoSalvato = 0;
  function statoSalva(t, sporco = false) {
    clearTimeout(tempoSalvato);
    saveState.textContent = t;
    saveState.classList.toggle('dirty', sporco);
    if (t === 'Salvato') tempoSalvato = setTimeout(() => { if (saveState.textContent === 'Salvato') saveState.textContent = ''; }, 1500);
  }

  // ── salvataggio: da solo, poco dopo l'ultima battitura ────────────────────
  function cambiato() {
    if (!vista) return;
    statoSalva('Non salvato', true);
    clearTimeout(timer);
    timer = setTimeout(salva, ATTESA_SALVA_MS);
    aggiornaElementi();
  }

  async function salva() {
    clearTimeout(timer);
    if (!vista) return true;
    if (salvando) { await salvando; if (vista.valore() === salvato) return true; }
    const testo = vista.valore();
    if (testo === salvato && !fallito) { statoSalva('Salvato'); return true; }
    statoSalva('Salvataggio…', true);
    salvando = manda({ type: MSG.CODICE_SCRIVI, id: file.id, testo, formato: file.formato });
    const r = await salvando;
    salvando = null;
    if (r && r.ok) {
      salvato = testo;
      mtimeNoto = r.mtimeMs;
      file.formato = r.formato || file.formato;
      fallito = null;
      avvisoSalva.hidden = true;
      try { localStorage.removeItem(CHIAVE_SOSPESO); } catch (_) {}
      statoSalva(vista.valore() === salvato ? 'Salvato' : 'Non salvato', vista.valore() !== salvato);
      if (vista.valore() !== salvato) cambiato();
      return true;
    }
    // Il testo resta qui e nella copia in sospeso: si riprova da soli, e alla prossima apertura vince lui.
    fallito = (r && r.motivo) || 'altro';
    try { localStorage.setItem(CHIAVE_SOSPESO, JSON.stringify({ testo, alle: Date.now() })); } catch (_) {}
    statoSalva('Non salvato', true);
    mostraErrore(fallito);
    clearTimeout(timer);
    timer = setTimeout(salva, 10_000);
    return false;
  }

  function mostraErrore(motivo) {
    avvisoSalva.innerHTML = '';
    const s = document.createElement('span');
    s.textContent = `${FRASI_SALVA[motivo] || 'Il file non si è salvato.'} Le modifiche restano qui e riprovo da solo.`;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'Riprova';
    b.addEventListener('click', () => salva());
    avvisoSalva.append(s, b);
    avvisoSalva.hidden = false;
  }

  // ── il file cambiato fuori da Filo ────────────────────────────────────────
  async function guardaDisco() {
    if (!vista || document.hidden || salvando || fallito) return;
    const st = await manda({ type: MSG.CODICE_STATO, id: file.id });
    if (!st || !st.ok || st.mtimeMs === mtimeNoto) return;
    // Con modifiche non ancora salvate vincono quelle: il salvataggio in arrivo riscrive il file.
    if (vista.valore() !== salvato) return;
    const r = await manda({ type: MSG.CODICE_LEGGI, id: file.id });
    if (!r || !r.ok || vista.valore() !== salvato) return;
    mtimeNoto = r.mtimeMs;
    file.formato = r.formato;
    if (r.testo === salvato) return;
    salvato = r.testo;
    vista.sostituisciTutto(r.testo, { tieniFuoco: true });
    statoSalva('Salvato');
    avviso(`«${file.nome}» è cambiato fuori da Filo: qui c'è la versione nuova.`, { annulla: () => vista.annulla() });
  }

  // ── nome, elenco dei file, tasto destro ───────────────────────────────────
  function chiudiPop() {
    docPop.hidden = true;
    docSwitch.setAttribute('aria-expanded', 'false');
  }

  async function apriFile(qui = true) {
    await salva();
    const r = await manda({ type: MSG.CODICE_SCEGLI, qui });
    esitoApertura(r);
  }

  function esitoApertura(r) {
    if (!r || !r.ok) return;
    for (const e of r.errori || []) avviso(e.frase);
    if (r.primo) location.href = urlDi(r.primo);
  }

  function voceMenu(testo, ic, fa) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ed-doc-new';
    b.innerHTML = `${icona(ic)}<span></span>`;
    b.querySelector('span').textContent = testo;
    b.addEventListener('click', () => { chiudiPop(); chiudiMenu(); fa(); });
    return b;
  }

  async function togliDallElenco(fid) {
    const r = await manda({ type: MSG.CODICE_TOGLI, id: fid });
    if (!r || !r.ok) return;
    if (docPop.hidden === false) costruisciPop();
    avviso(`«${r.voce.nome}» è uscito dall'elenco. Il file resta sul computer.`, {
      annulla: async () => { await manda({ type: MSG.CODICE_RIMETTI, voce: r.voce }); if (!docPop.hidden) costruisciPop(); },
    });
  }

  async function costruisciPop() {
    const r = await manda({ type: MSG.CODICE_ELENCO });
    const files = (r && r.ok && r.file) || [];
    docPop.innerHTML = '';
    for (const f of files) {
      const item = document.createElement('div');
      item.className = `ed-doc-item${f.id === file.id ? ' active' : ''}`;
      item.setAttribute('role', 'option');
      item.title = f.percorso;
      const nome = document.createElement('span');
      nome.className = 'ed-doc-item-name';
      nome.textContent = f.nome;
      item.appendChild(nome);
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'ed-doc-act';
      x.title = 'Togli dall\'elenco (il file resta sul computer)';
      x.setAttribute('aria-label', x.title);
      x.innerHTML = icona('close', 14) || '×';
      x.addEventListener('click', (e) => { e.stopPropagation(); togliDallElenco(f.id); });
      item.appendChild(x);
      item.addEventListener('click', () => { if (f.id !== file.id) salva().then(() => { location.href = urlDi(f.id); }); else chiudiPop(); });
      docPop.appendChild(item);
    }
    if (files.length) {
      const sep = document.createElement('div');
      sep.className = 'ed-doc-sep';
      docPop.appendChild(sep);
    }
    docPop.appendChild(voceMenu('Apri un file dal computer…', 'folder', () => apriFile(true)));
    docPop.appendChild(voceMenu('Documenti dell\'Editor', 'fileNew', () => salva().then(() => { location.href = 'editor.html'; })));
  }

  docSwitch.addEventListener('click', () => {
    if (!docPop.hidden) { chiudiPop(); return; }
    costruisciPop().then(() => { docPop.hidden = false; docSwitch.setAttribute('aria-expanded', 'true'); });
  });
  document.addEventListener('mousedown', (e) => {
    if (!docPop.hidden && !e.target.closest('#docbar')) chiudiPop();
    if (menu && !menu.contains(e.target)) chiudiMenu();
  });

  let menu = null;
  function chiudiMenu() { if (menu) { menu.remove(); menu = null; } }
  docSwitch.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!file.percorso) return;
    chiudiPop();
    chiudiMenu();
    menu = document.createElement('div');
    menu.className = 'ed-doc-pop cd-menu';
    menu.setAttribute('role', 'menu');
    menu.style.position = 'fixed';
    menu.style.left = `${e.clientX}px`;
    menu.style.top = `${e.clientY}px`;
    menu.append(
      voceMenu('Mostra nella cartella', 'folder', () => manda({ type: MSG.CODICE_MOSTRA_NELLA_CARTELLA, id: file.id })),
      voceMenu('Copia il percorso', 'copy', () => { navigator.clipboard.writeText(file.percorso).then(() => avviso('Percorso copiato.', { durata: 2500 }), () => {}); }),
      voceMenu('Togli dall\'elenco', 'close', () => togliDallElenco(file.id)),
    );
    document.body.appendChild(menu);
  });

  // ── trascinare un file sulla pagina lo apre ──────────────────────────────
  const conFile = (e) => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files'));
  document.addEventListener('dragover', (e) => {
    if (!conFile(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    document.documentElement.classList.add('cd-rilascio');
  });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.documentElement.classList.remove('cd-rilascio'); });
  document.addEventListener('drop', async (e) => {
    document.documentElement.classList.remove('cd-rilascio');
    if (!conFile(e)) return;
    e.preventDefault();
    const percorsi = [...e.dataTransfer.files].map((f) => { try { return window.filo.percorsoDelFile(f); } catch (_) { return ''; } }).filter(Boolean);
    if (!percorsi.length) return;
    await salva();
    esitoApertura(await manda({ type: MSG.CODICE_APRI_PERCORSI, percorsi, qui: true }));
  });

  // ── tasti ─────────────────────────────────────────────────────────────────
  // Lo strumento chiesto da un tasto entra nel pannello se non c'è (come fa Ctrl+F nel foglio), e prende il fuoco.
  async function strumento(elId) {
    if (!pannello) return;
    if (!pannello.elementi().includes(elId)) await pannello.aggiungi(elId);
    pannello.apri('tasto');
    const h = pannello.host(elId);
    if (h && h._fuoco) requestAnimationFrame(() => h._fuoco());
  }
  document.addEventListener('keydown', (e) => {
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (!mod) return;
    const k = e.key.toLowerCase();
    if (k === 's' && !e.shiftKey) { e.preventDefault(); salva(); } else if (k === 'f' && !e.shiftKey) {
      e.preventDefault();
      strumento('search-replace');
    } else if (k === 'g' && !e.shiftKey) {
      e.preventDefault();
      strumento('posizione');
    } else if (k === 'o' && !e.shiftKey) {
      e.preventDefault();
      apriFile(true);
    }
  });

  window.addEventListener('pagehide', () => {
    if (vista && vista.valore() !== salvato) {
      try { localStorage.setItem(CHIAVE_SOSPESO, JSON.stringify({ testo: vista.valore(), alle: Date.now() })); } catch (_) {}
      salva();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) salva(); else guardaDisco(); });
  window.addEventListener('focus', guardaDisco);

  // ── strumenti del pannello ────────────────────────────────────────────────
  function aggiornaElementi(pos) {
    if (!pannello) return;
    for (const elId of pannello.elementi()) {
      const h = pannello.host(elId);
      if (!h || !h._aggiorna) continue;
      if (elId === 'posizione') h._aggiorna(pos || (vista && vista.posizione()));
      else if (!pos) h._aggiorna();
    }
  }

  function cambiaLingua(v) {
    const s = leggiScelte();
    file.linguaScelta = v && L.lingua(v) ? v : '';
    if (file.linguaScelta) s.lingua = file.linguaScelta; else delete s.lingua;
    if (!s.comando) file.comando = L.comando(linguaAttiva(), file.percorso, piattaforma());
    scriviScelte(s);
    const codice = linguaAttiva() !== 'testo';
    if (codice !== file.codice) {
      // Da testo a codice (o ritorno) cambia la vista intera: a capo, numeri, colori.
      file.codice = codice;
      creaVista(vista.valore());
    } else vista.lingua(linguaAttiva());
    aggiornaElementi();
  }
  function cambiaRientro(v) {
    const s = leggiScelte();
    file.rientroScelto = ['2', '4', '8', 'tab'].includes(v) ? v : '';
    if (file.rientroScelto) s.rientro = file.rientroScelto; else delete s.rientro;
    scriviScelte(s);
    vista.rientro(rientroAttivo());
  }
  // `aMano`: l'ha scritto la persona, non incollato. Resta salvato col comando: riaperto il file, conta ancora (#1909.7).
  function cambiaComando(v, { aMano } = {}) {
    const s = leggiScelte();
    const testo = String(v || '').trim();
    const diSerie = L.comando(linguaAttiva(), file.percorso, piattaforma());
    file.comando = testo || diSerie;
    const suo = !!testo && testo !== diSerie;
    file.comandoAMano = !suo || aMano === true;
    if (suo) s.comando = testo; else delete s.comando;
    if (suo && file.comandoAMano) s.comandoAMano = true; else delete s.comandoAMano;
    scriviScelte(s);
  }
  function piattaforma() {
    const p = String(navigator.platform || '').toLowerCase();
    return p.startsWith('win') ? 'win32' : p.startsWith('mac') ? 'darwin' : 'linux';
  }

  // ── l'Aiuto legge il file e lo cambia ─────────────────────────────────────
  function applica(azioni, perId = '') {
    if (perId && perId !== file.id) return null;
    if (!vista) return 0;
    let toccati = 0;
    const una = (a) => {
      if (!a || typeof a !== 'object') return false;
      const v = vista.valore();
      const testo = (x) => x.replace(/\r\n/g, '\n');
      if (a.op === 'sostituisci' && typeof a.cerca === 'string' && a.cerca && typeof a.con === 'string') {
        const cerca = testo(a.cerca);
        const i = v.indexOf(cerca);
        // Un pezzo che non c'è, o c'è due volte, non dice dove: non si tocca niente.
        if (i < 0 || v.indexOf(cerca, i + 1) >= 0) return false;
        vista.inserisci(testo(a.con), i, i + cerca.length, { tieniFuoco: true });
        return true;
      }
      if (a.op === 'riscrivi' && typeof a.testo === 'string' && a.target === 'all') return vista.sostituisciTutto(testo(a.testo));
      if (a.op === 'riscrivi' && typeof a.testo === 'string' && a.target === 'selection') {
        const s = selezioneLetta;
        if (!s || s.tagliata || v.slice(s.da, s.a) !== s.testo) return false;
        vista.inserisci(testo(a.testo), s.da, s.a, { tieniFuoco: true });
        selezioneLetta = null;
        return true;
      }
      return false;
    };
    vista.insieme(() => {
      for (const a of (Array.isArray(azioni) ? azioni : []).slice(0, 50)) if (una(a)) toccati++;
    });
    if (toccati) avviso('Filo ha cambiato il file.', { annulla: () => vista.annulla() });
    return toccati;
  }

  window.SN_AIUTO_APP = Object.freeze({
    app: 'editor',
    segnaposto: 'Chiedi al file…',
    documento: (prima = null, rifiuto = null, caratteri = 0) => {
      if (!vista) return null;
      const S = window.SN_EDITOR_SUMMARY;
      const testo = vista.valore();
      const letto = prima ? S.rilettoDopoRifiuto(testo, prima, rifiuto, caratteri) : S.testoAlModello(testo);
      if (!letto) return null;
      const sel = vista.selezione();
      selezioneLetta = sel.testo.trim() ? { ...sel, tagliata: sel.testo.length > SELEZIONE_MAX } : null;
      const selezione = !selezioneLetta ? {} : selezioneLetta.tagliata
        ? { selezione: sel.testo.slice(0, SELEZIONE_MAX), selezioneTagliata: true } : { selezione: sel.testo };
      return {
        ...letto, ...selezione, tipo: 'codice', lingua: (L.lingua(linguaAttiva()) || {}).nome || '',
        id: file.id, titolo: file.nome, avviso: S.avvisoTaglio(letto), nota: S.notaTaglio(letto),
      };
    },
    applica,
    conversazione: (rif) => (file.percorso ? {
      app: 'editor',
      rif: `codice:${file.id}:aiuto-${String(rif || '').slice(0, 80)}`,
      soggetto: file.nome,
      dove: `filo://editor/${urlDi(file.id)}`,
    } : null),
  });

  // ── tema ──────────────────────────────────────────────────────────────────
  async function applicaTema() {
    try {
      const settings = await (window.SN_STORAGE?.getSettings?.());
      if (!settings) return;
      if (TASTI && TASTI.usaScorciatoieFilo) TASTI.usaScorciatoieFilo(settings.scorciatoie);
      window.SN_PAGE_THEME = settings.theme || 'system';
      let theme = settings.theme || 'system';
      if (theme === 'system') theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      document.documentElement.dataset.snTheme = theme;
    } catch (_) {}
  }
  try { chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.SETTINGS_UPDATED) applicaTema(); }); } catch (_) {}

  // ── apertura ──────────────────────────────────────────────────────────────
  function vuoto(testo) {
    docTitle.textContent = 'Nessun file';
    area.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'cd-vuoto';
    const p = document.createElement('p');
    p.textContent = testo;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ed-doc-new';
    b.style.display = 'inline-flex';
    b.style.width = 'auto';
    b.innerHTML = `${icona('folder')}<span>Apri un file dal computer…</span>`;
    b.addEventListener('click', () => apriFile(true));
    box.append(p, b);
    area.appendChild(box);
  }

  const MOTIVI_APERTURA = {
    ignoto: 'Questo file non è più nell\'elenco dell\'Editor.',
    assente: 'Il file non c\'è più: forse è stato spostato o cancellato.',
    binario: 'Questo file non è testo: l\'Editor apre testo e codice.',
    grande: 'Il file è più grande di quanto l\'Editor apre.',
    permessi: 'Il sistema non lascia leggere questo file a Filo.',
    occupato: 'Il file è bloccato da un altro programma.',
  };

  function creaVista(testo) {
    vista = V.crea(area, {
      codice: file.codice, lingua: linguaAttiva(), rientro: rientroAttivo(), etichetta: `Testo di ${file.nome}`,
      onCambio: cambiato, onCursore: (pos) => aggiornaElementi(pos),
    });
    vista.imposta(testo);
  }

  async function avvia() {
    applicaTema();
    if (!id) { vuoto('Trascina qui un file, o sceglilo dal computer.'); return; }
    const r = await manda({ type: MSG.CODICE_LEGGI, id });
    if (!r || !r.ok) {
      if (r && r.nome) { file.nome = r.nome; file.percorso = r.percorso || ''; docSwitch.title = file.percorso; }
      vuoto(MOTIVI_APERTURA[r && r.motivo] || 'Non riesco ad aprire questo file.');
      if (r && r.nome) docTitle.textContent = r.nome;
      return;
    }
    Object.assign(file, { nome: r.nome, percorso: r.percorso, formato: r.formato });
    mtimeNoto = r.mtimeMs;
    salvato = r.testo;
    let testo = r.testo;
    // Una modifica rimasta in sospeso (salvataggio fallito, pagina chiusa a metà) vince sul disco, se è più nuova.
    try {
      const s = JSON.parse(localStorage.getItem(CHIAVE_SOSPESO) || 'null');
      if (s && typeof s.testo === 'string' && s.testo !== testo && Number(s.alle) > Number(r.mtimeMs)) testo = s.testo;
      else localStorage.removeItem(CHIAVE_SOSPESO);
    } catch (_) {}
    const ric = L.riconosci(r.percorso, r.testo);
    const scelte = leggiScelte();
    file.linguaRiconosciuta = ric.lingua;
    file.linguaScelta = scelte.lingua && L.lingua(scelte.lingua) ? scelte.lingua : '';
    file.codice = linguaAttiva() !== 'testo';
    file.rientroRiconosciuto = V.rientroDi(r.testo);
    file.rientroScelto = ['2', '4', '8', 'tab'].includes(scelte.rientro) ? scelte.rientro : '';
    file.comando = scelte.comando || L.comando(linguaAttiva(), r.percorso, piattaforma());
    file.comandoAMano = !scelte.comando || scelte.comandoAMano === true;
    document.title = `${r.nome} — Filo`;
    docTitle.textContent = r.nome;
    docSwitch.title = r.percorso;
    creaVista(testo);
    statoSalva('');
    if (testo !== salvato) cambiato();
    pannello = window.SN_PANNELLO_DESTRO ? window.SN_PANNELLO_DESTRO.crea({
      app: 'codice',
      elementi: window.SN_CODICE_PANNELLO.init({
        vista: () => vista, file: () => file, cambiaLingua, cambiaRientro, cambiaComando, salvaSubito: salva, avviso,
      }),
      scorrimento: () => area.querySelector('.cd-vista'),
      appartiene: (t) => !!(t.closest && t.closest('.ed-toasts, .cd-menu, .cd-avviso-salva, .sn-confirm-overlay')),
      riquadroAperto: () => false,
      suCambio: () => aggiornaElementi(),
    }) : null;
    vista.fuoco();
    setInterval(guardaDisco, GUARDA_DISCO_MS);
    window.__filoCodice = { vista: () => vista, file: () => ({ ...file }), salva, pannello: () => pannello, guardaDisco };
  }

  avvia();
})();
