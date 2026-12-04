// Giro 1 di #1811, rilievo 1: una pagina aperta dall'utente che rimbalza dentro lo stesso sito si deve vedere subito,
// come quella che non rimbalza; oggi resta coperta da «Un attimo» finché il modello risponde.
import { test, expect, categoriaEModello, finestraCon, seguiCopertura } from './aiuto.mjs';

test('r1 rinvio del server dentro il sito aperto dall\'utente: la pagina si vede subito, senza copertura', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categoriaEModello(app, shell, 4000);
  rete.pagina('sito.test', '/it/', '<h1>PAGINA DELL UTENTE</h1>');
  const url = rete.rimbalzo('sito.test', '/', 'http://sito.test/it/');
  const coperte = await seguiCopertura(app);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await shell.waitForTimeout(2500);
  expect(await coperte(), 'nessuna copertura su una pagina aperta dall\'utente').toEqual([]);
  expect(await finestraCon(app, 'PAGINA DELL UTENTE'), 'la pagina si vede prima del verdetto').not.toBeNull();
});

test('r1 la pagina aperta dall\'utente cambia indirizzo da sola dentro lo stesso sito: si vede subito, senza copertura', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await categoriaEModello(app, shell, 4000);
  rete.pagina('sito.test', '/it/', '<h1>PAGINA DELL UTENTE</h1>');
  const url = rete.pagina('sito.test', '/', '<script>location.replace("/it/")</script>');
  const coperte = await seguiCopertura(app);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  await shell.waitForTimeout(2500);
  expect(await coperte(), 'nessuna copertura su una pagina aperta dall\'utente').toEqual([]);
  expect(await finestraCon(app, 'PAGINA DELL UTENTE'), 'la pagina si vede prima del verdetto').not.toBeNull();
});
