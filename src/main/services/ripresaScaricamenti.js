// Uno scaricamento chiesto una volta arriva in fondo da solo (#4307). Il primo tentativo è di Chromium (downloads.js); alla
// caduta il pezzo passa qui, che aspetta rete, spazio o accesso e continua dal punto in cui era, anche dopo un riavvio.
// Chromium da solo smette dopo cinque tentativi e all'uscita cancella il pezzo. Prove: tests/download-riprende.spec.mjs.

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const R = require('./ripresaRegole');
const PrimoClic = require('./primoClicDelFile');
const { sorveglia } = require('./scaricoSorvegliato');
const creaDeposito = require('./ripresaDeposito');

const PARTE = '.filo-part';
const TICK_MS = 1000;
const SALVA_MS = 3000;
// Il silenzio dopo cui si ricomincia la richiesta: costa poco se il pezzo si può continuare, tutto il file se no.
const SILENZIO_MS = 60_000;
const SILENZIO_DA_CAPO_MS = 10 * 60_000;
// Caduta la connessione si riprova subito: quasi sempre è stato un attimo. Se il sito tace, la riga dice che aspetta.
const DOPO_CADUTA_MS = 500;
const TACE_MS = 3000;
// La pagina del clic si rilegge per ritrovarne il collegamento rinnovato: basta il suo testo, e non blocca il file.
const PAGINA_MAX = 4 * 1024 * 1024;
const PAGINA_MS = 30_000;
// Oltre un giorno di rifiuti, a Filo aperto e rete presente, non è più un intoppo passeggero.
const RIFIUTI_MAX_MS = 24 * 60 * 60_000;
// Il disco non si riempie fino all'ultimo byte: il sistema e Filo devono poter scrivere.
const MARGINE_SPAZIO = 1024 * 1024;
// Un accesso in corso cambia i cookie molte volte: un tentativo per volta.
const DOPO_COOKIE_MS = 3000;
const FRA_TENTATIVI_ACCESSO_MS = 15_000;
const INIZIO_PAGINA = 64 * 1024;
const RIFA_VIDEO_MS = 60_000;
// Una copia così grande all'uscita farebbe aspettare chi chiude: più giù si rifà da capo.
const COPIA_IN_USCITA_MAX = 256 * 1024 * 1024;

const PRIVATI = ['_pagina', '_apertaDa', '_presentata', '_nome', '_nomeChiesto', '_perConto', '_quarantena', '_consenso', '_consensoSito',
  '_arrivato', '_primo', '_servito', '_eraPagina', '_partitoDavanti','_riprovabile', '_filoEsito', '_filoInizio', '_avvisata'];

const delWeb = (u) => /^https?:/i.test(String(u || ''));
const electron = () => require('electron');
const sito = (u) => { try { return globalThis.SN_ESEGUIBILI.sito(u); } catch (_) { return ''; } };
const grandezza = (p) => { try { return p ? fs.statSync(p).size : 0; } catch (_) { return 0; } };

module.exports = function creaRiprese(D) {
  const { records, scopeOf } = D;
  const deposito = creaDeposito(() => path.join(electron().app.getPath('userData'), 'scaricamenti'));
  // Le voci di una finestra in incognito già chiusa che l'utente ha lasciato finire: fuori dall'elenco, ancora vive.
  const senzaFinestra = new Set();
  const tutte = () => [...records.values(), ...senzaFinestra];

  const dati = (rec) => rec._r || (rec._r = { pezzo: '', sicuri: 0, etag: '', lastModified: '', totale: 0, volta: 0, massimo: 0, rifiutiMs: 0, metodo: '', metodoPrimo: '', posto: '', preso: false, compresso: false });
  const riprendibile = (rec) => !!R.validatore(dati(rec));
  const conPezzo = (rec) => !!(rec._r && rec._r.pezzo);

  // ─── dati su disco ────────────────────────────────────────────────────────
  const INTERE = new Set(['waiting', 'progressing', 'paused']);
  function daTenere(rec) {
    // Un `data:` o un `blob:` non si richiede più, ma se è già arrivato tutto può aspettare la risposta.
    if (scopeOf(rec) || !(delWeb(rec._primo || rec.url) || rec.via || rec._arrivato)) return false;
    if (rec.state === 'pending') return !rec._piuFile;
    return INTERE.has(rec.state) || (rec.state === 'interrupted' && (conPezzo(rec) || !!rec.causa));
  }
  function foto() {
    const voci = [];
    const daButtare = [];
    for (const rec of tutte()) {
      if (scopeOf(rec)) { if (conPezzo(rec)) daButtare.push(rec._r.pezzo); continue; }
      if (!daTenere(rec)) continue;
      const pub = Object.fromEntries(Object.entries(rec).filter(([k]) => !k.startsWith('_')));
      const priv = Object.fromEntries(PRIVATI.filter((k) => rec[k] !== undefined && rec[k] !== null).map((k) => [k, rec[k]]));
      voci.push({ pub, priv, r: rec._r || null });
    }
    return { voci, daButtare };
  }
  const salva = () => { if (!deposito.chiuso()) deposito.scrivi(foto()); };

  // Torna le voci da rimettere nell'elenco. Ciò che stava scendendo aspetta la rete, il resto resta com'era.
  function carica() {
    const { voci, daButtare } = deposito.leggi();
    for (const p of daButtare) cancella(p);
    const fuori = [];
    for (const v of voci) {
      if (!v || !v.pub || !v.pub.id) continue;
      const rec = { ...v.pub, ...v.priv, _scope: '' };
      if (v.r) rec._r = { ...dati({}), ...v.r };
      if (rec._arrivato && !grandezza(rec._r && rec._r.pezzo)) rec._arrivato = false;
      if (rec.state === 'progressing' || rec.state === 'waiting') {
        if (D.daSoli()) Object.assign(rec, { state: 'waiting', attesa: { motivo: 'rete', da: new Date().toISOString(), alle: 0 }, _alle: Date.now() + 2000 });
        else Object.assign(rec, { state: 'interrupted', attesa: null, endedAt: new Date().toISOString() });
      }
      rec.receivedBytes = rec._r && !rec.via ? Math.min(grandezza(rec._r.pezzo), rec._r.sicuri || 0) : 0;
      rec.nota = rec.via ? '' : rec.nota;
      fuori.push(rec);
    }
    if (fuori.length) sveglia();
    return fuori;
  }
  const pezziTenuti = () => tutte().filter(conPezzo).map((r) => r._r.pezzo);

  // ─── il pezzo ─────────────────────────────────────────────────────────────
  // Solo file che Filo ha scritto come pezzi: un percorso letto dal disco non fa cancellare altro.
  function cancella(p) {
    if (!p || !(p.endsWith(PARTE) || D.inQuarantena(p))) return;
    try { fs.unlinkSync(p); } catch (_) {}
  }
  function buttaPezzo(rec) {
    const r = rec._r;
    if (!r || !r.pezzo) return;
    const p = r.pezzo;
    r.pezzo = ''; r.sicuri = 0;
    // Chi sta ancora scrivendo chiude prima: su Windows un file aperto non si cancella.
    if (rec._fine) rec._fine.then(() => cancella(p)); else cancella(p);
  }
  // In incognito il nome del file non resta su disco nemmeno se Filo si blocca: il pezzo si chiama a caso.
  const nomePezzo = (rec, nome) => `${scopeOf(rec) ? rec.id : nome}${PARTE}`;
  function nuovoPezzo(rec) {
    const dir = rec._quarantena ? D.quarantineDir() : path.dirname(dati(rec).posto || rec.savePath || path.join(D.downloadsDir(), 'x'));
    return D.uniquePath(dir, nomePezzo(rec, path.basename(rec.savePath || rec.filename)));
  }
  // Il pezzo di Chromium cambia nome prima che lui lo cancelli. Su Windows un file aperto non si rinomina ma si collega.
  function prendiPezzo(rec, da, { uscita = false } = {}) {
    const a = nuovoPezzo(rec);
    try { fs.renameSync(da, a); return a; } catch (_) {}
    try { fs.linkSync(da, a); return a; } catch (_) {}
    try {
      if (uscita && grandezza(da) > COPIA_IN_USCITA_MAX) return '';
      fs.copyFileSync(da, a);
      return a;
    } catch (_) { return ''; }
  }

  // ─── da Chromium a qui ────────────────────────────────────────────────────
  function segui(rec, item, ses, catena) {
    if (!delWeb(rec.url)) return;
    const r = dati(rec);
    Object.assign(r, {
      pezzo: item.getSavePath(), etag: item.getETag() || '', lastModified: item.getLastModifiedTime() || '', totale: item.getTotalBytes() || 0,
      metodo: PrimoClic.metodoDi(ses, rec.url), metodoPrimo: PrimoClic.metodoDi(ses, catena[0] || rec.url),
    });
    sveglia();
    salva();
    spazioMancante(rec, 0).then((manca) => { if (manca > 0 && D.liveItems.get(rec.id) === item && !rec._final) D.ferma(rec, 'spazio', manca); }).catch(() => {});
  }
  // Una volta per caduta: la versione del file può essere cambiata se Chromium ha ricominciato da sé.
  function togli(rec, item, { uscita = false } = {}) {
    const r = dati(rec);
    const da = item.getSavePath();
    r.etag = item.getETag() || r.etag;
    r.lastModified = item.getLastModifiedTime() || r.lastModified;
    r.totale = item.getTotalBytes() || r.totale;
    r.preso = r.preso || rec.receivedBytes > 0;
    r.pezzo = '';
    if (rec.receivedBytes > 0 && (riprendibile(rec) || (r.totale && rec.receivedBytes === r.totale))) r.pezzo = prendiPezzo(rec, da, { uscita });
    r.sicuri = grandezza(r.pezzo);
    r.massimo = Math.max(r.massimo, r.sicuri);
    if (rec._quarantena) rec.savePath = r.pezzo;
    rec._eraPagina = rec.receivedBytes > 0 ? R.HTML.test(rec.mime || '') : require('./riprovaConPagina').eraPagina(rec);
  }
  // `stato`: la risposta del sito, se ha rifiutato. `causa`: fermo subito, senza riprovare.
  // `pausa`: l'utente l'aveva fermato, e fermo resta.
  function subentra(rec, item, { stato = 0, causa = '', manca = 0, pausa: inPausa = false } = {}) {
    // Chromium aggiorna il suo conto ogni mezzo secondo: quanto è sceso lo dice il disco.
    if (!stato) { try { rec.receivedBytes = Math.max(item.getReceivedBytes() || rec.receivedBytes, grandezza(item.getSavePath())); } catch (_) {} }
    togli(rec, item);
    D.liveItems.delete(rec.id);
    // Senza un byte si può essere ancora dentro il suo will-download, dove annullare non si può.
    const annullaLui = () => { try { item.cancel(); } catch (_) {} };
    if (rec.receivedBytes) annullaLui(); else setImmediate(annullaLui);
    rec.receivedBytes = dati(rec).sicuri;
    if (!records.has(rec.id) && scopeOf(rec)) senzaFinestra.add(rec);
    if (causa) { ferma(rec, causa, { manca }); return; }
    if (rec.state === 'pending') { rec.endedAt = null; racconta(rec); return; }
    if (!candidati(rec).length) { ferma(rec, 'modulo'); return; }
    if (inPausa) { pausa(rec); return; }
    const v = stato ? R.verdettoStato(stato) : { motivo: 'rete' };
    // Il sito ha rifiutato un «Salva file», che Chromium fa senza dire da dove si arriva: si rifà subito presentando la
    // pagina (#1886.1). Lo stato non arriva sempre: basta che non sia sceso niente.
    if (rec._rifatto && (stato || !rec.receivedBytes) && v.motivo !== 'occupato') { rec.state = 'progressing'; tenta(rec, { manuale: true }); return; }
    if (!D.daSoli()) ferma(rec, '', { nota: PrimoClic.percheRifiutato(stato) });
    else if (v.causa) ferma(rec, v.causa);
    else if (stato) aspetta(rec, v.motivo);
    else { azzera(rec); rec.state = 'progressing'; sveglia(); racconta(rec); tenta(rec, { caduta: true }); }
  }
  // Un «Salva immagine come…» o un video in streaming caduto: il suo pezzo, se c'è, è già in `_r`.
  function adotta(rec, { stato = 0, nota = '', causa = '' } = {}) {
    const r = dati(rec);
    if (r.pezzo && !riprendibile(rec)) buttaPezzo(rec);
    r.sicuri = grandezza(r.pezzo);
    r.massimo = Math.max(r.massimo, r.sicuri);
    rec.receivedBytes = r.sicuri;
    if (rec.state === 'pending') { Object.assign(rec, { _quarantena: true, _nomeChiesto: rec._nome, savePath: r.pezzo }); racconta(rec); return; }
    if (causa) ferma(rec, causa, { manca: Math.max(0, (rec.totalBytes || 0) - r.sicuri) });
    else if (!D.daSoli()) ferma(rec, '', { nota });
    else aspetta(rec, stato ? R.verdettoStato(stato).motivo || 'sito' : R.motivoDaErrore('', { inRete: inRete() }));
  }
  // Il file è al suo posto: del pezzo non resta niente da ricordare.
  function finito(rec) { rec._r = null; senzaFinestra.delete(rec); libera(rec); salva(); }

  // ─── stati ────────────────────────────────────────────────────────────────
  function libera(rec) { try { require('./cookies').sessioneLiberata(rec._sessione); } catch (_) {} }
  function racconta(rec, tipo = 'progress') {
    D.persist();
    salva();
    if (!INTERE.has(rec.state)) libera(rec);
    D.broadcast(tipo, rec);
  }
  const azzera = (rec) => { rec.causa = ''; rec.manca = 0; rec.attesa = null; rec._alle = 0; rec.nota = ''; rec.endedAt = null; rec.paused = false; };

  function aspetta(rec, motivo, { fraMs, chiesto = false } = {}) {
    const r = dati(rec);
    const ms = fraMs === undefined ? R.pausaMs(motivo, r.volta) : fraMs;
    if (fraMs === undefined || chiesto) r.volta += 1;
    const da = (rec.attesa && rec.attesa.da) || new Date().toISOString();
    azzera(rec);
    Object.assign(rec, { state: 'waiting', _alle: Date.now() + ms, _chiestoDalSito: chiesto });
    rec.attesa = { motivo, da, alle: rec._alle };
    rec._campioni = [];
    sveglia();
    racconta(rec);
  }

  // Fermo finché l'utente non fa qualcosa. `causa` vuota: la ripresa da sola è spenta, e decide «Riprova».
  function ferma(rec, causa, { nota = '', manca = 0, riprovabile = true, muto = false } = {}) {
    if (!records.has(rec.id)) { senzaFinestra.delete(rec); buttaPezzo(rec); salva(); return; }
    const gia = rec.state === 'interrupted' && rec.causa === causa && !!causa;
    // Un pezzo che non si può più continuare non resta fra i file dell'utente.
    if (causa === 'sparito' || (causa === 'modulo' && !candidati(rec).length)) { buttaPezzo(rec); rec.receivedBytes = 0; }
    azzera(rec);
    Object.assign(rec, { state: 'interrupted', causa, manca, nota, _riprovabile: riprovabile, endedAt: new Date().toISOString() });
    if (causa === 'accesso' || causa === 'modulo') guardaAccesso(rec);
    sveglia();
    racconta(rec, gia ? 'progress' : 'error');
    if (gia || muto) return;
    D.contaFine(rec);
    D.contaNonRiuscito(rec);
    if (!causa || rec._avvisata !== causa) { rec._avvisata = causa; avvisa(rec); salva(); }
  }

  // Uno per causa: quattro file fermi per il disco pieno sono una notizia sola.
  let avvisoSpazio = null;
  function avvisa(rec) {
    if (rec.causa !== 'spazio') { D.avvisaFermo(rec); return; }
    clearTimeout(avvisoSpazio);
    avvisoSpazio = setTimeout(() => {
      const fermi = [...records.values()].filter((x) => x.causa === 'spazio' && x.state === 'interrupted' && scopeOf(x) === scopeOf(rec));
      if (fermi.length) D.avvisaFermo(fermi[0], fermi.length);
    }, 1200);
    avvisoSpazio.unref?.();
  }

  // ─── comandi dell'utente ──────────────────────────────────────────────────
  function smetti(rec) {
    const g = rec._motore;
    rec._motore = null;
    if (g) g.ac.abort();
  }
  function pausa(rec) {
    smetti(rec);
    azzera(rec);
    Object.assign(rec, { state: 'paused', paused: true, canResume: true });
    racconta(rec);
  }
  function annulla(rec) {
    smetti(rec);
    buttaPezzo(rec);
    azzera(rec);
    Object.assign(rec, { state: 'cancelled', canResume: false, endedAt: new Date().toISOString() });
    if (rec._quarantena) { rec._quarantena = false; rec.savePath = ''; }
    senzaFinestra.delete(rec);
    racconta(rec, 'error');
    D.contaFine(rec);
  }
  function riparti(rec) {
    if (rec._motore) return;
    const r = dati(rec);
    r.volta = 0; r.rifiutiMs = 0;
    azzera(rec);
    rec._avvisata = undefined;
    // La riga riparte subito: il sito può metterci un attimo a rispondere, e un clic senza effetto sembra rotto.
    Object.assign(rec, { state: 'progressing', _campioni: [], _filoEsito: null, _final: false });
    rec.receivedBytes = r.pezzo ? rec.receivedBytes : 0;
    if (!r.totale) rec.totalBytes = 0;
    D.persist();
    D.broadcast('progress', rec);
    tenta(rec, { manuale: true });
  }
  // Tolta dall'elenco: niente più da riprendere.
  function dimentica(rec) { smetti(rec); senzaFinestra.delete(rec); buttaPezzo(rec); salva(); }
  function finestraChiusa(rec) {
    if (rec._motore || rec._aMano || rec.state === 'waiting' || D.liveItems.has(rec.id)) senzaFinestra.add(rec);
    else buttaPezzo(rec);
    salva();
  }

  // ─── il tentativo ─────────────────────────────────────────────────────────
  // Un modulo inviato non si rimanda mai da solo: potrebbe ripetere un ordine. L'indirizzo a cui portava, se è una
  // lettura, sì. Col pezzo si comincia da chi lo ha servito (un altro specchio ha un'altra versione), senza dal clic.
  function candidati(rec) {
    const r = dati(rec);
    const primo = delWeb(rec._primo) && r.metodoPrimo !== 'ALTRO' ? rec._primo : '';
    const finale = delWeb(rec.url) && r.metodo !== 'ALTRO' ? rec.url : '';
    const due = r.pezzo ? [finale, primo] : [primo, finale];
    return [...new Set(due.filter(Boolean))];
  }

  async function chiedi(rec, ses, url, da, signal) {
    const P = require('./perContoDellaScheda');
    const r = dati(rec);
    const conPunto = { inPiu: R.intestazioni({ da, etag: r.etag, lastModified: r.lastModified, compresso: r.compresso }), signal };
    if (rec._perConto) {
      return P.perConto({ ...rec._perConto, ses }, url, { ...P.opzioniPerByte({ kind: rec._perConto.kind, politiche: rec._perConto.politiche }), ...conPunto });
    }
    let ua = '';
    try { ua = ses.getUserAgent(); } catch (_) {}
    return P.perConto({ ses, pagina: rec._pagina, ua }, url, {
      credenziali: 'include', lanSeLaPaginaCiSta: true, maxRedirect: 10, ...conPunto,
      // La rete di casa che ha già servito il clic si può richiedere, anche se la scheda del clic era vuota.
      lanGiaServita: [rec._primo, rec.url].filter(delWeb).map((u) => new URL(u).origin),
      refererDelClic: (verso) => PrimoClic.refererPer(rec._presentata, verso),
    });
  }

  async function puntoDiRipresa(rec) {
    const r = dati(rec);
    if (!r.pezzo) return 0;
    const n = Math.min(grandezza(r.pezzo), r.sicuri || 0);
    return riprendibile(rec) || (r.totale && n === r.totale) ? n : 0;
  }

  const inizioDi = async (risposta, massimo = INIZIO_PAGINA) => {
    const lettore = risposta.body && risposta.body.getReader();
    let testo = '';
    try {
      while (lettore && testo.length < massimo) {
        const { done, value } = await lettore.read();
        if (done) break;
        testo += Buffer.from(value).toString('utf8');
      }
    } catch (_) {}
    try { await lettore?.cancel(); } catch (_) {}
    return testo;
  };
  const chiudiCorpo = async (x) => { try { await x.body?.cancel?.(); } catch (_) {} };

  // `caduta`: la connessione è caduta adesso. Un attimo di respiro, e finché il sito non risponde la riga non resta a
  // lungo «In corso».
  async function tenta(rec, { manuale = false, caduta = false } = {}) {
    if (rec._motore || D.liveItems.has(rec.id) || deposito.chiuso() || Date.now() - (rec._rifacendo || 0) < RIFA_VIDEO_MS) return;
    const g = { ac: new AbortController(), risposto: false };
    rec._motore = g;
    const prima = rec._fine;
    let esito;
    const tace = caduta && setTimeout(() => {
      if (rec._motore !== g || g.risposto || rec.state !== 'progressing') return;
      azzera(rec);
      Object.assign(rec, { state: 'waiting', attesa: { motivo: inRete() ? 'sito' : 'rete', da: new Date().toISOString(), alle: 0 }, _campioni: [] });
      racconta(rec);
    }, TACE_MS);
    rec._fine = (async () => {
      if (prima) await prima;
      if (caduta) await new Promise((ok) => setTimeout(ok, DOPO_CADUTA_MS));
      if (g.ac.signal.aborted) return;
      try { esito = await giro(rec, g); } catch (e) { esito = daErrore(rec, e); }
    })();
    await rec._fine;
    clearTimeout(tace);
    if (rec._motore !== g) return;
    rec._motore = null;
    if (deposito.chiuso() || !esito || esito.passato) return;
    if (esito.subito) { tenta(rec, { manuale }); return; }
    if (esito.fatto) { senzaFinestra.delete(rec); D.arrivato(rec); salva(); return; }
    if (esito.chiede) { salva(); return; }
    if (esito.causa !== undefined) { ferma(rec, esito.causa, esito); return; }
    if (!D.daSoli()) { ferma(rec, '', { nota: esito.nota || '' }); return; }
    // Da fermo per un accesso si riprova in silenzio: se non basta ancora, resta fermo com'era.
    if (!manuale && rec.state === 'interrupted') { rec._alle = 0; return; }
    aspetta(rec, esito.motivo, esito.fraMs ? { fraMs: esito.fraMs, chiesto: true } : {});
  }

  function daErrore(rec, e) {
    const codice = e && e.code;
    if (codice === 'ENOSPC') return { causa: 'spazio', manca: Math.max(0, (rec.totalBytes || 0) - (rec.receivedBytes || 0)) };
    if (['EACCES', 'EPERM', 'EROFS', 'ENOENT', 'ENOTDIR', 'EIO', 'EFBIG'].includes(codice)) return { causa: 'disco' };
    // Il sito dà il file solo compresso, anche a chi lo chiede com'è: si richiede intero, accettandolo così.
    if (/CONTENT_DECODING_FAILED/.test(String(e && e.message)) && !dati(rec).compresso) {
      dati(rec).compresso = true;
      buttaPezzo(rec);
      return { motivo: 'sito', subito: true };
    }
    return { motivo: R.motivoDaErrore(e && e.message, { inRete: inRete(), volta: dati(rec).volta }) };
  }

  // Il collegamento cliccato non vale più: la pagina da cui era nato può averne uno nuovo per lo stesso file. null se la
  // pagina non c'è o non si legge: non dice niente.
  async function dallaPagina(rec, ses, signal) {
    const pagina = delWeb(rec._pagina) ? rec._pagina : rec._apertaDa;
    const vecchio = rec._primo || rec.url;
    if (!delWeb(pagina) || !delWeb(vecchio)) return null;
    const guardia = sorveglia({ signal, inattivitaMs: PAGINA_MS, totaleMs: PAGINA_MS });
    try {
      let ua = '';
      try { ua = ses.getUserAgent(); } catch (_) {}
      const x = await guardia.entro(require('./perContoDellaScheda').perConto({ ses, pagina, ua }, pagina, {
        credenziali: 'include', accetta: 'text/html,application/xhtml+xml', signal: guardia.signal, lanSeLaPaginaCiSta: true, lanGiaServita: [new URL(pagina).origin], inPiu: {},
      }));
      if (!x.ok || !R.HTML.test(x.headers.get('content-type') || '') || !globalThis.SN_STESSO_SITO.stessoSito(x.url, pagina)) { await chiudiCorpo(x); return null; }
      return R.collegamentoRinnovato({ html: await guardia.entro(inizioDi(x, PAGINA_MAX)), base: x.url, vecchio });
    } catch (_) { return null; } finally { guardia.chiudi(); }
  }

  async function giro(rec, g) {
    const r = dati(rec);
    // Chi rifà un video mette la sua voce al posto di questa, con un attimo di ritardo.
    if (rec.via) { rec._rifacendo = Date.now(); return D.rifai(rec) ? { passato: true } : { causa: '', nota: rec.nota }; }
    const indirizzi = candidati(rec);
    if (!indirizzi.length) return { causa: 'modulo' };
    let da = await puntoDiRipresa(rec);
    if (da && da === r.totale) {
      // Filo può essersi chiuso a file intero ma prima della domanda.
      segnaProgramma(rec);
      return vaChiesto(rec, D.servitoDi(rec)) ? chiediSi(rec) : finisci(rec, da);
    }
    const manca = await spazioMancante(rec, da);
    if (manca > 0) return { causa: 'spazio', manca };
    const uscita = await require('./uscitaRifacimento').sessionePerRifare({ ses: D.sessioneDi(rec), url: indirizzi[0], paese: rec.paese || null, scope: scopeOf(rec) });
    // Mai dalla connessione normale un file chiesto da un altro paese.
    if (uscita.rifiuto || !uscita.ses) return { motivo: 'paese', nota: 'La connessione da quel paese adesso non è disponibile' };
    rec._sessione = uscita.ses;
    const giudizi = new Map();
    let perche = '';
    // Dalla pagina: vale solo se porta lo stesso file, e fino ad allora il pezzo non si tocca.
    let rinnovato = '';
    const provato = () => giudizi.get(rec._primo) || [...giudizi.values()].pop() || { motivo: 'sito' };
    for (const url of indirizzi) {
      for (let volte = 0; volte < 2; volte++) {
        const guardia = sorveglia({ signal: g.ac.signal, inattivitaMs: SILENZIO_MS });
        let x;
        try {
          x = await guardia.entro(chiedi(rec, uscita.ses, url, da, guardia.signal));
        } catch (e) {
          guardia.chiudi();
          if (g.ac.signal.aborted) return { passato: true };
          if (!/^(blocked-|bad-url|too-many)/.test(String(e && e.message))) return { ...daErrore(rec, e), nota: '' };
          // Il rimando porta dove una pagina di un sito non arriva (la rete di casa): riprovare non cambia niente.
          giudizi.set(url, { causa: '' });
          break;
        }
        if (x.status === 416 && da && url !== rinnovato) { await chiudiCorpo(x); guardia.chiudi(); perche = 'nonRiprende'; buttaPezzo(rec); da = 0; continue; }
        if (!x.ok || !x.body) {
          const fraMs = R.retryAfterMs(x.headers.get('retry-after'));
          giudizi.set(url, { ...R.verdettoStato(x.status), fraMs, nota: PrimoClic.percheRifiutato(x.status) });
          await chiudiCorpo(x); guardia.chiudi();
          break;
        }
        const pagina = require('./riprovaConPagina').paginaAlPosto({
          tipo: x.headers.get('content-type'), disposizione: x.headers.get('content-disposition'), eraPagina: require('./riprovaConPagina').eraPagina(rec),
        });
        if (pagina) {
          const inizio = await inizioDi(x);
          guardia.chiudi();
          const stessoSito = (a, b) => globalThis.SN_STESSO_SITO.stessoSito(a, b);
          giudizi.set(url, R.verdettoPagina({ inizio, chiesto: url, arrivato: x.url, stessoSito }));
          break;
        }
        const l = R.leggiRisposta({ stato: x.status, leggi: (k) => x.headers.get(k), da, prima: r });
        if (url === rinnovato) {
          if (!R.stessoFile(l, r)) { await chiudiCorpo(x); guardia.chiudi(); break; }
          rec._primo = url;
          r.metodoPrimo = 'GET';
        }
        if (l.come === 'rifai') { await chiudiCorpo(x); guardia.chiudi(); perche = l.perche; buttaPezzo(rec); da = 0; continue; }
        try {
          return await scarica(rec, g, x, l, { da, perche: perche || l.perche, guardia });
        } finally { guardia.chiudi(); }
      }
      const v = provato();
      if (rinnovato || url !== indirizzi[indirizzi.length - 1] || !(v.motivo === 'rifiuto' || v.causa === 'sparito' || v.causa === 'modulo')) continue;
      const p = await dallaPagina(rec, uscita.ses, g.ac.signal);
      if (g.ac.signal.aborted) return { passato: true };
      if (p && p.nuovo) { rinnovato = p.nuovo; indirizzi.push(p.nuovo); }
      if (p && !p.ancora && v.motivo && r.volta >= R.RIFIUTI_SENZA_PAGINA) giudizi.set(rec._primo, { causa: 'modulo' });
    }
    // Conta il collegamento cliccato: l'indirizzo finale può essere scaduto senza che il file manchi.
    giudizi.delete(rinnovato);
    return provato();
  }

  // Il nome si decide alla prima risposta buona; a un file già cominciato resta il suo.
  function battezza(rec, x) {
    const r = dati(rec);
    if (r.preso) { segnaProgramma(rec); return; }
    const disposizione = x.headers.get('content-disposition') || '';
    const { filenameFromHeaders } = require('./riprovaConPagina');
    let arrivato = filenameFromHeaders({ 'content-disposition': disposizione }, x.url);
    // Una pagina accettata si chiama da pagina anche se l'indirizzo finisce in «.pdf», come fa Chromium.
    if (!disposizione && R.HTML.test(x.headers.get('content-type') || '')) arrivato = `${path.basename(arrivato, path.extname(arrivato)) || 'pagina'}.html`;
    const nome = D.safeName(PrimoClic.nomeDelRifatto(D.nomeChiesto(rec), arrivato, { dalSito: PrimoClic.nomeDettoDalSito(disposizione) }), D.nomeChiesto(rec));
    rec._nome = nome;
    segnaProgramma(rec);
    if (r.posto) return;
    rec.savePath = D.uniquePath(D.downloadsDir(), nome, rec);
    rec.filename = path.basename(rec.savePath);
  }

  // Col posto già scelto il file prenderà quel nome, non quello del sito: un programma lo è per l'uno o per l'altro.
  function segnaProgramma(rec) {
    const { posto, preso } = dati(rec);
    if (posto) Object.assign(rec, { savePath: posto, filename: path.basename(posto) });
    // A un file già cominciato la marca non si toglie.
    try { rec.exe = (preso && !!rec.exe) || [D.nomeChiesto(rec), posto && path.basename(posto)].some((n) => globalThis.SN_ESEGUIBILI.eEseguibile(n)); } catch (_) {}
  }

  // Il sì a un programma vale per il sito che lo serviva: da un altro si richiede, e finché non c'è non scende niente.
  function vaChiesto(rec, servito) {
    if (!rec.exe || (rec._consenso && rec._consensoSito === sito(servito))) return false;
    return D.chiedeConferma(D.cliccatoDi(rec), rec.siteUncertain, servito);
  }
  function chiediSi(rec) {
    azzera(rec);
    Object.assign(rec, { state: 'pending', _quarantena: true, _nomeChiesto: rec._nome || rec.filename });
    if (!dati(rec).pezzo) rec.savePath = '';
    racconta(rec);
    D.chiediNellaFinestra(null, rec);
    return { chiede: true };
  }

  async function scarica(rec, g, x, l, { da, perche, guardia }) {
    const r = dati(rec);
    const servito = x.url || rec.url;
    if (!rec._perConto) rec.url = servito;
    battezza(rec, x);
    rec._servito = servito;
    try { rec.servedBy = globalThis.SN_ESEGUIBILI.servitoDa(rec.site || sito(rec._primo || rec.url), servito); } catch (_) {}
    if (vaChiesto(rec, servito)) { await chiudiCorpo(x); return chiediSi(rec); }
    const punto = l.come === 'continua' ? da : 0;
    if (!punto && r.pezzo && !grandezza(r.pezzo)) r.pezzo = '';
    if (!r.pezzo) r.pezzo = nuovoPezzo(rec);
    if (rec._quarantena) rec.savePath = r.pezzo;
    Object.assign(r, { etag: l.etag || (punto ? r.etag : ''), lastModified: l.lastModified || (punto ? r.lastModified : ''), totale: l.totale, preso: true, sicuri: punto });
    const mostra = () => {
      g.risposto = true;
      azzera(rec);
      Object.assign(rec, { state: 'progressing', totalBytes: l.totale, receivedBytes: punto, canPause: true, canResume: false, _campioni: [], _avvisata: undefined, mime: String(x.headers.get('content-type') || rec.mime || '').split(';')[0].trim() });
      // Solo se si perde qualcosa: «Ricomincia da capo» su un file mai cominciato non direbbe niente.
      rec.daCapo = !punto && r.massimo > 0 ? perche || 'nonRiprende' : '';
      racconta(rec);
    };
    const manca = await spazioMancante(rec, punto);
    if (manca > 0) { await chiudiCorpo(x); return { causa: 'spazio', manca }; }
    const fh = await fs.promises.open(r.pezzo, punto ? 'r+' : 'w');
    const inattivita = sorveglia({ signal: g.ac.signal, inattivitaMs: riprendibile(rec) ? SILENZIO_MS : SILENZIO_DA_CAPO_MS });
    guardia.chiudi();
    let pos = punto;
    rec._scritti = punto;
    try {
      if (punto) await fh.truncate(punto);
      mostra();
      const lettore = x.body.getReader();
      const fermaLettura = () => { lettore.cancel().catch(() => {}); };
      inattivita.signal.addEventListener('abort', fermaLettura, { once: true });
      let salvato = Date.now();
      let detto = 0;
      for (;;) {
        const { done, value } = await inattivita.entro(lettore.read());
        if (done) break;
        inattivita.vivo();
        for (let fatto = 0; fatto < value.length;) fatto += (await fh.write(value, fatto, value.length - fatto, pos + fatto)).bytesWritten;
        pos += value.length;
        rec.receivedBytes = pos;
        rec._scritti = pos;
        // Solo terreno nuovo azzera le pause: un sito che cade sempre a metà non si richiede all'infinito.
        if (pos > r.massimo) { r.massimo = pos; r.volta = 0; r.rifiutiMs = 0; }
        const ora = Date.now();
        if (ora - detto > 120) { detto = ora; D.campiona(rec); if (rec.daCapo && pos >= Math.min(r.massimo, 32 * 1024 * 1024) && pos > punto + 1024 * 1024) rec.daCapo = ''; D.broadcast('progress', rec); }
        if (ora - salvato > SALVA_MS) { salvato = ora; await fh.sync(); r.sicuri = pos; salva(); }
      }
      if (g.ac.signal.aborted) return { passato: true };
      if (l.totale && pos !== l.totale) throw new Error(pos < l.totale ? 'scaricamento interrotto' : 'più byte del previsto');
      if (!pos && x.headers.get('content-length') !== '0') throw new Error('risposta vuota');
      await fh.sync();
      r.sicuri = pos;
    } catch (e) {
      if (pos > (l.totale || Infinity)) { r.sicuri = 0; r.etag = ''; r.lastModified = ''; } else { await fh.sync().catch(() => {}); r.sicuri = pos; }
      if (g.ac.signal.aborted) return { passato: true };
      if (inattivita.motivo() === 'inattivo') return { motivo: inRete() ? 'sito' : 'rete' };
      return daErrore(rec, e);
    } finally {
      inattivita.chiudi();
      await fh.close().catch(() => {});
      rec.receivedBytes = riprendibile(rec) ? r.sicuri : pos;
    }
    return finisci(rec, pos);
  }

  function finisci(rec, pos) {
    rec.daCapo = '';
    rec.receivedBytes = pos;
    rec.totalBytes = pos;
    rec.endedAt = new Date().toISOString();
    return { fatto: true };
  }

  // ─── spazio ───────────────────────────────────────────────────────────────
  // Quanto manca sul disco per finire, contando gli altri file che ci stanno scendendo. 0 se basta o non si sa.
  async function spazioMancante(rec, da) {
    const totale = dati(rec).totale || rec.totalBytes || 0;
    const r = dati(rec);
    const dir = rec._quarantena ? D.quarantineDir() : path.dirname(r.posto || rec.savePath || path.join(D.downloadsDir(), 'x'));
    try {
      const s = await fs.promises.statfs(dir);
      const liberi = Number(s.bavail) * Number(s.bsize);
      if (!totale) return liberi < MARGINE_SPAZIO ? MARGINE_SPAZIO - liberi : 0;
      const disco = (await fs.promises.stat(dir)).dev;
      let altri = 0;
      for (const x of tutte()) {
        if (x === rec || x.state !== 'progressing' || !x.totalBytes || !x.savePath) continue;
        try { if (fs.statSync(path.dirname(x.savePath)).dev === disco) altri += Math.max(0, x.totalBytes - (x.receivedBytes || 0)); } catch (_) {}
      }
      return Math.max(0, totale - da + altri + MARGINE_SPAZIO - liberi);
    } catch (_) { return 0; }
  }

  // ─── accesso ──────────────────────────────────────────────────────────────
  // L'utente rientra nel sito: i cookie cambiano, e il file si richiede da solo.
  const guardate = new WeakSet();
  function guardaAccesso(rec) {
    const sessioni = [rec._sessione];
    const pagina = delWeb(rec._pagina) ? rec._pagina : rec._primo || rec.url;
    // Una scheda aperta adesso sul sito può avere un contenitore di cookie nuovo (Privacy).
    if (!scopeOf(rec) && !rec.paese) { try { rec._sessione = require('./cookies').sessioneDelleSchede(pagina); sessioni.push(rec._sessione); } catch (_) {} }
    for (const ses of sessioni) {
      if (!ses || !ses.cookies || guardate.has(ses)) continue;
      guardate.add(ses);
      ses.cookies.on('changed', (_e, cookie, _perche, tolto) => { if (!tolto) cookieCambiato(ses, cookie); });
    }
  }
  function cookieCambiato(ses, cookie) {
    const di = `https://${String(cookie.domain || '').replace(/^\./, '')}/`;
    for (const rec of records.values()) {
      if (rec.state !== 'interrupted' || (rec.causa !== 'accesso' && rec.causa !== 'modulo') || rec._sessione !== ses || !D.daSoli() || !candidati(rec).length) continue;
      const suoi = [rec._pagina, rec._primo, rec.url].filter(delWeb);
      if (!suoi.some((u) => globalThis.SN_STESSO_SITO.stessoSito(u, di))) continue;
      rec._alle = Math.max(Date.now() + DOPO_COOKIE_MS, (rec._ultimoAccesso || 0) + FRA_TENTATIVI_ACCESSO_MS);
    }
  }

  // ─── il giro d'orologio ───────────────────────────────────────────────────
  const inRete = () => { try { return electron().net.isOnline() !== false; } catch (_) { return true; } };
  const firmaRete = () => {
    try { return Object.entries(os.networkInterfaces()).flatMap(([n, v]) => v.filter((a) => !a.internal && !/^fe80/i.test(a.address)).map((a) => `${n}=${a.address}`)).sort().join('|'); } catch (_) { return ''; }
  };
  let orologio = null;
  let ultimo = 0;
  let rete = { si: true, firma: '' };
  let salvatoAlle = 0;
  const daSeguire = (rec) => rec.state === 'waiting' || rec._aMano || D.liveItems.has(rec.id) || (rec.state === 'interrupted' && ['spazio', 'accesso', 'modulo'].includes(rec.causa));

  function sveglia() {
    if (orologio) return;
    ultimo = Date.now();
    rete = { si: inRete(), firma: firmaRete() };
    orologio = setInterval(batti, TICK_MS);
    orologio.unref?.();
  }
  // La rete è tornata, è cambiata, o il computer si è svegliato: si riprova adesso, tranne dove il sito ha detto quando.
  function torna() {
    const ora = Date.now();
    for (const rec of tutte()) {
      if (rec.state !== 'waiting' || rec._chiestoDalSito) continue;
      rec._alle = Math.min(rec._alle || ora, ora + 1000);
      dati(rec).volta = 0;
    }
  }
  function batti() {
    const ora = Date.now();
    const passati = ora - ultimo;
    ultimo = ora;
    const adesso = { si: inRete(), firma: firmaRete() };
    if (passati > 15_000 || (adesso.si && !rete.si) || (adesso.firma && adesso.firma !== rete.firma)) torna();
    rete = adesso;
    const seguite = tutte().filter(daSeguire);
    if (!seguite.length) { clearInterval(orologio); orologio = null; return; }
    for (const rec of seguite) {
      const r = dati(rec);
      if (rec.state === 'waiting') {
        // L'interruttore spento mentre aspettava: resta fermo, col suo pezzo e «Riprova».
        if (!D.daSoli() && !rec._motore) { ferma(rec, '', { muto: true }); continue; }
        if (rete.si && rec.attesa.motivo !== 'rete' && rec.attesa.motivo !== 'paese') r.rifiutiMs += Math.min(passati, 5000);
        if (r.rifiutiMs > RIFIUTI_MAX_MS) { r.rifiutiMs = 0; ferma(rec, 'rifiuti'); } else if (ora >= rec._alle) tenta(rec);
        else ridici(rec, ora);
      } else if (rec.causa === 'spazio' && D.daSoli()) {
        if (!rec._motore && ora - (rec._guardato || 0) > 5000) { rec._guardato = ora; controllaSpazio(rec); }
      } else if (rec.state === 'interrupted' && rec._alle && ora >= rec._alle) { rec._alle = 0; rec._ultimoAccesso = ora; tenta(rec); }
    }
    if (ora - salvatoAlle > SALVA_MS) { salvatoAlle = ora; salvaNativi(); }
  }
  async function controllaSpazio(rec) {
    const da = await puntoDiRipresa(rec);
    const manca = await spazioMancante(rec, da);
    if (rec.causa !== 'spazio') return;
    if (manca <= 0) { aspetta(rec, 'rete', { fraMs: 0 }); return; }
    if (Math.abs(manca - (rec.manca || 0)) > MARGINE_SPAZIO) { rec.manca = manca; D.broadcast('progress', rec); }
  }
  // «Riprovo fra 5 minuti» si riscrive quando cambia il minuto, non a ogni secondo.
  function ridici(rec, ora) {
    const minuti = Math.ceil((rec._alle - ora) / 60_000);
    if (rec._minuti === minuti) return;
    rec._minuti = minuti;
    D.broadcast('progress', rec);
  }
  // Il punto sicuro dei file che muove Chromium: ciò che è davvero sul disco se manca la corrente adesso.
  let inSalvataggio = false;
  async function salvaNativi() {
    if (inSalvataggio) return;
    inSalvataggio = true;
    try {
      for (const [id, item] of D.liveItems) {
        const rec = records.get(id);
        if (!rec || !rec._r || !delWeb(rec.url)) continue;
        try {
          const p = item.getSavePath();
          const n = grandezza(p);
          if (p === rec._r.pezzo && n === rec._r.sicuri) continue;
          const fh = await fs.promises.open(p, 'r+');
          try { await fh.sync(); } finally { await fh.close(); }
          if (D.liveItems.get(id) !== item) continue;
          Object.assign(rec._r, { pezzo: p, sicuri: n, totale: item.getTotalBytes() || 0, etag: item.getETag() || '', lastModified: item.getLastModifiedTime() || '', preso: n > 0 });
        } catch (_) {}
      }
      for (const rec of records.values()) {
        if (!rec._aMano || !conPezzo(rec)) continue;
        try {
          const n = grandezza(rec._r.pezzo);
          if (n === rec._r.sicuri) continue;
          const fh = await fs.promises.open(rec._r.pezzo, 'r+');
          try { await fh.sync(); } finally { await fh.close(); }
          if (rec._aMano && conPezzo(rec)) rec._r.sicuri = n;
        } catch (_) {}
      }
      salva();
    } finally { inSalvataggio = false; }
  }

  // All'uscita Chromium annulla i suoi e ne cancella i file: i pezzi si mettono in salvo prima.
  function chiudi() {
    if (deposito.chiuso()) return;
    for (const [id, item] of D.liveItems) {
      const rec = records.get(id);
      if (!rec || scopeOf(rec) || !delWeb(rec.url) || rec._piuFile) continue;
      try {
        if (rec._arrivato) continue;
        rec.receivedBytes = item.getReceivedBytes() || rec.receivedBytes;
        togli(rec, item, { uscita: true });
      } catch (_) {}
    }
    for (const rec of tutte()) {
      if (rec._aMano && conPezzo(rec)) rec._r.sicuri = grandezza(rec._r.pezzo);
      if (rec._motore) rec._r.sicuri = Math.max(rec._r.sicuri || 0, rec._scritti || 0);
      smetti(rec);
      if (scopeOf(rec)) buttaPezzo(rec);
    }
    deposito.chiudi(foto());
  }

  // Lo stesso collegamento cliccato di nuovo mentre quel file aspetta o è fermo: si riprende quello, non una copia.
  function giaChiesto(scope, catena) {
    const indirizzi = new Set(catena.filter(delWeb));
    return [...records.values()].find((rec) => scopeOf(rec) === scope && !rec.via && !dati(rec).posto && dati(rec).metodoPrimo !== 'ALTRO'
      && (indirizzi.has(rec._primo) || (!rec._primo && indirizzi.has(rec.url)))
      && (rec.state === 'waiting' || rec.state === 'paused' || (rec.state === 'interrupted' && (conPezzo(rec) || !!rec.causa)))) || null;
  }

  // Il contenitore dei cookie di un sito non si butta mentre un file suo sta ancora arrivando (cookies.js).
  const usaSessione = (ses) => tutte().some((rec) => rec._sessione === ses && INTERE.has(rec.state));

  return {
    segui, subentra, nomePezzo, finito, tutte, aspetta, ferma, pausa, annulla, riparti, tenta, dimentica, finestraChiusa, carica, salva, chiudi, torna, giaChiesto, usaSessione,
    pezziTenuti, buttaPezzo, guardaAccesso, dati, riprendibile, conPezzo, spazioMancante,
    adotta, sveglia, chiuso: deposito.chiuso, daSoli: D.daSoli, SILENZIO_MS, SILENZIO_DA_CAPO_MS, PARTE,
  };
};
