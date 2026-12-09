// Lettura dei DOCUMENTI dell'utente dal disco (azione LEGGI_DOCUMENTO).
//
// PERCHÉ ESISTE
//   I documenti che contano — bollette, estratti conto, contratti, visure —
//   stanno sul disco e sono quasi tutti PDF. Filo poteva già esplorare il disco
//   col terminale, ma un PDF è binario: `type estratto.pdf` restituisce
//   spazzatura. "Quant'è la giacenza media?" con l'estratto conto nei Download
//   era una domanda senza risposta possibile. Qui il PDF diventa testo e rientra
//   nel contesto dell'agente, che finalmente può leggerlo.
//
// PERCHÉ unpdf E NON pdfjs-dist
//   Il motore è lo stesso: unpdf È pdf.js di Mozilla, ripacchettizzato per Node
//   con fuori il visualizzatore web, il canvas, i font di serie e i decodificatori
//   di immagini — roba che serve a DISEGNARE un PDF, non a estrarne il testo.
//   Risultato: 2,4 MB invece di 34 MB nell'installatore, zero dipendenze
//   transitive (quindi una sola cosa da verificare al cancello di sicurezza) e un
//   ingresso CommonJS che il processo main richiede senza acrobazie ESM. La
//   qualità dell'estrazione è quella di pdf.js, cioè la migliore disponibile in
//   puro JavaScript: encoding strani, font CID e ToUnicode — esattamente i casi
//   in cui un estrattore fatto in casa restituisce lettere a caso proprio sugli
//   estratti conto.
//
// SOLA LETTURA
//   Questo modulo apre file e basta: non scrive, non sposta, non esegue nulla.
//
// CONFINAMENTO DEI PERCORSI: non qui. Il gate dei livelli applica lo stesso
//   perimetro del terminale (#587, `fuoriPerimetro` in src/shared/cmdClassify.js):
//   fuori dalla cartella personale, o in un file nascosto, si legge dopo un OK.
//   Il testo estratto resta comunque un DATO non fidato (formattatore in handlers.js).

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
require('../../shared/urlNav.js');

if (!globalThis.SN_EDITOR_SUMMARY) require('../../shared/editorSummary.js');
// Quanto ne legge la chat in una volta: il tetto dei file dell'Editor, che sta nella ripartizione della finestra del
// modello (#2885). Oltre, il seguito si chiede con `da`, e lo dice Filo sotto la risposta.
const MAX_TEXT_CHARS = globalThis.SN_EDITOR_SUMMARY.TESTO_AL_MODELLO_MAX;

// Tetto sul FILE prima di aprirlo: un PDF da mezzo giga bloccherebbe il main per minuti.
const MAX_FILE_BYTES = 25 * 1024 * 1024;

// Anche i formati di dati (csv, json, xml): è ciò che si scarica dalla banca senza il PDF.
const TEXT_EXT = new Set([
  '.txt', '.md', '.markdown', '.csv', '.tsv', '.log', '.json', '.xml',
  '.yml', '.yaml', '.ini', '.cfg', '.conf', '.env', '.srt', '.vtt', '.tex',
]);

// Con la spiegazione per l'utente: meglio «è un'immagine» che «formato non supportato».
const KNOWN_BINARY = {
  '.jpg': 'è un\'immagine', '.jpeg': 'è un\'immagine', '.png': 'è un\'immagine',
  '.gif': 'è un\'immagine', '.bmp': 'è un\'immagine', '.webp': 'è un\'immagine',
  '.tif': 'è un\'immagine', '.tiff': 'è un\'immagine', '.heic': 'è un\'immagine',
  '.mp3': 'è un file audio', '.wav': 'è un file audio', '.flac': 'è un file audio',
  '.mp4': 'è un video', '.mkv': 'è un video', '.avi': 'è un video', '.mov': 'è un video',
  '.zip': 'è un archivio compresso', '.rar': 'è un archivio compresso',
  '.7z': 'è un archivio compresso', '.gz': 'è un archivio compresso',
  '.tar': 'è un archivio compresso',
  '.exe': 'è un programma eseguibile', '.dll': 'è una libreria di programma',
  '.msi': 'è un installatore', '.bin': 'è un file binario', '.iso': 'è un\'immagine disco',
  '.doc': 'è un documento Word nel formato vecchio (.doc), che Filo non sa ancora leggere: aperto in Word e salvato come .docx si legge',
  '.xls': 'è un foglio di calcolo Excel', '.xlsx': 'è un foglio di calcolo Excel',
  '.ppt': 'è una presentazione PowerPoint', '.pptx': 'è una presentazione PowerPoint',
  '.ods': 'è un foglio OpenDocument', '.odp': 'è una presentazione OpenDocument',
  '.epub': 'è un ebook', '.mobi': 'è un ebook',
  '.db': 'è un database', '.sqlite': 'è un database',
};

/**
 * Normalizza il percorso che arriva dall'LLM: toglie incarti e spazi, espande
 * `~` nella home dell'utente, e restituisce un assoluto. PURA.
 *
 * `base` è la cartella in cui Filo sta guardando col terminale, e serve ai nomi
 * SENZA percorso. Un elenco stampa i nomi, non i percorsi: è in quella forma che
 * il nome arriva al passo dopo. Senza `base` un nome nudo finiva risolto contro
 * la cartella del PROGRAMMA Filo — il file dell'utente non si trovava, e da
 * quando un nome quasi giusto viene perdonato poteva perfino aprirsi un file di
 * Filo e finire nella risposta al posto del documento chiesto (#551, terzo giro
 * di verifica). Senza cartella nota si ripiega sulla home, che è da dove il
 * terminale parte, mai sulla cartella del programma.
 */
function normalizePath(input, base, { path: P = path, casa = os.homedir() } = {}) {
  // La pulizia del perimetro, che scioglie anche gli incarti come la barra (#1318): chi misura e chi legge vedono un file.
  let p = classificatore().pulisciPercorso(input);
  if (!p) return '';
  if (p === '~') p = casa;
  else if (p.startsWith('~/') || p.startsWith('~\\')) p = P.join(casa, p.slice(2));
  if (!p) return '';
  if (P.isAbsolute(p)) return P.resolve(p);
  const dove = String(base || '').trim();
  return P.resolve(P.isAbsolute(dove) ? dove : casa, p);
}

function classificatore() {
  return globalThis.SN_CMD_CLASSIFY || (require('../../shared/cmdClassify.js'), globalThis.SN_CMD_CLASSIFY);
}

// Il percorso porta a un altro computer della rete: anche un solo stat fa presentare Windows a quel computer con
// l'identità dell'utente, quindi chi tocca il disco lo chiede PRIMA, per il percorso scritto e per quello risolto (#1499).
function percorsoDiRete(percorso, { win = process.platform === 'win32', reti = null } = {}) {
  const C = classificatore();
  const p = C.pulisciPercorso(percorso);
  if (!p) return false;
  const lettere = reti ? reti(p) : require('./shell').unitaDiRete(p, { win });
  return C.diRete(p, { win, reti: lettere });
}

/**
 * Il file di un bottone dei documenti o di un'azione sul file: assoluto o con ~, risolto. '' se non è un percorso di
 * questo tipo, null se porta a un altro computer fuori da `elenco` (nessun accesso al disco).
 * È la regola unica di ricerca, bottone e apertura (#1499.1): un computer di rete si tocca solo dentro una cartella che
 * l'utente ha messo fra quelle dei documenti (`elenco`, già risolte). Si guarda il risolto: un «..» che esce resta fuori.
 */
function percorsoDelFile(v, { win = process.platform === 'win32', casa = os.homedir(), reti = null, elenco = [] } = {}) {
  const P = win ? path.win32 : path.posix;
  const p = classificatore().pulisciPercorso(typeof v === 'string' ? v : '');
  if (!p || (!P.isAbsolute(p) && !/^~([\\/]|$)/.test(p))) return '';
  const full = normalizePath(p, '', { path: P, casa });
  if (!full) return '';
  if (!percorsoDiRete(p, { win, reti }) && !percorsoDiRete(full, { win, reti })) return full;
  const sotto = (c) => typeof c === 'string' && P.isAbsolute(c) && require('./dentroCartella').dentro(c, full, { path: P });
  return (Array.isArray(elenco) ? elenco : []).some(sotto) ? full : null;
}

// ── Quando il nome è QUASI giusto ────────────────────────────────────────────
//
// #551. Un percorso può arrivare qui leggermente sbagliato senza che sia colpa
// di nessuno: il terminale di Windows scriveva i nomi nella tabella OEM, e il
// modello ricopiava «SPECIFICHE SEO E METADATI - singolarita.txt» al posto di
// «… — singolarita.txt» (trattino lungo) o «Singolarit<27>.txt» al posto di
// «Singolarità.txt». Quel guasto è chiuso a monte (terminal.js), ma la stessa
// svista la può fare un utente che il nome lo scrive a mano, o un PDF il cui
// nome gli è stato dettato al telefono. La filosofia di Filo è esplicita: «un
// typo ogni tre parole non deve essere un problema». Quindi, prima di
// arrendersi, si guarda se nella cartella c'è UN SOLO file che combacia a meno
// di maiuscole, accenti, tipo di trattino e spazi doppi. Uno solo: se sono due
// non si indovina, si dice che sono due.

// Trattini di ogni foggia (breve, unicode, cifre, medio, lungo, barra, meno
// matematico, le forme larghe/compatte del giapponese) → tutti «-».
const TRATTINI = /[‐‑‒–—―−⁃﹘﹣－]/g;
// I due modi in cui un carattere arriva qui PERSO. Nel confronto valgono come
// jolly, perché sotto ci stava un carattere vero che nessuno può ricostruire:
//   • il rombo di sostituzione, al posto di un byte che in UTF-8 non vuol dire
//     niente (la «à» scritta nella tabella OEM);
//   • il punto interrogativo, che è quello che Windows mette da sé quando nella
//     tabella di codici un carattere non ha proprio dove andare (il simbolo
//     dell'euro, un alfabeto non latino). Su Windows un nome di file non può
//     contenerlo, quindi un «?» arrivato fin qui è sempre un carattere perso.
//     Altrove il file col «?» nel nome esiste per davvero, e allora il percorso
//     c'è e a questa strada non ci si arriva nemmeno.
const IGNOTI = /[�?]/;
const IGNOTI_RUN = /[�?]+/g;

/**
 * Il nome VERO che resta sotto i caratteri persi, senza l'estensione. PURA.
 * L'estensione va tolta prima di contare: «.txt» da sola sono già quattro
 * caratteri, e basterebbe a far passare per nome un nome che non c'è più.
 */
function parteRiconosciuta(chiave) {
  const punto = chiave.lastIndexOf('.');
  const gambo = punto > 0 ? chiave.slice(0, punto) : chiave;
  return gambo.replace(IGNOTI_RUN, '').trim();
}

/**
 * Gli invisibili di formattazione, tolti come li toglie la busta con cui ogni
 * contenuto esterno entra nel prompt. Un nome di file in arabo o in ebraico si
 * porta dietro le marche che dicono da che parte si legge la riga: la busta le
 * toglie (servono anche a nascondere le marcature del prompt dentro una
 * parola), quindi al modello quel nome arriva senza, e riscrivendolo com'è
 * scritto non riapriva più niente (#551, quarto giro). La lista la tiene la
 * busta: qui la si chiede, non la si ricopia.
 */
function senzaInvisibili(s) {
  try {
    if (!globalThis.SN_ESTERNO) require('../../shared/contenutoEsterno.js');
    const E = globalThis.SN_ESTERNO;
    if (E && typeof E.invisibiliTolti === 'function') return E.invisibiliTolti(s);
  } catch (_) {}
  return s;
}

/**
 * Chiave con cui due nomi di file si confrontano «a meno delle sviste». PURA.
 * Minuscole, accenti tolti, trattini e apostrofi normalizzati, spazi collassati,
 * invisibili di formattazione tolti.
 */
function chiaveTollerante(nome) {
  let s = senzaInvisibili(String(nome == null ? '' : nome));
  s = s.replace(TRATTINI, '-');
  // I puntini di sospensione, che la console di Windows scrive come tre punti: la stessa svista del trattino (#1317).
  s = s.replace(/…/g, '...');
  // Apici e virgolette tipografiche → forma dritta (l'altra metà dei segni che
  // un programma di scrittura sostituisce da solo mentre si dà il nome).
  s = s.replace(/[‘’ʼ′´]/g, '\'').replace(/[“”″]/g, '"');
  // Accenti: si scompone e si buttano i segni diacritici. «à» → «a».
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Spazi di ogni tipo (compreso quello unificatore), collassati.
  s = s.replace(/[\s ]+/g, ' ').trim();
  return s.toLowerCase();
}

/**
 * Il nome con i caratteri persi, sezionato: i pezzi di nome VERO e, fra un
 * pezzo e l'altro, quanti caratteri può aver mangiato il buco. PURA.
 * → { pezzi: [stringhe], buchi: [{ min, max }] } con pezzi.length = buchi.length + 1
 */
function sezionaConJolly(conJolly) {
  const pezzi = [];
  const buchi = [];
  const run = new RegExp(IGNOTI_RUN.source, 'g');
  let da = 0;
  let m;
  while ((m = run.exec(conJolly)) !== null) {
    pezzi.push(conJolly.slice(da, m.index));
    // Ogni carattere perso vale UN carattere vero, non un pezzo di nome lungo a
    // piacere: con «uno o più» bastava perdere la «o» di «Bilancio» per aprire
    // «Bilancio 2019 definitivo riservato». Il carattere in più che si concede
    // copre le tabelle a due byte, dove un carattere solo può averne persi due.
    buchi.push({ min: 1, max: m[0].length + 1 });
    da = m.index + m[0].length;
  }
  pezzi.push(conJolly.slice(da));
  return { pezzi, buchi };
}

/**
 * Il nome sezionato combacia con quello vero? PURA.
 *
 * #551, quinto giro di verifica. Prima questa domanda si faceva costruendo
 * un'espressione regolare con un jolly per ogni buco e provandola sul nome
 * vero. Funzionava, ma il tempo di quella prova RADDOPPIA a ogni buco in più:
 * con ventidue caratteri persi un decimo di secondo, con ventotto otto secondi,
 * con trenta trentaquattro — e sono i secondi per UN file, che la cartella
 * moltiplica. Il conto gira nel processo principale, che è uno solo: mentre
 * gira, Filo non risponde a nient'altro (misurato dentro l'app: una richiesta
 * che non c'entrava niente ha aspettato undici secondi e mezzo). E il nome su
 * cui gira non lo sceglie l'utente — lo ricopia il modello da quello che il
 * terminale gli ha stampato o da un documento, cioè da fuori.
 *
 * Qui si avanza invece per POSIZIONI: dopo ogni pezzo di nome vero si tiene
 * l'insieme dei punti in cui si può essere arrivati, e le posizioni sono al
 * massimo quante sono le lettere del nome. Nessun ritorno sui propri passi,
 * quindi il costo cresce con la LUNGHEZZA del nome e non con i buchi: un nome
 * di duecento caratteri tutto a buchi si risolve in meno di un millisecondo.
 * La regola che decide resta identica a prima, e le prove dei giri passati lo
 * verificano.
 */
function combaciaSezionato({ pezzi, buchi }, altro) {
  if (!altro.startsWith(pezzi[0])) return false;
  let posizioni = [pezzi[0].length];
  for (let i = 0; i < buchi.length; i++) {
    const { min, max } = buchi[i];
    const atteso = pezzi[i + 1];
    const viste = new Set();
    const prossime = [];
    for (const p of posizioni) {
      for (let salto = min; salto <= max; salto++) {
        const q = p + salto;
        if (q + atteso.length > altro.length) break;
        // Mai un separatore di percorso dentro un buco: qui si confronta un
        // singolo nome, non un pezzo di percorso.
        const mangiato = altro.charAt(q - 1);
        if (mangiato === '/' || mangiato === '\\') break;
        if (!altro.startsWith(atteso, q)) continue;
        const fine = q + atteso.length;
        if (!viste.has(fine)) { viste.add(fine); prossime.push(fine); }
      }
    }
    if (!prossime.length) return false;
    posizioni = prossime;
  }
  return posizioni.includes(altro.length);
}

/**
 * Due nomi di file sono lo stesso nome, a meno delle sviste? PURA.
 * Un carattere perso vale come jolly su POCHI caratteri veri: è l'unico modo di
 * ritrovare «Singolarità.txt» partendo da «Singolarit<27>.txt».
 */
function nomiCombaciano(a, b) {
  const ka = chiaveTollerante(a);
  const kb = chiaveTollerante(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const conJolly = IGNOTI.test(ka) ? ka : (IGNOTI.test(kb) ? kb : '');
  if (!conJolly) return false;
  const altro = conJolly === ka ? kb : ka;
  // Un nome fatto (quasi) di soli caratteri persi non è un nome: combacerebbe
  // con qualunque cosa, e in una cartella con un file solo aprirebbe quello
  // senza che nessuno abbia riconosciuto niente. Serve del nome VERO sotto, e
  // l'estensione non conta come nome.
  if (parteRiconosciuta(conJolly).length < 3) return false;
  return combaciaSezionato(sezionaConJolly(conJolly), altro);
}

/** Il percorso esiste? (file o cartella, non importa). */
async function esiste(p) {
  try { await fsp.stat(p); return true; } catch (_) { return false; }
}

/** I nomi nella cartella che combaciano col segmento chiesto. */
async function candidatiNellaCartella(dir, nome, soloCartelle) {
  let voci;
  try { voci = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { return []; }
  const out = [];
  for (const v of voci) {
    // Un segmento intermedio DEVE essere una cartella: senza questo filtro un
    // file omonimo a metà percorso farebbe fallire la risoluzione più avanti.
    if (soloCartelle && !v.isDirectory()) continue;
    if (nomiCombaciano(v.name, nome)) out.push(v.name);
  }
  return out;
}

// L'estensione di un nome di file: un punto e poche lettere o cifre in fondo («Bilancio 2025» non ne ha).
const ESTENSIONE = /\.[\p{L}\p{N}]{1,10}$/u;
const gamboDi = (nome) => String(nome).replace(ESTENSIONE, '');

/**
 * I file della cartella che si chiamano così a meno dell'estensione. #1317: Windows nasconde le estensioni note, quindi
 * l'utente chiede «Bilancio 2025» e il modello tira a indovinare «Appunti riunione.txt» quando c'è il .md.
 */
async function candidatiPerGambo(dir, nome) {
  let voci;
  try { voci = await fsp.readdir(dir, { withFileTypes: true }); } catch (_) { return []; }
  const conEstensione = voci.filter((v) => v.isFile() && gamboDi(v.name) !== v.name);
  const con = (gambo) => conEstensione.filter((v) => nomiCombaciano(gamboDi(v.name), gambo)).map((v) => v.name);
  // Prima il nome chiesto intero: «Verbale 12.03.2025» o «Preventivo.txt» (sul disco .txt.txt) non hanno estensione (#1317 giro 1).
  const interi = con(String(nome));
  return interi.length ? interi : con(gamboDi(nome));
}

/**
 * Risolve un percorso che NON esiste così com'è scritto, segmento per segmento:
 * ogni pezzo che non c'è viene cercato tollerante nella cartella che lo
 * contiene. La storpiatura del terminale colpisce anche i nomi delle CARTELLE,
 * quindi fermarsi all'ultimo pezzo lascerebbe fuori metà dei casi.
 * → { path: '' se non si è capito quale, ambigui: [nomi] se erano più d'uno }
 */
async function risolviTollerante(full) {
  const root = path.parse(String(full || '')).root;
  if (!root) return { path: '', ambigui: [] };
  const segs = String(full).slice(root.length).split(/[\\/]+/).filter(Boolean);
  if (!segs.length) return { path: '', ambigui: [] };
  let cur = root;
  for (let i = 0; i < segs.length; i++) {
    const ultimo = i === segs.length - 1;
    const diretto = path.join(cur, segs[i]);
    if (await esiste(diretto)) { cur = diretto; continue; }
    let cand = await candidatiNellaCartella(cur, segs[i], !ultimo);
    if (ultimo && !cand.length) cand = await candidatiPerGambo(cur, segs[i]);
    // Zero: non c'è niente di simile. Due o più: non si tira a indovinare su un
    // file dell'utente — si dice che sono più d'uno e li si elenca. Vale anche
    // a METÀ percorso: a storpiarsi può essere il nome di una cartella, e
    // tacere lì lasciava l'utente senza il modo di scegliere, mentre sul nome
    // del file gliene si dava l'elenco (#551, secondo giro di verifica).
    if (cand.length !== 1) return { path: '', ambigui: cand, tipo: ultimo ? 'file' : 'cartella' };
    cur = path.join(cur, cand[0]);
  }
  return { path: cur, ambigui: [], tipo: 'file' };
}

/** Il motivo da dare a chi legge quando il file non si trova. PURA. */
function dettaglioNonTrovato(ambigui, tipo) {
  if (!Array.isArray(ambigui) || ambigui.length < 2) {
    return 'a quel percorso non c\'è nessun file';
  }
  const mostrati = ambigui.slice(0, 5).map((n) => `"${n}"`).join(', ');
  const resto = ambigui.length > 5 ? ` e altri ${ambigui.length - 5}` : '';
  if (tipo === 'cartella') {
    return `a quel percorso non c'è nessun file, e di cartelle col nome quasi uguale a una `
      + `di quelle scritte nel percorso ce ne sono ${ambigui.length} (${mostrati}${resto}): `
      + 'serve sapere quale';
  }
  return `a quel percorso non c'è nessun file, e nella cartella ce ne sono ${ambigui.length} `
    + `con un nome quasi uguale (${mostrati}${resto}): serve sapere quale`;
}

// I documenti di testo di Word e LibreOffice (#947): la ricerca nei documenti li trova, e chi li trova deve poterli
// leggere. Fogli e presentazioni no: dei fogli si leggerebbero le scritte senza i numeri, delle presentazioni le prime
// diapositive, e un testo a metà che sembra intero è peggio di un rifiuto spiegato.
const OFFICE_EXT = new Set(['.docx', '.odt']);

/**
 * Che tipo di file è, dalla sola estensione. PURA.
 * → 'pdf' | 'office' | 'text' | { binary: 'spiegazione' } | 'unknown'
 */
function kindFromExtension(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (OFFICE_EXT.has(ext)) return 'office';
  if (TEXT_EXT.has(ext)) return 'text';
  if (KNOWN_BINARY[ext]) return { binary: KNOWN_BINARY[ext] };
  return 'unknown';
}

// I caratteri di controllo che in un testo vero sono CONTENUTO: tab, a capo, ritorno a capo, avanzamento pagina,
// escape, e quelli di servizio dei programmi di una volta (ritorno indietro delle barre di avanzamento, tabulazione
// verticale, marca di fine file, separatori di campo e di record dei gestionali). `interpretaServizio` li scioglie (#1317).
const SERVIZIO_BYTE = new Set([8, 9, 10, 11, 12, 13, 26, 27, 28, 29, 30, 31]);

// Per i file senza estensione nota (.eml, .bak) si guarda dentro invece di rifiutarli. PURA.
// Criterio: nessun byte NUL e pochissimi byte di controllo nel primo tratto.
function looksLikeText(buf) {
  if (!buf || !buf.length) return true; // un file vuoto è testo vuoto, non binario
  // Un file a due byte per carattere è pieno di byte nulli per costruzione: il
  // conteggio qui sotto lo scarterebbe come binario. Lo riconosciamo dalla
  // firma in testa o dalla sua forma, e decodeText sa leggerlo.
  if (bomDueByte(buf) || pareDueByte(buf)) return true;
  const n = Math.min(buf.length, 8192);
  let controls = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === 0) return false;
    if (b < 32 && !SERVIZIO_BYTE.has(b)) controls++;
  }
  return controls / n < 0.02;
}

/**
 * La firma in testa a un file scritto A DUE BYTE per carattere, se c'è. PURA.
 * → 'le' | 'be' | ''
 *
 * #551, terzo giro di verifica. È la codifica che su Windows sta dappertutto:
 * Windows PowerShell 5.1 la usa per OGNI file prodotto mandando l'uscita di un
 * comando in un file — cioè per i file che Filo stesso crea col terminale — e
 * il Blocco note la offre come «Unicode». Letto come UTF-8, un file così
 * diventa una fila di byte nulli alternati alle lettere: Filo dichiarava di
 * averlo letto e rispondeva sul nulla. È lo stesso danno della segnalazione un
 * passo più in là — non il nome del file, il suo contenuto.
 */
function bomDueByte(buf) {
  if (!buf || buf.length < 2) return '';
  // FF FE 00 00 è la firma a QUATTRO byte per carattere: non è questa.
  if (buf[0] === 0xff && buf[1] === 0xfe) {
    if (buf.length >= 4 && buf[2] === 0x00 && buf[3] === 0x00) return '';
    return 'le';
  }
  if (buf[0] === 0xfe && buf[1] === 0xff) return 'be';
  return '';
}

// Quanta parte di un testo NON è testo: byte nulli e caratteri di controllo non
// stampabili. PURA. Tabulazione, a capo, ritorno a capo, avanzamento pagina ed
// escape restano fuori dal conto: in un registro o in un testo formattato sono
// contenuto vero. È la stessa domanda che `looksLikeText` fa sui byte, e qui
// serve sul testo già decodificato.
//
// I ROMBI NON SI CONTANO, di proposito. Un documento può contenerne di suoi:
// gli appunti in cui l'utente ha ricopiato i nomi storpiati che il terminale
// gli mostrava ne hanno uno ogni poche parole, e sono il suo contenuto. Contarli
// qui vorrebbe dire rifiutare proprio quel documento, che è il caso chiuso nel
// quinto giro. Quanti byte del file fossero rotti lo dice `bilancioUtf8`, che
// è una domanda diversa e ha già la sua risposta.
const QUOTA_NON_TESTO = 0.02;

function quotaNonTesto(s) {
  const n = Math.min(s.length, 8192);
  if (!n) return 1;
  let rumore = 0;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c >= 32 || c === 9 || c === 10 || c === 13 || c === 12 || c === 27) continue;
    rumore++;
  }
  return rumore / n;
}

// Quanti caratteri non-testo tollerare in un documento prima di rifiutarlo.
// Abbondante di proposito (CLAUDE.md § Limiti): un file scritto in una codifica
// che Filo non riconosce ne ha centinaia o migliaia, non otto. Otto coprono il
// registro chiuso male, il salvataggio interrotto, il file recuperato dalla
// chiavetta staccata: file sani con qualche byte perso per strada.
const RUMORE_TOLLERATO = 8;

/**
 * I caratteri che non sono testo, contati e tolti. PURA. → { text, persi, nulli }
 * I byte nulli si contano a parte: dove la lettura a 8 bit ha vinto il confronto sono il danno di un testo sano, non
 * il segno di una tabella sbagliata (#1317).
 */
function senzaRumore(s) {
  let persi = 0;
  let nulli = 0;
  const text = s.replace(/[\u0000-\u0008\u000B\u000E-\u001A\u001C-\u001F]/g, (c) => {
    persi++;
    if (c === '\u0000') nulli++;
    return '';
  });
  return { text, persi, nulli };
}

/** Una riga col ritorno indietro come la mostrava il terminale: il carattere dopo scrive sopra, non cancella. PURA. */
function rigaRiscritta(riga) {
  const fine = riga.endsWith('\r') ? '\r' : '';
  const corpo = fine ? riga.slice(0, -1) : riga;
  const out = [];
  let cursore = 0;
  for (const ch of corpo) {
    if (ch === '\b') { cursore = Math.max(0, cursore - 1); continue; }
    if (ch === '\r') { cursore = 0; continue; }
    out[cursore++] = ch;
  }
  return out.join('') + fine;
}

/**
 * I caratteri di servizio che sono CONTENUTO, sciolti nella forma che il modello legge. PURA. → { text, separatori }
 * #1317: un registro con la barra di avanzamento e l'esportazione di un gestionale che separa i campi coi separatori
 * di una volta erano file sani rifiutati dando la colpa alla codifica. La marca di fine file non è testo e non è un danno.
 */
function interpretaServizio(s) {
  let t = String(s).replace(/\u001A+$/, '').replace(/\u000B/g, '\n');
  if (t.includes('\b')) t = t.split('\n').map((r) => (r.includes('\b') ? rigaRiscritta(r) : r)).join('\n');
  const separatori = /[\u001C-\u001F]/.test(t);
  if (separatori) {
    // Con le righe già divise da a capo sono separatori di campo; senza, quello di unità divide i campi e gli altri i record.
    const aCapo = t.includes('\n');
    t = t.replace(/[\u001C-\u001F]/g, (c) => (aCapo || c === '\u001F' ? '\t' : '\n'));
  }
  return { text: t, separatori };
}

/** Legge il buffer come testo a due byte nel verso dato. PURA. */
function leggiDueByte(buf, verso, conFirma) {
  let corpo = conFirma ? buf.subarray(2) : buf;
  // Un byte spaiato in fondo (file troncato) non deve far morire la lettura:
  // si scarta, come si scarta mezza coppia in coda.
  if (corpo.length % 2) corpo = corpo.subarray(0, corpo.length - 1);
  if (verso === 'be') {
    // Node sa leggere solo il verso piccolo: si scambiano i byte a coppie.
    const girato = Buffer.from(corpo);
    try { girato.swap16(); } catch (_) { return corpo.toString('utf8'); }
    corpo = girato;
  }
  return corpo.toString('utf16le');
}

/**
 * Il file è scritto a due byte per carattere senza la firma in testa? PURA. → 'le' | 'be' | ''
 *
 * Si confrontano le letture (a 8 bit, e a due byte nei due versi) e vince quella che somiglia di più a un testo vero:
 * meno anomalie (`anomalieLettura`), e per quella a due byte le coppie che sono testo anche a 8 bit pesano come
 * coincidenze. Nessuna soglia sui byte nulli: dal settimo giro di #551 ogni soglia ha lasciato fuori o un testo a 8 bit
 * con qualche byte guasto (riletto in ideogrammi) o un testo cinese senza firma (rifiutato); #1317.
 */
function pareDueByte(buf) {
  if (!buf || buf.length < 8) return '';
  // La firma di UTF-8 dichiara la tabella: non c'è niente da indovinare.
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return '';
  const b = buf.subarray(0, Math.min(buf.length - (buf.length % 2), 8192));
  const otto = leggiOttoBit(b);
  const a8 = anomalieLettura(otto.text);
  let meglio = '';
  const coppie = coppieCoincidenti(b, otto.codifica !== 'windows');
  // La stessa misura pesa sulle due letture: una coppia che a 8 bit non fa due caratteri buoni è un indizio contro
  // quella lettura, come una che li fa lo è contro quella a due byte. Pesata da una parte sola, un testo cinese breve
  // (un carattere su tre o quattro è una coincidenza) perdeva contro la sua lettura a 8 bit (#1317 giro 1).
  let costoMeglio = a8.strani + a8.fuori + (Math.floor(b.length / 2) - coppie) * PESO_SPAIATA;
  const coincidenze = coppie * PESO_COINCIDENZA;
  for (const verso of ['le', 'be']) {
    const a = anomalieLettura(leggiDueByte(b, verso, false));
    // Il binario letto a coppie è pieno di caratteri che non esistono, o di lettere di dieci alfabeti: un testo vero ha
    // una scrittura che vale almeno metà delle sue lettere.
    if (a.strani / (b.length / 2) >= QUOTA_NON_TESTO || a.dominante * 2 < a.lettere) continue;
    const costo = a.strani + a.fuori + coincidenze;
    if (costo < costoMeglio) { meglio = verso; costoMeglio = costo; }
  }
  return meglio;
}

// Le anomalie di una lettura: caratteri che in un testo non stanno (controlli, nulli, formati invisibili, punti di
// codice vuoti o privati, rombi; una fila conta una volta, come un punto guasto) e lettere fuori dalla scrittura che
// domina (ideogrammi con una lettera latina in mezzo, coreano dentro il cinese). PURA. → { strani, fuori, lettere, dominante }
const STRANO = /[\p{Cc}\p{Cf}\p{Cn}\p{Co}\p{Cs}�]/u;
// Formati invisibili che un testo vero porta davvero: trattino morbido, spazio a larghezza zero e unione delle emoji,
// marche del verso di lettura dell'arabo e dell'ebraico, la firma.
const INVISIBILI_VERI = /[­​-‏‪-‮⁠⁦-⁩﻿]/;
const LETTERA = /\p{L}/u;
const SCRITTURE = [
  ['cjk', /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Bopomofo}]/u],
  ['latino', /\p{sc=Latin}/u],
  ['cirillico', /\p{sc=Cyrillic}/u],
  ['greco', /\p{sc=Greek}/u],
];
function scritturaDi(ch) {
  for (const [nome, re] of SCRITTURE) if (re.test(ch)) return nome;
  return `blocco-${ch.codePointAt(0) >> 8}`;
}
function anomalieLettura(s) {
  let strani = 0;
  let inFila = false;
  let lettere = 0;
  let incollate = 0;
  // 0: niente; 1: dopo una lettera; 2: un solo zero subito dopo una lettera.
  let dopo = 0;
  const perScrittura = new Map();
  for (const ch of s) {
    const codice = ch.codePointAt(0);
    if (STRANO.test(ch) && !(codice < 32 && SERVIZIO_BYTE.has(codice)) && !INVISIBILI_VERI.test(ch)) {
      if (!inFila) strani++;
      inFila = true;
      dopo = 0;
      continue;
    }
    inFila = false;
    if (ch === '0') { dopo = dopo === 1 ? 2 : 0; continue; }
    if (!LETTERA.test(ch)) { dopo = 0; continue; }
    // Uno zero solo fra due lettere, una volta sì e una no («K0g0Y0»): è il byte alto delle sillabe giapponesi a due
    // byte letto a 8 bit. Le altre cifre no: codici, chiavi esadecimali e numeri di serie le hanno fra le lettere.
    if (dopo === 2) incollate++;
    dopo = 1;
    lettere++;
    const sc = scritturaDi(ch);
    perScrittura.set(sc, (perScrittura.get(sc) || 0) + 1);
  }
  const dominante = Math.max(0, ...perScrittura.values());
  return { strani, fuori: lettere - dominante + incollate, lettere, dominante };
}

// Una coppia di byte che letta a 8 bit sono due caratteri buoni (lettere, cifre, spazi, sequenze UTF-8 scritte bene)
// letta a due byte fa un carattere vero solo per coincidenza: in un testo davvero a due byte capita a un carattere su
// cinque in cinese e fino a tre su quattro nel giapponese delle sillabe, in un testo a 8 bit a tutti. Pesa mezza
// anomalia: misurato, ogni peso fra un quinto e tre quinti separa i due casi fino a un terzo di coppie guaste, e mezzo sta
// nel mezzo (la prova a caso è in tests/unit/documentRead.test.mjs).
const PESO_COINCIDENZA = 0.5;
const PESO_SPAIATA = Number(process.env.PS || 0.25);
function coppieCoincidenti(b, conUtf8) {
  const buono = new Uint8Array(b.length);
  let i = 0;
  while (i < b.length) {
    const x = b[i];
    if (x < 0x80) { buono[i] = (x >= 0x20 && x < 0x7f) || x === 9 || x === 10 || x === 13 ? 1 : 0; i++; continue; }
    const lung = conUtf8 ? lunghezzaUtf8Valida(b, i) : 0;
    if (!lung) { i++; continue; }
    buono.fill(1, i, i + lung);
    i += lung;
  }
  let n = 0;
  for (let k = 0; k + 1 < b.length; k += 2) if (buono[k] && buono[k + 1]) n++;
  return n;
}

/**
 * Questi byte sono UTF-8 valido? PURA.
 *
 * #551, quinto giro di verifica. Prima la domanda era «quanti rombi vengono
 * fuori leggendoli come UTF-8?», e si ripiegava sulla tabella di Windows sopra
 * un rombo ogni mille caratteri. Una percentuale sbaglia in tutte e due le
 * direzioni, e sbagliava su casi normalissimi:
 *   • un documento salvato in ANSI con pochi segni speciali rispetto alla sua
 *     lunghezza — la specifica della segnalazione, un estratto conto esportato
 *     dal foglio di calcolo — restava letto come UTF-8, e euro, trattino lungo,
 *     apostrofo tipografico e accenti diventavano rombi;
 *   • un documento scritto BENE in UTF-8 che contiene davvero qualche rombo —
 *     gli appunti in cui l'utente ha ricopiato i nomi storpiati dal terminale,
 *     un registro di errori — veniva riletto tutto con la tabella di Windows, e
 *     allora si storpiavano tutti gli accenti che erano giusti.
 * «Sono UTF-8 valido?» invece è una domanda con una risposta esatta, e non ha
 * soglie da tarare.
 */
function eUtf8Valido(buf) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buf);
    return true;
  } catch (_) {
    return false;
  }
}

/**
 * Quante sequenze a più byte sono scritte BENE e quanti byte sono rotti. PURA.
 *
 * #551, sesto giro di verifica. «I byte sono UTF-8 valido?» è una domanda
 * esatta, ma la risposta è tutto o niente: un byte guasto in mezzo a
 * cinquantamila faceva rileggere l'INTERO documento con la tabella di Windows,
 * e allora tutti gli accenti che erano giusti arrivavano al modello storpiati
 * («città» → «cittÃ », «—» → «â€”», «€» → «â‚¬»). Capita per davvero: un export
 * che mescola righe vecchie e righe nuove, un registro di un programma, un file
 * messo insieme da due fonti.
 *
 * La domanda giusta non è «c'è un errore?» ma «di che tipo è questo file?», e
 * si risponde guardando le sequenze a più byte invece che i byte singoli:
 *   • un documento scritto in UTF-8 ne ha tante scritte bene e, se è
 *     danneggiato, qualche byte rotto;
 *   • un documento scritto nella tabella di Windows non ne ha NESSUNA scritta
 *     bene: lì «à» e «—» sono byte singoli, che in UTF-8 non vogliono dire
 *     niente. Un file italiano in quella tabella ha zero sequenze valide e
 *     tante rotte quante sono le lettere accentate.
 * Niente percentuali da tarare: vince la maggioranza fra due conteggi che
 * misurano la stessa cosa.
 */
function bilancioUtf8(buf) {
  let valide = 0;
  let rotte = 0;
  let i = 0;
  while (i < buf.length) {
    if (buf[i] < 0x80) { i++; continue; }
    const lung = lunghezzaUtf8Valida(buf, i);
    if (lung) { valide++; i += lung; } else { rotte++; i++; }
  }
  return { valide, rotte };
}

/** Quanti byte è lunga la sequenza UTF-8 scritta bene che comincia in `i`, 0 se è rotta. PURA. */
function lunghezzaUtf8Valida(buf, i) {
  const b = buf[i];
  // C0 e C1 sarebbero sempre scritture sovralunghe, F5 e oltre sono fuori dall'intervallo dei caratteri.
  let lung = 0;
  if (b >= 0xC2 && b <= 0xDF) lung = 2;
  else if (b >= 0xE0 && b <= 0xEF) lung = 3;
  else if (b >= 0xF0 && b <= 0xF4) lung = 4;
  if (!lung || i + lung > buf.length) return 0;
  for (let k = 1; k < lung; k++) {
    const c = buf[i + k];
    if (c < 0x80 || c > 0xBF) return 0;
  }
  // Le scritture sovralunghe e i mezzi caratteri di coppia: rotte anche se la forma della sequenza tornerebbe.
  if (lung === 3 && b === 0xE0 && buf[i + 1] < 0xA0) return 0;
  if (lung === 3 && b === 0xED && buf[i + 1] > 0x9F) return 0;
  if (lung === 4 && b === 0xF0 && buf[i + 1] < 0x90) return 0;
  if (lung === 4 && b === 0xF4 && buf[i + 1] > 0x8F) return 0;
  return lung;
}

// I 32 caratteri in cui la tabella di Windows si discosta da latin1 (da 0x80 a
// 0x9F). Non è una fascia qualunque: è proprio dove stanno i SEGNI TIPOGRAFICI
// — trattino lungo e medio, virgolette e apostrofi curvi, il simbolo dell'euro,
// i puntini di sospensione. Letta come latin1, quella fascia diventa caratteri
// di controllo invisibili: gli accenti tornavano giusti e il resto spariva
// senza lasciare traccia, nemmeno un rombo. Il modello leggeva «12 » al posto
// di «12 €» e rispondeva su un testo bucato (#551, quarto giro di verifica). È
// lo stesso danno della segnalazione, spostato dal nome del file al contenuto:
// un documento salvato in «ANSI» — il modo normale di salvare un testo su
// Windows fino a ieri, e quello che Excel usa esportando un CSV — perdeva i
// segni di cui la segnalazione parla.
const CP1252_ALTI = [
  '€', '\u0081', '‚', 'ƒ', '„', '…', '†', '‡',
  'ˆ', '‰', 'Š', '‹', 'Œ', '\u008D', 'Ž', '\u008F',
  '\u0090', '‘', '’', '“', '”', '•', '–', '—',
  '˜', '™', 'š', '›', 'œ', '\u009D', 'ž', 'Ÿ',
];

/** Da byte di Windows-1252 a testo. PURA. */
function daCp1252(buf) {
  return buf.toString('latin1')
    .replace(/[\u0080-\u009F]/g, (c) => CP1252_ALTI[c.charCodeAt(0) - 0x80]);
}

/**
 * Decodifica un buffer di testo. PURA.
 *
 * L'ordine è per certezze, dalla più solida alla più debole:
 *   1. il file DICHIARA in testa di essere a due byte per carattere;
 *   2. non lo dichiara ma ne ha la forma (metà byte nulli, tutti dalla stessa
 *      parte delle coppie);
 *   3. le sequenze a più byte sono scritte bene → è UTF-8. Se qualche byte è
 *      rotto, è un documento UTF-8 DANNEGGIATO: si tiene la sua tabella e si
 *      perde il byte guasto, invece di storpiare tutto il resto (#551, sesto
 *      giro di verifica);
 *   4. di sequenze scritte bene non ce n'è nemmeno una → la tabella di Windows,
 *      che è come Windows ha sempre salvato i testi e come il foglio di calcolo
 *      esporta un CSV.
 * Nessuna percentuale da tarare: ogni passo è un confronto fra conteggi o una
 * domanda con una risposta esatta.
 *
 * Torna { text, codifica, bytesPersi }: chi legge deve poter DIRE con quale
 * tabella ha letto e quanti byte non ha saputo ricostruire, invece di
 * consegnare un testo bucato senza dirlo a nessuno.
 */
function decodeTextDettaglio(buf) {
  const dichiarato = bomDueByte(buf);
  const due = dichiarato || pareDueByte(buf);
  if (due) {
    // Senza firma il verso e la tabella sono il vincitore di un confronto, non una dichiarazione: va detto (#1317).
    return { text: leggiDueByte(buf, due, !!dichiarato), codifica: 'due-byte', bytesPersi: 0, indovinata: !dichiarato };
  }
  return leggiOttoBit(buf);
}

/** La lettura a 8 bit: UTF-8, UTF-8 con qualche byte rotto, o la tabella di Windows. PURA. */
function leggiOttoBit(buf) {
  let b = buf;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) b = b.subarray(3);
  const { valide, rotte } = bilancioUtf8(b);
  if (!rotte) return { text: b.toString('utf8'), codifica: 'utf8', bytesPersi: 0, indovinata: false };
  if (valide > rotte) {
    // UTF-8 danneggiato: al posto dei byte rotti resta un rombo, e tutto il
    // resto del documento arriva com'è scritto.
    return { text: b.toString('utf8'), codifica: 'utf8-danneggiato', bytesPersi: rotte, indovinata: false };
  }
  return { text: daCp1252(b), codifica: 'windows', bytesPersi: 0, indovinata: true };
}

/** Solo il testo, per chi la tabella non gliene importa. PURA. */
function decodeText(buf) {
  return decodeTextDettaglio(buf).text;
}

// Il pezzo da `da` con la regola dei file dell'Editor (anche la cura delle emoji tagliate a metà). `truncated`: il
// testo restituito non è il documento intero.
function capText(text, da = 0) {
  const p = globalThis.SN_EDITOR_SUMMARY.pezzoAlModello(text, da);
  return { text: p.testo, truncated: p.da > 0 || p.fino < p.totale, da: p.da, fino: p.fino, totale: p.totale };
}

// unpdf è pdf.js senza visualizzatore, canvas e font: stessa qualità su encoding strani e
// font CID, a 2,4 MB invece di 34 e senza dipendenze transitive.
async function extractPdf(buf) {
  const { getDocumentProxy, extractText } = require('unpdf');
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const r = await extractText(pdf, { mergePages: true });
  const text = Array.isArray(r?.text) ? r.text.join('\n') : String(r?.text || '');
  return { text, pages: Number(r?.totalPages) || 0 };
}

/**
 * Legge un documento dal disco e ne restituisce il TESTO.
 *
 * Esito sempre nella stessa forma, anche in caso di rifiuto: chi formatta
 * l'osservazione per il modello non deve indovinare niente.
 */
async function readDocument(input, { cwd, da = 0 } = {}) {
  const base = {
    ok: false, path: '', name: '', kind: '', text: '', truncated: false,
    // Quale pezzo del testo è `text`: dal carattere `da` a `fino`, su `totale` (#2885).
    da: 0, fino: 0, totale: 0,
    pages: 0, empty: false, bytes: 0, error: null, detail: '',
    // Valorizzato SOLO quando il percorso chiesto non esisteva e si è aperto un
    // file dal nome quasi uguale: chi legge deve sapere che ha in mano un altro
    // file, e l'utente deve vederselo dire (#551).
    requested: '',
    // Con quale tabella il testo è stato letto, e quanti byte il file aveva
    // rotti. Servono a DIRLO: un testo letto tirando a indovinare la tabella,
    // o bucato in qualche punto, non deve arrivare al modello come se fosse
    // intero (#551, sesto giro).
    codifica: '',
    bytesPersi: 0,
    // La tabella è il vincitore di un confronto, non una dichiarazione del file; i caratteri non-testo tolti (non i
    // rombi, che restano); i separatori di campo di una volta resi come tabulazioni (#1317).
    codificaIndovinata: false,
    caratteriTolti: 0,
    separatori: false,
  };
  let full = normalizePath(input, cwd);
  if (!full) return { ...base, error: 'no_path', detail: 'nessun percorso indicato' };
  base.path = full;
  base.name = path.basename(full);

  let st;
  try {
    st = await fsp.stat(full);
  } catch (_) {
    // Il percorso non c'è così com'è scritto. Prima di arrendersi: c'è UN SOLO
    // file che combacia a meno di accenti, trattini e maiuscole? (#551)
    const alt = await risolviTollerante(full);
    if (alt.path) {
      try { st = await fsp.stat(alt.path); } catch (_) { st = null; }
    }
    if (!st) return { ...base, error: 'not_found', detail: dettaglioNonTrovato(alt.ambigui, alt.tipo) };
    base.requested = full;
    full = alt.path;
    base.path = full;
    base.name = path.basename(full);
  }
  if (st.isDirectory()) {
    return { ...base, error: 'is_directory', detail: 'quello è il percorso di una cartella, non di un file' };
  }
  base.bytes = st.size;
  if (st.size > MAX_FILE_BYTES) {
    const mb = (st.size / (1024 * 1024)).toFixed(1);
    return {
      ...base,
      error: 'too_big',
      detail: `pesa ${mb} MB e il limite è ${Math.round(MAX_FILE_BYTES / (1024 * 1024))} MB`,
    };
  }

  const kind = kindFromExtension(full);
  if (kind && typeof kind === 'object' && kind.binary) {
    return { ...base, error: 'unsupported', detail: kind.binary };
  }

  if (kind === 'office') {
    base.kind = 'office';
    let t = '';
    try {
      t = String(await require('./nomiFile').testoDocumento(full) || '').trim();
    } catch (e) {
      const permesso = e && (e.code === 'EACCES' || e.code === 'EPERM' || e.code === 'EBUSY');
      return {
        ...base,
        error: permesso ? 'unreadable' : 'office_failed',
        detail: permesso ? 'il file non si riesce ad aprire (permessi o file in uso)' : 'il documento è danneggiato o protetto da password',
      };
    }
    if (!t) {
      // Un archivio vero e vuoto è un documento senza testo; un file che non è nemmeno un archivio è rotto.
      let firma = '';
      try { const fh = await fsp.open(full, 'r'); try { const b = Buffer.alloc(2); await fh.read(b, 0, 2, 0); firma = b.toString('latin1'); } finally { await fh.close(); } } catch (_) {}
      if (firma !== 'PK') return { ...base, error: 'office_failed', detail: 'il documento è danneggiato o protetto da password' };
      return { ...base, ok: true, empty: true, text: '' };
    }
    return { ...base, ok: true, ...capText(t, da) };
  }

  let buf;
  try {
    buf = await fsp.readFile(full);
  } catch (e) {
    return { ...base, error: 'unreadable', detail: 'il file non si riesce ad aprire (permessi o file in uso)' };
  }

  if (kind === 'pdf') {
    base.kind = 'pdf';
    let out;
    try {
      out = await extractPdf(buf);
    } catch (e) {
      return { ...base, kind: 'pdf', error: 'pdf_failed', detail: 'il PDF è danneggiato o protetto da password' };
    }
    base.pages = out.pages;
    const text = String(out.text || '').trim();
    // Un PDF di sole immagini restituisce spazi e a capo: dopo il trim non resta niente.
    if (!text) {
      // PDF scansionato: risposta onesta, niente OCR e soprattutto niente contenuto inventato.
      return { ...base, ok: true, kind: 'pdf', empty: true, text: '' };
    }
    return { ...base, ok: true, kind: 'pdf', ...capText(text, da) };
  }

  // Estensione non nota: decide il contenuto, non il rifiuto in blocco (vedi looksLikeText).
  if (kind === 'unknown' && !looksLikeText(buf)) {
    return { ...base, error: 'unsupported', detail: 'è un file binario, non testo' };
  }
  base.kind = 'text';
  const t = testoDiUnFile(buf);
  if (!t.ok) {
    return {
      ...base,
      error: 'unreadable',
      detail: 'è scritto in una codifica che Filo non riconosce: il testo che ne viene fuori '
        + 'non vuol dire niente. Riaprilo e risalvalo in UTF-8',
    };
  }
  const { text, ok, ...dettagli } = t;
  return { ...base, ok: true, kind: 'text', ...capText(text, da), ...dettagli };
}

/**
 * Il testo di un file di testo, come lo legge chiunque in Filo (la lettura dei documenti, il nome dalla testa del file).
 * PURA. → { ok, text, codifica, codificaIndovinata, bytesPersi, caratteriTolti, separatori }
 *
 * Ultima rete: se quello che viene fuori non è testo (caratteri di controllo a raffica) non lo si dichiara letto
 * (#551, sesto giro). Un pugno di caratteri così è un documento sano con qualche byte perso: si tolgono e si contano
 * (#551, ottavo giro). I caratteri di servizio che sono contenuto si sciolgono prima, e i byte nulli di una lettura che ha
 * vinto il confronto con quella a due byte sono danno, non il segno di una tabella sbagliata (#1317).
 */
function testoDiUnFile(buf) {
  const letto = decodeTextDettaglio(buf);
  const servizio = interpretaServizio(letto.text);
  const pulito = senzaRumore(servizio.text);
  const ok = !(pulito.persi - pulito.nulli > RUMORE_TOLLERATO
    && quotaNonTesto(servizio.text.replace(/\u0000/g, '')) >= QUOTA_NON_TESTO);
  return {
    ok,
    text: ok ? pulito.text : '',
    codifica: letto.codifica,
    codificaIndovinata: !!letto.indovinata,
    bytesPersi: letto.bytesPersi,
    caratteriTolti: pulito.persi,
    separatori: servizio.separatori,
  };
}

module.exports = {
  readDocument,
  // esportati per gli unit test e per chi formatta l'osservazione
  normalizePath,
  percorsoDiRete,
  percorsoDelFile,
  chiaveTollerante,
  nomiCombaciano,
  risolviTollerante,
  dettaglioNonTrovato,
  kindFromExtension,
  looksLikeText,
  decodeText,
  decodeTextDettaglio,
  bomDueByte,
  pareDueByte,
  eUtf8Valido,
  bilancioUtf8,
  quotaNonTesto,
  senzaRumore,
  interpretaServizio,
  testoDiUnFile,
  anomalieLettura,
  leggiOttoBit,
  RUMORE_TOLLERATO,
  QUOTA_NON_TESTO,
  capText,
  extractPdf,
  MAX_TEXT_CHARS,
  MAX_FILE_BYTES,
};
