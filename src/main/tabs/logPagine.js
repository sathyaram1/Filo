// La console delle pagine ripetuta in quella del main (#1103): solo dai sorgenti, o nel pacchetto con FILO_LOG_PAGINE=1.
// Nel pacchetto ogni messaggio di ogni scheda sarebbe un viaggio fra processi che nessuno legge.

'use strict';

const LIVELLI = { warning: 'warn', error: 'error', info: 'log' };

function impacchettato() {
  try {
    const { app } = require('electron');
    return !!(app && app.isPackaged);
  } catch (_) { return false; }
}

function acceso({ env = process.env, pacchetto = impacchettato() } = {}) {
  return !pacchetto || env.FILO_LOG_PAGINE === '1';
}

// `chi` è l'etichetta della vista: «tab:abc123», «popup».
function ripeti(wc, chi, opzioni) {
  if (!acceso(opzioni)) return false;
  wc.on('console-message', ({ level, message, lineNumber, sourceId }) => {
    const src = sourceId ? ` (${sourceId}:${lineNumber})` : '';
    console.log(`[${chi}:${LIVELLI[level] || level || 'log'}] ${message}${src}`);
  });
  return true;
}

module.exports = { acceso, ripeti };
