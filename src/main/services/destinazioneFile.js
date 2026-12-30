// Dove mettere un file che esce da Filo: il «Salva come…» del sistema, già compilato. In test si salva diretto (il dialogo
// nativo non è automatizzabile). Non rigetta mai: l'esito è nel valore.
'use strict';

async function scegliDestinazione(wc, sender, winOf, filename, { cartella = '' } = {}) {
  const path = require('node:path');
  const fs = require('node:fs');
  const { dialog, app, BrowserWindow } = require('electron');
  const testDir = require('../variabiliDiProva').variabileDiProva('FILO_DOWNLOAD_DIR');
  if (testDir) {
    try { fs.mkdirSync(testDir, { recursive: true }); } catch (_) {}
    return { filePath: path.join(testDir, filename) };
  }
  try {
    // Dopo la domanda sul programma la scheda può essere già chiusa; un «Riprova» dai Download non ha una scheda.
    const win = (wc && !wc.isDestroyed() && BrowserWindow.fromWebContents(wc)) || (sender && winOf(sender))
      || BrowserWindow.getFocusedWindow() || null;
    const opts = { defaultPath: path.join(cartella || app.getPath('downloads'), filename) };
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    // Annullato dall'utente: non è un errore, nessun toast.
    if (res.canceled || !res.filePath) return { cancelled: true };
    return { filePath: res.filePath };
  } catch (e) {
    return { error: e?.message || 'dialogo non disponibile' };
  }
}

module.exports = { scegliDestinazione };
