// I tempi di risposta dei contatori (#3181): per ogni gesto in una superficie di Filo il tempo fino al fotogramma dopo,
// per elemento, e le attese che attraversano più viste, con la classe del PC. Nomi da elenchi chiusi e fasce, mai un
// indirizzo, un titolo o un testo. Regole: tests/unit/firestoreRulesContatoriTempi.test.mjs; elenchi: contatoriTempi.test.mjs.

(function (global) {
  'use strict';

  // Un documento per pseudonimo e ora, con l'id dell'ora: le regole del documento dell'ora sono già al tetto di espressioni.
  const VERSIONE = 1;
  const COLLEZIONE = 'contatori-tempi';
  const ALTRO = 'altro';

  // Sotto i 100 ms una risposta sembra immediata: le fasce fini stanno lì intorno.
  const FASCE = Object.freeze([
    ['ms50', 50], ['ms100', 100], ['ms200', 200], ['ms500', 500], ['s1', 1000], ['s2', 2000], ['oltre', Infinity],
  ]);
  const LENTO_MS = 100;
  const GESTI = Object.freeze(['clic', 'destro', 'tasto', 'rilascio']);

  // ── Dove: le superfici di Filo e le sue pagine, dall'indirizzo e mai da quello che mostrano ──────────────────
  const SUPERFICI = Object.freeze(['shell', 'barra', 'menu', 'riquadri', 'avvisi']);
  // Le cartelle di src/pages che il protocollo serve come filo://<nome>/, più la home (filo://newtab/).
  const PAGINE_INTERNE = Object.freeze(['newtab', 'home', 'options', 'preferences', 'editor', 'manage', 'history',
    'quaderno', 'security', 'spellcheck', 'archive', 'credits', 'board', 'decks', 'downloads', 'transparency', 'novita',
    'chatpura', 'registra', 'tastiera', 'redteam', 'error', 'foto', 'audio', 'password', 'ricorrenti', 'foglio', 'documento', 'contenuto']);
  const PAGINE = Object.freeze([...SUPERFICI, ...PAGINE_INTERNE, ALTRO]);
  const FILE_DELLA_SHELL = Object.freeze({ 'shell.html': 'shell', 'barra.html': 'barra', 'avvisi.html': 'avvisi' });

  // La superficie o la pagina di un indirizzo filo://; '' per tutto quello che non è Filo (le pagine web non si misurano).
  function paginaDi(url) {
    const m = /^filo:\/\/([a-z0-9_-]+)\/?([^?#]*)/i.exec(typeof url === 'string' ? url : '');
    if (!m) return '';
    const host = m[1].toLowerCase();
    const file = m[2].replace(/\/+$/, '').toLowerCase();
    if (host === 'shell') return Object.prototype.hasOwnProperty.call(FILE_DELLA_SHELL, file) ? FILE_DELLA_SHELL[file] : ALTRO;
    if (host === 'menu' || host === 'riquadri') return host;
    return PAGINE_INTERNE.includes(host) ? host : ALTRO;
  }

  // ── Gli elementi: zona.elemento, scritti dal codice ──────────────────────────────────────────────────────────
  // Copie degli elenchi del codice (la sentinella le confronta): le icone di SN_DISPOSIZIONE_ICONE.ICONE e le schede
  // di Gestione (il catalogo `gestione` di pannelliApp.js). Un'app scritta a parole non è nell'elenco: conta come «altro».
  const ICONE = Object.freeze(['help', 'translate', 'screenshot', 'registra', 'screenshotCrop', 'transcribe', 'share',
    'saveForLater', 'qrCode', 'colorPicker', 'fullscreen', 'back', 'forward', 'reload', 'closeTab', 'newTab', 'incognito',
    'openOptions', 'home', 'editorApp', 'feedbackApp', 'tastiera', 'detta', 'riapri', 'memorie', 'chatPura', 'mazzi', 'scacchissimi',
    'perDopo', 'scaricamenti', 'ricorrenti', 'bacheca', 'file', 'novita', 'redteam', 'impostazioni', 'profilo', 'ora', 'batteria', 'volume',
    'bluetooth', 'rete']);
  const SCHEDE_GESTIONE = Object.freeze(['cerca', 'priorita', 'oggi', 'fusioni', 'aggiornato', 'domande', 'domande-smistamento', 'domande-lavoro', 'domande-automatiche',
    'domande-archivio', 'inbox', 'waiting', 'queue', 'resolved', 'archived', 'fbstats', 'stats', 'automation', 'compiti',
    'ricorrenti', 'crediti', 'log', 'utenti', 'contatori', 'predefiniti', 'partenze']);
  const con = (zona, nomi) => nomi.map((n) => `${zona}.${n}`);
  // Il nome dato a mano con l'attributo data-misura, o ricavato da un attributo che il codice scrive già (DERIVATI).
  const ELEMENTI = Object.freeze({
    shell: Object.freeze([...con('schede', ['scheda', 'chiudi', 'nuova']), ...con('finestra', ['riduci', 'ingrandisci', 'chiudi']),
      ...con('nav', ['indietro', 'avanti', 'ricarica', 'home', 'impostazioni', 'app', 'account']), 'barra.maniglia',
      'feedback.disegna']),
    barra: Object.freeze(con('icone', ICONE)),
    menu: Object.freeze(con('icone', ICONE)),
    avvisi: Object.freeze([...con('avviso', ['chiudi', '0', '1', '2', '3'])]),
    newtab: Object.freeze(con('chat', ['campo', 'invia'])),
    manage: Object.freeze([...con('schede', SCHEDE_GESTIONE), ...con('contatori', ['rileggi', 'tempi_riga', 'tempi_classe', 'tempi_confronto'])]),
  });
  // Per superficie: [selettore, zona, attributo del dataset] o [selettore, nome intero]. Il primo che prende vince.
  const DERIVATI = Object.freeze({
    shell: Object.freeze([['.tab .close', 'schede.chiudi'], ['.tab', 'schede.scheda'], ['#tab-new', 'schede.nuova'],
      ['#win-min', 'finestra.riduci'], ['#win-max', 'finestra.ingrandisci'], ['#win-close', 'finestra.chiudi'],
      ['#nav-back', 'nav.indietro'], ['#nav-forward', 'nav.avanti'], ['#nav-reload', 'nav.ricarica'], ['#nav-home', 'nav.home'],
      ['#nav-settings', 'nav.impostazioni'], ['#nav-account', 'nav.account'],
      ['#barra-maniglia', 'barra.maniglia'], ['#feedback-draw', 'feedback.disegna']]),
    barra: Object.freeze([['[data-id]', 'icone', 'id']]),
    menu: Object.freeze([['[data-sn-icon-id]', 'icone', 'snIconId']]),
    avvisi: Object.freeze([['[data-azione]', 'avviso', 'azione']]),
    newtab: Object.freeze([['#input', 'chat.campo'], ['#sendBtn', 'chat.invia']]),
    manage: Object.freeze([['.gp-app[data-id]', 'schede', 'id'], ['.gp-voce[data-id]', 'schede', 'id']]),
  });
  const NOME_RE = /^[a-z][a-z0-9_]{0,30}\.[A-Za-z0-9_-]{1,40}$/;

  // Il nome che il renderer propone per un elemento: '' se non ne ha uno.
  function candidatoDi(pagina, el) {
    if (!el || typeof el.closest !== 'function') return '';
    const dato = el.closest('[data-misura]');
    if (dato) return String(dato.getAttribute('data-misura') || '');
    const regole = Object.prototype.hasOwnProperty.call(DERIVATI, pagina) ? DERIVATI[pagina] : [];
    for (const [sel, zona, attr] of regole) {
      const x = el.closest(sel);
      if (!x) continue;
      if (!attr) return zona;
      const v = x.dataset ? x.dataset[attr] : '';
      return v ? `${zona}.${v}` : '';
    }
    return '';
  }

  // pagina.zona.elemento se il nome è dell'elenco di quella pagina, altrimenti pagina.altro: il resto non esce.
  function elementoDi(pagina, candidato) {
    if (!PAGINE.includes(pagina)) return '';
    const l = Object.prototype.hasOwnProperty.call(ELEMENTI, pagina) ? ELEMENTI[pagina] : [];
    return typeof candidato === 'string' && l.includes(candidato) ? `${pagina}.${candidato}` : `${pagina}.${ALTRO}`;
  }
  const tuttiGliElementi = () => PAGINE.flatMap((p) => [
    ...(Object.prototype.hasOwnProperty.call(ELEMENTI, p) ? ELEMENTI[p] : []).map((e) => `${p}.${e}`), `${p}.${ALTRO}`,
  ]);

  // ── Le attese fra più viste ──────────────────────────────────────────────────────────────────────────────────
  const PAGINE_APERTE = Object.freeze([...PAGINE_INTERNE, ALTRO]);
  const VOLTE = Object.freeze(['prima', 'dopo']);
  const VISTE = Object.freeze(['nuova', 'riserva']);
  const FASI = Object.freeze(['disegno', 'usabile']);
  const STRATI = Object.freeze(['menu', 'riquadro']);
  const VERSI = Object.freeze(['apri', 'chiudi']);
  // Da quanto la scheda non era davanti.
  const ETA = Object.freeze([['m1', 60e3], ['m10', 600e3], ['h1', 3600e3], ['h6', 6 * 3600e3], ['g1', 86400e3], ['oltre', Infinity]]);
  // Oltre questo tempo un'attesa non si chiude più: la vista non è arrivata, e il conto andrebbe nella fascia sbagliata.
  const ATTESA_MAX_MS = 60 * 1000;

  // ── La classe del PC ─────────────────────────────────────────────────────────────────────────────────────────
  const RAM = Object.freeze([['g4', 4], ['g8', 8], ['g16', 16], ['g32', 32], ['oltre', Infinity]]);
  const CORE = Object.freeze([['c2', 2], ['c4', 4], ['c8', 8], ['c16', 16], ['oltre', Infinity]]);
  const IGNOTA = 'ignota';
  const GB = 1024 * 1024 * 1024;

  const nomi = (fasce) => Object.freeze(fasce.map(([k]) => k));
  const MAX_CONTO = 999999999;
  const intero = (n) => Number.isInteger(n) && n >= 0;
  const oggetto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const conto = (n) => (intero(n) ? Math.min(n, MAX_CONTO) : 0);

  function fasciaIn(fasce, v) {
    const n = Number(v);
    if (v == null || v === '' || typeof v === 'boolean' || !Number.isFinite(n) || n < 0) return '';
    const f = fasce.find(([, fino]) => n <= fino);
    return f ? f[0] : '';
  }
  const fascia = (ms) => fasciaIn(FASCE, ms);
  // `ramByte`: la memoria totale; `core`: i processori logici. Una misura che non c'è è «ignota».
  function classePc(ramByte, core) {
    // 8 GB di memoria si vedono un po' sotto (la scheda video ne tiene una parte): si arrotonda al GB.
    const r = Number(ramByte) > 0 ? fasciaIn(RAM, Math.round(Number(ramByte) / GB)) : '';
    const c = intero(core) && core > 0 ? fasciaIn(CORE, core) : '';
    return { ram: r || IGNOTA, core: c || IGNOTA };
  }

  function chiaveGesto(pagina, candidato, gesto, ms) {
    const e = elementoDi(pagina, candidato);
    const f = fascia(ms);
    return e && GESTI.includes(gesto) && f ? `${e}:${gesto}:${f}` : '';
  }
  function chiavePagina(pagina, { prima, riserva, fase, ms }) {
    const p = PAGINE_APERTE.includes(pagina) ? pagina : (PAGINE.includes(pagina) ? '' : ALTRO);
    const f = fascia(ms);
    return p && FASI.includes(fase) && f ? `pagina:${p}:${prima ? 'prima' : 'dopo'}:${riserva ? 'riserva' : 'nuova'}:${fase}:${f}` : '';
  }
  function chiaveStrato(strato, verso, ms) {
    const f = fascia(ms);
    return STRATI.includes(strato) && VERSI.includes(verso) && f ? `${strato}:${verso}:${f}` : '';
  }
  function chiaveSchedaNuova(riserva, ms) {
    const f = fascia(ms);
    return f ? `scheda_nuova:${riserva ? 'riserva' : 'nuova'}:${f}` : '';
  }
  function chiaveCambio(etaMs, ms) {
    const e = fasciaIn(ETA, etaMs);
    const f = fascia(ms);
    return e && f ? `cambio_scheda:${e}:${f}` : '';
  }
  function chiaveBarra(ms) {
    const f = fascia(ms);
    return f ? `barra_home:${f}` : '';
  }

  // ── Le chiavi di ogni misura: l'elenco chiuso intero, e la forma che ne tengono le regole ─────────────────────
  const prodotto = (...liste) => liste.reduce((acc, l) => acc.flatMap((a) => l.map((b) => (a ? `${a}:${b}` : b))), ['']);
  const MAPPE = Object.freeze(['gesti', 'attese']);
  const CAMPI = Object.freeze(['v', 'pseudonimo', 'giorno', 'mese', 'ora', 'app', 'os', 'ram', 'core', ...MAPPE]);

  function chiaviDi(campo) {
    if (campo === 'gesti') return prodotto(tuttiGliElementi(), GESTI, nomi(FASCE));
    if (campo === 'attese') {
      return [
        ...prodotto(['pagina'], PAGINE_APERTE, VOLTE, VISTE, FASI, nomi(FASCE)),
        ...prodotto(STRATI, VERSI, nomi(FASCE)),
        ...prodotto(['scheda_nuova'], VISTE, nomi(FASCE)),
        ...prodotto(['cambio_scheda'], nomi(ETA), nomi(FASCE)),
        ...prodotto(['barra_home'], nomi(FASCE)),
      ];
    }
    return [];
  }

  // Le regole confrontano stringhe: il trattino si scrive come classe, così nessun nome diventa un operatore.
  const esc = (s) => String(s).replace(/[-+]/g, (c) => `[${c}]`);
  const alternative = (l) => `(${l.map(esc).join('|')})`;
  const F = alternative(nomi(FASCE));
  // Gli elementi crescono a ogni identificatore nuovo: nelle regole ne sta la forma (pagina dell'elenco, poi zona ed
  // elemento senza spazi, barre né due punti); l'elenco chiuso lo tiene l'app.
  const CHIAVI_FORMA = Object.freeze({
    gesti: `${alternative(PAGINE)}[.](${ALTRO}|[a-z][a-z0-9_]{0,30}[.][A-Za-z0-9_-]{1,40})[:]${alternative(GESTI)}[:]${F}`,
    attese: `(pagina[:]${alternative(PAGINE_APERTE)}[:]${alternative(VOLTE)}[:]${alternative(VISTE)}[:]${alternative(FASI)}`
      + `|${alternative(STRATI)}[:]${alternative(VERSI)}|scheda_nuova[:]${alternative(VISTE)}|cambio_scheda[:]${alternative(nomi(ETA))}`
      + `|barra_home)[:]${F}`,
  });
  const unite = (voce) => `^(${voce}(#${voce})*)?$`;
  const FORME = Object.freeze({
    CHIAVI: Object.freeze(Object.fromEntries(MAPPE.map((c) => [c, unite(CHIAVI_FORMA[c])]))),
    CONTI: unite('[0-9]{1,9}'),
    RAM: `^${alternative([...nomi(RAM), IGNOTA])}$`,
    CORE: `^${alternative([...nomi(CORE), IGNOTA])}$`,
  });
  // I tetti di caratteri delle chiavi unite e dei conti uniti: almeno il doppio dell'elenco intero di oggi, e per i gesti
  // spazio per gli identificatori che verranno (ogni elemento nuovo porta 28 chiavi).
  const TETTI = Object.freeze({ gesti: [400000, 140000], attese: [160000, 40000] });

  // ── L'ora, in memoria: sta nell'ora dei contatori sotto `tempi` ─────────────────────────────────────────────
  function vuota() {
    return { gesti: {}, attese: {}, ram: IGNOTA, core: IGNOTA };
  }
  function dati(ora) {
    if (!oggetto(ora)) return vuota();
    if (!oggetto(ora.tempi)) ora.tempi = vuota();
    const d = ora.tempi;
    for (const c of MAPPE) if (!oggetto(d[c])) d[c] = {};
    return d;
  }
  // Senza un elenco intero in memoria: ogni campo ha la sua forma, e l'elenco chiuso si controlla al documento.
  const FORMA_RE = Object.freeze(Object.fromEntries(MAPPE.map((c) => [c, new RegExp(`^${CHIAVI_FORMA[c]}$`)])));
  const ammessa = (campo, chiave) => typeof chiave === 'string' && !!chiave && has(FORMA_RE, campo) && FORMA_RE[campo].test(chiave);
  function piuUno(ora, campo, chiave, pc) {
    if (!ammessa(campo, chiave)) return false;
    const d = dati(ora);
    d[campo][chiave] = conto(d[campo][chiave]) + 1;
    if (pc && oggetto(pc)) {
      if (nomi(RAM).includes(pc.ram)) d.ram = pc.ram;
      if (nomi(CORE).includes(pc.core)) d.core = pc.core;
    }
    return true;
  }
  const registraGesto = (ora, chiave, pc) => piuUno(ora, 'gesti', chiave, pc);
  const registraAttesa = (ora, chiave, pc) => piuUno(ora, 'attese', chiave, pc);

  // ── Il documento che esce: ricostruito dagli elenchi chiusi, mai copiato ───────────────────────────────────
  function contiPuliti(mappa, ammesse) {
    const out = {};
    if (!oggetto(mappa)) return out;
    for (const k of Object.keys(mappa)) {
      const n = mappa[k];
      if (ammesse.has(k) && intero(n) && n > 0) out[k] = String(conto(n));
    }
    return out;
  }
  let chiaviCache = null;
  const insiemi = () => (chiaviCache || (chiaviCache = Object.fromEntries(MAPPE.map((c) => [c, new Set(chiaviDi(c))]))));

  function documento({ pseudonimo, chiave, app, os, dati: ora }) {
    const C = global.SN_CONTATORI;
    const t = oggetto(ora) && oggetto(ora.tempi) ? ora.tempi : vuota();
    const [giorno, h] = String(chiave || '').split('T');
    const doc = {
      v: VERSIONE,
      pseudonimo: String(pseudonimo || ''),
      giorno: String(giorno || ''),
      mese: String(giorno || '').slice(0, 7),
      ora: String(h || ''),
      app: C ? C.versioneApp(app) : String(app || ''),
      os: C && C.OS.includes(os) ? os : 'altro',
      ram: [...nomi(RAM), IGNOTA].includes(t.ram) ? t.ram : IGNOTA,
      core: [...nomi(CORE), IGNOTA].includes(t.core) ? t.core : IGNOTA,
    };
    const s = insiemi();
    for (const c of MAPPE) doc[c] = contiPuliti(t[c], s[c]);
    return doc;
  }
  function senzaDati(doc) {
    return !doc || MAPPE.every((c) => !oggetto(doc[c]) || !Object.keys(doc[c]).length);
  }

  // La forma che chiedono le regole, e in più le chiavi dell'elenco chiuso intero.
  function valida(doc) {
    const no = (motivo) => ({ ok: false, motivo });
    const C = global.SN_CONTATORI;
    if (!oggetto(doc)) return no('non è un documento');
    const chiavi = Object.keys(doc);
    if (chiavi.length !== CAMPI.length || !CAMPI.every((k) => has(doc, k))) return no(`campi: ${chiavi.join(',')}`);
    if (doc.v !== VERSIONE) return no('versione');
    if (!C) return no('contatori non caricati');
    if (!C.PSEUDONIMO_RE.test(String(doc.pseudonimo))) return no('pseudonimo');
    if (!C.GIORNO_RE.test(String(doc.giorno)) || doc.mese !== String(doc.giorno).slice(0, 7)) return no('giorno');
    if (!C.ORA_RE.test(String(doc.ora))) return no('ora');
    if (!C.APP_RE.test(String(doc.app))) return no('versione dell\'app');
    if (!C.OS.includes(doc.os)) return no('sistema');
    if (!new RegExp(FORME.RAM).test(String(doc.ram))) return no('memoria');
    if (!new RegExp(FORME.CORE).test(String(doc.core))) return no('processori');
    const conti = new RegExp(FORME.CONTI);
    const s = insiemi();
    for (const c of MAPPE) {
      const m = doc[c];
      if (!oggetto(m)) return no(c);
      const ks = Object.keys(m);
      if (ks.some((k) => !s[c].has(k))) return no(`${c}: chiave fuori elenco`);
      const vs = Object.values(m);
      if (!vs.every((v) => typeof v === 'string')) return no(`${c}: valori`);
      const [tk, tv] = TETTI[c];
      if (ks.join('#').length > tk || vs.join('#').length > tv) return no(`${c}: oltre il tetto`);
      if (!new RegExp(FORME.CHIAVI[c]).test(ks.join('#')) || !conti.test(vs.join('#'))) return no(`${c}: forma`);
    }
    return { ok: true, motivo: '' };
  }

  global.SN_CONTATORI_TEMPI = {
    VERSIONE, COLLEZIONE, ALTRO, FASCE, LENTO_MS, GESTI, SUPERFICI, PAGINE_INTERNE, PAGINE, ICONE, SCHEDE_GESTIONE,
    ELEMENTI, DERIVATI, NOME_RE, PAGINE_APERTE, VOLTE, VISTE, FASI, STRATI, VERSI, ETA, ATTESA_MAX_MS, RAM, CORE, IGNOTA,
    MAPPE, CAMPI, CHIAVI_FORMA, FORME, TETTI,
    paginaDi, candidatoDi, elementoDi, tuttiGliElementi, fasciaIn, fascia, classePc,
    chiaveGesto, chiavePagina, chiaveStrato, chiaveSchedaNuova, chiaveCambio, chiaveBarra, chiaviDi,
    vuota, dati, registraGesto, registraAttesa, documento, senzaDati, valida,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
