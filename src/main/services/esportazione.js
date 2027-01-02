// Esportare e importare i dati chiesto dal pulsante della pagina Sicurezza o dalla chat: una strada sola (#1268).
// Il file lo sceglie l'utente nella finestra del sistema, mai Filo. Le chiavi solo con `chiavi: true` (#905).

// Le liste che vivono in file propri tornano sotto la loro chiave di sempre (backup vecchi e nuovi si leggono uguali):
// l'esportazione e la fusione dell'importazione partono dallo stesso insieme. Una lista vuota non c'è.
async function conIDepositi(dati) {
  const K = globalThis.SN_CONST.STORAGE_KEYS;
  const Mie = globalThis.SN_SEGNALAZIONI_MIE;
  const Posta = require('./postaArchivio');
  const AppGestione = require('./appGestione');
  const liste = [
    [Posta.CHIAVE_BACKUP, () => Posta.perBackup()],
    [K.ARCHIVED_TABS, () => globalThis.SN_ARCHIVED_TABS.list()],
    [K.HISTORY, () => globalThis.SN_HISTORY.list()],
    [K.CLIPBOARD_HISTORY, () => require('./cronologiaAppunti').leggi()],
    [K.AI_CACHE, () => globalThis.SN_AI_CACHE.esporta()],
    ...(Mie ? [[Mie.CHIAVE_BACKUP, () => Mie.elenco()]] : []),
    // I giudizi comprati per le app di Gestione e le correzioni a mano (#4302): ricomprarli costerebbe.
    [AppGestione.CHIAVE_BACKUP, () => AppGestione.attuale()?.giudiziDaPortare()],
  ];
  for (const [chiave, leggi] of liste) {
    const v = await leggi();
    if (v && (Array.isArray(v) ? v.length : Object.keys(v).length)) dati[chiave] = v;
    else delete dati[chiave];
  }
  return dati;
}

const { ZIP_BYTE_MAX } = require('./exportData');
const PASSO_LETTURA = 1 << 26;

async function esportaInUnFile({ win, chiavi = false } = {}) {
  const { dialog } = require('electron');
  const DiskStorage = require('../shim/storage');
  const { pezziExportZip } = require('./exportData');
  const K = globalThis.SN_CONST.STORAGE_KEYS;

  const allData = await conIDepositi(await DiskStorage.get(null));
  // Le copie delle icone stanno in file loro (#1273): nel backup tornano immagini, e l'importazione ne rifà la copia.
  const Copie = require('./copieIcone');
  const conIcone = (voci) => Promise.all(voci.map(async (v) => (
    v && Copie.eCopia(v.favicon) ? { ...v, favicon: await Copie.comeDato(v.favicon) } : v)));
  for (const k of [K.SAVED_PAGES, K.SAVED_PAGES_TOLTE, K.ARCHIVED_TABS]) {
    if (Array.isArray(allData[k])) allData[k] = await conIcone(allData[k]);
  }
  if (allData[K.SETTINGS]) allData[K.SETTINGS] = await require('./sfondoHome').perEsportare(allData[K.SETTINGS]);
  const filo = await require('./ilFilo').esporta();
  const pezzi = pezziExportZip(allData, { filo, chiavi: chiavi === true });

  const stamp = new Date().toISOString().slice(0, 10);
  const res = await dialog.showSaveDialog(win || undefined, {
    title: globalThis.SN_I18N.t('security_export_title'),
    defaultPath: `filo-export-${stamp}.zip`,
    filters: [{ name: 'ZIP', extensions: ['zip'] }],
  });
  if (res.canceled || !res.filePath) return { ok: false, canceled: true };
  // A metà scrittura il file scelto non deve esistere già rovinato: chi lo apre subito, o un backup di prima con lo
  // stesso nome, vedrebbe un archivio troncato (#2795). Prova: tests/unit/esportazioneIntera.test.mjs.
  await require('./scritturaAtomica').scrivi(res.filePath, (async function* () { yield* pezzi; }()));
  return { ok: true, path: res.filePath, bytes: pezzi.reduce((n, p) => n + p.length, 0) };
}

// Dati che non stanno in un archivio solo, o in memoria: chi esporta o importa lo sa per nome, non come guasto qualunque.
function troppoGrande(e) {
  if (!e) return false;
  return ['zip_too_big', 'zip64_unsupported'].includes(e.message)
    || ['ERR_STRING_TOO_LONG', 'ERR_BUFFER_TOO_LARGE', 'ERR_MEMORY_ALLOCATION_FAILED', 'ENOMEM'].includes(e.code)
    || (e instanceof RangeError && /invalid (string|array buffer|typed array) length|allocation failed|"size"/i.test(e.message));
}

// `readFile` si ferma a 2 GB, meno di quanto un'esportazione può pesare: chi esporta deve poter rimettere dentro.
async function leggiArchivio(percorso) {
  const fh = await require('node:fs/promises').open(percorso, 'r');
  try {
    const { size } = await fh.stat();
    if (size > ZIP_BYTE_MAX) throw new Error('zip_too_big');
    const buf = Buffer.allocUnsafe(size);
    let letti = 0;
    while (letti < size) {
      const { bytesRead } = await fh.read(buf, letti, Math.min(PASSO_LETTURA, size - letti), letti);
      if (!bytesRead) break;
      letti += bytesRead;
    }
    return buf.subarray(0, letti);
  } finally { await fh.close(); }
}

// L'importazione chiesta a parole apre la pagina Sicurezza sulla scelta del file: da lì è la strada del pulsante.
function apriSceltaImportazione(win) {
  if (!win || !win._filoTabs) return false;
  win._filoTabs.openTab('filo://security/security.html#importa');
  return true;
}

module.exports = { esportaInUnFile, leggiArchivio, troppoGrande, apriSceltaImportazione, conIDepositi };
