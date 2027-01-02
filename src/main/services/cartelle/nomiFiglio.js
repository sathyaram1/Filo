// Il processo a parte che tiene i nomi dei file del computer per la ricerca dell'app File (#4486): un disco da mezzo
// milione di file occupa lui, non il processo delle finestre. Chi lo avvia: nomi.js.
'use strict';

const Motore = require('./nomiMotore');

const porta = process.parentPort;
let vivo = null; let giro = 0;

porta.on('message', async (e) => {
  const m = (e && e.data) || {};
  if (m.cosa === 'leggi') {
    const mio = ++giro;
    const nuovo = Motore.crea();
    // La prima volta si cerca in ciò che c'è già; dopo, l'elenco di prima resta buono finché il nuovo non è intero.
    if (!vivo) vivo = nuovo;
    const { pieno } = await Motore.percorri(nuovo, m.radici, { ...m.opzioni, via: () => mio !== giro });
    if (mio !== giro) return;
    vivo = nuovo;
    porta.postMessage({ finito: true, quanti: nuovo.quanti(), pieno });
  } else if (m.cosa === 'cerca') {
    porta.postMessage({ id: m.id, r: vivo ? vivo.cerca(m.parole, { limite: m.limite }) : { voci: [], altri: 0 } });
  }
});
