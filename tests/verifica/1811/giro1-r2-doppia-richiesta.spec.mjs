// Giro 1 di #1811, rilievo 2: la pagina coperta mentre il modello decide si chiede al sito due volte (una per leggerla,
// una per mostrarla). Un collegamento che vale una volta sola (accesso via email) arriva all'utente già consumato.
import { test, expect, categoriaEModello, finestraCon } from './aiuto.mjs';

test('r2 collegamento a uso singolo dietro un rinvio: l\'utente vede la pagina della prima richiesta', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categoriaEModello(app, shell, 200);
  rete.pagina('libero.test', '/accesso', (n) => (n === 1 ? '<h1>ACCESSO RIUSCITO</h1>' : '<h1>LINK GIA USATO</h1>'));
  const url = rete.rimbalzo('tracker.test', '/c', 'http://libero.test/accesso');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await expect.poll(async () => !!(await finestraCon(app, 'ACCESSO RIUSCITO')) || !!(await finestraCon(app, 'LINK GIA USATO')), { timeout: 15_000 }).toBe(true);
  expect(rete.colpi('libero.test', '/accesso'), 'la pagina di arrivo si chiede al sito una volta').toBe(1);
  expect(await finestraCon(app, 'ACCESSO RIUSCITO')).not.toBeNull();
});
