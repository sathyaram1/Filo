// Esportazione dati Filo come archivio ZIP.
//
// Produce un .zip con:
//   - data.json   → tutto lo storage di Filo (memorie agenti, pagine salvate,
//                   cronologia incolla, costi, ecc.)
//   - filo/eventi.jsonl → il filo (#866): chat e pagine visitate, così com'è su disco
//   - images/…    → le immagini copiate/salvate, estratte dai data-URL base64
//                   incorporati nello storage. Nel JSON il data-URL viene
//                   sostituito col percorso relativo del file (es.
//                   "images/img-1.png"), così il JSON resta leggero e l'utente
//                   può sfogliare le immagini come file veri.
//
// Modulo puro (niente Electron): riceve i dati e ritorna lo ZIP, intero o a pezzi, così è
// testabile in isolamento. Lo ZIP usa il metodo STORE (nessuna compressione):
// non servono dipendenze esterne ed è perfettamente standard.

'use strict';

const zlib = require('node:zlib');
const { tagliaBlocchi } = require('./leggiARighe');

const { crc32 } = zlib;

// Lo zip senza le estensioni a 64 bit: oltre, le misure girerebbero e l'archivio nascerebbe rovinato in silenzio.
const ZIP_BYTE_MAX = 0xFFFFFFFE;
const ZIP_VOCI_MAX = 0xFFFE;
const comeBlocchi = (dato) => (Array.isArray(dato) ? dato : [...tagliaBlocchi(Buffer.isBuffer(dato) ? dato : Buffer.from(String(dato ?? ''), 'utf8'))]);
const pesoDi = (blocchi) => blocchi.reduce((n, b) => n + b.length, 0);

// entries: [{ name, buffer: Buffer } | { name, blocchi: [Buffer] }]. Ritorna i pezzi dell'archivio in ordine: il filo può
// superare quello che sta in un pezzo solo, e chi scrive il file li manda uno alla volta (#1525).
function pezziZip(entries) {
  const chunks = [];
  const central = [];
  let offset = 0;
  if (entries.length > ZIP_VOCI_MAX) throw new Error('zip_too_big');

  for (const e of entries) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const blocchi = e.blocchi || [e.buffer];
    const peso = pesoDi(blocchi);
    if (offset + 30 + nameBuf.length + peso > ZIP_BYTE_MAX) throw new Error('zip_too_big');
    const crc = blocchi.reduce((c, b) => crc32(b, c), 0);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);   // local file header signature
    local.writeUInt16LE(20, 4);           // version needed
    local.writeUInt16LE(0x0800, 6);       // flags: bit 11 = nomi UTF-8
    local.writeUInt16LE(0, 8);            // method: 0 = store
    local.writeUInt16LE(0, 10);           // mod time
    local.writeUInt16LE(0, 12);           // mod date
    local.writeUInt32LE(crc, 14);         // crc32
    local.writeUInt32LE(peso, 18);        // compressed size
    local.writeUInt32LE(peso, 22);        // uncompressed size
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);           // extra len

    chunks.push(local, nameBuf);
    for (const b of blocchi) chunks.push(b);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);      // central dir signature
    cd.writeUInt16LE(20, 4);              // version made by
    cd.writeUInt16LE(20, 6);              // version needed
    cd.writeUInt16LE(0x0800, 8);          // flags
    cd.writeUInt16LE(0, 10);              // method
    cd.writeUInt16LE(0, 12);              // mod time
    cd.writeUInt16LE(0, 14);              // mod date
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(peso, 20);
    cd.writeUInt32LE(peso, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);              // extra len
    cd.writeUInt16LE(0, 32);              // comment len
    cd.writeUInt16LE(0, 34);              // disk number
    cd.writeUInt16LE(0, 36);              // internal attrs
    cd.writeUInt32LE(0, 38);              // external attrs
    cd.writeUInt32LE(offset, 42);         // offset of local header
    central.push(Buffer.concat([cd, nameBuf]));

    offset += local.length + nameBuf.length + peso;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);       // end of central dir signature
  end.writeUInt16LE(0, 4);                // disk number
  end.writeUInt16LE(0, 6);                // disk with central dir
  end.writeUInt16LE(entries.length, 8);   // entries on this disk
  end.writeUInt16LE(entries.length, 10);  // total entries
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);          // offset of central dir
  end.writeUInt16LE(0, 20);               // comment len

  chunks.push(centralBuf, end);
  return chunks;
}
const zipStore = (entries) => Buffer.concat(pezziZip(entries));

const DATA_URL_RE = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i;

function extractImages(node, images) {
  const replaceStr = (s) => {
    const m = DATA_URL_RE.exec(s);
    if (!m) return null;
    const ext = (m[1].split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '') || 'png';
    const name = `images/img-${images.length + 1}.${ext}`;
    let buffer;
    try { buffer = Buffer.from(m[2].replace(/\s+/g, ''), 'base64'); }
    catch (_) { return null; }
    images.push({ name, buffer });
    return name;
  };

  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const v = node[i];
      if (typeof v === 'string') { const r = replaceStr(v); if (r) node[i] = r; }
      else if (v && typeof v === 'object') extractImages(v, images);
    }
  } else if (node && typeof node === 'object') {
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (typeof v === 'string') { const r = replaceStr(v); if (r) node[k] = r; }
      else if (v && typeof v === 'object') extractImages(v, images);
    }
  }
}

const VOCE_FILO = 'filo/eventi.jsonl';

// I segreti dell'utente (SN_CONST.campiSegreti) entrano nell'archivio solo se chi esporta lo chiede (#905).
// Una chiave incollata in chat o copiata negli appunti è nell'archivio quanto quella delle Opzioni: si toglie ovunque.
const SEGRETO_TOLTO = '[chiave tolta dall’esportazione]';
const campiProxy = () => costanti().CAMPI_PROXY;
const pieno = (v) => typeof v === 'string' && v.trim() !== '';

function costanti() {
  if (!globalThis.SN_CONST) require('../../shared/constants.js');
  return globalThis.SN_CONST;
}
function compitiRicorrenti() {
  costanti();
  if (!globalThis.SN_URL_NAV) require('../../shared/urlNav.js');
  if (!globalThis.SN_COMPITI_RICORRENTI) require('../../shared/compitiRicorrenti.js');
  return globalThis.SN_COMPITI_RICORRENTI;
}
function guardiano() {
  if (!globalThis.SN_GUARDIANO_STATICO) require('../../shared/guardianoStatico.js');
  return globalThis.SN_GUARDIANO_STATICO;
}
const campiSegreti = (settings) => costanti().campiSegreti(settings);
const haSegreti = (storageData) => costanti().haSegreti(storageData && storageData.settings);

// Lo stesso carattere scritto in una forma formattata (la copia di un testo, #2557) o dentro una riga del filo in JSON.
const SCRITTI_ALTRIMENTI = {
  '&': '(?:&amp;|&#38;|&#x26;|&)', '<': '(?:&lt;|&#60;|&#x3[cC];|<)', '>': '(?:&gt;|&#62;|&#x3[eE];|>)',
  '"': '(?:&quot;|&#34;|&#x22;|\\\\?")', "'": "(?:&#0?39;|&#x27;|&apos;|')", '\\': '\\\\{1,2}', '\u00a0': '(?:&nbsp;|&#160;|&#x[aA]0;|\u00a0)',
};
const cercatori = (segreti) => segreti.map((s) => new RegExp(
  Array.from(s, (c) => SCRITTI_ALTRIMENTI[c] || c.replace(/[.*+?^${}()|[\]/]/g, '\\$&')).join(''), 'g'));

function sostituisci(testo, trova) {
  let t = testo;
  for (const re of trova) t = t.replace(re, SEGRETO_TOLTO);
  return t;
}

function oscura(nodo, trova) {
  if (Array.isArray(nodo) || isPlainObject(nodo)) {
    for (const k of Object.keys(nodo)) {
      if (typeof nodo[k] === 'string') nodo[k] = sostituisci(nodo[k], trova);
      else oscura(nodo[k], trova);
    }
  }
}

// Del proxy il segreto è utente e password, non l'indirizzo: senza, l'archivio rimesso altrove perdeva il proxy (#905.1).
const credenzialiProxy = (v) => costanti().credenzialiProxy(v);
const haCredenziali = (v) => !!credenzialiProxy(v);

// Toglie i segreti da una copia dei dati, e dal filo. Il campo va via, non diventa vuoto: all'importazione un campo
// assente lascia quello di chi importa. `proxy`: i campi del proxy rimasti col solo indirizzo. `filo` e il suo ritorno
// sono blocchi che finiscono a fine riga, quindi un segreto non è mai a cavallo di due.
function togliSegreti(dati, filo) {
  const s = dati && dati.settings;
  const campi = campiSegreti(s);
  const segreti = new Map();
  const segna = (x) => { if (!segreti.has(x.valore)) segreti.set(x.valore, x); };
  const proxy = [];
  for (const [o, k] of campi) {
    if (!pieno(o[k])) { delete o[k]; continue; }
    const v = o[k].trim();
    segna({ valore: v });
    const m = isPlainObject(s) && o === s.proxy ? credenzialiProxy(v) : null;
    if (!m) { delete o[k]; continue; }
    // Gli stessi valori che i segreti custoditi tengono lontani da uscite e modelli.
    for (const x of costanti().segretiDelProxy(v)) segna(x);
    // Una riga che non si legge non ha un indirizzo da tenere: va via intera, come una chiave.
    if (!m.senza) { delete o[k]; continue; }
    o[k] = m.senza;
    proxy.push(k);
  }
  if (isPlainObject(s)) { delete s.apiKeys; delete s.apiKeysEnc; delete s[costanti().CAMPO_SEGRETI_CIFRATI]; }
  // Il più lungo prima: l'indirizzo intero del proxy contiene la sua password.
  const G = guardiano();
  const daTogliere = [...segreti.values()].map((x) => G.segretoDi(x)).filter((x) => x.v.length >= x.min)
    .map((x) => x.v).sort((a, b) => b.length - a.length);
  if (!daTogliere.length) return { filo, proxy };
  const trova = cercatori(daTogliere);
  oscura(dati, trova);
  const pulito = (blocco) => {
    const testo = blocco.toString('utf8');
    const senza = sostituisci(testo, trova);
    return senza === testo ? blocco : Buffer.from(senza, 'utf8');
  };
  return { filo: filo.map(pulito), proxy };
}

// I pezzi dello ZIP a partire dallo storage Filo e, se c'è, dal filo (Buffer, testo o i blocchi di ilFilo.esporta).
// `chiavi`: anche i segreti.
function pezziExportZip(storageData, { filo: filoIntero = null, chiavi = false } = {}) {
  const filoDato = comeBlocchi(filoIntero);
  const clone = JSON.parse(JSON.stringify(storageData ?? {}));
  // Le chiavi del main non escono nemmeno con «chiavi» (#1042).
  for (const k of costanti().CHIAVI_STORAGE_SOLO_MAIN) delete clone[k];
  const { filo, proxy } = chiavi ? { filo: filoDato, proxy: [] } : togliSegreti(clone, filoDato);
  const images = [];
  extractImages(clone, images);

  const manifest = {
    app: 'Filo',
    exportedAt: new Date().toISOString(),
    imageCount: images.length,
    filo: pesoDi(filo) > 0,
    chiavi: haSegreti(clone),
    ...(proxy.length ? { proxySenzaCredenziali: proxy } : {}),
    note: 'Esportazione dati Filo. data.json contiene le impostazioni e i '
      + 'contenuti (le chiavi API solo se «chiavi» è true); le immagini copiate/salvate sono nella cartella images/; '
      + 'le chat con Filo e le pagine visitate stanno in filo/eventi.jsonl, un evento per riga.',
  };

  const entries = [
    { name: 'data.json', buffer: Buffer.from(JSON.stringify(clone, null, 2), 'utf8') },
    { name: 'manifest.json', buffer: Buffer.from(JSON.stringify(manifest, null, 2), 'utf8') },
    ...(pesoDi(filo) ? [{ name: VOCE_FILO, blocchi: filo }] : []),
    ...images,
  ];
  return pezziZip(entries);
}
const buildExportZip = (storageData, opts) => Buffer.concat(pezziExportZip(storageData, opts));

// IMPORTAZIONE, l'inverso esatto dell'export: un backup che non si può ripristinare non è
// un backup. Si accetta anche DEFLATE e data.json in una cartella: l'utente ricomprime.

// --- ZIP reader (STORE + DEFLATE) -------------------------------------------
const FIRMA_FINE = 0x06054b50;
const FIRMA_INDICE = 0x02014b50;

// Il record finale: quello la cui posizione torna con l'indice che dichiara (inizio + dimensione), con o senza la sua
// firma, perché una firma rovinata non fa di un archivio intatto «non è di Filo» (#1088); se nessuno torna, la firma.
function recordFinale(buf) {
  const minStart = Math.max(0, buf.length - 22 - 0xFFFF);
  let firmato = -1;
  for (let i = buf.length - 22; i >= minStart; i--) {
    const inizio = buf.readUInt32LE(i + 16);
    const dimensione = buf.readUInt32LE(i + 12);
    const torna = inizio + dimensione === i
      && (dimensione === 0 || (inizio + 4 <= buf.length && buf.readUInt32LE(inizio) === FIRMA_INDICE));
    if (torna) return i;
    if (firmato < 0 && buf.readUInt32LE(i) === FIRMA_FINE) firmato = i;
  }
  return firmato;
}

// Ritorna { voci: Map nome → Buffer, saltate: [{ nome, motivo }], mancanti }: una voce che non si legge si dice, perché chi
// importa deve sapere cosa manca (#1088). Legge la central directory: i local header possono avere size a 0.
// L'indice si legge per tutta la sua lunghezza, non per il numero di voci che dichiara: un numero rovinato non nasconde
// voci, e una riga rovinata si salta e si conta. Sentinella: tests/unit/importData.test.mjs.
function unzip(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) throw new Error('not_a_zip');

  const eocd = recordFinale(buf);
  if (eocd < 0) throw new Error('not_a_zip');

  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (cdOffset === 0xFFFFFFFF || cdSize === 0xFFFFFFFF) throw new Error('zip64_unsupported');

  const firmaIndice = (q) => q >= 0 && q + 46 <= eocd && buf.readUInt32LE(q) === FIRMA_INDICE;
  // Se l'inizio dichiarato è rovinato, lo dice la dimensione contata a ritroso dal record finale.
  const inizio = firmaIndice(cdOffset) ? cdOffset : (firmaIndice(eocd - cdSize) ? eocd - cdSize : eocd);
  const fine = Math.min(inizio + cdSize, eocd);
  const voci = new Map();
  const saltate = [];
  let p = inizio;
  let lette = 0;
  let buchi = 0;
  while (p + 46 <= eocd) {
    if (buf.readUInt32LE(p) !== FIRMA_INDICE) {
      // Oltre la dimensione dichiarata l'indice è finito (lì possono stare i record zip64); dentro, è una riga rovinata:
      // si conta e si riprende dalla prossima, che comincia con la sua firma.
      if (p >= fine) break;
      buchi++;
      do p++; while (p + 46 <= fine && buf.readUInt32LE(p) !== FIRMA_INDICE);
      if (p + 46 > fine) p = Math.max(p, fine);
      continue;
    }
    lette++;
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const compSize = buf.readUInt32LE(p + 20);
    const uncompSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nameLen).toString('utf8');
    p += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith('/')) continue; // voce di cartella: nessun contenuto
    const salta = (motivo) => saltate.push({ nome: name, motivo });
    if (localOff + 30 > buf.length || buf.readUInt32LE(localOff) !== 0x04034b50) { salta('illeggibile'); continue; }
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    // L'indice e la voce portano ciascuno nome, metodo e cifratura: se non concordano uno dei due è rovinato, e un
    // danno nell'indice non deve diventare «non è di Filo», «compresso» o «password». Saltano entrambi i nomi (#1088).
    const lName = buf.slice(localOff + 30, localOff + 30 + lNameLen).toString('utf8');
    if (lName !== name || buf.readUInt16LE(localOff + 8) !== method || ((buf.readUInt16LE(localOff + 6) ^ flags) & 0x1)) {
      salta('illeggibile');
      if (lName !== name && lName && !lName.endsWith('/')) saltate.push({ nome: lName, motivo: 'illeggibile' });
      continue;
    }
    if (flags & 0x1) { salta('cifrata'); continue; }
    if (method !== 0 && method !== 8) { salta(`metodo ${method}`); continue; } // bzip2 (12), LZMA (14)…
    const start = localOff + 30 + lNameLen + lExtraLen;
    if (start + compSize > buf.length) { salta('illeggibile'); continue; }
    const raw = buf.slice(start, start + compSize);

    let data;
    if (method === 0) data = raw;
    else { try { data = zlib.inflateRawSync(raw); } catch (_) { salta('illeggibile'); continue; } }
    if (data.length !== uncompSize) { salta('dimensione'); continue; }
    if (crc32(data) !== crc) { salta('crc'); continue; }
    voci.set(name, data);
  }
  // Un indice letto fino in fondo senza buchi è intero, qualunque numero dichiari; altrimenti le righe che non si
  // raggiungono non hanno nome, ma si contano (#1088).
  const intero = buchi === 0 && p >= fine && p <= eocd && (inizio < eocd || cdSize === 0);
  const mancanti = intero ? 0 : Math.max(count - lette, buchi, 1);
  return { voci, saltate, mancanti };
}

// L'export deriva l'estensione dal mime togliendo i non alfanumerici (image/svg+xml →
// «svgxml»): qui il cammino inverso sui casi reali, con ripiego su image/<ext>.
const EXT_TO_MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', tiff: 'image/tiff',
  svgxml: 'image/svg+xml', xicon: 'image/x-icon', vndmicrosofticon: 'image/vnd.microsoft.icon',
};
function mimeOf(name) {
  const ext = String(name).split('.').pop().toLowerCase();
  return EXT_TO_MIME[ext] || `image/${ext || 'png'}`;
}

// Cammina l'oggetto e rimette i data-URL al posto dei percorsi "images/…": l'inverso di extractImages.
// Un segnaposto nostro senza la sua immagine diventa null, mai un testo «images/img-3.png» al posto della foto.
// È nostro se la sua voce è fra le saltate, se il manifesto dichiara almeno N immagini, o se l'indice si è
// interrotto e il manifesto non dice quante aspettarne. Altrimenti un testo dell'utente resta testo.
function inlineImages(node, files, prefix, stats, perse) {
  const restore = (s) => {
    if (typeof s !== 'string' || !/^images\/[^/]+$/.test(s)) return undefined;
    const buf = files.get(prefix + s);
    if (buf) {
      stats.images++;
      return `data:${mimeOf(s)};base64,${buf.toString('base64')}`;
    }
    const n = /^images\/img-(\d+)\.[a-z0-9]+$/i.exec(s);
    if (perse.nomi.has(prefix + s) || (n && (perse.tutte || Number(n[1]) <= perse.dichiarate))) {
      stats.perse++;
      return null;
    }
    return undefined;
  };

  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const v = node[i];
      if (typeof v === 'string') { const r = restore(v); if (r !== undefined) node[i] = r; }
      else if (v && typeof v === 'object') inlineImages(v, files, prefix, stats, perse);
    }
  } else if (node && typeof node === 'object') {
    for (const k of Object.keys(node)) {
      const v = node[k];
      if (typeof v === 'string') { const r = restore(v); if (r !== undefined) node[k] = r; }
      else if (v && typeof v === 'object') inlineImages(v, files, prefix, stats, perse);
    }
  }
}

// Legge un archivio esportato e ritorna { data, imageCount, immaginiPerse, filoPerso, saltate, vociPerse, exportedAt, … }.
// Lancia con un codice parlante se il file non è un export di Filo (o se il suo data.json non si legge).
function readExportZip(zipBuffer) {
  const { voci: files, saltate, mancanti } = unzip(zipBuffer);

  // data.json può stare in radice o in una cartella (zip rifatto): vince il meno profondo.
  let dataName = null;
  for (const name of [...files.keys(), ...saltate.map((s) => s.nome)]) {
    if (!/(^|\/)data\.json$/.test(name)) continue;
    const depth = name.split('/').length;
    if (!dataName || depth < dataName.split('/').length) dataName = name;
  }
  if (!dataName) throw new Error(mancanti ? 'zip_damaged' : 'no_data_json');
  if (!files.has(dataName)) {
    // Un archivio sano ricompresso con un metodo che Filo non legge, o con una password, non è «rovinato».
    const motivo = (saltate.find((s) => s.nome === dataName) || {}).motivo || '';
    if (motivo.startsWith('metodo')) throw new Error('zip_method');
    if (motivo === 'cifrata') throw new Error('zip_encrypted');
    throw new Error('zip_damaged');
  }
  const prefix = dataName.slice(0, dataName.length - 'data.json'.length);

  let data;
  try { data = JSON.parse(files.get(dataName).toString('utf8')); }
  catch (_) { throw new Error('bad_data_json'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('bad_data_json');

  let exportedAt = '';
  let dichiarate = 0;
  let filoDichiarato = null;
  let contoNoto = false;
  let proxyTolti = [];
  const manifest = files.get(prefix + 'manifest.json');
  if (manifest) {
    try {
      const m = JSON.parse(manifest.toString('utf8'));
      exportedAt = String(m.exportedAt || '');
      dichiarate = Number.isInteger(m.imageCount) && m.imageCount > 0 ? m.imageCount : 0;
      if (typeof m.filo === 'boolean') filoDichiarato = m.filo;
      contoNoto = Number.isInteger(m.imageCount);
      if (Array.isArray(m.proxySenzaCredenziali)) proxyTolti = campiProxy().filter((k) => m.proxySenzaCredenziali.includes(k));
    } catch (_) {}
  }

  const stats = { images: 0, perse: 0 };
  inlineImages(data, files, prefix, stats, {
    nomi: new Set(saltate.map((s) => s.nome)), dichiarate, tutte: mancanti > 0 && !contoNoto,
  });

  const filo = files.get(prefix + VOCE_FILO) || null;
  // Un manifesto di prima non dice se il filo c'era: con voci sparite dall'indice si dice che può mancare.
  const filoPerso = !filo && (saltate.some((s) => s.nome === prefix + VOCE_FILO)
    || filoDichiarato === true || (mancanti > 0 && filoDichiarato !== false));
  return {
    data, imageCount: stats.images, immaginiPerse: stats.perse, filoPerso, saltate, vociPerse: mancanti,
    exportedAt, sectionCount: Object.keys(data).length, filo, proxySenzaCredenziali: proxyTolti,
  };
}

// Identità di una voce: l'id se c'è, altrimenti il contenuto serializzato. Serve a non
// duplicare ciò che c'è già quando si ripristina un backup sopra dati vivi.
function itemKey(item) {
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    for (const k of ['id', 'uuid', 'key']) {
      if (typeof item[k] === 'string' && item[k]) return `${k}:${item[k]}`;
    }
  }
  try { return 'j:' + JSON.stringify(item); } catch (_) { return 'j:?'; }
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

// Nulla di ciò che c'è ora va perso: si accodano solo le voci del backup non presenti.
function mergeLists(local, imported) {
  const seen = new Set(local.map(itemKey));
  const out = local.slice();
  for (const item of imported) {
    const k = itemKey(item);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

// La cronologia appunti ha un'identità sua (testo a spazi compattati, dato
// dell'immagine): la stessa cosa copiata in due momenti è una voce sola, come
// quando la si copia. Con l'identità generica il backup lasciava due gemelle.
function chiaveAppunto(item) {
  if (!globalThis.SN_CLIPBOARD) require('../../shared/clipboardHistory.js');
  return globalThis.SN_CLIPBOARD.chiave(item) || itemKey(item);
}
function mergeClipboardHistory(local, imported) {
  const seen = new Set();
  const out = [];
  for (const item of [...local, ...imported]) {
    const k = chiaveAppunto(item);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

// Una lista col suo tetto lo rispetta già nell'unione, le più recenti prima: il primo salvataggio dopo l'importazione
// taglierebbe in fondo, proprio dove arriva il backup (#1256). Chi resta fuori, anche di qui, lo conta la conferma.
function entroIlTetto(tutte, local, { quando, chiave, tetto }) {
  const ordinate = tutte.slice().sort((a, b) => quando(b) - quando(a));
  const fuori = tetto > 0 && ordinate.length > tetto ? ordinate.length - tetto : 0;
  const lista = fuori ? ordinate.slice(0, tetto) : ordinate;
  const restano = fuori ? new Set(lista.map(chiave)) : null;
  const mieFuori = fuori ? local.filter((x) => !restano.has(chiave(x))).length : 0;
  return { lista, fuori, mieFuori };
}

const istante = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : 0;
};

function unisciAppunti(local, imported, tetto) {
  const qui = Array.isArray(local) ? local : [];
  const tutte = mergeClipboardHistory(qui, Array.isArray(imported) ? imported : []);
  const quando = (x) => istante(x && x.ts);
  // Il tetto è anche di peso (#2557): diventa un numero di voci, così chi resta fuori si conta allo stesso modo.
  const inOrdine = tutte.slice().sort((a, b) => quando(b) - quando(a));
  const max = tetto > 0 ? tetto : Infinity;
  const ciStanno = globalThis.SN_CLIPBOARD.entroITetti(inOrdine, { max, byte: costanti().CLIPBOARD_HISTORY_MAX_BYTE }).length;
  // `perPeso`: la conferma non può dire «ne tiene 200» se le ha fermate il peso.
  return { ...entroIlTetto(tutte, qui, { quando, chiave: chiaveAppunto, tetto: ciStanno }), perPeso: ciStanno < Math.min(max, inOrdine.length) };
}

function unisciDownload(local, imported, tetto) {
  const qui = Array.isArray(local) ? local : [];
  const tutte = mergeLists(qui, Array.isArray(imported) ? imported : []);
  return entroIlTetto(tutte, qui, { quando: (r) => istante(r && r.startedAt), chiave: itemKey, tetto });
}

function mergeValue(local, imported) {
  if (Array.isArray(local) && Array.isArray(imported)) return mergeLists(local, imported);
  if (isPlainObject(local) && isPlainObject(imported)) {
    const out = { ...local };
    for (const k of Object.keys(imported)) {
      out[k] = k in local ? mergeValue(local[k], imported[k]) : imported[k];
    }
    return out;
  }
  // Valori semplici: vince il backup, salvo le regole per chiave di REGOLE_IMPORT e il tetto di spesa (tettoSpesa).
  return imported;
}

// Un backup vecchio non riavvolge i conti né lo stato di questa installazione (#1088): una regola per nome di
// STORAGE_KEYS, e una chiave che qui non c'è è contenuto.
// Sentinella su ogni STORAGE_KEYS: tests/unit/importRegole.test.mjs.
const REGOLE_IMPORT = {
  SETTINGS: 'contenuto',
  SAVED_PAGES: 'pagine',
  SAVED_PAGES_TOLTE: 'contenuto',
  HISTORY: 'contenuto',
  DOWNLOADS: 'download',
  ARCHIVED_TABS: 'contenuto',
  DECKS: 'contenuto',
  DECKS_UI: 'contenuto',
  MANAGE_UI: 'contenuto',
  SCRYFALL_CARDS: 'contenuto',
  SCRYFALL_SYMBOLS: 'contenuto',
  SCRYFALL_PRINTS: 'contenuto',
  DECK_OPINIONS: 'contenuto',
  DECK_TAG_CACHE: 'contenuto',
  DECK_SEARCH_CACHE: 'contenuto',
  DECK_CHATS: 'contenuto',
  CHAT_PURA: 'contenuto',
  COSTS: 'spesa',
  FEEDBACK_OUTBOX: 'stato',
  FEEDBACK_SYNC_AT: 'stato',
  PATHS_OUTBOX: 'stato',
  BLOCKLIST: 'contenuto',
  // Dice cosa ricordano i cookie di QUESTO profilo, e i cookie non sono nel backup.
  COOKIE_SITES: 'stato',
  AI_CACHE: 'contenuto',
  CLIPBOARD_HISTORY: 'appunti',
  PERSONAL_DICT: 'contenuto',
  AUTOCORRECT: 'contenuto',
  CORRETTORE_IMPARATO: 'contenuto',
  // Un elenco di siti con un conto: dice dove si è scritto, come i cookie.
  CORRETTORE_STILI: 'stato',
  ICON_LAYOUT: 'contenuto',
  ICON_USI: 'contenuto',
  OPEN_TABS: 'stato',
  FILO_RAW_LOG: 'stato',
  FILO_LESSONS_BUFFER: 'contenuto',
  FILO_CHATS: 'contenuto',
  FILO_MEMORY: 'contenuto',
  FILO_MEMORY_FONTI: 'contenuto',
  FILO_DASHBOARD_CACHE: 'stato',
  // #533 — cosa potevano fare le richieste di QUESTO profilo: un backup non lo riscrive.
  FILO_COMPITI: 'stato',
  FILO_RICORRENTI: 'ricorrenti',
  FILO_NOTES: 'contenuto',
  FILO_TIMERS: 'sveglie',
  FILO_NOTIFICATIONS: 'stato',
  FILO_CARTE_HOME: 'contenuto',
  // Il riflesso della partita che il gioco tiene da sé, e che non viaggia nel backup.
  SCACCHISSIMI_PARTITA: 'stato',
  FILO_BARRA_SITI: 'contenuto',
  SFONDO_CAROSELLO: 'stato',
  FILO_SESSION: 'stato',
  FILO_WELCOMED: 'stato',
  FILO_ONBOARDING: 'stato',
  FILO_TERMINAL_CWD: 'stato',
  FILO_TERMINALE_SPIEGATO: 'stato',
  // Un backup non accende la fiducia in un autore, come non alza l'autonomia (#530, #1313).
  FILO_TERMINALE_FIDUCIA: 'stato',
  // Lo stesso per mittenti e siti fidati (#534): si aggiungono solo con una conferma.
  FILO_FIDUCIA: 'stato',
  // A che punto è il giro della posta su questo computer; le mail lette viaggiano a parte (postaArchivio.js).
  FILO_POSTA: 'stato',
  SITI_CON_CAMPI: 'contenuto',
  // Viaggia con la cronologia appunti, che porta le immagini stesse.
  IMMAGINI_DELICATE: 'contenuto',
  AGGIORNAMENTO_CHIESTO: 'stato',
  LAST_SEEN_VERSION: 'stato',
  LAST_SEEN_NOTES: 'stato',
  FILO_PROXY_RULES: 'contenuto',
  FILO_KEEP_OPEN: 'contenuto',
  ZOOM_SITI: 'contenuto',
  // Un'abitudine di chi usa Filo, come la disposizione delle icone.
  VOCI_MENU_USATE: 'contenuto',
  FILO_CAMBI: 'stato',
  // Un backup non accende le operazioni automatiche, come non alza l'autonomia (#530).
  AUTO_MODE: 'stato',
  AUTOMATION_CAP3: 'stato',
  AUTOMATION_CAP2: 'stato',
  AUTOMATION_CAP1: 'stato',
  AUTOMATION_TETTO_VERIFICHE: 'stato',
};
// Fuori da STORAGE_KEYS, per chiave: code e segni del portafoglio, avvisi già dati, bandierine di migrazione.
const REGOLE_ALTRE_CHIAVI = {
  walletLocalDeclared: 'stato',
  walletOwnKeyRefusal: 'stato',
  walletNotice: 'stato',
  walletPendingInvite: 'stato',
  segnalazioniAnnunciate: 'stato',
  // I contatori di questa copia di Filo (#969): portati su un'altra, la stessa copia conterebbe due volte.
  contatoriGiornalieri: 'stato',
  // Percorsi di questo computer, con le modifiche in file accanto: l'elenco di un altro staccherebbe le une dagli altri.
  sn_documenti_aperti: 'stato',
  sn_editor_file_disco: 'stato',
  // I programmi predefiniti e le unità di rete di questo computer: con quelli di un altro Filo, all'avvio dopo,
  // rimetterebbe programmi che qui non ci sono (#3781).
  sn_associazioni_codice: 'stato',
  sn_apertura_dal_sistema: 'stato',
  filo_unita_collegate_da_filo: 'stato',
  // Le chiavi del motore dei crediti tolto con #3239: un backup di prima non le rimette.
  ...Object.fromEntries(require('./chiaviRitirate').map((k) => [k, 'stato'])),
  avvisoCreditiRimedi: 'stato',
  avvisoChiaviInChiaro: 'stato',
  'filo.editor.notesMigrated': 'stato',
  sn_qr_in_primary_migrated: 'stato',
  sn_aiuto_di_serie_migrated: 'stato',
  sn_correttore_due_segni_migrated: 'stato',
  sn_suoneria_di_serie_migrated: 'stato',
};

let regolePerChiave = null;
function regolaImport(chiave) {
  if (!regolePerChiave) {
    regolePerChiave = new Map(Object.entries(REGOLE_ALTRE_CHIAVI));
    for (const [nome, valore] of Object.entries(costanti().STORAGE_KEYS)) {
      if (REGOLE_IMPORT[nome]) regolePerChiave.set(valore, REGOLE_IMPORT[nome]);
    }
    // Un backup di un Filo vecchio non rimette in storage.json le chiavi del main (#1042).
    for (const k of costanti().CHIAVI_STORAGE_SOLO_MAIN) regolePerChiave.set(k, 'stato');
  }
  return regolePerChiave.get(chiave) || 'contenuto';
}

// Numeri: il più alto; oggetti: chiave per chiave; il resto resta quello di qui.
function piuAlto(local, imported) {
  if (typeof local === 'number' && typeof imported === 'number') return Math.max(local, imported);
  if (isPlainObject(local) && isPlainObject(imported)) {
    const out = { ...local };
    for (const k of Object.keys(imported)) out[k] = k in local ? piuAlto(local[k], imported[k]) : imported[k];
    return out;
  }
  return local === undefined ? imported : local;
}

function quando(p) {
  const t = Date.parse(p && p.savedAt);
  return Number.isFinite(t) ? t : 0;
}

function unisciPagine(local, imported, tetto) {
  const qui = Array.isArray(local) ? local : [];
  const tutte = mergeLists(qui, Array.isArray(imported) ? imported : []);
  const perIndirizzo = new Map();
  const senza = [];
  for (const p of tutte) {
    const url = p && typeof p === 'object' ? p.url : null;
    if (!url) { senza.push(p); continue; }
    const gia = perIndirizzo.get(url);
    if (!gia || quando(p) > quando(gia)) perIndirizzo.set(url, p);
  }
  return entroIlTetto([...perIndirizzo.values(), ...senza], qui, { quando, chiave: (p) => (p && p.url) || itemKey(p), tetto });
}

// Dal backup esce solo ciò che è già scaduto, che suonerebbe appena importato: una sveglia singola di domani,
// un timer in corso o in pausa restano contenuto; una ricorrente punta sulla prossima volta.
function unisciSveglie(local, imported, prossima, adesso) {
  const out = Array.isArray(local) ? local.slice() : [];
  const ids = new Set(out.map((t) => t && t.id));
  for (const t of Array.isArray(imported) ? imported : []) {
    if (!t || !t.id || ids.has(t.id)) continue;
    let s = null;
    if (t.kind === 'alarm' && Array.isArray(t.repeat) && t.repeat.length) {
      const at = typeof prossima === 'function' ? prossima(t, adesso) : null;
      if (!Number.isFinite(at)) continue;
      s = { ...t, endsAt: new Date(at).toISOString(), paused: false };
      delete s.ringing;
      delete s.remainingMs;
    } else if (t.ringing) {
      continue;
    } else if (t.paused && Number.isFinite(t.remainingMs) && t.remainingMs > 0) {
      s = { ...t };
    } else if (!t.paused && Date.parse(t.endsAt) > adesso) {
      s = { ...t };
    } else continue;
    out.push(s);
    ids.add(t.id);
  }
  return out;
}

// `opzioni`: { tettoPagine, tettoAppunti, tettoDownload, prossimaSveglia(t, adesso) → ms, adesso, proxySenzaCredenziali }.
// Le statistiche contano le sezioni di primo livello; `restano` sono quelle del backup che non si importano perché sono stato.
// Una chiave vuota nel backup (chi esportava non l'aveva) non cancella quella che c'è qui (#905); un proxy a cui
// l'esportazione ha tolto utente e password (`tolti`, dal manifesto) non prende il posto di quello di qui che li ha.
// Uno che non li aveva, perché autorizza per indirizzo, vince come ogni altra impostazione (#905.5).
function senzaSegretiVuoti(dati, cur, tolti) {
  if (!isPlainObject(dati.settings)) return dati;
  const settings = JSON.parse(JSON.stringify(dati.settings));
  const via = (o, campi) => { if (isPlainObject(o)) for (const k of campi) if (k in o && !pieno(o[k])) delete o[k]; };
  via(settings.apiKeys, isPlainObject(settings.apiKeys) ? Object.keys(settings.apiKeys) : []);
  via(settings.proxy, campiProxy());
  const proxyQui = isPlainObject(cur) && isPlainObject(cur.settings) && isPlainObject(cur.settings.proxy) ? cur.settings.proxy : {};
  if (isPlainObject(settings.proxy) && Array.isArray(tolti)) {
    for (const k of campiProxy()) {
      const v = settings.proxy[k];
      if (tolti.includes(k) && pieno(v) && !haCredenziali(v) && haCredenziali(proxyQui[k])) delete settings.proxy[k];
    }
  }
  via(isPlainObject(settings.security) ? settings.security.safeBrowse : null, ['safeBrowsingKey']);
  if ('apiKeys' in settings && !isPlainObject(settings.apiKeys)) delete settings.apiKeys;
  return { ...dati, settings };
}

// Il tetto di spesa mensile non sale con un backup: alzarlo toglie un freno e vuole un sì (#1050). Resta il più stretto
// fra qui e il backup (0 è nessun tetto); quello del backup, se più largo, lo offre la conferma e lo mette solo il suo bottone.
// Se è più stretto entra, e la conferma lo dice coi due numeri (`prima`): un tetto sceso ferma i modelli a metà mese.
function tettoSpesa(qui, backup) {
  const valido = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const q = valido(qui) ? qui : costanti().DEFAULT_SETTINGS.monthlyLimitEur;
  if (!valido(backup)) return { tenuto: q, offerto: null, prima: null };
  const largo = (v) => (v > 0 ? v : Infinity);
  if (largo(backup) > largo(q)) return { tenuto: q, offerto: backup, prima: null };
  if (largo(backup) < largo(q)) return { tenuto: backup, offerto: null, prima: q };
  return { tenuto: q, offerto: null, prima: null };
}

function mergeImportedData(current, imported, opzioni = {}) {
  const cur = current && typeof current === 'object' ? current : {};
  const prima = require('./interruttoreAiuto').perImportazione(imported && typeof imported === 'object' ? imported : {});
  const conLivello = require('./suoneriaMigrazione').perImportazione(require('./privacyMigrazione').perImportazione(prima));
  const imp = senzaSegretiVuoti(require('./correttoreMigrazione').perImportazione(conLivello), cur, opzioni.proxySenzaCredenziali);
  const adesso = Number.isFinite(opzioni.adesso) ? opzioni.adesso : Date.now();
  const merged = { ...cur };
  const stats = {
    added: 0, updated: 0, unchanged: 0, restano: 0,
    pagineFuori: 0, pagineMieFuori: 0, appuntiFuori: 0, appuntiMieFuori: 0, appuntiPerPeso: false, downloadFuori: 0, downloadMieFuori: 0,
    tettoSpesa: null, tettoSceso: null,
  };
  const tetti = {
    pagine: opzioni.tettoPagine,
    appunti: Number.isFinite(opzioni.tettoAppunti) ? opzioni.tettoAppunti : costanti().CLIPBOARD_HISTORY_MAX,
    download: opzioni.tettoDownload,
  };
  const unisci = { pagine: unisciPagine, appunti: unisciAppunti, download: unisciDownload };
  const IMPOSTAZIONI = costanti().STORAGE_KEYS.SETTINGS;

  for (const k of Object.keys(imp)) {
    const regola = regolaImport(k);
    if (regola === 'stato') { stats.restano++; continue; }
    let next;
    if (regola === 'spesa') next = piuAlto(cur[k], imp[k]);
    else if (regola === 'sveglie') next = unisciSveglie(cur[k], imp[k], opzioni.prossimaSveglia, adesso);
    else if (regola === 'ricorrenti') next = compitiRicorrenti().conBackup(cur[k], imp[k]);
    else if (unisci[regola]) {
      if (!Array.isArray(imp[k])) { stats.unchanged++; continue; }
      const r = unisci[regola](cur[k], imp[k], tetti[regola]);
      next = r.lista;
      stats[`${regola}Fuori`] = r.fuori;
      stats[`${regola}MieFuori`] = r.mieFuori;
      if (r.perPeso) stats[`${regola}PerPeso`] = true;
    } else next = k in cur ? mergeValue(cur[k], imp[k]) : imp[k];
    if (k === IMPOSTAZIONI && isPlainObject(next) && isPlainObject(imp[k]) && 'monthlyLimitEur' in imp[k]) {
      const t = tettoSpesa(isPlainObject(cur[k]) ? cur[k].monthlyLimitEur : undefined, imp[k].monthlyLimitEur);
      next = { ...next, monthlyLimitEur: t.tenuto };
      if (t.offerto !== null) stats.tettoSpesa = { tenuto: t.tenuto, backup: t.offerto };
      if (t.prima !== null) stats.tettoSceso = { prima: t.prima, dopo: t.tenuto };
    }

    if (!(k in cur)) {
      if (Array.isArray(next) && !next.length && !(Array.isArray(imp[k]) && !imp[k].length)) { stats.unchanged++; continue; }
      merged[k] = next;
      stats.added++;
      continue;
    }
    merged[k] = next;
    if (JSON.stringify(next) === JSON.stringify(cur[k])) stats.unchanged++;
    else stats.updated++;
  }
  return { merged, stats };
}

// I campi del proxy che dopo l'importazione restano col solo indirizzo perché l'archivio li portava così: si dice
// prima del sì, ché senza utente e password il proxy non funziona.
function proxyDaCompletare(merged, campi) {
  const proxy = isPlainObject(merged) && isPlainObject(merged.settings) && isPlainObject(merged.settings.proxy) ? merged.settings.proxy : {};
  return (Array.isArray(campi) ? campi : []).filter((k) => pieno(proxy[k]) && !haCredenziali(proxy[k]));
}

module.exports = {
  buildExportZip,
  pezziExportZip,
  ZIP_BYTE_MAX,
  proxyDaCompletare,
  zipStore,
  crc32,
  unzip,
  readExportZip,
  mergeImportedData,
  haSegreti,
  REGOLE_IMPORT,
  REGOLE_ALTRE_CHIAVI,
  regolaImport,
  unisciAppunti,
};
