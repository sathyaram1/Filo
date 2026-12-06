// Esportare e importare i dati chiesto dal pulsante della pagina Sicurezza o dalla chat: una strada sola (#1268).
// Il file lo sceglie l'utente nella finestra del sistema, mai Filo. Le chiavi solo con `chiavi: true` (#905).

async function esportaInUnFile({ win, chiavi = false } = {}) {
  const { dialog } = require('electron');
  const fsp = require('node:fs/promises');
  const DiskStorage = require('../shim/storage');
  const { buildExportZip } = require('./exportData');
  const K = globalThis.SN_CONST.STORAGE_KEYS;

  const allData = await DiskStorage.get(null);
  // Le copie delle icone stanno in file loro (#1273): nel backup tornano immagini, e l'importazione ne rifà la copia.
  const Copie = require('./copieIcone');
  const conIcone = (voci) => Promise.all(voci.map(async (v) => (
    v && Copie.eCopia(v.favicon) ? { ...v, favicon: await Copie.comeDato(v.favicon) } : v)));
  for (const k of [K.SAVED_PAGES, K.SAVED_PAGES_TOLTE]) {
    if (Array.isArray(allData[k])) allData[k] = await conIcone(allData[k]);
  }
  // L'archivio delle schede ha file suoi: nel backup torna sotto la chiave di sempre.
  const archivio = await conIcone(await globalThis.SN_ARCHIVED_TABS.list());
  if (archivio.length) allData[K.ARCHIVED_TABS] = archivio;
  const cronologia = await globalThis.SN_HISTORY.list();
  if (cronologia.length) allData[K.HISTORY] = cronologia;
  const Mie = globalThis.SN_SEGNALAZIONI_MIE;
  const mie = Mie ? await Mie.elenco() : null;
  if (mie && mie.length) allData[Mie.CHIAVE_BACKUP] = mie;
  const filo = await require('./ilFilo').esporta();
  const zip = buildExportZip(allData, { filo, chiavi: chiavi === true });

  const stamp = new Date().toISOString().slice(0, 10);
  const res = await dialog.showSaveDialog(win || undefined, {
    title: globalThis.SN_I18N.t('security_export_title'),
    defaultPath: `filo-export-${stamp}.zip`,
    filters: [{ name: 'ZIP', extensions: ['zip'] }],
  });
  if (res.canceled || !res.filePath) return { ok: false, canceled: true };
  // A metà scrittura il file scelto non deve esistere già rovinato: chi lo apre subito, o un backup di prima con lo
  // stesso nome, vedrebbe un archivio troncato (#2795). Prova: tests/unit/esportazioneIntera.test.mjs.
  await require('./scritturaAtomica').scrivi(res.filePath, zip);
  return { ok: true, path: res.filePath, bytes: zip.length };
}

// L'importazione chiesta a parole apre la pagina Sicurezza sulla scelta del file: da lì è la strada del pulsante.
function apriSceltaImportazione(win) {
  if (!win || !win._filoTabs) return false;
  win._filoTabs.openTab('filo://security/security.html#importa');
  return true;
}

module.exports = { esportaInUnFile, apriSceltaImportazione };
