// Il lettore dei file di testo e di codice (#1435, #3493): un file del computer nella forma in cui si legge, salvato da solo
// sul suo percorso quando l'utente lo cambia. La vista: codice-vista.js; le forme: lettore-*.js; gli strumenti:
// codice-pannello.js; il disco lo tocca solo il main (src/main/services/fileCodice.js).

(function () {
  'use strict';

  const MSG = window.SN_MSG.MSG;
  const L = window.SN_LINGUAGGI_CODICE;
  const V = window.SN_VISTA_CODICE;
  const F = window.SN_FORME_FILE;
  const SEG = window.SN_SEGRETI_FILE;
  const TASTI = window.SN_TASTI;
  const ICONS = window.SN_ICONS || {};
  const icona = (n, s = 14) => (ICONS[n] ? ICONS[n](s) : '');
  const ATTESA_SALVA_MS = 300;
  const GUARDA_DISCO_MS = 2000;
  const SELEZIONE_MAX = 100_000;
  // Il guasto si cerca quando chi scrive si ferma: a metà di una parola il file è sempre rotto.
  const PAUSA_GUASTO_MS = 900;
  const CORPO = { min: 10, max: 24, serie: 13 };
  const CHIAVE_CORPO = 'filo.lettore.corpo';

  const $ = (x) => document.getElementById(x);
  const area = $('codice');
  const postoForma = $('forma');
  const saveState = $('saveState');
  const avvisoSalva = $('avvisoSalva');
  const toasts = $('toasts');
  const inFondo = $('inFondo');

  const id = (() => { try { return new URLSearchParams(location.search).get('f') || ''; } catch (_) { return ''; } })();
  const manda = (msg) => {
    try { return Promise.resolve(chrome.runtime.sendMessage(msg)).catch(() => null); } catch (_) { return Promise.resolve(null); }
  };
  const urlDi = (fid) => `codice.html?f=${encodeURIComponent(fid)}`;

  // Lo stato del file aperto: lo possiede questa pagina, gli strumenti lo chiedono con file().
  const file = {
    id, nome: '', percorso: '', formato: null, codice: true, incognito: false, fuori: false,
    linguaRiconosciuta: 'testo', linguaScelta: '', rientroRiconosciuto: '  ', rientroScelto: '', comando: '', comandoAMano: true,
  };
  let vista = null;
  let colonna = null;
  let forma = null;        // la forma davanti (pagina, tabella, voci); null quando si vede il testo
  let tipo = '';           // la forma che questo file ha, anche se si sta guardando il testo
  let mostrata = '';       // quella che si vede: come `tipo`, o '' per il testo
  let salvato = '';        // il testo che il disco ha adesso, per quanto ne sa la pagina
  let mtimeNoto = 0;
  let timer = 0;
  let salvando = null;
  let fallito = null;
  let selezioneLetta = null;
  let impostazioni = {};
  let guastoOra = null;

  // ── scelte del file, ricordate per file e intere ─────────────────────────
  const CHIAVE_SCELTE = `filo.codice.scelte.${id}`;
  const CHIAVE_SOSPESO = `filo.codice.sospeso.${id}`;
  function leggiScelte() { try { return JSON.parse(localStorage.getItem(CHIAVE_SCELTE) || '{}') || {}; } catch (_) { return {}; } }
  function scriviScelte(s) { try { localStorage.setItem(CHIAVE_SCELTE, JSON.stringify(s)); } catch (_) {} }
  function tieni(parziale, rifai = false) {
    const s = { ...leggiScelte(), ...parziale };
    for (const k of Object.keys(s)) if (s[k] === undefined) delete s[k];
    scriviScelte(s);
    if (rifai) { if (forma) forma.aggiorna(); riga.aggiorna(); aggiornaColonna(); }
  }
  const linguaAttiva = () => file.linguaScelta || file.linguaRiconosciuta;
  const rientroAttivo = () => {
    const r = file.rientroScelto;
    return r === 'tab' ? '\t' : r ? ' '.repeat(Number(r)) : file.rientroRiconosciuto;
  };
  const opzioni = () => ({ ...(window.SN_CONST.DEFAULT_SETTINGS.lettore || {}), ...(impostazioni.lettore || {}) });
  const imposta = (parziale) => {
    impostazioni = { ...impostazioni, lettore: { ...opzioni(), ...parziale } };
    applicaImpostazioni();
    return manda({ type: MSG.UPDATE_SETTINGS, settings: { lettore: parziale } });
  };

  // ── avvisi e menu ─────────────────────────────────────────────────────────
  function avviso(testo, { annulla = null, etichetta = 'Annulla', durata = 6000 } = {}) {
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
      b.textContent = etichetta;
      b.addEventListener('click', (e) => { e.stopPropagation(); chiudi(); try { if (annulla === true) vista.annulla(); else annulla(); } catch (_) {} });
      t.appendChild(b);
    }
    // «Annulla» toglie l'ultimo passo: scritto altro dopo, toglierebbe quello, e l'avviso se ne va.
    t.superato = () => { if (annulla === true && vista.valore() !== atteso) chiudi(); };
    const atteso = annulla === true ? vista.valore() : '';
    toasts.appendChild(t);
    while (toasts.children.length > 4) toasts.firstChild.remove();
    requestAnimationFrame(() => t.classList.add('show'));
    let tempo = setTimeout(chiudi, durata);
    t.addEventListener('mouseenter', () => clearTimeout(tempo));
    t.addEventListener('mouseleave', () => { tempo = setTimeout(chiudi, 2500); });
    t.addEventListener('click', chiudi);
    function chiudi() { clearTimeout(tempo); t.classList.remove('show'); setTimeout(() => t.remove(), 250); }
  }

  function menu(e, voci, spiegazione = '') {
    const I = window.SN_MENU_ICONS;
    if (!I || !I.apriVoci || !voci.length) return;
    I.apriVoci({
      x: e.clientX, y: e.clientY, spiegazione, pari: true,
      voci: voci.map(([label, fa, verbo]) => ({ label, verbo, onClick: () => { try { fa(); } catch (_) {} } })),
    });
  }

  async function copia(testo, html = '') {
    try {
      if (html) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([testo], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })]);
      else await navigator.clipboard.writeText(testo);
      avviso('Copiato.', { durata: 2000 });
    } catch (_) { avviso('Non sono riuscito a copiare. Riprova.'); }
  }

  // Sullo schermo una password è fatta di puntini, dovunque esca il testo della pagina.
  const puntini = (t, trovati, da = 0) => {
    let out = '';
    let i = 0;
    for (const s of trovati) {
      const a = Math.max(0, s.da - da);
      const b = Math.min(t.length, s.a - da);
      if (b <= a) continue;
      out += t.slice(i, a) + '•'.repeat(b - a);
      i = b;
    }
    return out + t.slice(i);
  };
  const copri = (t) => (opzioni().password === false ? t : puntini(t, SEG.trova(t)));
  const copriRiga = (n, t) => {
    const da = vista.inizioRiga(n);
    return puntini(t, vista.segreti().filter((s) => s.da < da + t.length && s.a > da), da);
  };

  const FRASI_SALVA = {
    permessi: 'Il sistema non lascia scrivere questo file a Filo.',
    solaLettura: 'Il file è di sola lettura.',
    spazio: 'Il disco è pieno.',
    occupato: 'Il file è bloccato da un altro programma.',
    assente: 'La cartella del file non c\'è più.',
    grande: 'Il file è diventato più grande di quanto Filo salva.',
    ignoto: 'Il file non è più fra quelli aperti in Filo: riaprilo.',
    archivio: 'Questo file sta dentro un archivio, che non cambia.',
  };

  // «Salvato» si legge un attimo e se ne va, «Non salvato» resta finché lo è.
  let tempoSalvato = 0;
  function statoSalva(t, sporco = false) {
    clearTimeout(tempoSalvato);
    saveState.textContent = t;
    saveState.classList.toggle('dirty', sporco);
    if (t === 'Salvato') tempoSalvato = setTimeout(() => { if (saveState.textContent === 'Salvato') saveState.textContent = ''; }, 1500);
  }

  // ── cosa segue un cambio: segni, forma, strumenti, proposte ───────────────
  let attesaRicalcolo = 0;
  let attesaGuasto = 0;
  function ricalcola() {
    clearTimeout(attesaRicalcolo);
    cambi.ricalcola();
    metteSegni();
    if (forma && forma.aggiorna() === false) {
      // Un JSON che non è più valido non si può disegnare a voci: si torna al testo, dove il segno dice la riga.
      presenta('', { riga: vista.posizione().riga });
    }
    riga.aggiorna();
    aggiornaColonna();
  }
  function metteSegni() {
    const m = cambi.segni();
    if (guastoOra) {
      const era = m.get(guastoOra.riga);
      const detto = guastoOra.correzione ? `Qui il file si è rotto. ${guastoOra.correzione.nome}?` : 'Da qui il file non è più valido';
      m.set(guastoOra.riga, { tipo: 'guasto', detto: era ? `${detto}\n${era.detto}` : detto, rimetti: era && era.rimetti });
    }
    segniOra = m;
    vista.segni(m);
  }
  let segniOra = new Map();

  function cercaGuasto() {
    clearTimeout(attesaGuasto);
    const testo = vista.valore();
    guastoOra = F.guasto({ nome: file.nome, lingua: linguaAttiva(), prima: baseGuasto, testo });
    // Finché è valido la prossima rottura si misura da qui, non da com'era il file mesi fa.
    if (!guastoOra) baseGuasto = testo;
    metteSegni();
    const c = guastoOra && guastoOra.correzione;
    proposte.metti('guasto', c && opzioni().aggiusta !== false ? {
      nome: c.nome,
      hover: `La riga diventa: ${rigaDopo(testo, c)}`,
      preferenza: 'aggiusta',
      fa: () => { if (scriviPezzo(c.da, c.a, c.con)) mostraNellaForma(c.da, c.da + c.con.length); },
    } : null);
  }
  let baseGuasto = '';
  function rigaDopo(testo, c) {
    const nuovo = testo.slice(0, c.da) + c.con + testo.slice(c.a);
    const da = nuovo.lastIndexOf('\n', c.da - 1) + 1;
    const a = nuovo.indexOf('\n', c.da + c.con.length);
    return copri(nuovo.slice(da, a < 0 ? undefined : a)).trim().slice(0, 200);
  }

  function incollato({ da, a }) {
    const s = opzioni().spazio !== false && file.codice ? window.SN_LETTORE_PROPOSTE.spazioInFondo(vista.valore(), da, a) : null;
    if (!s) { proposte.metti('spazio', null); return; }
    const testo = vista.valore();
    proposte.metti('spazio', {
      nome: 'Togli lo spazio in fondo', hover: `La riga diventa: ${rigaDopo(testo, { ...s, con: '' })}`, preferenza: 'spazio', atteso: testo,
      fa: () => { if (vista.valore() === testo) scriviPezzo(s.da, s.a, ''); },
    });
  }

  // ── salvataggio: da solo, poco dopo l'ultima battitura ────────────────────
  function cambiato() {
    if (!vista) return;
    statoSalva('Non salvato', true);
    clearTimeout(timer);
    timer = setTimeout(salva, ATTESA_SALVA_MS);
    for (const t of toasts.children) if (t.superato) t.superato();
    proposte.togliSe((k, p) => k === 'guasto' || (p.atteso !== undefined && p.atteso !== vista.valore()));
    clearTimeout(attesaRicalcolo);
    attesaRicalcolo = setTimeout(ricalcola, 150);
    clearTimeout(attesaGuasto);
    attesaGuasto = setTimeout(cercaGuasto, PAUSA_GUASTO_MS);
    aggiornaColonna();
  }

  async function salva({ forza = false } = {}) {
    clearTimeout(timer);
    if (!vista) return true;
    if (salvando) { await salvando; if (vista.valore() === salvato && !forza) return true; }
    const testo = vista.valore();
    if (testo === salvato && !fallito && !forza) { if (saveState.textContent) statoSalva('Salvato'); return true; }
    statoSalva('Salvo…', true);
    salvando = manda({ type: MSG.CODICE_SCRIVI, id: file.id, testo, formato: file.formato, mtimeMs: mtimeNoto });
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
      if (!cambi.conOriginale() || r.altra) cambi.rileggi().then(() => { metteSegni(); aggiornaColonna(); });
      if (r.altra) {
        avviso(`Anche un altro programma ha cambiato «${file.nome}»: ho tenuto la tua versione.`, {
          etichetta: 'Usa l\'altra', durata: 20_000, annulla: () => cambi.usaVersione(r.altra, 'Ora c\'è la versione dell\'altro programma.'),
        });
      }
      return true;
    }
    // Il testo resta qui e nella copia in sospeso: si riprova da soli, e alla prossima apertura vince lui.
    fallito = (r && r.motivo) || 'altro';
    try { localStorage.setItem(CHIAVE_SOSPESO, JSON.stringify({ testo, alle: Date.now() })); } catch (_) {}
    statoSalva('Non salvato', true);
    mostraErrore(fallito);
    clearTimeout(timer);
    if (!SENZA_RIPROVA.has(fallito)) timer = setTimeout(salva, 10_000);
    return false;
  }

  // Dove riprovare non serve: la modifica resta qui ed esce con una copia.
  const SENZA_RIPROVA = new Set(['archivio', 'solaLettura', 'permessi']);
  async function salvaCopiaESegui() {
    const testo = vista.valore();
    const r = await manda({ type: MSG.CODICE_SALVA_COPIA, id: file.id, testo, formato: file.formato, segui: true });
    if (!r || !r.ok) {
      if (r && !r.annullato) avviso(`${FRASI_SALVA[r.motivo] || 'Il file non si è salvato.'} La copia non c'è: riprova in un'altra cartella.`);
      return;
    }
    try { localStorage.removeItem(CHIAVE_SOSPESO); } catch (_) {}
    clearTimeout(timer);
    salvato = testo;
    fallito = null;
    location.href = urlDi(r.id);
  }

  function mostraErrore(motivo) {
    avvisoSalva.innerHTML = '';
    const copia = SENZA_RIPROVA.has(motivo);
    const s = document.createElement('span');
    s.textContent = `${FRASI_SALVA[motivo] || 'Il file non si è salvato.'} Le modifiche restano qui${copia ? '.' : ' e riprovo da solo.'}`;
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = copia ? 'Salva una copia' : 'Riprova';
    b.addEventListener('click', () => (copia ? salvaCopiaESegui() : salva()));
    avvisoSalva.append(s, b);
    avvisoSalva.hidden = false;
  }

  // Ogni scrittura che non è una battuta passa da qui. Un registro si guarda soltanto: un altro programma ci sta scrivendo.
  function primaDiScrivere() {
    if (!vista.solaLettura()) return true;
    avviso('Questo registro è in sola lettura, perché un altro programma può starci scrivendo. Per cambiarlo passa al testo, o salvane una copia.', { annulla: () => cambiaForma(), etichetta: 'Passa al testo' });
    return false;
  }
  function scrivi(testo, formato = null) {
    if (!primaDiScrivere()) return false;
    if (formato) file.formato = formato;
    vista.sostituisciTutto(testo);
    ricalcola();
    return true;
  }
  function scriviPezzo(da, a, con) {
    if (!primaDiScrivere()) return false;
    vista.inserisci(con, da, a, { tieniFuoco: true });
    ricalcola();
    return true;
  }

  // ── il file cambiato fuori da Filo ────────────────────────────────────────
  async function guardaDisco() {
    if (!vista || document.hidden || salvando || fallito) return;
    const st = await manda({ type: MSG.CODICE_STATO, id: file.id });
    if (!st || !st.ok) return;
    if (testoChiesto(st) && mostrata) presenta('', { riga: Math.max(1, rigaOra()) });
    if (st.mtimeMs === mtimeNoto) return;
    // Con modifiche non ancora salvate vincono quelle: il salvataggio in arrivo tiene da parte l'altra versione.
    if (vista.valore() !== salvato) return;
    const r = await manda({ type: MSG.CODICE_LEGGI, id: file.id });
    if (!r || !r.ok || vista.valore() !== salvato) return;
    mtimeNoto = r.mtimeMs;
    file.formato = r.formato;
    if (r.testo === salvato) return;
    salvato = r.testo;
    if (mostrata === 'log') {
      const eraInFondo = vista.inFondo();
      vista.imposta(r.testo, { tieni: true });
      cambi.parti(r.testo, r.formato);
      metteSegni();
      riga.aggiorna();
      if (eraInFondo && opzioni().segui !== false) vista.vaiInFondo();
      else { inFondo.hidden = false; inFondo.title = `Ultima riga arrivata alle ${new Date().toLocaleTimeString('it-IT')}`; }
      return;
    }
    vista.sostituisciTutto(r.testo, { tieniFuoco: true });
    baseGuasto = r.testo;
    cambi.parti(r.testo, r.formato);
    ricalcola();
    cercaGuasto();
    statoSalva('Salvato');
    avviso(`«${file.nome}» è cambiato fuori da Filo: qui c'è la versione nuova.`, { annulla: true });
  }
  inFondo.textContent = 'In fondo';
  inFondo.addEventListener('click', () => { inFondo.hidden = true; vista.vaiInFondo(); });

  // ── la forma ──────────────────────────────────────────────────────────────
  const perForma = {
    testo: () => vista.valore(), vista: () => vista, nome: () => file.nome, segni: () => segniOra,
    segreti: () => vista.segreti(), scelte: leggiScelte, tieni, cambia: scriviPezzo, menu, copia, avviso,
    apriVicino: async (relativo) => {
      const r = await manda({ type: MSG.CODICE_APRI_VICINO, id: file.id, relativo });
      if (!r || !r.ok) avviso(`Non trovo «${relativo}» accanto a questo file.`);
    },
    suScorri: () => ricordaPunto(),
  };
  const modoTesto = () => {
    const s = leggiScelte();
    return { aCapo: s.aCapo === undefined ? linguaAttiva() === 'markdown' : !!s.aCapo, numeri: s.numeri !== false };
  };

  // Mostra il file in quella forma ('' = testo), restando sulla stessa riga. false se la forma non riesce.
  function presenta(quale, { riga: dove = 1 } = {}) {
    if (forma) { forma.via(); forma = null; }
    postoForma.replaceChildren();
    const conForma = ['markdown', 'tabella', 'voci'].includes(quale);
    area.hidden = conForma;
    postoForma.hidden = !conForma;
    if (conForma) {
      forma = window.SN_LETTORE_FORME.crea(quale, postoForma, perForma);
      if (!forma) { presenta('', { riga: dove }); return false; }
    }
    mostrata = quale;
    inFondo.hidden = true;
    if (!forma) {
      const log = quale === 'log';
      const m = modoTesto();
      vista.modo({ codice: file.codice || log, aCapo: m.aCapo, numeri: m.numeri, solaLettura: log, livello: log ? F.livello : null });
    }
    (forma || vista).testa(riga.el);
    riga.aggiorna();
    if (quale === 'log' && dove <= 1) vista.vaiInFondo();
    else if (forma) forma.vaiARiga(dove);
    else vista.vaiARiga(dove, { fuoco: false, inCima: true });
    aggiornaColonna();
    return true;
  }
  const rigaOra = () => (forma ? forma.riga() : vista.primaInVista());
  // «Mostra come testo» scelto di nuovo: vince sulla tabella voluta la volta prima, una volta per richiesta.
  function testoChiesto(r) {
    file.comeTesto = !!r.chiestoTesto;
    const s = leggiScelte();
    if (!r.chiestoTesto || s.testoChiesto === r.chiestoTesto) return false;
    tieni({ testoChiesto: r.chiestoTesto, comeTesto: s.comeTesto || undefined });
    return true;
  }
  function cambiaForma() {
    const dove = Math.max(1, rigaOra());
    const verso = mostrata ? '' : tipo;
    if (!presenta(verso, { riga: dove })) { avviso('Questo file adesso non è valido: le voci tornano quando è a posto.'); return; }
    tieni({ comeTesto: verso ? (file.comeTesto ? false : undefined) : true });
  }
  function mostraNellaForma(da, a) { if (forma) forma.mostra(da, a); }
  function vaiARiga(n) {
    if (forma) forma.mostra(vista.inizioRiga(n)); else vista.vaiARiga(n, { fuoco: !vista.solaLettura() });
  }

  let attesaPunto = 0;
  function ricordaPunto() {
    if (!inFondo.hidden && vista.inFondo()) inFondo.hidden = true;
    clearTimeout(attesaPunto);
    attesaPunto = setTimeout(() => tieni({ punto: mostrata === 'log' ? undefined : rigaOra() }), 400);
  }

  function cambiaModo(m) { tieni(m); const r = modoTesto(); if (vista.modo(r).troppo) avviso('Questo file è troppo lungo per andare a capo.'); aggiornaColonna(); }
  const corpo = () => { const n = Number(localStorage.getItem(CHIAVE_CORPO)); return n >= CORPO.min && n <= CORPO.max ? n : CORPO.serie; };
  function cambiaCorpo(n) {
    const v = Math.max(CORPO.min, Math.min(CORPO.max, n));
    try { localStorage.setItem(CHIAVE_CORPO, String(v)); } catch (_) {}
    mettiCorpo();
  }
  function mettiCorpo() {
    const v = corpo();
    document.documentElement.style.setProperty('--cd-corpo', `${v}px`);
    document.documentElement.style.setProperty('--cd-corpo-prosa', `${v + 3}px`);
    vista.modo({ corpo: v });
    if (forma) forma.aggiorna();
  }

  // ── strumenti ─────────────────────────────────────────────────────────────
  function aggiornaColonna() { if (colonna) colonna.aggiorna(); }

  function cambiaLingua(v) {
    const s = leggiScelte();
    file.linguaScelta = v && L.lingua(v) ? v : '';
    if (file.linguaScelta) s.lingua = file.linguaScelta; else delete s.lingua;
    if (!s.comando) file.comando = L.comando(linguaAttiva(), file.percorso, piattaforma());
    scriviScelte(s);
    file.codice = linguaAttiva() !== 'testo';
    vista.lingua(linguaAttiva());
    const dove = rigaOra();
    tipo = F.forma(file.nome, vista.valore(), linguaAttiva());
    presenta(mostrata && tipo ? tipo : '', { riga: dove });
    cercaGuasto();
  }
  function cambiaRientro(v) {
    file.rientroScelto = ['2', '4', '8', 'tab'].includes(v) ? v : '';
    tieni({ rientro: file.rientroScelto || undefined });
    vista.rientro(rientroAttivo());
  }
  // `aMano`: l'ha scritto la persona, non incollato. Resta salvato col comando: riaperto il file, conta ancora (#1909.7).
  function cambiaComando(v, { aMano } = {}) {
    const testo = String(v || '').trim();
    const diSerie = L.comando(linguaAttiva(), file.percorso, piattaforma());
    file.comando = testo || diSerie;
    const suo = !!testo && testo !== diSerie;
    file.comandoAMano = !suo || aMano === true;
    tieni({ comando: suo ? testo : undefined, comandoAMano: suo && file.comandoAMano ? true : undefined });
  }
  function piattaforma() {
    const p = String(navigator.platform || '').toLowerCase();
    return p.startsWith('win') ? 'win32' : p.startsWith('mac') ? 'darwin' : 'linux';
  }
  async function cambiaFormato(parte) {
    const prima = file.formato;
    if (!primaDiScrivere()) return;
    file.formato = { ...prima, ...parte };
    if (!(await salva({ forza: true }))) return;
    const chiesta = parte.codifica && file.formato.codifica !== parte.codifica;
    avviso(chiesta ? 'Nel file ci sono lettere che quella codifica non ha: resta in UTF-8.' : 'Il file è salvato nel modo nuovo.', {
      annulla: () => { file.formato = prima; salva({ forza: true }).then(aggiornaColonna); },
    });
    aggiornaColonna();
  }

  async function salvaCopia() {
    const r = await manda({ type: MSG.CODICE_SALVA_COPIA, id: file.id, testo: vista.valore(), formato: file.formato });
    if (r && r.ok) avviso(`Salvato: ${r.nome}`); else if (r && !r.annullato) avviso(`${FRASI_SALVA[r.motivo] || 'La copia non si è salvata.'} Riprova.`);
  }

  const cambi = window.SN_LETTORE_CAMBI.crea({
    MSG, manda, file: () => file, testo: () => vista.valore(), copri, copia, avviso, menu, scrivi, vaiARiga,
    dopo: () => { metteSegni(); aggiornaColonna(); },
  });
  const proposte = window.SN_LETTORE_PROPOSTE.crea($('proposte'), { menu, imposta, avviso });
  const riga = window.SN_LETTORE_RIGA.crea({
    testo: () => vista.valore(), righe: () => vista.righe(), nome: () => file.nome, tipo: () => tipo,
    lingua: () => (L.lingua(linguaAttiva()) || {}).nome || '',
    separatore: () => (forma && forma.separatore ? forma.separatore() : leggiScelte().separatore || F.separatore(vista.valore(), { ext: L.estensione(file.nome) }) || ','),
    scelte: leggiScelte, tieni, impostazioni: opzioni, tutteLeImpostazioni: () => impostazioni, imposta, incognito: () => file.incognito,
    vaiA: (da, a) => { if (forma) forma.mostra(da, a); else vista.seleziona(da, a); }, vaiARiga, inFondo: () => vista.vaiInFondo(),
    copia, menu, avviso, chiedi: (payload, { daSola }) => manda({ type: MSG.AI_REQUEST, action: window.SN_CONST.ACTIONS.EDITOR_SUMMARY, payload, intera: true, ...(daSola ? { anticipo: true } : { rigenera: true }) }),
    chiediInChat: (t) => { if (!window.SN_SIDEBAR || !window.SN_SIDEBAR.chiediDaPagina(t, { invia: true })) avviso('L\'Aiuto è spento: accendilo nelle Preferenze.'); },
  });

  // Un segno a margine: il clic porta al cambio nell'elenco, il tasto destro rimette quella riga.
  function suSegno(n, e) {
    const s = segniOra.get(n);
    if (!s) return;
    if (e.type === 'contextmenu') {
      menu(e, [
        ...(guastoOra && guastoOra.riga === n && guastoOra.correzione ? [[guastoOra.correzione.nome, () => { const c = guastoOra.correzione; scriviPezzo(c.da, c.a, c.con); cercaGuasto(); }]] : []),
        ...(s.rimetti ? [['Rimetti questa riga', s.rimetti]] : []),
      ]);
    } else if (s.rimetti) colonna.apri('cambi', { fuoco: false, dato: { riga: n } });
    else vaiARiga(n);
  }
  for (const t of ['click', 'contextmenu']) {
    postoForma.addEventListener(t, (e) => {
      const el = e.target.closest('[data-riga]');
      if (!el || e.target.closest('a, input, button')) return;
      // Nella tabella il segno sta sul numero, nelle voci e nella pagina sulla riga intera: lì il clic resta della riga.
      if (mostrata !== 'tabella' && t === 'click') return;
      if (mostrata === 'voci') return;
      e.preventDefault();
      e.stopPropagation();
      suSegno(Number(el.dataset.riga), e);
    });
  }

  // Le voci in più sul testo, nel menu del tasto destro di Filo.
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  window.SN_VOCI_PAGINA.push((target) => {
    if (!vista || target !== vista.textarea) return [];
    const sel = vista.selezione();
    const n = vista.posizione().riga;
    const s = segniOra.get(n);
    const S = window.SN_SIDEBAR;
    return [
      ...(sel.testo.trim() && S && S.chiediDaPagina ? [{ label: 'Chiedi a Filo di questo', onClick: () => S.chiediDaPagina(`A proposito di quello che ho selezionato (riga ${vista.rigaDi(sel.da)}):`) }] : []),
      ...(sel.testo.includes('\n') ? [{ label: 'Copia coi numeri di riga', dato: true, onClick: () => copia(window.SN_CODICE_PANNELLO.conNumeri(sel.testo, vista.rigaDi(sel.da))) }] : []),
      ...(!sel.testo && s && s.rimetti ? [{ label: 'Rimetti questa riga', onClick: s.rimetti }] : []),
      ...(opzioni().password === false ? (SEG.trova(vista.valore()).length ? [{ label: 'Nascondi le password', onClick: () => imposta({ password: true }) }] : [])
        : vista.segreti().length ? [{ label: 'Mostra le password nei file', onClick: () => { imposta({ password: false }); avviso('Le password ora si vedono in tutti i file.', { annulla: () => imposta({ password: true }) }); } }] : []),
    ];
  });

  // ── la casella: l'Aiuto legge il file e lo cambia ─────────────────────────
  // Un segreto non parte mai: né nel file, né nella selezione, anche se ne prende solo un pezzo.
  const oscurato = (da, a, trovati) => {
    const v = vista.valore();
    return SEG.oscura(v.slice(da, a), trovati.filter((s) => s.a > da && s.da < a).map((s) => ({ da: Math.max(0, s.da - da), a: Math.min(a, s.a) - da })));
  };

  // Prima di arrivare al modello il testo passa dal cancello di Filo, che toglie anche altro (un IBAN, il codice di un
  // portone). Un pezzo citato così qui non si troverebbe mai: si chiede al cancello dove ha tolto.
  async function toltiInPiu(azioni, v, testo) {
    const oscurata = (x) => typeof x === 'string' && x.includes(SEG.SEGNAPOSTO);
    const serve = (a) => !!a && (a.op === 'riscrivi' ? oscurata(a.testo) : oscurata(a.cerca) && !SEG.posto(v, testo(a.cerca)));
    if (!Array.isArray(azioni) || !azioni.some(serve)) return [];
    const trovati = SEG.trova(v);
    const r = await manda({ type: MSG.CODICE_RISERVATI, testo: SEG.oscura(v, trovati) });
    if (!r || !r.ok || !vista || vista.valore() !== v) return [];
    return SEG.sulVero(trovati, r.tratti.map(([da, a]) => ({ da, a }))).filter((x) => x.a > x.da);
  }

  async function applica(azioni, perId = '') {
    if (perId && perId !== file.id) return null;
    if (!vista) return 0;
    if (vista.solaLettura()) return 'Questo registro è in sola lettura, perché un altro programma può starci scrivendo. Per cambiarlo passa al testo con la seconda icona a destra, o salvane una copia.';
    const parole = window.SN_SIDEBAR ? window.SN_SIDEBAR.paroleUtente() : [];
    // Vale la password scritta per ultima: una di prima è già nel file.
    let detti = [];
    for (let k = parole.length - 1; k >= 0 && k >= parole.length - 6 && !detti.length; k--) {
      const r = await manda({ type: MSG.CODICE_SEGRETI_DETTI, parole: [parole[k]] });
      detti = (r && r.ok && r.segreti) || [];
    }
    const testo = (x) => x.replace(/\r\n/g, '\n');
    let inPiu = await toltiInPiu(azioni, vista.valore(), testo);
    if (perId && perId !== file.id) return null;
    const prima = vista.valore();
    const riservati = (v) => SEG.unisci([...SEG.trova(v), ...inPiu]);
    let toccati = 0;
    let incerti = 0;
    const metti = (nuovo, da, a, cerano) => {
      const vero = SEG.rimetti(testo(nuovo), { detti, cerano });
      if (vero === null) { incerti++; return false; }
      if (!vista.inserisci(vero, da, a, { tieniFuoco: true })) return false;
      const spostato = vero.length - (a - da);
      inPiu = inPiu.filter((x) => x.a <= da || x.da >= a).map((x) => (x.da >= a ? { da: x.da + spostato, a: x.a + spostato } : x));
      return true;
    };
    const una = (a) => {
      if (!a || typeof a !== 'object') return false;
      const v = vista.valore();
      if (a.op === 'sostituisci' && typeof a.cerca === 'string' && a.cerca && typeof a.con === 'string') {
        // Un pezzo che non c'è, o c'è due volte, non dice dove: non si tocca niente.
        const p = SEG.posto(v, testo(a.cerca), riservati(v));
        return p ? metti(a.con, p.da, p.a, p.segreti) : false;
      }
      if (a.op === 'riscrivi' && typeof a.testo === 'string' && a.target === 'all') {
        const vero = SEG.rimetti(testo(a.testo), { detti, cerano: riservati(v).map((s) => v.slice(s.da, s.a)) });
        if (vero === null) { incerti++; return false; }
        inPiu = [];
        return vista.sostituisciTutto(vero);
      }
      if (a.op === 'riscrivi' && typeof a.testo === 'string' && a.target === 'selection') {
        const s = selezioneLetta;
        if (!s || s.tagliata || v.slice(s.da, s.a) !== s.testo) return false;
        selezioneLetta = null;
        return metti(a.testo, s.da, s.a, riservati(v).filter((x) => x.da >= s.da && x.a <= s.a).map((x) => v.slice(x.da, x.a)));
      }
      return false;
    };
    vista.insieme(() => {
      for (const a of (Array.isArray(azioni) ? azioni : []).slice(0, 50)) if (una(a)) toccati++;
    });
    if (toccati) {
      const c = window.SN_CAMBI_RIGHE.cambi(prima, vista.valore());
      const breve = (r) => { const t = copri(r.join('\n')).trim().replace(/\s+/g, ' '); return t.length > 90 ? `${t.slice(0, 89)}…` : t; };
      avviso(c.length === 1 && c[0].prima.length && c[0].dopo.length ? `Riga ${c[0].riga}: «${breve(c[0].prima)}» è diventata «${breve(c[0].dopo)}».` : `Filo ha cambiato il file in ${c.length} ${c.length === 1 ? 'punto' : 'punti'}.`, { annulla: true, durata: 10_000 });
      ricalcola();
      cercaGuasto();
      if (c[0]) { if (forma) forma.mostra(vista.inizioRiga(c[0].riga)); else if (!vista.textarea.matches(':focus')) vista.vaiARiga(c[0].riga, { fuoco: false }); }
    }
    if (incerti) return `${toccati ? 'Ho fatto solo una parte dei cambi' : 'Non ho cambiato il file'}: in un punto c'è una password e non so per certo quale metterci. Scrivimi la password nuova, oppure cambiala tu a mano.`;
    return toccati;
  }

  window.SN_AIUTO_APP = Object.freeze({
    app: 'editor',
    casella: true,
    segnaposto: 'Chiedi al file…',
    documento: (prima = null, rifiuto = null, caratteri = 0) => {
      if (!vista) return null;
      const S = window.SN_EDITOR_SUMMARY;
      const v = vista.valore();
      const trovati = SEG.trova(v);
      const testo = SEG.oscura(v, trovati);
      const letto = prima ? S.rilettoDopoRifiuto(testo, prima, rifiuto, caratteri) : S.testoAlModello(testo);
      if (!letto) return null;
      const sel = vista.selezione();
      selezioneLetta = sel.testo.trim() ? { ...sel, tagliata: sel.testo.length > SELEZIONE_MAX } : null;
      const selezione = !selezioneLetta ? {} : selezioneLetta.tagliata
        ? { selezione: oscurato(sel.da, sel.da + SELEZIONE_MAX, trovati), selezioneTagliata: true } : { selezione: oscurato(sel.da, sel.a, trovati) };
      return {
        ...letto, ...selezione, tipo: 'codice', lingua: (L.lingua(linguaAttiva()) || {}).nome || '', solaLettura: vista.solaLettura(),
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

  // Dove sta la casella lo dice il centro del file, e quanto è alta lo spazio che le si lascia sotto l'ultima riga.
  const casella = () => document.querySelector('.sn-sidebar-casella');
  const campoCasella = () => { const c = casella(); return c && c.querySelector('.sn-sidebar-input textarea'); };
  function posaCasella() {
    const r = $('principale').getBoundingClientRect();
    const st = document.documentElement.style;
    st.setProperty('--sn-casella-sx', `${r.left}px`);
    st.setProperty('--sn-casella-largo', `${r.width}px`);
    st.setProperty('--cd-destra', `${Math.max(0, window.innerWidth - r.right)}px`);
    const c = casella();
    const era = st.getPropertyValue('--cd-casella-alta');
    // Lo spazio che si restringe non deve staccare dal fondo un registro che si sta seguendo.
    const segue = vista && mostrata === 'log' && vista.inFondo();
    if (!c) st.setProperty('--cd-casella-alta', '0px');
    else if (c.classList.contains('sn-sidebar-collapsed')) st.setProperty('--cd-casella-alta', `${Math.round(window.innerHeight - c.getBoundingClientRect().top + 10)}px`);
    // Con la chat aperta gli avvisi le stanno sopra: «Annulla» non può finire sotto il riquadro, se sopra c'è posto.
    const sopra = c ? c.getBoundingClientRect().top : window.innerHeight;
    st.setProperty('--cd-avvisi-sopra', sopra > 120 ? `${Math.round(window.innerHeight - sopra + 10)}px` : '0px');
    if (segue && st.getPropertyValue('--cd-casella-alta') !== era) vista.vaiInFondo();
  }
  let vista1 = null;
  function badaAllaCasella() {
    const c = casella();
    if (c !== vista1) { if (vista1) guardaMisure.unobserve(vista1); vista1 = c; if (c) guardaMisure.observe(c); posaCasella(); }
    const S = window.SN_SIDEBAR;
    const spento = impostazioni.featureFlags && impostazioni.featureFlags.help === false;
    if (!c && file.percorso && S && S.open && !spento && !S.isOpen()) S.open({ source: 'casella' });
  }
  const guardaMisure = new ResizeObserver(posaCasella);
  guardaMisure.observe($('principale'));
  // Un avviso di Filo in basso alza la casella senza cambiarle misura: lo dice questo segno, alto quanto gli avvisi.
  guardaMisure.observe($('altezzaAvvisi'));
  new MutationObserver(() => setTimeout(badaAllaCasella, 0)).observe(document.body, { childList: true });
  // L'Aiuto arriva con gli script di Filo, dopo la pagina.
  const aspetta = setInterval(() => { badaAllaCasella(); if (casella()) clearInterval(aspetta); }, 250);
  setTimeout(() => clearInterval(aspetta), 15_000);

  // ── aprire un altro file ──────────────────────────────────────────────────
  async function apriFile() {
    await salva();
    esitoApertura(await manda({ type: MSG.CODICE_SCEGLI, qui: true }));
  }
  function esitoApertura(r) {
    if (!r || !r.ok) return;
    for (const e of r.errori || []) avviso(e.frase);
    if (r.primo) location.href = urlDi(r.primo);
  }
  const conFile = (e) => !!(e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files'))
    && !(window.SN_SIDEBAR && window.SN_SIDEBAR.contiene && window.SN_SIDEBAR.contiene(e.target));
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
  const scrivibile = (el) => !!el && el.closest && !!el.closest('input:not([type="checkbox"]), select, [contenteditable="true"], textarea') && !el.readOnly;
  // Chi ha un annulla suo da usare: un campo vuoto dove non c'è niente da disfare lascia il tasto al file.
  const annullaSuo = (el) => {
    if (!scrivibile(el) || el.closest('select')) return false;
    if (el.value !== '') return true;
    try { return document.queryCommandEnabled('undo'); } catch (_) { return true; }
  };
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    const mod = (e.ctrlKey || e.metaKey) && !e.altKey;
    if (!mod) {
      // Senza il cursore nel file ciò che si batte va nella casella: un tasto premuto per sbaglio non tocca il file.
      if (e.altKey || e.key.length !== 1 || e.key === ' ' || scrivibile(e.target)) return;
      const c = campoCasella();
      if (c) c.focus();
      return;
    }
    const k = e.key.toLowerCase();
    if (k === 's' && !e.shiftKey) { e.preventDefault(); salva().then((ok) => { if (ok && vista) statoSalva('Salvato'); }); } else if (k === 'f' && !e.shiftKey) {
      e.preventDefault();
      if (colonna) colonna.apri('search-replace');
    } else if (k === 'g' && !e.shiftKey) {
      e.preventDefault();
      if (colonna) colonna.apri('posizione');
    } else if (k === 'o' && !e.shiftKey) {
      e.preventDefault();
      apriFile();
    } else if ((k === 'z' || k === 'y') && vista && !annullaSuo(e.target)) {
      e.preventDefault();
      if (k === 'y' || e.shiftKey) vista.ripeti(); else vista.annulla();
    }
  });

  window.addEventListener('pagehide', () => {
    if (!vista) return;
    if (mostrata !== 'log') tieni({ punto: rigaOra() });
    if (vista.valore() !== salvato) {
      try { localStorage.setItem(CHIAVE_SOSPESO, JSON.stringify({ testo: vista.valore(), alle: Date.now() })); } catch (_) {}
      salva();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) salva(); else guardaDisco(); });
  window.addEventListener('focus', guardaDisco);

  // ── impostazioni e tema ───────────────────────────────────────────────────
  async function leggiImpostazioni() {
    try { impostazioni = (await window.SN_STORAGE?.getSettings?.()) || {}; } catch (_) { impostazioni = {}; }
    applicaImpostazioni();
  }
  function applicaImpostazioni() {
    if (TASTI && TASTI.usaScorciatoieFilo) TASTI.usaScorciatoieFilo(impostazioni.scorciatoie, impostazioni.combinazioni || {});
    window.SN_PAGE_THEME = impostazioni.theme || 'system';
    let theme = window.SN_PAGE_THEME;
    if (theme === 'system') theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.dataset.snTheme = theme;
    if (!vista) return;
    vista.modo({ segreti: opzioni().password !== false });
    if (forma) forma.aggiorna();
    cercaGuasto();
    riga.ridisegna();
    badaAllaCasella();
  }
  try { chrome.runtime.onMessage.addListener((m) => { if (m && m.type === MSG.SETTINGS_UPDATED) leggiImpostazioni(); }); } catch (_) {}

  // ── apertura ──────────────────────────────────────────────────────────────
  function vuoto(testo, { riprova = false } = {}) {
    area.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'cd-vuoto';
    const p = document.createElement('p');
    p.textContent = testo;
    box.appendChild(p);
    const tasto = (scritta, ic, fa) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cd-tasto';
      b.innerHTML = `${icona(ic)}<span></span>`;
      b.querySelector('span').textContent = scritta;
      b.addEventListener('click', fa);
      box.appendChild(b);
    };
    if (riprova) tasto('Riprova', 'retry', () => location.reload());
    else tasto('Apri un file dal computer…', 'folder', apriFile);
    area.appendChild(box);
  }

  const MOTIVI_APERTURA = {
    ignoto: 'Questo file non è più fra quelli aperti in Filo.',
    assente: 'Il file non c\'è più: forse è stato spostato o cancellato.',
    binario: 'Questo file non è testo, e Filo qui non sa mostrarlo.',
    grande: 'Il file è più grande di 10 MB, e Filo per ora non lo apre.',
    permessi: 'Il sistema non lascia leggere questo file a Filo.',
    occupato: 'Il file è bloccato da un altro programma.',
  };

  async function avvia() {
    const pronte = leggiImpostazioni();
    if (!id) { vuoto('Trascina qui un file, o sceglilo dal computer.'); return; }
    const r = await manda({ type: MSG.CODICE_LEGGI, id });
    if (!r || !r.ok) {
      if (r && r.nome) document.title = `${r.nome} — Filo`;
      vuoto(MOTIVI_APERTURA[r && r.motivo] || 'Non riesco ad aprire questo file.', { riprova: ['permessi', 'occupato', 'assente'].includes(r && r.motivo) });
      return;
    }
    await pronte;
    Object.assign(file, { nome: r.nome, percorso: r.percorso, formato: r.formato, incognito: !!r.incognito, fuori: !!r.fuori });
    testoChiesto(r);
    document.title = `${r.nome} — Filo`;
    mtimeNoto = r.mtimeMs;
    salvato = r.testo;
    let testo = r.testo;
    // Una modifica rimasta in sospeso (salvataggio fallito, pagina chiusa a metà) vince sul disco, se è più nuova.
    try {
      const s = JSON.parse(localStorage.getItem(CHIAVE_SOSPESO) || 'null');
      if (s && typeof s.testo === 'string' && s.testo !== testo && Number(s.alle) > Number(r.mtimeMs)) testo = s.testo;
      else localStorage.removeItem(CHIAVE_SOSPESO);
    } catch (_) {}
    const scelte = leggiScelte();
    file.linguaRiconosciuta = L.riconosci(r.percorso, r.testo).lingua;
    file.linguaScelta = scelte.lingua && L.lingua(scelte.lingua) ? scelte.lingua : '';
    file.codice = linguaAttiva() !== 'testo';
    file.rientroRiconosciuto = V.rientroDi(r.testo);
    file.rientroScelto = ['2', '4', '8', 'tab'].includes(scelte.rientro) ? scelte.rientro : '';
    file.comando = scelte.comando || L.comando(linguaAttiva(), r.percorso, piattaforma());
    file.comandoAMano = !scelte.comando || scelte.comandoAMano === true;
    tipo = F.forma(file.nome, testo, linguaAttiva());
    const daForma = tipo && !(scelte.comeTesto ?? file.comeTesto) && opzioni()[tipo] !== false;
    // Un testo che si vedrà a tabella o a pagina non si impagina intanto: con centomila righe sono secondi.
    area.hidden = daForma && tipo !== 'log';
    vista = V.crea(area, {
      codice: file.codice, lingua: linguaAttiva(), rientro: rientroAttivo(), etichetta: `Testo di ${file.nome}`,
      segreti: opzioni().password !== false, corpo: corpo(),
      onCambio: cambiato, onCursore: aggiornaColonna, onIncolla: incollato, onSegno: suSegno, onScorri: ricordaPunto,
    });
    // Ctrl+Z qui disfa il file, non torna alla pagina di prima (src/content/content.js).
    document.documentElement.dataset.filoCtrlZ = 'pagina';
    vista.imposta(testo);
    mettiCorpo();
    baseGuasto = r.testo;
    cambi.parti(r.testo, r.formato);
    presenta(daForma ? tipo : '', { riga: tipo === 'log' && daForma ? 1 : Math.max(1, Number(scelte.punto) || 1) });
    colonna = window.SN_COLONNA_STRUMENTI.crea({
      app: 'codice', colonna: $('colonna'), fianco: $('fianco'), suFianco: posaCasella,
      strumenti: window.SN_CODICE_PANNELLO.init({
        MSG, manda, vista: () => vista, file: () => file, tipo: () => tipo, mostrata: () => mostrata, cambi,
        separatore: () => (forma && forma.separatore ? forma.separatore() : ''), modo: modoTesto, cambiaModo, tieni, cambiaForma,
        cambiaLingua, cambiaRientro, cambiaComando, cambiaFormato, salvaSubito: salva, avviso, menu, copia, copriRiga, primaDiScrivere,
        vaiARiga, mostraNellaForma, salvaCopia, corpo, cambiaCorpo, aggiornaColonna,
        apri: (x, o) => colonna.apri(x, o), chiudi: () => colonna.chiudi(),
        apribileFuori: () => file.fuori, apriFuori: async () => { await salva(); const e = await manda({ type: MSG.CODICE_APRI_FUORI, id }); if (!e || !e.ok) avviso('Nessun altro programma ha aperto il file.'); },
      }),
    });
    window.__filoCodice = { vista: () => vista, file: () => ({ ...file }), salva, colonna: () => colonna, guardaDisco, forma: () => forma, mostrata: () => mostrata };
    if (testo !== salvato) cambiato();
    else cercaGuasto();
    cambi.rileggi().then(() => { metteSegni(); if (forma) forma.aggiorna(); aggiornaColonna(); });
    riga.parti();
    badaAllaCasella();
    setInterval(guardaDisco, GUARDA_DISCO_MS);
  }

  avvia();
})();
