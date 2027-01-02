// L'indice locale dei documenti dell'utente (nome, data, testo delle cartelle scelte), aggiornato in sottofondo: al
// modello vanno solo i pochi candidati di una ricerca (CERCA_DOCUMENTI). Non scrive mai nei file dell'utente.
// Punteggio: documentiRicerca.js; regole del giro: patterns/leggere-in-blocco-i-file-dell-utente-il-cloud.md.

'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const Ricerca = require('./documentiRicerca');
const DentroCartella = require('./dentroCartella');
const DatiFilo = require('./datiFilo');
const { tipoDi } = require('./documentiTesto');
const { variabileDiProva } = require('../variabiliDiProva');
require('../../shared/csvPassword.js');

// Le cartelle di serie, come le chiama l'impostazione (documenti.cartelle) e come le dice la pagina.
const DI_SERIE = {
  documenti: { nome: 'Documenti', electron: 'documents', env: 'FILO_DOCUMENTI_DIR' },
  download: { nome: 'Download', electron: 'downloads', env: 'FILO_DOWNLOAD_DIR' },
  scrivania: { nome: 'Scrivania', electron: 'desktop', env: 'FILO_SCRIVANIA_DIR' },
};
const SINONIMI_CARTELLE = {
  documenti: 'documenti', documents: 'documenti', 'i documenti': 'documenti', 'la cartella documenti': 'documenti',
  download: 'download', downloads: 'download', scaricati: 'download', scaricamenti: 'download',
  scrivania: 'scrivania', desktop: 'scrivania',
};

// Le cartelle che non sono documenti di una persona: programmi, cestino, dipendenze di un progetto.
const SALTA = new Set(['node_modules', '__pycache__', '$recycle.bin', 'system volume information', 'appdata',
  'program files', 'program files (x86)', 'programdata', 'windows', 'bower_components', 'site-packages']);
const PROFONDITA_MAX = 24;
// Un tetto che una persona non tocca (centomila documenti), e se lo tocca la ricerca lo dice.
const FILE_MAX = 100_000;
const AVVIO_MS = 20_000;
const OGNI_MS = 30 * 60_000;

const deps = {
  impostazioni: async () => (globalThis.SN_STORAGE ? globalThis.SN_STORAGE.getSettings() : {}),
  cartellaDati: () => variabileDiProva('FILO_USER_DATA') || require('electron').app.getPath('userData'),
  estrai: (p) => require('./documentiLettore').estrai(p),
  casa: () => os.homedir(),
};
function configura(d) { Object.assign(deps, d || {}); }

const nelleProve = () => process.env.NODE_ENV === 'test' || !!variabileDiProva('FILO_USER_DATA');

function cartellaDiSerie(chiave) {
  const d = DI_SERIE[chiave];
  if (!d) return '';
  if (variabileDiProva(d.env)) return path.resolve(variabileDiProva(d.env));
  // Nelle prove le cartelle vere di chi le lancia restano fuori: una prova sceglie le sue.
  if (nelleProve()) return '';
  try { return require('electron').app.getPath(d.electron); } catch (_) { return ''; }
}

/** La voce dell'impostazione com'è scritta → chiave di serie o percorso assoluto; '' se non è una cartella. PURA. */
function voceCartella(v, { path: P = path, casa = os.homedir() } = {}) {
  // La pulizia è quella del perimetro: il costo misura la cartella che si legge qui (#1499).
  let s = classifica().C.pulisciPercorso(v);
  if (!s) return '';
  const chiave = SINONIMI_CARTELLE[s.toLowerCase()];
  if (chiave) return chiave;
  if (s === '~') return casa;
  if (/^~[\\/]/.test(s)) s = P.join(casa, s.slice(2));
  return P.isAbsolute(s) ? P.resolve(s) : '';
}

function nomeDellaVoce(voce) {
  if (DI_SERIE[voce]) return DI_SERIE[voce].nome;
  return path.basename(voce) || voce;
}

const dentro = (figlio, padre) => DentroCartella.dentro(padre, figlio);

// Le cartelle che la lettura di un file tratta da private (la Libreria del Mac, AppData) la ricerca non le percorre,
// se non è dentro una di loro che l'utente ha chiesto di cercare: la regola è quella della lettura, in cmdClassify.
function classifica() {
  const C = globalThis.SN_CMD_CLASSIFY || (require('../../shared/cmdClassify.js'), globalThis.SN_CMD_CLASSIFY);
  const win = process.platform === 'win32';
  return { C, ctx: { home: deps.casa(), win, maiuscole: win || process.platform === 'darwin' } };
}
function privata(cartella) {
  try { const { C, ctx } = classifica(); return C.privato(cartella, ctx); } catch (_) { return false; }
}
function aperteDentro(cartella) {
  try { const { C, ctx } = classifica(); return C.aperteDentro(cartella, ctx); } catch (_) { return []; }
}
function esclusa(cartella, radice) {
  return !dentro(cartella, radice) || (privata(cartella) && !privata(radice));
}
// Un documento sta sotto una delle cartelle `cs` e il giro ce lo legge. La risposta si tiene per cartella: i file
// accanto hanno la stessa.
function sottoUna(cs) {
  const visto = new Map();
  return (p) => {
    const dir = path.dirname(p);
    if (!visto.has(dir)) visto.set(dir, cs.some((c) => !esclusa(dir, c)));
    return visto.get(dir);
  };
}

// Le voci dell'elenco risolte, senza guardarle sul disco: [{ voce, percorso }].
async function vociDellElenco(impostazioni) {
  const s = impostazioni || await deps.impostazioni();
  const elenco = s && s.documenti && Array.isArray(s.documenti.cartelle) ? s.documenti.cartelle : Object.keys(DI_SERIE);
  const out = [];
  for (const v of elenco) {
    const voce = voceCartella(v);
    if (!voce || out.some((r) => r.voce === voce)) continue;
    out.push({ voce, percorso: DI_SERIE[voce] ? cartellaDiSerie(voce) : voce });
  }
  return out;
}

/** Le cartelle da leggere adesso: [{ voce, percorso, nome, esiste }]. */
async function radici(impostazioni) {
  const out = [];
  for (const { voce, percorso } of await vociDellElenco(impostazioni)) {
    let esiste = false;
    if (percorso) { try { esiste = (await fsp.stat(percorso)).isDirectory(); } catch (_) { esiste = false; } }
    out.push({ voce, percorso, nome: nomeDellaVoce(voce), esiste });
  }
  return out;
}

const diRete = (...ps) => ps.some((p) => require('./documentRead').percorsoDiRete(p));

/**
 * Il file di un bottone dei documenti (chat e Aiuto), del suo clic e del suo tasto destro: '' se non è un percorso,
 * null se porta a un altro computer fuori dalle cartelle dell'elenco. La regola è documentRead.percorsoDelFile.
 * Le cartelle non si guardano sul disco: una di rete irraggiungibile non fa aspettare il clic su un file di qui.
 */
async function fileDaAprire(v, rs = null) {
  const elenco = (rs || await vociDellElenco()).map((r) => r.percorso).filter(Boolean);
  return require('./documentRead').percorsoDelFile(v, { elenco });
}

/**
 * La cartella chiesta a una ricerca, risolta come la legge l'indice: { voce, percorso, serie, rete }. `rete`: porta a
 * un altro computer e non sta dentro una cartella dell'elenco (lì quel computer l'ha scelto l'utente): non si tocca.
 */
async function cartellaChiesta(v, rs = null) {
  const voce = voceCartella(v);
  const serie = !!DI_SERIE[voce];
  const percorso = serie ? cartellaDiSerie(voce) : voce;
  let rete = false;
  if (percorso && !serie && diRete(v, percorso)) {
    const elenco = rs || await vociDellElenco();
    rete = (await fileDaAprire(v, elenco)) === null || (await fileDaAprire(percorso, elenco)) === null;
  }
  return { voce, percorso, serie, rete };
}

// Le cartelle da percorrere: quelle che esistono, senza quelle già dentro un'altra (si leggerebbero due volte).
function daPercorrere(rs) {
  const vive = rs.filter((r) => r.esiste && r.percorso).map((r) => r.percorso);
  return vive.filter((p, i) => !vive.some((q, j) => j !== i && dentro(p, q) && !(p === q && j > i)));
}

// ── L'indice in memoria e su disco ──────────────────────────────────────────

// `t`: il testo, o l'inizio di un documento lungo (`l`), che intero sta in un file suo (fileIntero). `tg`: letto solo in
// parte, fino a pagina `pl`. `lv`: con che tetto è stato letto.
let voci = null;          // percorso → { n, m, s, k, t, pg, vuoto, e, l?, tg?, pl?, lv, tp?, np?, pp? }
const LETTURA = 2;
// Le cartelle fuori elenco in cui l'utente ha chiesto di cercare: quello che se ne è letto resta finché il file non
// cambia, così la richiesta dopo lì rilegge solo il nuovo. Si vedono e si dimenticano da Preferenze.
let occasionali = new Map(); // percorso → quando ci si è cercato l'ultima volta
let caricamento = null;
let ultimoGiro = 0;
let troppi = false;
let negate = new Set();   // le cartelle che il sistema non ha lasciato elencare all'ultimo giro
let corsa = null;        // { promessa, stato: { fase, fatti, totali, nome } }
// Chi aspetta una ricerca segue ogni giro finché non l'ha avuta, anche quello che parte dopo il giro in corso.
const inAscolto = new Set();
let daRifare = false;

// Su disco una riga per documento letto, accodata appena letto: il primo giro su migliaia di file non riscrive
// tutto a ogni passo, e dopo un arresto quello che era già letto c'è. Una riga { p, via } toglie un documento; il
// file si ricompatta a fine giro quando le righe superate sono più di quelle vive.
const fileIndice = () => path.join(deps.cartellaDati(), 'documenti', 'indice.jsonl');
let righeSuDisco = 0;

// Il testo intero di un documento lungo: in memoria ne resta l'inizio, il resto si legge a ogni ricerca (tenerlo
// costerebbe 400 MB su tremila documenti). La prima riga è il testo piano, su cui si cerca; dopo viene quello vero.
const cartellaInteri = () => path.join(deps.cartellaDati(), 'documenti', 'testi');
const nomeIntero = (p) => `${crypto.createHash('sha1').update(p).digest('hex')}.txt`;
const fileIntero = (p) => path.join(cartellaInteri(), nomeIntero(p));
async function scriviIntero(p, piano, testo) {
  await fsp.mkdir(cartellaInteri(), { recursive: true });
  await fsp.writeFile(fileIntero(p), `${piano}\n${testo}`, { encoding: 'utf8', mode: 0o600 });
}
async function leggiIntero(p) {
  const s = await fsp.readFile(fileIntero(p), 'utf8');
  const a = s.indexOf('\n');
  return { piano: s.slice(0, a), testo: s.slice(a + 1) };
}
const togliIntero = (p) => inFila(() => fsp.rm(fileIntero(p), { force: true }));
// Una voce che esce dall'indice si porta via il suo testo intero.
function togliVoce(p) {
  const v = voci.get(p);
  voci.delete(p);
  if (v && v.l) togliIntero(p);
}

async function carica() {
  if (voci) return voci;
  if (!caricamento) {
    caricamento = (async () => {
      const m = new Map();
      const o = new Map();
      let righe = 0;
      try {
        const testo = await fsp.readFile(fileIndice(), 'utf8');
        for (const riga of testo.split('\n')) {
          if (!riga.trim()) continue;
          let v = null;
          try { v = JSON.parse(riga); } catch (_) { continue; }
          righe += 1;
          if (v && typeof v.o === 'string') { if (v.via) o.delete(v.o); else o.set(v.o, Number(v.q) || 0); continue; }
          if (!v || typeof v.p !== 'string') continue;
          if (v.via) m.delete(v.p); else m.set(v.p, v);
        }
      } catch (_) { /* nessun indice ancora: si fa */ }
      voci = m;
      occasionali = o;
      righeSuDisco = righe;
      return m;
    })();
  }
  return caricamento;
}

let scrittura = Promise.resolve();
function inFila(lavoro) {
  scrittura = scrittura.then(lavoro).catch(() => {});
  return scrittura;
}

function rigaDi(p, v) {
  const { tp, np, pp, ...resto } = v;
  return JSON.stringify({ ...resto, p });
}

function accoda(righe) {
  if (!righe.length) return scrittura;
  righeSuDisco += righe.length;
  const testo = `${righe.join('\n')}\n`;
  return inFila(async () => {
    const f = fileIndice();
    await fsp.mkdir(path.dirname(f), { recursive: true });
    await fsp.appendFile(f, testo, 'utf8');
  });
}

const rigaOccasionale = (c, q) => JSON.stringify(q === false ? { o: c, via: true } : { o: c, q });

function compatta() {
  if (righeSuDisco <= Math.max(voci.size * 2, 200)) return scrittura;
  const righe = [];
  for (const [c, q] of occasionali) righe.push(rigaOccasionale(c, q));
  for (const [p, v] of voci) righe.push(rigaDi(p, v));
  righeSuDisco = righe.length;
  return inFila(async () => {
    const f = fileIndice();
    await fsp.mkdir(path.dirname(f), { recursive: true });
    const tmp = `${f}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, righe.length ? `${righe.join('\n')}\n` : '', 'utf8');
    await fsp.rename(tmp, f);
    // I testi interi rimasti soli dopo una chiusura a metà.
    const vivi = new Set();
    for (const [p, v] of voci) if (v.l) vivi.add(nomeIntero(p));
    for (const n of await fsp.readdir(cartellaInteri()).catch(() => [])) if (!vivi.has(n)) await fsp.rm(path.join(cartellaInteri(), n), { force: true });
  });
}

async function elimina() {
  voci = new Map();
  occasionali = new Map();
  caricamento = Promise.resolve(voci);
  righeSuDisco = 0;
  await inFila(async () => {
    await fsp.rm(fileIndice(), { force: true });
    await fsp.rm(cartellaInteri(), { recursive: true, force: true });
  });
}

// ── Il giro: elencare le cartelle, leggere i file nuovi o cambiati ─────────

// Un file di OneDrive o di iCloud che sta solo nel cloud ha la sua misura ma nessun blocco sul disco: leggerlo vorrebbe
// dire scaricarlo, e su una cartella sincronizzata l'indice scaricherebbe tutto. Si trova per nome. Sotto i 4 KB un file
// può stare dentro l'indice del disco senza blocchi suoi (NTFS), e scaricarlo non costa niente.
function soloNelCloud(st) {
  return !!st && st.size > 4096 && st.blocks === 0;
}

// Una cartella dell'elenco che il sistema non lascia leggere (su Mac il «Non consentire» alla prima ricerca) non è una
// cartella vuota: va detto, col modo di dare il permesso, o la ricerca risponde «non c'è» per sempre.
const NEGATO = new Set(['EPERM', 'EACCES']);

// `vale(percorso)`: quali file interessano. I documenti qui; le foto a src/main/services/fotoDelPc.js, con le stesse regole.
async function elenca(cartelle, vale = tipoDi) {
  const trovati = new Map();
  const negate = [];
  let contati = 0;
  let pieno = false;
  let radicePrivata = false;
  async function giro(dir, prof) {
    if (pieno || prof > PROFONDITA_MAX) return;
    // La cartella dati di Filo resta fuori anche da una cartella che la contiene (#810.14). Sotto la radice i collegamenti
    // non si seguono: basta il nome.
    if (DatiFilo.dentro(dir, { reale: prof === 0 })) return;
    if (prof > 0 && !radicePrivata && privata(dir)) {
      // Della Libreria del Mac solo le cartelle dei documenti nel cloud: elencarne il resto fa chiedere al sistema.
      for (const n of aperteDentro(dir)) await giro(path.join(dir, n), prof + 1);
      return;
    }
    let elenco;
    try { elenco = await fsp.readdir(dir, { withFileTypes: true }); } catch (e) {
      if (prof === 0 && e && NEGATO.has(e.code)) negate.push(dir);
      return;
    }
    for (const v of elenco) {
      if (pieno) return;
      // I file nascosti e quelli di blocco di Office (~$documento.docx) non sono documenti.
      if (v.name.startsWith('.') || v.name.startsWith('~$')) continue;
      const p = path.join(dir, v.name);
      let tipo = v;
      // Su Windows l'elenco dà per collegamento ogni segnaposto di OneDrive, file e cartelle, anche già scaricati:
      // lstat dice se è un collegamento vero (quelli restano fuori).
      if (v.isSymbolicLink()) {
        try { tipo = await fsp.lstat(p); } catch (_) { continue; }
        if (tipo.isSymbolicLink()) continue;
      }
      if (tipo.isDirectory()) {
        if (!SALTA.has(v.name.toLowerCase())) await giro(p, prof + 1);
        continue;
      }
      if (!tipo.isFile() || !vale(p)) continue;
      if (++contati > FILE_MAX) { pieno = true; return; }
      try {
        const st = await fsp.stat(p);
        trovati.set(p, { m: Math.round(st.mtimeMs), s: st.size, nuvola: soloNelCloud(st) });
      } catch (_) {}
    }
  }
  for (const c of cartelle) { radicePrivata = privata(c); await giro(c, 0); }
  return { trovati, pieno, negate };
}

/** Dove si dà a Filo il permesso di leggere una cartella, su questo sistema. */
function comeDarePermesso(piattaforma = process.platform) {
  if (piattaforma === 'darwin') return 'apri Impostazioni di Sistema › Privacy e sicurezza › File e cartelle › Filo e attiva la cartella';
  if (piattaforma === 'win32') return 'tasto destro sulla cartella › Proprietà › Sicurezza, e dai al tuo utente il permesso di lettura';
  return 'controlla i permessi della cartella (con Filo installato come Flatpak o Snap, l\'accesso ai file nelle sue impostazioni)';
}

function avvisa(stato) {
  if (corsa) corsa.stato = stato;
  for (const f of inAscolto) { try { f(stato); } catch (_) {} }
}

// Letto col tetto di prima (20.000 caratteri, 40 pagine, tre diapositive, niente numeri dei fogli) e rimasto a metà:
// si rilegge da sé, o la frase a pagina 60 resterebbe introvabile proprio nei documenti che l'utente ha già.
function tagliatoDaPrima(v) {
  return !v.lv && !v.e && (v.pg > 40 || String(v.t || '').length >= Ricerca.TESTA - 1 || /\.(pptx|xlsx)$/i.test(v.n));
}

async function eseguiGiro(extra) {
  await carica();
  const rs = await radici();
  const lista = daPercorrere(rs);
  const nuove = (extra || []).filter((c) => lista.every((r) => esclusa(c, r)));
  const cartelle = lista.concat(nuove);
  avvisa({ fase: 'elenco', fatti: 0, totali: 0, nome: '' });
  const { trovati, pieno, negate: rifiutate } = await elenca(cartelle);
  troppi = pieno;
  negate = new Set(rifiutate.map((c) => path.resolve(c)));
  // Via quello che non c'è più, o che sta in una cartella tolta dall'elenco. Quello di una cartella cercata per
  // l'occasione resta anche se questo giro non ci passa.
  const percorsa = sottoUna(cartelle);
  const tenuta = sottoUna(Array.from(occasionali.keys()));
  const righe = [];
  for (const p of Array.from(voci.keys())) {
    if (trovati.has(p) || (percorsa(p) ? (pieno && fs.existsSync(p)) : tenuta(p))) continue;
    togliVoce(p);
    righe.push(JSON.stringify({ p, via: true }));
  }
  const ora = Date.now();
  for (const o of Array.from(occasionali.keys())) {
    // Entrata nell'elenco: da lì in poi la segue l'elenco, e se ne esce, esce dall'indice.
    if (lista.some((r) => !esclusa(o, r))) { occasionali.delete(o); righe.push(rigaOccasionale(o, false)); }
  }
  for (const c of nuove) {
    if (negate.has(path.resolve(c)) || Array.from(occasionali.keys()).some((o) => !esclusa(c, o))) continue;
    for (const o of Array.from(occasionali.keys())) {
      if (!esclusa(o, c)) { occasionali.delete(o); righe.push(rigaOccasionale(o, false)); }
    }
    occasionali.set(c, ora);
    righe.push(rigaOccasionale(c, ora));
  }
  accoda(righe);
  const daLeggere = [];
  for (const [p, st] of trovati) {
    const v = voci.get(p);
    // Un file che era solo nel cloud e adesso è scaricato si rilegge anche se data e misura sono le stesse.
    if (!v || v.m !== st.m || v.s !== st.s || (v.e === 'nuvola' && !st.nuvola) || tagliatoDaPrima(v)) daLeggere.push([p, st]);
  }
  // Prima i più recenti: è più probabile che si cerchi la bolletta arrivata ieri che quella del 2019.
  daLeggere.sort((a, b) => b[1].m - a[1].m);
  let letti = 0;
  for (const [p, st] of daLeggere) {
    avvisa({ fase: 'lettura', fatti: letti, totali: daLeggere.length, nome: path.basename(p) });
    const r = st.nuvola ? { testo: '', pagine: 0, vuoto: false, errore: 'nuvola' } : await deps.estrai(p);
    // Le password esportate da un browser non entrano nell'indice: da lì un modello le leggerebbe.
    if (globalThis.SN_CSV_PASSWORD.esportazione(r.testo)) r.testo = '';
    const v = {
      n: path.basename(p), m: st.m, s: st.s, k: tipoDi(p), t: r.testo || '', pg: r.pagine || 0,
      vuoto: !!r.vuoto, e: r.errore || '', lv: LETTURA,
    };
    if (r.tagliato) { v.tg = true; if (r.lette) v.pl = r.lette; }
    if (v.t.length > Ricerca.TESTA) {
      const testo = v.t;
      v.t = testo.slice(0, Ricerca.TESTA);
      // Se il disco non lo prende resta l'inizio, e si dice che è letto in parte.
      await inFila(async () => {
        try { await scriviIntero(p, r.piano || Ricerca.piano(testo), testo); v.l = true; } catch (_) { v.tg = true; delete v.pl; }
      });
    } else if (voci.has(p) && voci.get(p).l) togliIntero(p);
    voci.set(p, v);
    accoda([rigaDi(p, v)]);
    letti += 1;
  }
  avvisa({ fase: 'fine', fatti: letti, totali: daLeggere.length, nome: '' });
  // Nessuna cartella da leggere: sul disco non resta niente dei documenti di prima.
  if (!voci.size) await elimina();
  else await compatta();
  if (!extra || !extra.length) ultimoGiro = Date.now();
}

/**
 * Un giro sull'indice; se ce n'è già uno, ci si accoda a quello. `extra`: cartelle in più solo per questo giro.
 * `dopo`: serve un giro che elenchi le cartelle da adesso, e quello in corso le ha elencate prima (un file salvato
 * mentre l'indice leggeva non ci sarebbe): finito quello, se ne fa un altro, che rilegge solo i file nuovi.
 */
function aggiorna({ extra = [], dopo = false } = {}) {
  if (corsa) {
    if (!extra.length && !dopo) return corsa.promessa;
    return corsa.promessa.then(() => aggiorna({ extra }));
  }
  const c = { stato: null, promessa: null };
  corsa = c;
  c.promessa = eseguiGiro(extra).catch(() => {}).finally(() => {
    if (corsa === c) corsa = null;
    if (daRifare) { daRifare = false; aggiorna().catch(() => {}); }
  });
  return c.promessa;
}

function ascoltaGiro(f) {
  if (typeof f !== 'function') return () => {};
  inAscolto.add(f);
  if (corsa && corsa.stato) { try { f(corsa.stato); } catch (_) {} }
  return () => inAscolto.delete(f);
}

// ── La ricerca ─────────────────────────────────────────────────────────────

function aspettaStop(segnale) {
  if (!segnale) return new Promise(() => {});
  if (segnale.aborted) return Promise.resolve();
  return new Promise((ok) => segnale.addEventListener('abort', () => ok(), { once: true }));
}

// Fin dove è arrivata la lettura di un documento tagliato: le pagine quando si sanno (PDF), se no 0.
const lettoFinoA = (v) => ({ lette: (v.pg && v.pl) || 0, pagine: v.pg || 0 });

function riassuntoIndice(rs, sotto) {
  let documenti = 0; let conTesto = 0; let scansioni = 0; let senzaTesto = 0;
  const parziali = { quanti: 0, primi: [] };
  const qui = sottoUna(sotto);
  for (const [p, v] of voci || new Map()) {
    if (!qui(p)) continue;
    documenti += 1;
    if (v.tg && v.t) { parziali.quanti += 1; if (parziali.primi.length < 3) parziali.primi.push({ nome: v.n, ...lettoFinoA(v) }); }
    if (v.t) conTesto += 1;
    else if (v.vuoto) scansioni += 1;
    else senzaTesto += 1;
  }
  const negata = (p) => !!p && negate.has(path.resolve(p));
  return {
    documenti, conTesto, scansioni, senzaTesto, troppi, parziali,
    cartelle: rs.map((r) => ({ voce: r.voce, nome: r.nome, percorso: r.percorso, esiste: r.esiste, negata: r.esiste && negata(r.percorso) })),
    // Anche una cartella chiesta per l'occasione, fuori dall'elenco.
    negate: sotto.filter(negata).map((p) => ({ nome: (rs.find((r) => r.percorso && path.resolve(r.percorso) === path.resolve(p)) || {}).nome || path.basename(p) || p, percorso: p })),
    comePermesso: negate.size ? comeDarePermesso() : '',
  };
}

// Quattro alla volta: letti in fila si aspetterebbe il disco, tutti insieme starebbero in memoria.
async function cercaNegliInteri(candidati, richiesta) {
  const lunghi = candidati.filter((c) => voci.get(c.id).l);
  let k = 0;
  const uno = async () => {
    while (k < lunghi.length) {
      const c = lunghi[k++];
      try { c.brano = Ricerca.nelBrano((await leggiIntero(c.id)).piano, richiesta); } catch (_) { perso(c.id); }
    }
  };
  await Promise.all([uno(), uno(), uno(), uno()]);
}
// Il testo intero non c'è più (tolto da fuori): il documento si rilegge al giro dopo, e intanto si dice che è in parte.
function perso(p) {
  const v = voci.get(p);
  if (v) { delete v.l; delete v.pl; v.tg = true; v.m = 0; }
}

/**
 * Cerca fra i documenti. `cartella`: solo dentro quella (anche fuori dall'elenco, letta per l'occasione).
 * `fuori(percorso)`: il motivo per non leggere la cartella risolta ('' = si legge), chiesto prima di toccarla.
 * → { risultati: [...], indice: {...}, fermata, cartellaMancante, cartellaDiRete, cartellaFuori }
 */
async function cerca(richiesta, { limite = 8, cartella = '', avanzamento = null, segnale = null, fuori = null } = {}) {
  await carica();
  const rs = await radici();
  let sotto = daPercorrere(rs);
  let extra = [];
  let cartellaMancante = '';
  if (cartella) {
    const ch = await cartellaChiesta(cartella, rs);
    const p = ch.percorso;
    // #810.14 — dentro la cartella dati di Filo non si cerca, nemmeno dopo un OK.
    const datiFilo = !!p && !ch.rete && require('./datiFilo').dentro(p);
    const negata = p && !ch.serie && !ch.rete && !datiFilo && typeof fuori === 'function' ? fuori(p) : '';
    if (ch.rete || negata || datiFilo) {
      return {
        risultati: [], indice: riassuntoIndice(rs, sotto), fermata: false, cartellaMancante: '',
        cartellaDiRete: ch.rete ? String(cartella) : '', cartellaFuori: negata || '', cartellaDatiFilo: datiFilo,
      };
    }
    let esiste = false;
    if (p) { try { esiste = (await fsp.stat(p)).isDirectory(); } catch (_) { esiste = false; } }
    if (!esiste) cartellaMancante = String(cartella);
    else {
      sotto = [p];
      if (daPercorrere(rs).every((r) => esclusa(p, r))) extra = [p];
    }
  }
  let fermata = false;
  if (!cartellaMancante) {
    // Ogni ricerca riguarda le cartelle: un file messo lì da un altro programma un attimo prima si trova. Elencare
    // costa poco, si rileggono solo i file nuovi o cambiati.
    const lavoro = aggiorna({ extra, dopo: true });
    const smetti = ascoltaGiro(avanzamento);
    fermata = await Promise.race([lavoro.then(() => false), aspettaStop(segnale).then(() => true)]);
    smetti();
  }
  const candidati = [];
  const qui = sottoUna(sotto);
  for (const [p, v] of voci) {
    if (!qui(p)) continue;
    if (v.tp == null) v.tp = Ricerca.piano(v.t);
    if (v.np == null) v.np = Ricerca.piano(v.n.replace(/\.[^.]+$/, ''));
    if (v.pp == null) v.pp = Ricerca.periodi(v.t);
    candidati.push({ id: p, nome: v.n, testo: v.t, data: v.m, testoPiano: v.tp, nomePiano: v.np, periodi: v.pp });
  }
  await cercaNegliInteri(candidati, richiesta);
  const ordinati = Ricerca.ordina(candidati, richiesta, { limite: limite + 4 });
  const risultati = [];
  for (const o of ordinati) {
    if (risultati.length >= limite) break;
    // Cancellato dopo l'ultimo giro: non si propone un file che non c'è. Uno della cartella dati di Filo, letto da una
    // versione di prima, nemmeno (#810.14).
    if (!fs.existsSync(o.id) || DatiFilo.dentro(o.id, { reale: false })) continue;
    const v = voci.get(o.id);
    if (!v) continue;
    let testo = String(v.t || '');
    if (v.l) { try { testo = (await leggiIntero(o.id)).testo; } catch (_) {} }
    const { testo: sq, pagina } = Ricerca.squarcioConPagina(testo, richiesta);
    const inizio = testo ? Ricerca.squarcio(testo, '', 140) : '';
    risultati.push({
      percorso: o.id,
      nome: v.n,
      cartella: path.dirname(o.id),
      data: v.m,
      tipo: v.k,
      pagine: v.pg || 0,
      scansione: !!v.vuoto,
      senzaTesto: !v.t && !v.vuoto ? (v.e || 'tipo') : '',
      inizio: sq.startsWith(inizio.replace(/…$/, '')) ? '' : inizio,
      squarcio: sq,
      pagina: v.pg > 1 ? pagina : 0,
      parziale: v.tg && v.t ? lettoFinoA(v) : null,
      trovati: o.trovati,
      punteggio: Math.round(o.punteggio * 100) / 100,
    });
  }
  return { risultati, indice: riassuntoIndice(rs, sotto), fermata, cartellaMancante, cartellaDiRete: '', cartellaFuori: '' };
}

/** I documenti già letti, senza far partire un giro: chi cerca a ogni lettera (l'app File, #4486) non può aspettarlo. */
async function giaLetti() {
  await carica();
  const sotto = daPercorrere(await radici());
  const qui = sottoUna(sotto);
  const out = [];
  for (const [p, v] of voci) {
    if (!v.t || !qui(p)) continue;
    if (v.tp == null) v.tp = Ricerca.piano(v.t);
    if (v.np == null) v.np = Ricerca.piano(v.n.replace(/\.[^.]+$/, ''));
    out.push({ p, piano: v.tp, nome: v.np, testo: v.t, pagine: v.pg || 0, intero: v.l ? () => leggiIntero(p) : null });
  }
  return { documenti: out, legge: !!corsa, cartelle: sotto };
}

/**
 * Dove sta un file, detto all'utente:«Download», «Documenti › Bollette», «Lavoro › … › 2026». Le cartelle di serie
 * col nome che hanno in Preferenze (sul disco sono «Downloads», «Documents»), e mai la cartella dell'account.
 */
async function doveSta(percorso) {
  const dir = path.dirname(path.resolve(String(percorso || '')));
  const basi = Object.keys(DI_SERIE).map((k) => ({ p: cartellaDiSerie(k), nome: DI_SERIE[k].nome }));
  try { for (const r of await radici()) if (!DI_SERIE[r.voce]) basi.push({ p: r.percorso, nome: r.nome }); } catch (_) {}
  basi.push({ p: os.homedir(), nome: '' });
  const base = basi.filter((b) => b.p && dentro(dir, b.p)).sort((a, b) => b.p.length - a.p.length)[0];
  const pezzi = base
    ? [base.nome, ...path.relative(base.p, dir).split(/[\\/]+/)].filter(Boolean)
    : dir.split(/[\\/]+/).filter(Boolean).slice(-2);
  if (!pezzi.length) return base ? 'Cartella personale' : '';
  return pezzi.length > 2 ? `${pezzi[0]} › … › ${pezzi[pezzi.length - 1]}` : pezzi.join(' › ');
}

/**
 * Le voci dell'elenco che non sono una cartella di questo computer (per dirlo prima di salvarle). Le scrive il modello
 * e si guardano prima dell'OK: una su un altro computer non si tocca (#1499), la si sceglie da Preferenze.
 */
async function cartelleMancanti(elenco) {
  const out = [];
  let rs = null;
  for (const v of Array.isArray(elenco) ? elenco : []) {
    const voce = voceCartella(v);
    if (voce && DI_SERIE[voce]) continue;
    let ok = false;
    if (voce && diRete(v, voce) && !rs) rs = await radici();
    const altrove = !!rs && (await cartellaChiesta(v, rs)).rete;
    if (voce && !altrove) { try { ok = (await fsp.stat(voce)).isDirectory(); } catch (_) { ok = false; } }
    if (!ok) out.push(String(v));
  }
  return out;
}

function nomeOccasionale(c) {
  const serie = Object.keys(DI_SERIE).find((k) => cartellaDiSerie(k) && path.resolve(cartellaDiSerie(k)) === path.resolve(c));
  if (serie) return DI_SERIE[serie].nome;
  if (deps.casa() && path.resolve(deps.casa()) === path.resolve(c)) return 'Cartella personale';
  return path.basename(c) || c;
}

// Le cartelle cercate per l'occasione, con quanti documenti l'indice tiene solo per loro (quelli che «Dimentica» toglie).
function elencoOccasionali(lista) {
  const inLista = sottoUna(lista);
  return Array.from(occasionali.keys()).sort((a, b) => occasionali.get(b) - occasionali.get(a)).map((c) => {
    let documenti = 0;
    for (const p of voci.keys()) if (dentro(p, c) && !inLista(p)) documenti += 1;
    // Una cercata prima che la rete si rifiutasse (#1499): a ogni apertura delle Preferenze si contatterebbe quel computer.
    const rete = diRete(c);
    let esiste = false;
    if (!rete) { try { esiste = fs.statSync(c).isDirectory(); } catch (_) { esiste = false; } }
    return { percorso: c, nome: nomeOccasionale(c), documenti, esiste, quando: occasionali.get(c) || null };
  });
}

/** Le cartelle cercate per l'occasione che le voci indicano (come le scrive l'elenco: «Download», «~/Archivio»). */
async function occasionaliFra(elenco) {
  await carica();
  const out = [];
  for (const v of Array.isArray(elenco) ? elenco : []) {
    const voce = voceCartella(v);
    const p = voce && DI_SERIE[voce] ? cartellaDiSerie(voce) : voce;
    if (p && occasionali.has(p) && !out.includes(p)) out.push(p);
  }
  return out;
}

async function stato() {
  await carica();
  const rs = await radici();
  return {
    ...riassuntoIndice(rs, daPercorrere(rs)),
    occasionali: elencoOccasionali(daPercorrere(rs)),
    aggiornato: ultimoGiro || null,
    inCorso: corsa && corsa.stato && corsa.stato.fase === 'lettura' ? { fatti: corsa.stato.fatti, totali: corsa.stato.totali } : null,
  };
}

/** Toglie dall'indice una cartella cercata per l'occasione e i documenti che teneva solo per lei. → { tolta, documenti } */
async function dimentica(cartella) {
  await carica();
  // Un giro in corso su quella cartella la rimetterebbe appena finito.
  while (corsa) await corsa.promessa;
  const c = String(cartella || '');
  if (!c || !occasionali.has(c)) return { tolta: false, documenti: 0 };
  occasionali.delete(c);
  const resta = sottoUna(daPercorrere(await radici()).concat(Array.from(occasionali.keys())));
  const righe = [rigaOccasionale(c, false)];
  let documenti = 0;
  for (const p of Array.from(voci.keys())) {
    if (!dentro(p, c) || resta(p)) continue;
    togliVoce(p);
    righe.push(JSON.stringify({ p, via: true }));
    documenti += 1;
  }
  accoda(righe);
  if (!voci.size) await elimina();
  else await compatta();
  return { tolta: true, documenti };
}

// Su macOS leggere Documenti, Scrivania e Download fa comparire la richiesta di permesso del sistema: la prima lettura
// la fa la prima ricerca chiesta dall'utente, così la richiesta arriva quando ha un senso. Da lì in poi, in sottofondo.
function giroInSottofondo() {
  if (process.platform === 'darwin' && !fs.existsSync(fileIndice())) return;
  aggiorna().catch(() => {});
}

let avviato = false;
function avviaInSottofondo() {
  if (avviato) return;
  avviato = true;
  const t = setTimeout(giroInSottofondo, AVVIO_MS);
  if (t.unref) t.unref();
  const i = setInterval(giroInSottofondo, OGNI_MS);
  if (i.unref) i.unref();
  const cartelleDi = (s) => JSON.stringify((s && s.documenti && s.documenti.cartelle) || null);
  let prima = null;
  deps.impostazioni().then((s) => { prima = cartelleDi(s); }).catch(() => {});
  try {
    globalThis.chrome.storage.onChanged.addListener((changes) => {
      if (!changes || !changes.settings) return;
      deps.impostazioni().then((s) => {
        const dopo = cartelleDi(s);
        if (dopo === prima) return;
        prima = dopo;
        // Una cartella tolta esce dall'indice al giro dopo, e una aggiunta si legge: lo si fa partire subito.
        if (corsa) daRifare = true; else giroInSottofondo();
      }).catch(() => {});
    });
  } catch (_) {}
}

module.exports = {
  configura, radici, aggiorna, cerca, giaLetti, inSottofondo: giroInSottofondo, stato, avviaInSottofondo, ascoltaGiro, voceCartella, cartellaChiesta, fileDaAprire, nomeDellaVoce, cartelleMancanti,
  cartellaDiSerie, elimina, dimentica, occasionaliFra, comeDarePermesso, doveSta, DI_SERIE, elenca, soloNelCloud,
  // per gli unit test
  _giroInSottofondo: giroInSottofondo,
  _azzera: () => { voci = null; occasionali = new Map(); caricamento = null; ultimoGiro = 0; corsa = null; daRifare = false; troppi = false; righeSuDisco = 0; negate = new Set(); },
};
