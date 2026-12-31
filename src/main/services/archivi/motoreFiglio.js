// Il processo a parte che legge ed estrae un archivio (utilityProcess di Electron), uno per lavoro: un archivio costruito
// per far danni occupa o chiude lui, e fermarlo ferma il lavoro. Chi lo avvia: lavori.js.
'use strict';

const motore = require('./motore');

const porta = process.parentPort;
porta.on('message', async (e) => {
  const { cosa, file, opzioni } = (e && e.data) || {};
  let r;
  let ultimo = 0;
  const avanza = (scritti) => {
    const ora = Date.now();
    if (ora - ultimo < 120) return;
    ultimo = ora;
    porta.postMessage({ scritti });
  };
  try { r = await (cosa === 'estrai' ? motore.estrai(file, { ...opzioni, avanza }) : motore.elenca(file, opzioni)); } catch (err) {
    r = { ok: false, motivo: err && err.code === 'ENOSPC' ? 'spazio' : err && err.code === 'ENOENT' ? 'assente' : err && /^E(ACCES|PERM)$/.test(err.code || '') ? 'permessi' : 'rovinato' };
  }
  porta.postMessage({ r });
});
