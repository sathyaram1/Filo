// Cronologia delle richieste ai modelli: una voce per chiamata, in file propri (userData/cronologia-ai), senza tetto.
// Non sta in storage.json, che si riscrive intero a ogni modifica; le voci nate in incognito restano in RAM.
// Regole: patterns/un-archivio-che-cresce-sta-in-file-suoi-a-sole-aggiunte.md; prove: tests/unit/historyStore.test.mjs, tests/ai-history-store.spec.mjs.

(function (global) {
  'use strict';

  const path = require('node:path');
  const { creaDeposito } = require('./depositoAggiunte');
  const Disco = require('../shim/storage');

  // Dove la cronologia stava in storage.json: serve alla migrazione, e il backup la rimette sotto questa chiave.
  const CHIAVE = global.SN_CONST.STORAGE_KEYS.HISTORY;

  function uuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2);
  }

  function cartella() {
    const root = require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA') ||require('electron').app.getPath('userData');
    return path.join(root, 'cronologia-ai');
  }

  function meseDi(it) {
    const d = new Date(it && it.timestamp);
    return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 7);
  }

  // Campi voluminosi che non hanno valore storico: lo screenshot del flusso Aiuto è un data URL da centinaia di KB per turno.
  function sanitizeInput(input) {
    if (!input || typeof input !== 'object') return input || {};
    const out = { ...input };
    delete out.screenshot;
    // «Non salva l'immagine» (#778) vale anche qui: delle pagine di Filo guardate resta quante erano.
    if (Array.isArray(out.fotoGuardate)) out.fotoGuardate = out.fotoGuardate.length;
    // Il tratto del filo davanti alla chat (#868) è fino a 100.000 token, ed è già nel filo: qui ne resta la misura.
    if (Array.isArray(out.filoTratto)) {
      const caratteri = out.filoTratto.reduce((n, m) => n + testoDi(m && m.content).length, 0);
      const immagini = out.filoTratto.reduce((n, m) => n + (Array.isArray(m && m.content) ? m.content.filter((p) => p && p.type === 'image_url').length : 0), 0);
      out.filoTratto = { messaggi: out.filoTratto.length, caratteri, ...(immagini ? { immagini } : {}) };
    }
    // Il pezzo di filo dato alla compattazione (SPEC-CONTESTO fase 4) è già nel filo, come il tratto: qui la misura.
    if (Array.isArray(out.daCompattare)) {
      out.daCompattare = { messaggi: out.daCompattare.length, caratteri: out.daCompattare.reduce((n, m) => n + testoDi(m && m.content).length, 0) };
    }
    return senzaMemoria(out);
  }

  // La memoria vive nei suoi file e lì si dimentica (#1541): una copia in chiaro qui la terrebbe dopo «dimentica».
  // Di un campo di memoria resta la misura; della busta MEMORIA_FILO dentro un altro testo (il CONTESTO della chat in
  // `parteUtente`, la Chat pura con la memoria) resta la busta con la misura dentro.
  const CAMPI_MEMORIA = ['profilo', 'preferenze', 'espansioni', 'lezioni', 'tolte', 'moduli'];
  const eMisura = (v) => isVoce(v) && Object.values(v).every((n) => Number.isFinite(n));
  function misura(v) {
    if (v === '' || (typeof v !== 'string' && !(v && typeof v === 'object')) || eMisura(v)) return v;
    if (typeof v === 'string') return { caratteri: v.length, righe: v.split('\n').filter((r) => r.trim()).length };
    return { caratteri: (JSON.stringify(v) || '').length };
  }
  function buste() {
    if (!global.SN_ESTERNO) require('../../shared/contenutoEsterno.js');
    const { inizio, fine } = global.SN_ESTERNO.marcature('MEMORIA_FILO');
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return { re: new RegExp(`${esc(inizio)}([\\s\\S]*?)${esc(fine)}`, 'g'), inizio, fine };
  }
  const MISURATA = /^\n?\[memoria: \d+ caratteri\]\n?$/;
  // Ogni stringa del valore passa da `fn`; lo stesso valore se nessuna cambia.
  function perStringhe(v, fn) {
    if (typeof v === 'string') return fn(v);
    if (!v || typeof v !== 'object') return v;
    let out = null;
    for (const k of Object.keys(v)) {
      const n = perStringhe(v[k], fn);
      if (n !== v[k]) { out = out || (Array.isArray(v) ? v.slice() : { ...v }); out[k] = n; }
    }
    return out || v;
  }
  // I testi di memoria di una voce: i campi e il dentro di ogni busta, per chi cerca una riga da dimenticare.
  function memoriaDi(input) {
    if (!isVoce(input)) return [];
    const { re } = buste();
    const dentro = [];
    perStringhe(input, (s) => { for (const m of s.matchAll(re)) if (!MISURATA.test(m[1])) dentro.push(m[1]); return s; });
    return [...CAMPI_MEMORIA.map((k) => input[k]).filter((v) => v != null && v !== ''), ...dentro];
  }
  // Lo stesso oggetto se non c'era niente da misurare: `redigi` conta solo le voci cambiate.
  function senzaMemoria(input) {
    if (!isVoce(input)) return input;
    let out = null;
    for (const k of CAMPI_MEMORIA) {
      if (!Object.hasOwn(input, k)) continue;
      const m = misura(input[k]);
      if (m !== input[k]) { out = out || { ...input }; out[k] = m; }
    }
    const { re, inizio, fine } = buste();
    const misurate = (s) => (s.includes(inizio)
      ? s.replace(re, (tutta, corpo) => (MISURATA.test(corpo) ? tutta : `${inizio}\n[memoria: ${corpo.trim().length} caratteri]\n${fine}`)) : s);
    return perStringhe(out || input, misurate);
  }

  // Le voci che entrano da un'altra strada (storage.json di prima, un backup) passano dalla stessa pulizia dell'append.
  const ripulita = (it) => (it.input && typeof it.input === 'object' ? { ...it, input: sanitizeInput(it.input) } : it);
  const isVoce = (it) => it && typeof it === 'object' && !Array.isArray(it);

  // Come l'overlay di storage.json per le altre chiavi: si vede solo dall'incognito e sparisce con la sua ultima finestra.
  let dellIncognito = [];

  // Si apre fuori dall'incognito anche se a chiederlo è una sua finestra: lì la vista di storage.json è vuota.
  let apertura = null;
  let aperto = null;
  function apri() {
    if (!apertura) {
      apertura = (async () => {
        // In memoria la vista della pagina (#1259): il testo intero mandato al modello si rilegge dal disco.
        const d = creaDeposito({
          cartella: cartella(), meseDi, leggero: vistaPagina, ricomponi: (l, dalDisco) => ({ ...l, input: dalDisco.input }), recenti: RECENTI,
        });
        await d.carica();
        await Disco.fuoriDaIncognito(() => migra(d));
        aperto = d;
        return d;
      })();
      apertura.catch(() => { apertura = null; });
    }
    return apertura;
  }

  // La chiave vecchia si toglie solo dopo che le voci sono nei file nuovi: un arresto a metà rifà la migrazione,
  // e gli id già presenti non si duplicano.
  async function migra(d) {
    const res = await chrome.storage.local.get(CHIAVE);
    const vecchia = res && res[CHIAVE];
    if (vecchia === undefined) return;
    const visti = new Set();
    const voci = [];
    for (const it of Array.isArray(vecchia) ? vecchia : []) {
      if (!isVoce(it)) continue;
      const id = typeof it.id === 'string' && it.id && !visti.has(it.id) ? it.id : uuid();
      visti.add(id);
      voci.push(ripulita(id === it.id ? it : { ...it, id }));
    }
    d.aggiungiMolti(voci, { inCoda: true });
    await chrome.storage.local.remove(CHIAVE);
  }

  // Le voci intere, lette dal disco: per chi porta fuori la cronologia (esportazione, backup). Aspetta le ripuliture già
  // chieste: il testo di una chat appena cancellata non esce in un backup fatto subito dopo.
  async function list() {
    await ripulitureInCorso;
    if (Disco.inIncognito()) return dellIncognito.slice();
    return (await apri()).tuttiInteri();
  }

  // Le voci come le mostra la pagina, dalla memoria.
  async function listaPagina() {
    if (Disco.inIncognito()) return dellIncognito.map(vistaPagina);
    return (await apri()).tutti();
  }

  const RECENTI = 50;
  // L'identificativo che il riquadro dà alla sua conversazione (#847): un codice, mai un testo.
  const CONVERSAZIONE = /^[A-Za-z0-9_-]{8,64}$/;
  const conversazioneDi = (e) => {
    const c = e.conversazione != null ? e.conversazione : (isVoce(e.input) ? e.input.conversazione : null);
    return typeof c === 'string' && CONVERSAZIONE.test(c) ? c : null;
  };

  async function append(entry) {
    const e = isVoce(entry) ? entry : {};
    const conversazione = conversazioneDi(e);
    const full = {
      ...(conversazione ? { conversazione } : {}),
      id: uuid(),
      timestamp: new Date().toISOString(),
      action: e.action,
      provider: e.provider,
      model: e.model,
      // Chi ha DAVVERO servito la risposta upstream (#421), quando il provider lo riporta: la controprova della politica
      // sui fornitori. Per voce e dettatura arriva dopo, via patch.
      servedBy: e.servedBy || null,
      // Servita da un fornitore escluso: la prova resta sulla voce, non solo in un log che nessuno riapre.
      policyViolation: e.policyViolation === true,
      input: sanitizeInput(e.input),
      output: e.output || '',
      origin: e.origin || '',
      costEur: e.costEur || 0,
      usage: e.usage || null,
      // Tempi del turno (ms dalla partenza): primo ragionamento, prima parola, prima azione, fine.
      timing: (e.timing && typeof e.timing === 'object') ? e.timing : null,
    };
    if (Disco.inIncognito()) {
      dellIncognito.unshift(full);
      return full;
    }
    try {
      return (await apri()).aggiungi(full) || full;
    } catch (e) {
      nonSalvata(e);
      return full;
    }
  }

  // Chi scrive la cronologia sta consegnando una risposta già pagata: un disco pieno o un file bloccato perde la voce, mai la risposta.
  function nonSalvata(e) {
    console.warn('[Filo cronologia AI] voce non salvata:', (e && e.message) || e);
  }

  // Una voce sola, senza svuotare tutto: il suo mese si riscrive, e il testo sparisce dal disco.
  async function remove(id) {
    if (Disco.inIncognito()) {
      dellIncognito = dellIncognito.filter((it) => it.id !== id);
      return dellIncognito.slice();
    }
    const d = await apri();
    await d.togliAPezzi([id]);
    return d.tutti();
  }

  // Pochi campi di una voce già scritta («chi ha servito» delle chiamate audio arriva secondi dopo): una riga in coda.
  async function patch(id, campi) {
    if (!id || !campi || typeof campi !== 'object') return null;
    // L'ingresso in memoria è un estratto: una modifica che lo toccasse non arriverebbe intera al disco.
    const { input: _, ...fields } = campi;
    const i = dellIncognito.findIndex((it) => it.id === id);
    if (i >= 0) {
      dellIncognito[i] = { ...dellIncognito[i], ...fields };
      return dellIncognito[i];
    }
    if (Disco.inIncognito()) return null;
    try {
      return (await apri()).aggiorna(id, fields);
    } catch (e) {
      nonSalvata(e);
      return null;
    }
  }

  async function clear() {
    if (Disco.inIncognito()) { dellIncognito = []; return; }
    (await apri()).svuota();
  }

  // Riscrive le voci che `fn` cambia (una chat cancellata toglie il suo testo, #866): costi e tempi restano, e il testo
  // tolto non resta su disco in una riga di prima. Dal disco a pezzi, senza fermare l'app (#1259): `inizio` (ms) scarta
  // le voci nate prima, `grezza(riga)` falso le righe che `fn` non cambierebbe (`SN_CHAT_ARCHIVE.filtroGrezzo`).
  let ripulitureInCorso = Promise.resolve();
  function redigi(fn, opzioni) {
    const lavoro = redigiOra(fn, opzioni);
    ripulitureInCorso = ripulitureInCorso.then(() => lavoro).catch(() => {});
    return lavoro;
  }

  async function redigiOra(fn, { inizio = null, grezza = null } = {}) {
    const daIlInizio = Number.isFinite(inizio) ? inizio : null;
    const tocca = (it) => {
      if (daIlInizio == null || !it || it.timestamp == null) return true;
      const t = Date.parse(it.timestamp);
      return !(t < daIlInizio);
    };
    const ripulisci = (it) => (tocca(it) ? fn(it) : it);
    let cambiate = 0;
    dellIncognito = dellIncognito.map((it) => { const n = ripulisci(it); if (n && n !== it) { cambiate++; return n; } return it; });
    if (Disco.inIncognito()) return cambiate;
    const dalMese = daIlInizio == null ? null : new Date(daIlInizio).toISOString().slice(0, 7);
    return cambiate + await (await apri()).riscriviAPezzi(ripulisci, { grezza: typeof grezza === 'function' ? grezza : null, dalMese });
  }

  // Il dettaglio di una voce (#847): l'ingresso intero letto dal disco e, se è nata in un riquadro, tutti i turni
  // della stessa conversazione in ordine. Solo i campi che il dettaglio mostra.
  async function dettaglio(id) {
    const tutte = Disco.inIncognito() ? dellIncognito : null;
    const d = tutte ? null : await apri();
    const voce = tutte ? tutte.find((it) => it.id === id) : (d.prendi(id) && await d.intero(id));
    if (!voce) return null;
    const stessa = voce.conversazione
      ? (tutte || d.tutti()).filter((it) => it.conversazione === voce.conversazione).reverse()
      : [voce];
    const turni = [];
    for (const it of stessa) {
      const pieno = it.id === voce.id ? voce : (tutte ? it : await d.intero(it.id));
      if (pieno) turni.push(turnoDi(pieno));
    }
    return { id, conversazione: voce.conversazione || null, turni };
  }

  // Un turno del dettaglio: cosa si è chiesto e cosa ha risposto il modello.
  function turnoDi(it) {
    const inp = it.input;
    const base = {
      id: it.id, action: it.action, model: it.model || '', timestamp: it.timestamp, output: it.output || '',
      costEur: it.costEur || 0, origin: it.origin || '',
    };
    if (typeof inp === 'string') return { ...base, domanda: inp };
    if (!isVoce(inp)) return base;
    const dopo = Array.isArray(inp.turniDopo) ? inp.turniDopo : [];
    const ultima = dopo.map((m) => m && m.role).lastIndexOf('user');
    return {
      ...base,
      selezione: inp.selection ? String(inp.selection) : '',
      frase: inp.sentence ? String(inp.sentence) : '',
      title: inp.title ? String(inp.title) : '',
      url: inp.url ? String(inp.url) : '',
      domanda: ultima >= 0 ? testoDi(dopo[ultima].content) : domandaDi(inp),
      seguito: ultima >= 0,
    };
  }

  // Un backup: entrano le voci che mancano, dietro alle presenti. Ritorna quante ne sono entrate.
  async function importa(lista) {
    if (!Array.isArray(lista)) return 0;
    const voci = lista.filter(isVoce).map((it) => ripulita(typeof it.id === 'string' && it.id ? it : { ...it, id: uuid() }));
    if (Disco.inIncognito()) {
      const presenti = new Set(dellIncognito.map((it) => it.id));
      const nuove = voci.filter((it) => !presenti.has(it.id) && presenti.add(it.id));
      dellIncognito.push(...nuove);
      return nuove.length;
    }
    return (await apri()).aggiungiMolti(voci, { inCoda: true }).length;
  }

  function resetIncognito() {
    dellIncognito = [];
  }

  // All'avvio, in sottofondo: la migrazione e la lettura dei file non aspettano la prima richiesta.
  function prepara() {
    return Disco.inIncognito() ? Promise.resolve() : apri().then(() => {});
  }

  // Le voci da cui si misurano gli host (#1371), le stesse da ogni finestra: da un incognito se ne leggono tempi e
  // token, mai un testo. `vociPronte` non aspetta: null finché i file non sono letti.
  function vociPronte() {
    if (aperto) return aperto.tutti();
    apri().catch(() => {});
    return null;
  }
  const vociMisurate = async () => (await apri()).tutti();

  // La pagina mostra dell'ingresso un estratto (gli stessi campi di formatInput in pages/history/history.js):
  // il testo della pagina e i messaggi interi non attraversano l'IPC.
  const ESTRATTO = 1000;
  function vistaPagina(it) {
    if (!isVoce(it)) return it;
    const inp = it.input;
    if (typeof inp === 'string') return { ...it, input: inp.slice(0, ESTRATTO) };
    if (!isVoce(inp)) return it;
    const breve = {};
    for (const k of ['selection', 'title', 'url']) if (inp[k]) breve[k] = String(inp[k]).slice(0, ESTRATTO);
    const domanda = domandaDi(inp);
    if (domanda) breve.userMessage = domanda.slice(0, ESTRATTO);
    return { ...it, input: breve };
  }

  // Quello che l'utente ha chiesto, ovunque la richiesta lo tenga: una voce della chat lo ha fra i messaggi del turno.
  function domandaDi(inp) {
    if (inp.userMessage) return String(inp.userMessage);
    if (inp.instruction) return String(inp.instruction);
    const giro = Array.isArray(inp.threadMessages) ? inp.threadMessages : Array.isArray(inp.messages) ? inp.messages : [];
    const i = Number.isInteger(inp.indiceDomanda) && giro[inp.indiceDomanda] && giro[inp.indiceDomanda].role === 'user'
      ? inp.indiceDomanda
      : giro.map((m) => m && m.role).lastIndexOf('user');
    return i >= 0 ? testoDi(giro[i].content) : '';
  }

  function testoDi(c) {
    if (typeof c === 'string') return c;
    if (Array.isArray(c)) return c.filter((p) => p && p.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n');
    return '';
  }

  global.SN_HISTORY = {
    list, listaPagina, dettaglio, append, patch, remove, clear, redigi, importa, prepara, resetIncognito, vistaPagina, cartella,
    memoriaDi, senzaMemoria, vociPronte, vociMisurate,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
