// Verifica di #1800, giro 1, rilievo 1: la pagina della politica sui modelli (quella che Filo mostra e legge quando
// l'utente chiede conto di una scelta) deve dire che con la propria chiave gli host che servono male restano esclusi,
// e che con «solo pesi aperti» restano esclusi anche i produttori. Niente Filo aperto: è il testo del documento.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/transparency.js');
const T = globalThis.SN_TRANSPARENCY;

// Il passaggio sulla chiave propria: dal punto in cui il documento ne parla fino alla fine del suo paragrafo.
function passaggioChiavePropria() {
  const testo = T.asText('models');
  const i = testo.search(/Con una tua chiave OpenRouter puoi/);
  expect(i, 'il documento parla della chiave propria').toBeGreaterThanOrEqual(0);
  const fine = testo.indexOf('\n\n', i);
  return testo.slice(i, fine < 0 ? undefined : fine);
}

test('r1 la politica sui modelli dice cosa resta escluso anche con la propria chiave', () => {
  const p = passaggioChiavePropria();
  expect(p, 'non promette più che con la propria chiave non ci sono limiti').not.toMatch(/limiti valgono solo per i crediti/i);
  expect(p, 'nomina gli host che servono male').toMatch(/serv\w*\s+male|inaffidabil/i);
  expect(p, 'nomina «solo pesi aperti»').toMatch(/pesi aperti/i);
});
