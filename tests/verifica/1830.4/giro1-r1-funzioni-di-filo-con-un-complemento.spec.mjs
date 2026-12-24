import { test, expect } from '../../fixtures/electron.mjs';
import { proposte, RIMEDI } from './aiuto.mjs';

test('r1 una funzione di Filo detta col suo nome comune fa ancora nascere la proposta', async ({ app }) => {
  test.setTimeout(240_000);
  const frasi = ['la barra degli indirizzi non funziona', 'la pagina delle impostazioni non funziona', 'il correttore ortografico non funziona',
    'la dettatura vocale non funziona', 'il tasto spiega non funziona', 'il tasto traduci non funziona', 'il tasto indietro non funziona',
    'la modalità scura non funziona', 'la ricerca nella pagina non funziona', 'il controllo del volume non funziona'];
  const esiti = await proposte(app, frasi.map((f) => [f, RIMEDI]));
  expect(Object.entries(esiti).filter(([, v]) => v === null).map(([f]) => f)).toEqual([]);
});
