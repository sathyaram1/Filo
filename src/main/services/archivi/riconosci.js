// Cos'è un file, guardandoci dentro e non fidandosi del nome (#3496), e la frase che lo dice a chi non sa cosa sia un
// formato. Legge solo l'inizio (e l'indice di uno zip). Prove: tests/unit/archivi.test.mjs.
'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
require('../../../shared/lettoreAudio');
require('../../../shared/lettoreVideo');

const TESTA = 64 * 1024;
// L'indice di uno zip con decine di migliaia di voci sta in qualche MB: oltre, si giudica dalla testa.
const INDICE_MAX = 16 * 1024 * 1024;

// Come si apre: 'archivio' e 'p7m' in Filo, 'scheda' ed 'editor' nei loro lettori, 'documento' col suo programma,
// 'programma' con la domanda, 'noto' e 'ignoto' nella pagina che lo spiega.
const t = (come, ext, nome, spiega = '') => ({ come, ext, nome, spiega });
const TIPI = {
  zip: t('archivio', 'zip', 'un archivio'), '7z': t('archivio', '7z', 'un archivio'), rar: t('archivio', 'rar', 'un archivio'),
  gz: t('archivio', 'gz', 'un archivio'), bz2: t('archivio', 'bz2', 'un archivio'), xz: t('archivio', 'xz', 'un archivio'),
  zst: t('archivio', 'zst', 'un archivio'), tar: t('archivio', 'tar', 'un archivio'), cab: t('archivio', 'cab', 'un archivio'),
  p7m: t('p7m', 'p7m', 'un documento firmato', 'Un documento chiuso insieme alla firma digitale di chi l\'ha mandato: lo usano Comuni, tribunali e fatture elettroniche.'),
  pdf: t('scheda', 'pdf', 'un PDF'), png: t('scheda', 'png', 'un\'immagine'), jpg: t('scheda', 'jpg', 'una foto'), gif: t('scheda', 'gif', 'un\'immagine'),
  webp: t('scheda', 'webp', 'un\'immagine'), bmp: t('scheda', 'bmp', 'un\'immagine'), avif: t('scheda', 'avif', 'una foto'), ico: t('scheda', 'ico', 'un\'icona'),
  mp3: t('scheda', 'mp3', 'un audio'), flac: t('scheda', 'flac', 'un audio'), wav: t('scheda', 'wav', 'un audio'), ogg: t('scheda', 'ogg', 'un audio'),
  m4a: t('scheda', 'm4a', 'un audio'), mp4: t('scheda', 'mp4', 'un video'), webm: t('scheda', 'webm', 'un video'),
  testo: t('editor', 'txt', 'un testo'),
  docx: t('documento', 'docx', 'un documento di Word'), xlsx: t('documento', 'xlsx', 'un foglio di calcolo di Excel'), pptx: t('documento', 'pptx', 'una presentazione di PowerPoint'),
  odt: t('documento', 'odt', 'un documento di LibreOffice'), ods: t('documento', 'ods', 'un foglio di calcolo di LibreOffice'), odp: t('documento', 'odp', 'una presentazione di LibreOffice'),
  rtf: t('documento', 'rtf', 'un documento di testo', 'Un formato che quasi tutti i programmi di scrittura sanno aprire.'),
  doc: t('documento', 'doc', 'un documento di Word', 'La versione usata fino al 2007.'), xls: t('documento', 'xls', 'un foglio di calcolo di Excel', 'La versione usata fino al 2007.'),
  ppt: t('documento', 'ppt', 'una presentazione di PowerPoint', 'La versione usata fino al 2007.'),
  ole: t('noto', '', 'un documento di un programma di Office', 'La versione usata fino al 2007: può essere di Word, Excel, PowerPoint, Outlook o Publisher.'),
  msg: t('noto', 'msg', 'un\'email salvata da Outlook'), pub: t('noto', 'pub', 'un documento di Publisher'),
  vsd: t('noto', 'vsd', 'un disegno di Visio', 'Un programma di Microsoft per schemi e diagrammi.'), vsdx: t('noto', 'vsdx', 'un disegno di Visio', 'Un programma di Microsoft per schemi e diagrammi.'),
  mpp: t('noto', 'mpp', 'un progetto di Microsoft Project', 'Un programma per pianificare lavori e scadenze.'),
  accdb: t('noto', 'accdb', 'un archivio di dati di Access', 'Tabelle e schede compilate con Microsoft Access.'), mdb: t('noto', 'mdb', 'un archivio di dati di Access', 'Tabelle e schede compilate con Microsoft Access.'),
  pages: t('noto', 'pages', 'un documento di Pages', 'Il programma di scrittura dei Mac.'), numbers: t('noto', 'numbers', 'un foglio di calcolo di Numbers', 'Il programma di calcolo dei Mac.'),
  key: t('noto', 'key', 'una presentazione di Keynote', 'Il programma di presentazioni dei Mac.'),
  epub: t('noto', 'epub', 'un libro', 'Un libro digitale, che si legge con un programma o un lettore di libri.'), mobi: t('noto', 'mobi', 'un libro per Kindle', 'Il formato dei libri di Amazon.'),
  dwg: t('noto', 'dwg', 'un disegno di AutoCAD', 'Un disegno tecnico: piante, sezioni, progetti.'), dxf: t('noto', 'dxf', 'un disegno tecnico', 'Il formato con cui i programmi di disegno si scambiano i progetti.'),
  skp: t('noto', 'skp', 'un modello di SketchUp', 'Un disegno in tre dimensioni.'), step: t('noto', 'step', 'un modello in tre dimensioni', 'Un pezzo o un progetto meccanico.'),
  stl: t('noto', 'stl', 'un modello in tre dimensioni', 'Spesso si usa per stampare un oggetto in 3D.'), obj: t('noto', 'obj', 'un modello in tre dimensioni'),
  blend: t('noto', 'blend', 'un progetto di Blender', 'Un programma gratuito per il disegno in tre dimensioni.'),
  psd: t('noto', 'psd', 'un\'immagine di Photoshop', 'Il file di lavoro di un\'immagine, con i suoi livelli.'), ai: t('noto', 'ai', 'un disegno di Illustrator'),
  indd: t('noto', 'indd', 'un\'impaginazione di InDesign', 'Il file di lavoro di un libro, una rivista o un volantino.'),
  tiff: t('noto', 'tif', 'un\'immagine', 'Un formato usato per scansioni e stampa.'), heic: t('noto', 'heic', 'una foto', 'Il formato delle foto fatte con un iPhone.'),
  raw: t('noto', '', 'una foto non lavorata', 'La foto come l\'ha registrata la macchina, prima dello sviluppo.'),
  mkv: t('scheda', 'mkv', 'un video'), avi: t('scheda', 'avi', 'un video'), mov: t('scheda', 'mov', 'un video'), wmv: t('scheda', 'wmv', 'un video'), mpg: t('scheda', 'mpg', 'un video'),
  aiff: t('noto', 'aiff', 'un audio'), wma: t('noto', 'wma', 'un audio'), midi: t('noto', 'mid', 'una musica', 'Le note di un brano, che un programma suona.'),
  font: t('noto', '', 'un carattere di scrittura', 'Installato, si può usare nei documenti.'), sqlite: t('noto', '', 'un archivio di dati', 'Lo usa un programma per tenere le sue informazioni.'),
  torrent: t('noto', 'torrent', 'un torrent', 'Le istruzioni con cui un programma apposta scarica altri file.'),
  apk: t('noto', 'apk', 'un\'app per Android', 'Si installa su un telefono, non su un computer.'),
  crx: t('noto', 'crx', 'un\'estensione per il browser'),
  programma: t('programma', '', 'un programma'),
  ignoto: t('ignoto', '', ''),
};

const PER_NOME = {
  dwg: 'dwg', dxf: 'dxf', skp: 'skp', step: 'step', stp: 'step', stl: 'stl', obj: 'obj', psd: 'psd', ai: 'ai', indd: 'indd', blend: 'blend',
  msg: 'msg', pub: 'pub', vsd: 'vsd', vsdx: 'vsdx', mpp: 'mpp', accdb: 'accdb', mdb: 'mdb', pages: 'pages', numbers: 'numbers', key: 'key',
  mobi: 'mobi', azw: 'mobi', azw3: 'mobi', heic: 'heic', heif: 'heic', cr2: 'raw', cr3: 'raw', nef: 'raw', arw: 'raw', dng: 'raw', raf: 'raw', orf: 'raw', rw2: 'raw',
  tif: 'tiff', tiff: 'tiff', mov: 'mov', wmv: 'wmv', wma: 'wma', mpg: 'mpg', mpeg: 'mpg', torrent: 'torrent', p7m: 'p7m',
};
const OLE = { doc: 'doc', dot: 'doc', xls: 'xls', xlt: 'xls', ppt: 'ppt', pps: 'ppt', pot: 'ppt', msg: 'msg', pub: 'pub', vsd: 'vsd', mpp: 'mpp' };
const INTERROTTI = new Set(['crdownload', 'part', 'partial', 'download', 'opdownload']);

// Altri nomi dello stesso contenuto: rinominarli «giusti» farebbe rifiutare il file al suo programma.
const ANCHE = {
  jpg: ['jpeg', 'jpe'], png: ['apng'], ogg: ['ogv', 'oga', 'opus'], mp4: ['m4v'], tif: ['tiff'], mid: ['midi'],
  docx: ['docm', 'dotx', 'dotm'], xlsx: ['xlsm', 'xltx', 'xltm', 'xlsb'], pptx: ['pptm', 'ppsx', 'ppsm', 'potx', 'potm'],
  doc: ['dot'], xls: ['xlt'], ppt: ['pps', 'pot'], odt: ['ott'], ods: ['ots'], odp: ['otp'],
  gz: ['tgz'], bz2: ['tbz', 'tbz2'], xz: ['txz'], zst: ['tzst'],
};
// Documenti di cui Filo non sa leggere il testo: chi cerca lo deve sapere.
const SENZA_TESTO = new Set(['doc', 'xls', 'ppt', 'rtf', 'ole', 'msg', 'pub', 'pages', 'numbers', 'key', 'epub', 'mobi']);
// Un'immagine si mostra con qualunque nome da immagine, un audio o un video con qualunque nome da audio o video.
const IMMAGINI = new Set(['png', 'apng', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif', 'ico']);
const SUONI = new Set([...globalThis.SN_LETTORE_AUDIO.ESTENSIONI, ...globalThis.SN_LETTORE_VIDEO.ESTENSIONI]);
const nomeGiusto = (vera, ext) => !vera || vera === ext || (ANCHE[vera] || []).includes(ext) || [IMMAGINI, SUONI].some((s) => s.has(vera) && s.has(ext));
// La pagina d'errore di un portale salvata come PDF: è un testo, e il lettore dei PDF ne farebbe una pagina vuota.
// Un .xls invece lo è spesso: le banche ci scrivono una pagina o una tabella di testo, e il lettore dei fogli la sa leggere.
const eFoglio = (ext) => (globalThis.SN_FOGLIO_LETTURA || (require('../../../shared/foglioLettura'), globalThis.SN_FOGLIO_LETTURA)).eFoglio(`x.${ext}`);
// Un brano o un video rovinato lo dice il suo lettore (#3491, #3492).
const nonEUnTesto = (ext) => IMMAGINI.has(ext) || (!SUONI.has(ext) && ext in TIPI && TIPI[ext].come !== 'editor' && !eFoglio(ext));

const estensione = (nome) => path.extname(String(nome || '')).slice(1).toLowerCase();
/** Un nome da testo o da codice, che si apre nell'Editor: anche vuoto, per scriverci. */
function nomeDaTesto(nome) {
  const L = globalThis.SN_LINGUAGGI_CODICE || (require('../../../shared/linguaggiCodice'), globalThis.SN_LINGUAGGI_CODICE);
  return L.riconosci(nome).codice || L.lingua('testo').ext.includes(estensione(nome));
}
/**
 * Cosa promette il nome di un file che sta ancora dentro un archivio: 'archivio', 'documento' (un testo da leggere),
 * 'senzaTesto' (un documento che Filo non legge), 'altro' (foto, suoni, programmi), 'ignoto'. Decide solo cosa vale la
 * pena di estrarre per leggerlo: cos'è davvero lo dice `riconosci`.
 */
function dalNome(nome) {
  const ext = estensione(nome);
  const tipo = Object.hasOwn(PER_NOME, ext) ? PER_NOME[ext] : Object.hasOwn(TIPI, ext) ? ext : Object.keys(ANCHE).find((k) => ANCHE[k].includes(ext));
  if (SENZA_TESTO.has(tipo)) return 'senzaTesto';
  const come = tipo && TIPI[tipo] ? TIPI[tipo].come : '';
  if (come === 'archivio') return 'archivio';
  if (ext === 'svg') return 'altro';
  if (tipo === 'pdf' || come === 'p7m' || come === 'documento' || nomeDaTesto(nome)) return 'documento';
  const ESE = globalThis.SN_ESEGUIBILI || (require('../../../shared/eseguibili'), globalThis.SN_ESEGUIBILI);
  return come || IMMAGINI.has(ext) || SUONI.has(ext) || ESE.eEseguibile(nome) ? 'altro' : 'ignoto';
}
const inizia = (b, ...byte) => byte.every((x, i) => b[i] === x);
const ascii = (b, da, quanti) => b.toString('latin1', da, da + quanti);

// I nomi dentro uno zip dicono se è un documento, un libro o un archivio vero.
async function tipoDiZip(fh, byte, testa, ext) {
  if (ascii(testa, 30, 8) === 'mimetype') {
    const m = ascii(testa, 38, 80);
    if (m.startsWith('application/epub')) return 'epub';
    const o = m.match(/^application\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)/);
    if (o) return { text: 'odt', spreadsheet: 'ods', presentation: 'odp' }[o[1]];
  }
  const coda = Buffer.alloc(Math.min(byte, 65557));
  await fh.read(coda, 0, coda.length, byte - coda.length);
  let fine = coda.length - 22;
  while (fine >= 0 && coda.readUInt32LE(fine) !== 0x06054b50) fine--;
  let nomi = '';
  if (fine >= 0) {
    const lungo = Math.min(coda.readUInt32LE(fine + 12), INDICE_MAX, byte);
    const da = coda.readUInt32LE(fine + 16);
    if (da < byte) { const b = Buffer.alloc(lungo); await fh.read(b, 0, lungo, da); nomi = b.toString('latin1'); }
  }
  if (!nomi) nomi = testa.toString('latin1');
  if (nomi.includes('[Content_Types].xml')) {
    if (nomi.includes('word/document')) return 'docx';
    if (nomi.includes('xl/workbook')) return 'xlsx';
    if (nomi.includes('ppt/presentation')) return 'pptx';
    if (nomi.includes('visio/')) return 'vsdx';
  }
  // Un documento di LibreOffice ricompresso da un altro programma non tiene più il suo tipo in testa: resta il nome.
  if (nomi.includes('mimetype') && nomi.includes('content.xml')) {
    const o = ['odt', 'ods', 'odp'].find((x) => x === ext || ANCHE[x].includes(ext));
    if (o) return o;
  }
  if (nomi.includes('AndroidManifest.xml') && nomi.includes('classes.dex')) return 'apk';
  if (nomi.includes('META-INF/MANIFEST.MF') && nomi.includes('.class')) return 'programma';
  if (nomi.includes('Index/Document.iwa') || nomi.includes('Index.zip')) return '';
  return 'zip';
}

// Base64 con dentro una firma (un .p7m «di testo»), o i byte veri: comincia con l'oggetto signedData.
const FIRMA = Buffer.from('06092a864886f70d010702', 'hex');
function eFirmato(b) {
  if (b[0] === 0x30 && b.subarray(0, 40).includes(FIRMA)) return true;
  const s = b.toString('latin1', 0, 400).replace(/-----BEGIN [A-Z0-9 ]+-----/, '').replace(/\s+/g, '');
  if (!/^MI[A-Za-z0-9+/=]{40,}/.test(s)) return false;
  return Buffer.from(s.slice(0, 200), 'base64').includes(FIRMA);
}

function daiByte(b, ext) {
  const s4 = ascii(b, 0, 4);
  if (inizia(b, 0, 0, 1, 0) && b[4] && !b[5]) return 'ico';
  if (s4 === '%PDF') return ext === 'ai' ? 'ai' : 'pdf';
  if (inizia(b, 0x89, 0x50, 0x4e, 0x47)) return 'png';
  if (inizia(b, 0xff, 0xd8, 0xff)) return 'jpg';
  if (s4 === 'GIF8') return 'gif';
  if (s4 === 'RIFF') return { WEBP: 'webp', WAVE: 'wav', 'AVI ': 'avi' }[ascii(b, 8, 4)] || '';
  if (inizia(b, 0x42, 0x4d) && b.length > 18 && b.readUInt32LE(6) === 0) return 'bmp';
  if (inizia(b, 0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c)) return '7z';
  if (ascii(b, 0, 6) === 'Rar!\x1a\x07') return 'rar';
  if (inizia(b, 0x1f, 0x8b, 8)) return 'gz';
  if (ascii(b, 0, 3) === 'BZh' && b[3] >= 0x31 && b[3] <= 0x39) return 'bz2';
  if (inizia(b, 0xfd, 0x37, 0x7a, 0x58, 0x5a, 0)) return 'xz';
  if (inizia(b, 0x28, 0xb5, 0x2f, 0xfd)) return 'zst';
  if (s4 === 'MSCF') return 'cab';
  if (ascii(b, 257, 5) === 'ustar') return 'tar';
  if (s4 === 'fLaC') return 'flac';
  if (s4 === 'OggS') return 'ogg';
  if (ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && [0xfb, 0xf3, 0xf2].includes(b[1]))) return 'mp3';
  if (ascii(b, 4, 4) === 'ftyp') {
    const m = ascii(b, 8, 4);
    if (/^(heic|heix|mif1|hevc)/.test(m)) return 'heic';
    if (m === 'avif') return 'avif';
    if (m === 'crx ') return 'raw';
    if (m === 'qt  ') return 'mov';
    return m.startsWith('M4A') ? 'm4a' : 'mp4';
  }
  if (inizia(b, 0x1a, 0x45, 0xdf, 0xa3)) return b.subarray(0, 64).includes('webm') ? 'webm' : 'mkv';
  if (inizia(b, 0x30, 0x26, 0xb2, 0x75)) return ext === 'wma' ? 'wma' : 'wmv';
  if (s4 === 'FORM' && /^AIF/.test(ascii(b, 8, 4))) return 'aiff';
  if (s4 === 'MThd') return 'midi';
  if (inizia(b, 0xd0, 0xcf, 0x11, 0xe0)) return OLE[ext] || (ext === 'msi' ? 'programma' : 'ole');
  if (inizia(b, 0x4d, 0x5a) || inizia(b, 0x7f, 0x45, 0x4c, 0x46)) return 'programma';
  if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(b.length > 4 ? b.readUInt32BE(0) : 0)) return 'programma';
  if (/^AC10\d\d/.test(ascii(b, 0, 6))) return 'dwg';
  if (s4 === '8BPS') return 'psd';
  if (inizia(b, 0x06, 0x06, 0xed, 0xf5)) return 'indd';
  if (ascii(b, 0, 7) === 'BLENDER') return 'blend';
  if (s4 === 'II*\0' || s4 === 'MM\0*') return PER_NOME[ext] === 'raw' ? 'raw' : 'tiff';
  if (ascii(b, 0, 15) === 'SQLite format 3') return 'sqlite';
  if (/^(OTTO|wOFF|wOF2)$/.test(s4) || inizia(b, 0, 1, 0, 0, 0)) return ext === 'mdb' || ext === 'accdb' ? ext : 'font';
  if (/Standard (Jet|ACE) DB/.test(ascii(b, 4, 15))) return ext === 'mdb' ? 'mdb' : 'accdb';
  if (s4 === 'Cr24') return 'crx';
  if (ascii(b, 60, 8) === 'BOOKMOBI') return 'mobi';
  if (/^d\d+:(announce|created by|comment)/.test(ascii(b, 0, 16))) return 'torrent';
  if (ascii(b, 0, 5) === '{\\rtf') return 'rtf';
  return '';
}

/**
 * → { tipo, come, ext, nome, spiega, byte, giusto, testo? }. `giusto`: l'estensione del file è già quella del contenuto.
 * `tipo`: una chiave di TIPI, o 'vuoto' | 'interrotto' | 'zeri'.
 */
async function riconosci(percorso) {
  const ext = estensione(percorso);
  const fh = await fsp.open(percorso, 'r');
  try {
    const { size: byte } = await fh.stat();
    const con = (tipo, altro = {}) => {
      const x = TIPI[tipo] || TIPI.ignoto;
      return { tipo, come: x.come, ext: x.ext, nome: x.nome, spiega: x.spiega, byte, giusto: nomeGiusto(x.ext, ext), ...altro };
    };
    if (!byte) return con('vuoto');
    if (INTERROTTI.has(ext)) return con('interrotto');
    const b = Buffer.alloc(Math.min(TESTA, byte));
    await fh.read(b, 0, b.length, 0);
    if (b.length > 63 && b.every((x) => x === 0)) return con('zeri');
    let tipo = daiByte(b, ext);
    if (!tipo && inizia(b, 0x50, 0x4b) && [3, 5, 7].includes(b[2])) tipo = (await tipoDiZip(fh, byte, b, ext)) || PER_NOME[ext] || 'zip';
    if (!tipo && eFirmato(b)) tipo = 'p7m';
    // Una parte di un archivio diviso che non è la prima non ha l'intestazione: lo dice il nome.
    if (!tipo && /\.(7z|zip|rar)\.\d{3}$|\.[rz]\d\d$/i.test(percorso)) tipo = /zip|\.z\d\d$/i.test(path.basename(percorso)) ? 'zip' : /rar|\.r\d\d$/i.test(path.basename(percorso)) ? 'rar' : '7z';
    // Un PDF può avere qualche byte davanti. Per ultimo: un .p7m e uno zip senza compressione ne hanno uno dentro, lì vicino.
    if (!tipo && b.subarray(0, 1024).includes('%PDF-')) tipo = 'pdf';
    if (tipo) return con(tipo);
    if (PER_NOME[ext]) return con(PER_NOME[ext]);
    const letto = require('../documentRead').testoDiUnFile(b.length < byte ? b.subarray(0, b.length - 4) : b);
    if (letto.ok && !letto.text.includes('\u0000')) return con('testo', { inizio: letto.text.slice(0, 2000), giusto: !nonEUnTesto(ext) });
    return con('ignoto');
  } finally { await fh.close(); }
}

/** Un file che il suo nome non fa aprire: vuoto, interrotto, o di un altro tipo. Il lettore del nome mostrerebbe il nulla. */
const bugiardo = (r) => ['vuoto', 'zeri', 'interrotto'].includes(r.tipo) || !r.giusto;
async function nomeBugiardo(percorso) {
  try { return bugiardo(await riconosci(percorso)); } catch (_) { return false; }
}

module.exports = { riconosci, bugiardo, nomeBugiardo, nomeDaTesto, dalNome, SENZA_TESTO, estensione };
