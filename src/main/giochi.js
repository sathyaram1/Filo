// I giochi preinstallati (#1378): filo://<gioco>/ si serve da giochi/<gioco>/, copie dei loro repo con le loro regole
// di codice, fuori da src/. Senza Electron: lo leggono il protocollo e le prove.
// Regole: patterns/un-gioco-dell-owner-entra-come-pagina-con-un-ponte-al-posto-del-suo-server.md

const path = require('node:path');

const RADICE = path.join(__dirname, '..', '..', 'giochi');
const SERVITI = Object.freeze(['scacchissimi']);

/** La cartella del gioco servito come filo://`host`/, o null se `host` non è un gioco. */
function cartellaDelGioco(host) {
  return SERVITI.includes(String(host || '')) ? path.join(RADICE, host) : null;
}

module.exports = { SERVITI, cartellaDelGioco };
