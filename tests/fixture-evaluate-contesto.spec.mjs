// app.evaluate entra nel main dall'ispettore, a metà di quello che il main sta eseguendo in quel momento: ne vedeva il
// contesto incognito (#2577) e i moduli ancora senza exports (#2945). La fixture fa aspettare a ogni app.evaluate il suo
// turno, nel contesto normale; senza, le prove sono rosse. La gemella con l'app condivisa: fixture-evaluate-turno-condivisa.
import { test, expect } from './fixtures/electron.mjs';
import { caricaModuloLento, exportsDelModulo } from './helpers/mainOccupato.mjs';

// Un lavoro sincrono lungo nel contesto incognito: l'ispettore consegna la chiamata della prova a metà.
const occupaInIncognito = (app, ms) => app.evaluate((_e, durata) => {
  setTimeout(() => globalThis.__filoStorage.runIncognito(() => {
    const fine = Date.now() + durata;
    while (Date.now() < fine) { /* occupato */ }
  }), 50);
  return true;
}, ms);

test('una lettura fatta mentre il main lavora per la finestra incognito legge il lato normale', async ({ app }) => {
  await occupaInIncognito(app, 1500);
  await new Promise((r) => setTimeout(r, 300));
  expect(await app.evaluate(() => globalThis.__filoStorage.inIncognito())).toBe(false);
});

test('una chiamata fatta mentre il main carica un modulo trova il modulo intero', async ({ app }) => {
  const file = await caricaModuloLento(app, 1500);
  await new Promise((r) => setTimeout(r, 300));
  expect(await exportsDelModulo(app, file)).toBe('function');
});
