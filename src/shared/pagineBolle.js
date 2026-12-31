// Le pagine che il modello scrive nelle bolle della chat (#2385): limiti, regole della porta, stato del turno salvato,
// busta del messaggio alla chat. Logica pura: il contenitore sta in src/main/pagineNelleBolle.js, la porta in
// src/main/services/portaPagine.js. Regole: tests/unit/pagineBolle.test.mjs.

(function (global) {
  'use strict';

  // Un modello scrive al più qualche centinaio di KB in un turno: il tetto non si tocca mai per caso, e chi lo passa
  // riceve il rifiuto col numero (CLAUDE.md § Limiti).
  const MAX_HTML = 1000000;
  const MAX_TITOLO = 120;
  const MAX_FONTI = 200;
  const MAX_RICHIESTA = 20000;
  const MAX_CHIEDI = 8000;
  const MAX_PER_MESSAGGIO = 20;
  const MAX_INDIRIZZI = 5000;
  const SCHEMA = 'filo-pagina';
  // Senza «persist:» la partizione vive in memoria: niente di quello che una pagina salva sopravvive.
  const PARTIZIONE = 'filo-pagine';
  // La seconda rete: la prima è la partizione senza rete (webRequest, proxy verso il nulla, WebRTC chiuso).
  const CSP = [
    "default-src 'none'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline'", 'img-src data: blob:',
    'font-src data:', 'media-src data: blob:', "connect-src 'none'", "frame-src 'none'", "worker-src 'none'",
    "form-action 'none'", "base-uri 'none'", "manifest-src 'none'", "object-src 'none'",
  ].join('; ');
  // Una pagina che tace per `silenzioMs` (ciclo infinito) o passa `memoriaMB` si chiude: ferma solo sé stessa.
  // Un collegamento vale come cliccato solo subito dopo il gesto (`linkMs`): un timer del codice non lo è.
  // `tastoMs`: quanto aspetta un Invio o uno spazio la conferma della porta che il fuoco è su un bottone.
  const LIMITI = Object.freeze({ silenzioMs: 5000, controlloMs: 500, memoriaMB: 1024, viveMax: 8, gestoMs: 10000, linkMs: 1000, tastoMs: 1000 });
  // Dalla pagina non partono: una pagina nuova vuole un turno della chat, i pannelli di riordino e archivio stanno solo lì,
  // e le uscite le dichiara il modello nel suo turno, mai il codice della pagina (#533).
  const TIPI_ESCLUSI = Object.freeze(['MOSTRA_PAGINA', 'PULISCI_TAB', 'CANCELLA_ARCHIVIO', 'DICHIARA_USCITE']);
  // Le letture locali che non costano crediti e partono senza clic.
  const LETTURE = Object.freeze(['tema', 'schede']);

  const testo = (v) => (v == null ? '' : String(v));
  const idValido = (id) => typeof id === 'string' && /^[0-9a-f]{16,64}$/.test(id);

  // L'azione MOSTRA_PAGINA come la scrive il modello: il codice e il titolo, o il rifiuto che gli torna da leggere.
  function controllaPagina(a) {
    const html = testo(a && (a.html ?? a.codice ?? a.contenuto ?? a.pagina));
    if (!html.trim()) return { ok: false, errore: 'la pagina è vuota: manca il codice HTML' };
    if (html.length > MAX_HTML) {
      return { ok: false, errore: `la pagina è di ${html.length} caratteri, il massimo è ${MAX_HTML}: scrivila più corta` };
    }
    return { ok: true, html, titolo: titoloDi(a) };
  }
  function titoloDi(a) {
    const t = testo(a && (a.titolo ?? a.title)).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    return t.length > MAX_TITOLO ? `${t.slice(0, MAX_TITOLO - 1)}…` : (t || 'Pagina');
  }

  // Le azioni lette nel turno, coi loro esiti: la porta le rimette davanti al dispatch come il modello le aveva (regola
  // dell'indirizzo scritto, dati letti che escono). Tagliarle può solo far chiedere di più: un testo accorciato o
  // un'azione tolta lasciano un segno di testo di altri, così il turno non torna mai più pulito.
  const MAX_AZIONI_LETTE = 300;
  const MAX_TESTO_LETTO = 200000;
  const SEGNO_TAGLIO = Object.freeze({ type: 'LETTURA_NON_CONSERVATA', _output: { daFuori: [{ testo: 'testo letto nel turno, non conservato per intero', fonte: 'dal turno che ha scritto la pagina' }] } });
  function contestoDelTurno(azioni) {
    let tagliato = false;
    const copia = (x, fondo) => {
      if (typeof x === 'string') {
        if (x.length <= MAX_TESTO_LETTO) return x;
        tagliato = true;
        return x.slice(0, MAX_TESTO_LETTO);
      }
      if (x == null || typeof x === 'number' || typeof x === 'boolean') return x;
      if (fondo > 12 || typeof x !== 'object') return null;
      if (Array.isArray(x)) return x.map((y) => copia(y, fondo + 1));
      const o = {};
      for (const [k, v] of Object.entries(x)) if (typeof v !== 'function' && v !== undefined) o[k] = copia(v, fondo + 1);
      return o;
    };
    let lista = (Array.isArray(azioni) ? azioni : []).filter((a) => a && typeof a === 'object' && a.type);
    if (lista.length > MAX_AZIONI_LETTE) { tagliato = true; lista = lista.slice(-(MAX_AZIONI_LETTE - 1)); }
    const out = lista.map((a) => copia(a, 0));
    if (tagliato && !out.some((a) => a && a.type === SEGNO_TAGLIO.type)) out.push(copia(SEGNO_TAGLIO, 0));
    return out;
  }

  // Lo stato del compito nel turno che ha scritto la pagina: le fonti lette, le azioni coi loro esiti, le parole
  // dell'utente, le uscite del suo perimetro (#533; non i sì dati nel riquadro, che valevano per quella richiesta). Conta
  // lui, non il contesto di adesso; il livello d'autonomia invece è sempre quello attuale.
  function statoDelTurno({ fonti = [], richiesta = '', parole = null, contesto = [], indirizzi = [], compito = null } = {}) {
    const uscite = (v) => (Array.isArray(v) ? v : []).filter((f) => typeof f === 'string').slice(0, 50).map((f) => f.slice(0, 40));
    const viste = new Set();
    const tenute = [];
    for (const f of Array.isArray(fonti) ? fonti : []) {
      if (!f || !Number.isInteger(f.classe) || f.classe < 1 || f.classe > 5) continue;
      const chiave = testo(f.chiave).slice(0, 200);
      const k = `${f.classe}|${chiave}`;
      if (viste.has(k)) continue;
      viste.add(k);
      tenute.push({ classe: f.classe, campo: f.campo ? testo(f.campo).slice(0, 40) : null, chiave, motivo: testo(f.motivo).slice(0, 300) });
    }
    // Oltre il tetto restano le più pesanti: una fonte tolta non può mai rendere più pulito il compito.
    tenute.sort((x, y) => y.classe - x.classe);
    const coda = (v) => { const s = testo(v); return s.length > MAX_RICHIESTA ? s.slice(-MAX_RICHIESTA) : s; };
    return {
      fonti: tenute.slice(0, MAX_FONTI), richiesta: coda(richiesta), parole: coda(parole == null ? richiesta : parole),
      contesto: contestoDelTurno(contesto),
      // I collegamenti del codice che il turno aveva già visto: dopo il disco `contesto` non lo sa più dire.
      indirizzi: (Array.isArray(indirizzi) ? indirizzi : []).filter((u) => typeof u === 'string' && u).slice(0, MAX_INDIRIZZI),
      ...(compito ? { compito: { perimetro: uscite(compito.perimetro), sempre: uscite(compito.sempre), dalMessaggio: uscite(compito.dalMessaggio) } } : {}),
    };
  }

  // Il testo letto non va sul disco (Filo promette che resta com'è andata, non il contenuto): al suo posto il segno che
  // c'era, e la porta chiede l'OK dove le servirebbe il testo.
  function senzaTesti(contesto) {
    const lista = Array.isArray(contesto) ? contesto : [];
    const C = global.SN_CONTESTO_AZIONI;
    const c = C ? C.contestoDaAzioni(lista) : { nonFidato: lista.some((a) => a && a._output) };
    return c.nonFidato || c.letto ? [SEGNO_TAGLIO] : [];
  }

  // Le pagine di una risposta come stanno nell'archivio, insieme al messaggio: codice e stato del turno.
  function perIlDisco(pagine) {
    const out = [];
    for (const p of Array.isArray(pagine) ? pagine : []) {
      if (!p || !idValido(p.id) || typeof p.html !== 'string' || !p.html || p.html.length > MAX_HTML) continue;
      const stato = p.stato || {};
      out.push({ id: p.id, titolo: titoloDi(p), html: p.html, stato: statoDelTurno({ ...stato, contesto: senzaTesti(stato.contesto) }) });
      if (out.length >= MAX_PER_MESSAGGIO) break;
    }
    return out;
  }

  // Il messaggio alla chat: vuoto o oltre il tetto si rifiuta col numero, mai tagliato.
  function controllaChiedi(t) {
    const s = testo(t).trim();
    if (!s) return { ok: false, errore: 'Il messaggio è vuoto.' };
    if (s.length > MAX_CHIEDI) return { ok: false, errore: `Il messaggio è di ${s.length} caratteri, il massimo è ${MAX_CHIEDI}.` };
    return { ok: true, testo: s };
  }

  function esterno() {
    if (!global.SN_ESTERNO && typeof require === 'function') require('./contenutoEsterno.js');
    return global.SN_ESTERNO;
  }
  // Come il messaggio arriva al modello: imbustato, mai come parole dell'utente.
  function perIlModello(t, titolo = '') {
    const E = esterno();
    const nome = E.neutralizza(titoloDi({ titolo }), { unaRiga: true });
    return `Dalla pagina «${nome}»:\n${E.imbusta({ tipo: 'DALLA_PAGINA', testo: testo(t), conIntestazione: true })}`;
  }
  // Il testo dentro la busta, per la bolla («dalla pagina: …»); '' se il messaggio non è una busta della pagina.
  function testoDallaPagina(t) {
    const { inizio, fine } = esterno().marcature('DALLA_PAGINA');
    const s = testo(t);
    const a = s.indexOf(inizio);
    const b = s.lastIndexOf(fine);
    if (a < 0 || b <= a) return '';
    return s.slice(a + inizio.length, b).replace(/^\n/, '').replace(/\n$/, '');
  }

  // Un valore che uscirebbe e non sta né nel codice che il modello ha scritto né nelle parole dell'utente di quel turno:
  // l'ha digitato qualcuno nella pagina o l'ha calcolato il suo codice, e vale come scritto dal modello dal nulla.
  function nataNellaPagina(valore, { html = '', richiesta = '' } = {}) {
    const v = testo(valore).trim();
    if (!v) return false;
    const sorgente = testo(html).replace(/&amp;/gi, '&');
    return !sorgente.includes(v) && !testo(richiesta).includes(v);
  }
  // Senza la prima riga il motore usa le regole di vent'anni fa, dove il corpo è alto quanto la finestra: chi scrive un
  // frammento non le vuole.
  function conDoctype(html) {
    const s = testo(html);
    return /^\s*(?:<!--[\s\S]*?-->\s*)*<!doctype/i.test(s) ? s : `<!doctype html>${s}`;
  }

  // Quello che una pagina tiene in un Blob o in una texture sta nei processi di Filo e della grafica, che non dicono di
  // chi è: la crescita in un giro si mette in conto alla pagina che in quel giro ha lavorato più di ogni altra. KB.
  const CRESCITA_MIN = 4096;
  const LAVORO_MIN = 0.03;
  function misura(metriche) {
    const m = { fuori: 0, dentro: new Map(), lavoro: new Map() };
    for (const x of Array.isArray(metriche) ? metriche : []) {
      const kb = (x.memory && x.memory.workingSetSize) || 0;
      if (x.type === 'Browser' || x.type === 'GPU') m.fuori += kb;
      if (x.type !== 'Tab') continue;
      m.dentro.set(x.pid, kb);
      m.lavoro.set(x.pid, (x.cpu && x.cpu.cumulativeCPUUsage) || 0);
    }
    return m;
  }
  function cresciutaFuori(prima, ora) {
    const cresciuta = ora.fuori - prima.fuori;
    if (cresciuta < CRESCITA_MIN) return { cresciuta: 0, pid: 0 };
    let pid = 0;
    let massimo = LAVORO_MIN;
    for (const [p, cpu] of ora.lavoro) {
      const lavoro = cpu - (prima.lavoro.get(p) || 0);
      if (lavoro > massimo) { massimo = lavoro; pid = p; }
    }
    return { cresciuta, pid };
  }

  // Un gesto vero dell'utente nella pagina, dagli eventi d'ingresso che vede il main: 'clic' vale da sé; 'tasto' (Invio
  // o spazio) vale solo se la porta conferma che il fuoco sta su un bottone o un link, non su un campo dove si scrive.
  function eGesto(input) {
    const t = input && input.type;
    if (t === 'mouseDown') return !input.button || input.button === 'left' ? 'clic' : '';
    if (t === 'gestureTap') return 'clic';
    if (t === 'keyDown' || t === 'rawKeyDown') return input.key === 'Enter' || input.key === ' ' ? 'tasto' : '';
    return '';
  }
  // Un clic vale un'azione: il gesto si consuma, e scade se nessuno lo usa.
  function gesti({ durataMs = LIMITI.gestoMs } = {}) {
    let alle = 0;
    return {
      segna(adesso = Date.now()) { alle = adesso; },
      consuma(adesso = Date.now()) {
        const ok = alle > 0 && adesso - alle <= durataMs;
        alle = 0;
        return ok;
      },
      c_e(adesso = Date.now()) { return alle > 0 && adesso - alle <= durataMs; },
    };
  }

  global.SN_PAGINE_BOLLE = Object.freeze({
    MAX_HTML, MAX_TITOLO, MAX_FONTI, MAX_RICHIESTA, MAX_CHIEDI, MAX_PER_MESSAGGIO, SCHEMA, PARTIZIONE, CSP, LIMITI,
    TIPI_ESCLUSI, LETTURE,
    MAX_AZIONI_LETTE, MAX_TESTO_LETTO, SEGNO_TAGLIO,
    idValido, controllaPagina, titoloDi, statoDelTurno, contestoDelTurno, perIlDisco, controllaChiedi, perIlModello,
    testoDallaPagina, nataNellaPagina, eGesto, gesti, conDoctype, misura, cresciutaFuori,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
