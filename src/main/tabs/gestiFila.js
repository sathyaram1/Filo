// I gesti sulla fila delle schede (aprire, chiudere, portare davanti), una strada sola per la fila della shell e per
// quella che scende a schermo intero (#2097): stesso conteggio delle azioni (#1461) e delle strade (#1468), stessa
// origine «aperta da Filo». Chi chiama ha già controllato che il gesto venga dalla fila di quella finestra.

const AzioniContate = require('../services/azioniContate');
const Strade = require('../services/contatoriStrade');

const gesto = (tm, azione, fn) => AzioniContate.azione(azione, fn, { incognito: !!tm.incognito });

// `via`: da dove nasce la scheda nuova (il pulsante, il tasto, il tasto destro sul vuoto della fila), un nome di
// SN_CONTATORI_STRADE.VIE_AZIONE: uno che lì non c'è non conta. Una pagina di Filo la conta l'apertura della scheda.
function apri(tm, url, via) {
  const nuova = !url || url === 'filo://newtab/';
  if (nuova && ['pulsante_scheda', 'scorciatoia', 'tasto_destro_altro'].includes(via)) Strade.misura('azione', 'newTab', via, { incognito: !!tm.incognito });
  const origine = { tipo: 'filo', gesto: tm.gestoSullaBarra() };
  const fai = () => tm.openTab(url || 'filo://newtab/', { origine });
  const id = nuova ? gesto(tm, 'new-tab', fai) : fai();
  // Chi ha cliccato il «+» ha ancora il puntatore lì: quello che batte va nello spazio accanto (#4023).
  if (nuova && via === 'pulsante_scheda' && tm.scrivi) tm.scrivi.natoDalPiu();
  return id;
}

// `via`: la X, il clic centrale… (tabs/chiusura.js).
function chiudi(tm, id, via) {
  gesto(tm, 'close-tab', () => tm.closeTab(id, { via: typeof via === 'string' ? via : 'altro' }));
}

module.exports = { apri, chiudi, gesto };
