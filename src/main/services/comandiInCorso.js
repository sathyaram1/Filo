// I comandi mentre girano, di Filo o scritti a mano (#4313.1): dicono a che punto sono, si fermano anche dalla home, e
// finché durano il computer non va in sospensione da solo. Il lancio sta in terminal.js e comandiAMano.js.

'use strict';

const LavoriInCorso = require('./lavoriInCorso');
const { fine: ultimi } = require('./raccoltaUscita');

// Un comando breve non ha bisogno di raccontarsi: la riga comparirebbe e sparirebbe.
const PRIMA_DI_RACCONTARE_MS = 3000;
const PASSO_MS = 1000;
// Una copia può stare zitta a lungo: non si ferma, si dice.
const SILENZIO_MS = 5 * 60_000;
// Quanto si rilegge in diretta nel passo aperto; l'uscita intera arriva alla fine.
const CODA_VIVA = 4000;

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(?:\x07|\x1b\\)/g;
const senzaColori = (testo) => String(testo || '').replace(ANSI, '');
function ultimaRiga(testo) {
  const righe = testo.split(/[\r\n]+/).map((r) => r.trim()).filter(Boolean);
  return righe.length ? ultimi(righe[righe.length - 1], 200) : '';
}

function sveglio() {
  try {
    const { powerSaveBlocker } = require('electron');
    const n = powerSaveBlocker.start('prevent-app-suspension');
    return () => { try { powerSaveBlocker.stop(n); } catch (_) {} };
  } catch (_) { return () => {}; }
}

// `segnale`: lo stop del turno o della conferma. `racconta(vivo)`: { comando, ms, ultima, coda, zittoDa }.
function avvia({ comando, chat = '', ambito = '', segnale = null, racconta = null } = {}) {
  const ctrl = new AbortController();
  const ferma = () => ctrl.abort();
  if (segnale) { if (segnale.aborted) ferma(); else segnale.addEventListener('abort', ferma, { once: true }); }
  const dormi = sveglio();
  const inizio = Date.now();
  let ultimoSegno = inizio;
  let coda = '';
  let mandata = '';
  let fineLavoro = null;
  const passo = () => {
    const ms = Date.now() - inizio;
    if (ms < PRIMA_DI_RACCONTARE_MS) return;
    // Senza la scheda che l'ha chiesto: chiusa quella, la home è il posto da cui fermarlo.
    if (!fineLavoro) fineLavoro = LavoriInCorso.inizia({ tipo: 'comando', chat, testo: comando, ambito, ferma });
    if (!racconta) return;
    const testo = senzaColori(coda);
    const zitto = Date.now() - ultimoSegno;
    try {
      racconta({
        comando, ms, ultima: ultimaRiga(testo), ...(testo !== mandata ? { coda: testo } : {}), ...(zitto >= SILENZIO_MS ? { zittoDa: zitto } : {}),
      });
    } catch (_) {}
    mandata = testo;
  };
  const orologio = setInterval(passo, PASSO_MS);
  return {
    segnale: ctrl.signal,
    suUscita(pezzo) { ultimoSegno = Date.now(); coda = ultimi(coda + pezzo, CODA_VIVA); },
    fine() {
      clearInterval(orologio);
      dormi();
      if (segnale) segnale.removeEventListener('abort', ferma);
      if (fineLavoro) fineLavoro();
    },
  };
}

module.exports = { avvia, senzaColori };
