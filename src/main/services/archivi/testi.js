// I testi dei documenti dentro un archivio (#3496), letti sul computer in sottofondo per cercarci e per rispondere:
// restano in memoria finché l'archivio è aperto, mai sul disco. Di ogni documento si sa se è stato letto, e perché no:
// chi cerca e chi risponde lo dicono. Il testo di un file lo legge documentiLettore.js.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Lavori = require('./lavori');
const R = require('./registro');
const { riconosci, dalNome, SENZA_TESTO } = require('./riconosci');
const { DENTRO, norma, parole, leHa } = globalThis.SN_CERCA_ARCHIVIO || (require('../../../shared/cercaInArchivio'), globalThis.SN_CERCA_ARCHIVIO);

// Una pratica ha decine di documenti; mille coprono un archivio di anni e si leggono in pochi minuti, in sottofondo.
const FILE_MAX = 1000;
const BYTE_MAX = 1024 * 1024 * 1024;
const PROFONDITA_MAX = 3;
const NOMI_MAX = 30;
// Un contratto di sessanta pagine per intero; mille documenti così stanno in 200 MB di memoria.
const MISURE = Object.freeze({ caratteri: 200_000, paginePdf: 200 });

const letture = new Map();

// Le pagine web portano più segni che parole: si cerca e si risponde sul testo che si legge.
function senzaSegni(html) {
  const s = html.replace(/<(script|style)\b[\s\S]*?(<\/\1>|$)/gi, ' ');
  return require('../nomiFile').testoDaXml(s, /<\/(p|div|li|tr|h\d|title)>|<br\s*\/?>/gi);
}
const eHtml = (nome, inizio) => (globalThis.SN_LINGUAGGI_CODICE || (require('../../../shared/linguaggiCodice'), globalThis.SN_LINGUAGGI_CODICE)).riconosci(nome, inizio).lingua === 'html';

// Un file estratto: lo si riconosce dal contenuto, non dal nome, e la sua riga dice com'è andata.
async function leggiUno(l, nome, percorso, livello) {
  const segna = (stato, altro = {}) => l.file.set(nome, { testo: '', pagine: 0, ...altro, stato });
  const r = await riconosci(percorso);
  if (r.come === 'archivio') {
    l.file.delete(nome);
    if (livello >= PROFONDITA_MAX) { l.archivi.set(nome, 'profondo'); return; }
    const e = await Lavori.elenca(percorso, {}, { segnale: l.segnale });
    l.archivi.set(nome, e.ok ? 'aperto' : 'chiuso');
    if (e.ok) await giro(l, percorso, '', `${nome}${DENTRO}`, livello + 1, e.voci);
    return;
  }
  if (r.come === 'p7m') {
    const x = require('./firmato').apri(await fs.promises.readFile(percorso));
    if (!x.ok) { segna('illeggibile'); return; }
    const dentro = `${percorso}${path.extname(nome.replace(/\.p7m$/i, '')).toLowerCase()}`;
    await fs.promises.writeFile(dentro, x.contenuto, { mode: 0o600 });
    await leggiUno(l, nome, dentro, livello);
    return;
  }
  if (r.tipo === 'vuoto') { segna('letto'); return; }
  const promette = dalNome(nome) === 'documento';
  // Un Word con password è chiuso nella stessa scatola dei documenti vecchi.
  if (SENZA_TESTO.has(r.tipo)) { segna(r.tipo === 'ole' && promette ? 'illeggibile' : 'formato'); return; }
  const ext = r.tipo === 'testo' ? 'txt' : r.tipo === 'pdf' || r.come === 'documento' ? r.ext : '';
  if (!ext) {
    if (promette && ['ignoto', 'zeri', 'interrotto'].includes(r.tipo)) segna('illeggibile'); else { l.file.delete(nome); if (nome.includes(DENTRO)) l.altri.add(nome); }
    return;
  }
  let p = percorso;
  if (path.extname(p).toLowerCase() !== `.${ext}`) { p = `${percorso}.${ext}`; await fs.promises.rename(percorso, p); }
  const x = await require('../documentiLettore').estrai(p, MISURE);
  if (x.errore) { segna(x.errore === 'grande' ? 'grande' : 'illeggibile'); return; }
  const testo = x.testo || '';
  segna(x.vuoto && r.tipo === 'pdf' ? 'scansione' : x.tagliato ? 'inizio' : 'letto', { testo: r.tipo === 'testo' && eHtml(nome.replace(/\.p7m$/i, ''), r.inizio) ? senzaSegni(testo) : testo, pagine: x.pagine || 0 });
}

const PRIMA = { documento: 0, archivio: 1, ignoto: 2 };
async function giro(l, archivio, password, prefisso, livello, voci) {
  const pesoMax = require('../documentiTesto').MAX_BYTE;
  const candidati = [];
  for (const v of voci) {
    if (v.cartella) continue;
    const cosa = dalNome(v.nome);
    const nome = prefisso + v.nome;
    if (cosa === 'altro') { if (prefisso) l.altri.add(nome); } else if (cosa === 'senzaTesto') l.file.set(nome, { testo: '', stato: 'formato' });
    else candidati.push({ v, cosa, nome });
  }
  // I nomi da documento passano davanti: è lì che si cerca, se il tetto non basta per tutti.
  candidati.sort((a, b) => PRIMA[a.cosa] - PRIMA[b.cosa]);
  const scelte = [];
  for (const c of candidati) {
    const archivioDentro = c.cosa === 'archivio';
    const byte = c.v.byte || 0;
    if (!archivioDentro && byte > pesoMax) { l.file.set(c.nome, { testo: '', stato: 'grande' }); continue; }
    if ((!archivioDentro && l.presi >= FILE_MAX) || l.byte + byte > BYTE_MAX) {
      if (archivioDentro) l.archivi.set(c.nome, 'oltre'); else l.file.set(c.nome, { testo: '', stato: 'oltre' });
      continue;
    }
    l.byte += byte;
    if (!archivioDentro) { l.presi += 1; l.file.set(c.nome, { testo: '', stato: 'attesa' }); }
    scelte.push(c);
  }
  if (!scelte.length || l.segnale.aborted) return;
  const dir = R.nuovaCopia(l.v, { senzaScheda: true });
  try {
    const r = await Lavori.estrai(archivio, { nomi: scelte.map(({ v }) => v.vero || v.nome), deposito: dir, password, limite: BYTE_MAX * 1.1 }, { segnale: l.segnale });
    const usciti = new Map((r.ok ? r.file : []).map((f) => [f.nome, f]));
    for (const { v, cosa, nome } of scelte) {
      if (l.segnale.aborted) return;
      const f = usciti.get(v.vero || v.nome);
      try {
        if (!f) throw new Error('non uscito');
        const conNome = path.join(dir, `${f.pezzo}${path.extname(v.nome).toLowerCase()}`);
        await fs.promises.rename(path.join(dir, String(f.pezzo)), conNome);
        await leggiUno(l, nome, conNome, livello);
      } catch (_) { if (cosa === 'archivio') l.archivi.set(nome, 'chiuso'); else l.file.set(nome, { testo: '', stato: 'illeggibile' }); }
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** Comincia a leggere i documenti di un archivio aperto; già cominciato, non rifà niente. */
function comincia(v, voci) {
  const gia = letture.get(v.id);
  // In coda a chi si è usato adesso: a uscire dalla memoria è l'archivio lasciato lì da più tempo.
  if (gia) { letture.delete(v.id); letture.set(v.id, gia); return; }
  const c = new AbortController();
  const l = { v, file: new Map(), archivi: new Map(), altri: new Set(), presi: 0, byte: 0, finito: false, segnale: c.signal, ferma: () => c.abort() };
  letture.set(v.id, l);
  // Oltre pochi archivi esce il più vecchio, che riusato si rilegge.
  for (const [id, x] of letture) { if (letture.size <= 6) break; x.ferma(); letture.delete(id); }
  l.fine = giro(l, v.percorso, v.password || '', '', 1, voci).catch(() => {}).then(() => {
    for (const r of l.file.values()) if (r.stato === 'attesa') r.stato = 'illeggibile';
    l.finito = true;
  });
}

function dimentica(id) {
  const l = letture.get(id);
  if (l) { l.ferma(); letture.delete(id); }
}

/** A che punto è la lettura: { letti, totale, finito }, o null se non è cominciata. `totale`: anche ciò che non leggerà. */
function stato(id) {
  const l = letture.get(id);
  if (!l) return null;
  const righe = [...l.file.values()];
  return { letti: righe.filter((r) => r.stato === 'letto' || r.stato === 'inizio').length, totale: righe.length, finito: l.finito };
}

/** Ciò che una ricerca non ha guardato, o solo in parte, per motivo: { [motivo]: { quanti, nomi } }. */
function mancano(id) {
  const l = letture.get(id);
  const out = {};
  const metti = (motivo, nome) => {
    const x = out[motivo] || (out[motivo] = { quanti: 0, nomi: [] });
    x.quanti += 1;
    if (x.nomi.length < NOMI_MAX) x.nomi.push(nome);
  };
  if (!l) return out;
  for (const [nome, r] of l.file) if (r.stato !== 'letto') metti(r.stato, nome);
  for (const [nome, x] of l.archivi) if (x !== 'aperto') metti('archivio', nome);
  return out;
}

const COME = {
  attesa: 'NON ancora letto', letto: 'letto', inizio: 'letto SOLO l\'inizio: è molto lungo', scansione: 'NON letto: è una scansione, un\'immagine senza testo', formato: 'NON letto: formato che Filo non legge',
  illeggibile: 'NON letto: rovinato o protetto', grande: 'NON letto: troppo grande', oltre: `NON letto: di un archivio Filo legge i primi ${FILE_MAX} documenti`,
};
const COME_ARCHIVIO = {
  aperto: 'archivio aperto: i suoi file sono più sotto', chiuso: 'NON letto: archivio protetto o rovinato', profondo: 'NON letto: archivio dentro troppi altri archivi',
  oltre: 'NON letto: archivio troppo grande per leggerne i documenti',
};
// Perché la lettura non è cominciata affatto (contenuto.js, percheNonLegge).
const FERMA = { spenta: 'NON letto: l\'utente ha spento la lettura dei documenti dentro gli archivi', password: 'NON letto: manca la password' };
const ELENCO_MAX = 60000;

/**
 * L'archivio come lo legge l'Aiuto: l'elenco di tutti i file con ciò che non è stato letto, e i testi, accorciati tutti
 * alla stessa misura quando non ci stanno. → { testo, letti, totale, tagliato, nonLetti, finito }.
 */
function perIlModello(id, voci, max, { perche = '' } = {}) {
  const l = letture.get(id);
  const righe = l ? l.file : new Map();
  const giorno = (ms) => (ms ? new Date(ms).toLocaleDateString('it-IT') : '—');
  const daElenco = voci.filter((v) => !v.cartella).map((v) => ({ nome: v.nome, byte: v.byte, quando: v.quando, r: righe.get(v.nome) }));
  const deiDentro = [...[...righe].map(([nome, r]) => ({ nome, r })), ...(l ? [...l.archivi.keys(), ...l.altri].map((nome) => ({ nome })) : [])].filter((x) => x.nome.includes(DENTRO));
  const tutti = [...daElenco, ...deiDentro];
  const come = (x) => {
    if (x.r) return COME[x.r.stato];
    if (l && l.archivi.has(x.nome)) return COME_ARCHIVIO[l.archivi.get(x.nome)];
    if (dalNome(x.nome) === 'altro') return 'NON letto: non è un documento';
    if (l) return l.finito ? 'NON letto: non è un documento' : COME.attesa;
    return FERMA[perche] || COME.attesa;
  };
  let elenco = '';
  let fuori = 0;
  for (const x of tutti) {
    x.come = come(x);
    const riga = `- ${x.nome} | ${x.byte == null ? '—' : `${x.byte} byte`} | data del file: ${giorno(x.quando)} | ${x.come}\n`;
    if (elenco.length + riga.length > ELENCO_MAX) fuori += 1; else elenco += riga;
  }
  const letti = tutti.filter((x) => x.r && x.r.testo).sort((a, b) => a.r.testo.length - b.r.testo.length);
  // Dai più corti: ciò che un file corto non usa va a quelli lunghi.
  let resto = Math.max(0, max - elenco.length - 200);
  let tagliati = 0;
  const pezzi = new Map();
  letti.forEach((x, i) => {
    const intero = x.r.testo;
    const suoi = Math.max(0, Math.floor(resto / (letti.length - i)) - x.nome.length - 60);
    const t = intero.length <= suoi ? intero : intero.slice(0, suoi);
    if (t.length < intero.length || x.r.stato === 'inizio') tagliati += 1;
    resto -= t.length + x.nome.length + 60;
    const meno = t.length < intero.length ? ` (solo i primi ${t.length} caratteri su ${intero.length})` : x.r.stato === 'inizio' ? ' (solo l\'inizio: il documento continua)' : '';
    pezzi.set(x.nome, `\n=== ${x.nome} ===${meno}\n${t}\n`);
  });
  const nonLetti = tutti.filter((x) => (x.r && x.r.stato !== 'letto' && x.r.stato !== 'inizio') || (!l && x.come !== 'NON letto: non è un documento')).length;
  const stati = l ? [...l.archivi.values()] : [];
  return {
    testo: `FILE DELL'ARCHIVIO (${tutti.length})\n${elenco}${fuori ? `- e altri ${fuori} file che qui non stanno\n` : ''}\nTESTI DEI DOCUMENTI LETTI (${letti.length})\n${[...pezzi.values()].join('')}`,
    letti: letti.length, totale: tutti.length, tagliato: tagliati > 0, tagliati, nonLetti, finito: !l || l.finito,
    chiusi: stati.filter((x) => x !== 'aperto').length, oltre: [...righe.values()].some((r) => r.stato === 'oltre') || stati.includes('oltre'),
  };
}

/** I file che hanno tutte le parole nel testo, col brano attorno alla prima. */
function cerca(id, frase) {
  const cercate = parole(frase);
  const l = letture.get(id);
  if (!l || !cercate.length) return [];
  const out = [];
  for (const [nome, r] of l.file) {
    const n = norma(r.testo);
    if (!r.testo || !cercate.every((p) => n.includes(p))) continue;
    // Togliere gli accenti può cambiare le lunghezze: il brano è un'indicazione, non una citazione al carattere.
    const i = Math.max(0, n.indexOf(cercate[0]) - 50);
    out.push({ nome, brano: `${i ? '…' : ''}${r.testo.slice(i, i + 160).replace(/\s+/g, ' ').trim()}…` });
  }
  // I nomi dell'archivio li cerca la pagina; quelli dentro un archivio suo li conosce solo questa lettura.
  const trovati = new Set(out.map((x) => x.nome));
  for (const nome of new Set([...l.file.keys(), ...l.archivi.keys(), ...l.altri])) if (nome.includes(DENTRO) && !trovati.has(nome) && leHa(nome, cercate)) out.push({ nome, brano: '' });
  return out;
}

module.exports = { comincia, dimentica, stato, mancano, perIlModello, cerca, DENTRO };
