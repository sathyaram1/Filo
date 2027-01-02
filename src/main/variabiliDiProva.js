// Le variabili d'ambiente che solo le prove usano (#1540): spostano indirizzi del server, cartella dei dati e download.
// Dai sorgenti valgono; nel pacchetto no, o chi lancia Filo manderebbe i token dove vuole. Unica porta per leggerle:
// la sentinella tests/unit/variabiliDiProva.test.mjs vieta di leggerle altrove in src.

'use strict';

const NOMI = Object.freeze([
  'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_FUNCTIONS_BASE', 'FILO_USER_DATA',
  'FILO_DOWNLOAD_DIR', 'FILO_DOCUMENTI_DIR', 'FILO_SCRIVANIA_DIR', 'FILO_SCRYFALL_BASE', 'FILO_SMOKE',
  'FILO_FIRESTORE_BASE', 'FILO_IMMAGINI_DIR', 'FILO_CAROSELLO_MS', 'FILO_GMAIL_ORIGIN',
  'FILO_BROWSER_PROVA', 'FILO_POSTI_DIR',
]);

// Fuori da Electron (i test di unità in Node) non c'è un pacchetto: vale l'ambiente.
function impacchettato() {
  try {
    const { app } = require('electron');
    return !!(app && app.isPackaged);
  } catch (_) { return false; }
}

// Il valore, o '' quando manca o quando Filo gira dal pacchetto.
function variabileDiProva(nome, { env = process.env, pacchetto = impacchettato() } = {}) {
  if (!NOMI.includes(nome)) throw new Error(`variabile di prova sconosciuta: ${nome}`);
  if (pacchetto) return '';
  return (env && typeof env[nome] === 'string') ? env[nome] : '';
}

// I moduli di src/shared non chiedono a Electron: ricevono la lettura dal main, su globalThis.
globalThis.SN_VARIABILE_DI_PROVA = (nome) => variabileDiProva(nome);

module.exports = { NOMI, variabileDiProva, impacchettato };
