// Un lavoro su un archivio alla volta per processo figlio (motoreFiglio.js), con avanzamento e stop; senza Electron
// (unit test) il motore gira qui.
'use strict';

const path = require('node:path');

/** `segnale`: AbortSignal che lo ferma. Non rifiuta mai: { ok: false, motivo: 'fermato' | … }. */
function esegui(cosa, file, opzioni = {}, { avanza = null, segnale = null } = {}) {
  if (segnale && segnale.aborted) return Promise.resolve({ ok: false, motivo: 'fermato' });
  let utilityProcess = null;
  try { ({ utilityProcess } = require('electron')); } catch (_) {}
  if (!utilityProcess || typeof utilityProcess.fork !== 'function') {
    const motore = require('./motore');
    return (cosa === 'estrai' ? motore.estrai(file, { ...opzioni, avanza }) : motore.elenca(file, opzioni)).catch(() => ({ ok: false, motivo: 'rovinato' }));
  }
  return new Promise((resolve) => {
    let figlio;
    const finito = (r) => {
      if (segnale) segnale.removeEventListener('abort', ferma);
      resolve(r);
      try { if (figlio) figlio.kill(); } catch (_) {}
    };
    const ferma = () => finito({ ok: false, motivo: 'fermato' });
    try { figlio = utilityProcess.fork(path.join(__dirname, 'motoreFiglio.js'), [], { serviceName: 'Filo · archivi' }); } catch (_) {
      finito({ ok: false, motivo: 'rovinato' });
      return;
    }
    if (segnale) segnale.addEventListener('abort', ferma);
    figlio.on('message', (m) => {
      if (m && m.r) finito(m.r);
      else if (m && avanza && typeof m.scritti === 'number') avanza(m.scritti);
    });
    // Un archivio che fa cadere il motore non porta giù Filo: si dice che non si legge.
    figlio.on('exit', () => finito({ ok: false, motivo: 'rovinato' }));
    figlio.postMessage({ cosa, file, opzioni });
  });
}

const elenca = (file, opzioni, giro) => esegui('elenca', file, opzioni, giro);
const estrai = (file, opzioni, giro) => esegui('estrai', file, opzioni, giro);

module.exports = { elenca, estrai };
