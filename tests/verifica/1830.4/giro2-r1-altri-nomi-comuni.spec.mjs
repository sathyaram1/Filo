import { test, expect } from '../../fixtures/electron.mjs';
import { proposte, RIMEDI } from './aiuto.mjs';

test('r1 altri nomi comuni di funzioni di Filo fanno ancora nascere la proposta', async ({ app }) => {
  test.setTimeout(300_000);
  const frasi = ['la riscrittura del testo non funziona', 'il riordino delle schede non funziona', 'i link salvati non funzionano',
    'le pagine salvate non funzionano', 'la cronologia delle ricerche non funziona', 'l\'apertura dei pdf non funziona',
    'la modalità schermo intero non funziona', 'la tastiera virtuale non funziona', 'il controllo ortografico non funziona',
    'la finestra delle impostazioni non funziona', 'il tasto avanti non funziona', 'il menu contestuale non funziona'];
  const esiti = await proposte(app, frasi.map((f) => [f, RIMEDI]));
  expect(Object.entries(esiti).filter(([, v]) => v === null).map(([f]) => f)).toEqual([]);
});
