// Uno scarico che si può fermare: lo Stop di chi l'ha chiesto, mezzo minuto senza un byte, un tempo totale se lo si dà.
// Non scarica niente: dà a chi scarica il segnale da passare alla richiesta e la corsa contro quel segnale.
// Prove: tests/unit/fermaScaricoAudio.test.mjs.

'use strict';

const { conSegnale } = require('./safe-fetch');

// Un file da un'ora è legittimo, mezzo minuto di silenzio assoluto no.
const INATTIVITA_MS = 30000;

// `motivo()`: '' | 'fermato' | 'inattivo' | 'troppo_lento'. `entro(promessa)` cade col segnale anche quando chi legge non lo
// ascolta; `vivo()` si chiama a ogni pezzo arrivato; `chiudi()` sempre, alla fine.
function sorveglia({ signal = null, inattivitaMs = INATTIVITA_MS, totaleMs = 0 } = {}) {
  const ac = new AbortController();
  let motivo = '';
  let inattivo = null;
  const ferma = (perche) => { if (!motivo) { motivo = perche; ac.abort(new Error(perche)); } };
  const vivo = () => { clearTimeout(inattivo); inattivo = setTimeout(() => ferma('inattivo'), inattivitaMs); };
  const totale = totaleMs > 0 ? setTimeout(() => ferma('troppo_lento'), totaleMs) : null;
  const stop = () => ferma('fermato');
  vivo();
  if (signal && signal.aborted) stop();
  else if (signal) signal.addEventListener('abort', stop, { once: true });
  return {
    signal: ac.signal,
    vivo,
    motivo: () => motivo,
    entro: (promessa) => conSegnale(promessa, ac.signal),
    chiudi: () => {
      clearTimeout(inattivo);
      clearTimeout(totale);
      if (signal) signal.removeEventListener('abort', stop);
    },
  };
}

module.exports = { sorveglia, INATTIVITA_MS };
