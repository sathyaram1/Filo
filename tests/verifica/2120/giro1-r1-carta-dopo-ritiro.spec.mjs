// #2120, giro 1, r1 — la carta di una versione buona torna, dopo che un ritiro (o la versione ritirata) l'ha tolta.

import { test, expect } from '../../fixtures/electron.mjs';

const avvia = (app, prova, automatici) => app.evaluate(async (_e, { prova, automatici }) => {
  globalThis.__ritirate = [];
  const U = globalThis.__filoUpdater;
  globalThis.__prova = U.perProva({ ...prova, versione: '0.3.10', avvisoVero: false, ritirate: async () => globalThis.__ritirate });
  U.seguiImpostazioni({ aggiornamenti: { automatici } });
}, { prova, automatici });

// Un controllo del feed: prima si rilegge l'elenco, poi arriva la versione che il feed offre.
const controllo = (app, ritirate, offerta) => app.evaluate(async (_e, { ritirate, offerta }) => {
  globalThis.__ritirate = ritirate;
  const U = globalThis.__filoUpdater;
  await U.aggiornaRitirate();
  const { finto } = globalThis.__prova;
  if (offerta) finto.emit('update-available', { version: offerta, tag: `v${offerta}`, files: [{ url: `Filo-${offerta}.exe`, sha512: 'x' }] });
}, { ritirate, offerta });

const carte = (app, tipo) => app.evaluate(async (_e, t) => (await globalThis.SN_FILO_MEMORY.listNotifications())
  .filter((n) => n.action?.tipo === t).map((n) => n.action.versione), tipo);

test('r1 aggiornamenti da solo spenti: la versione rimessa ha di nuovo la sua carta «Installa»', async ({ app }) => {
  await avvia(app, { piattaforma: 'win32' }, false);
  await controllo(app, [], '0.3.12');
  await expect.poll(() => carte(app, 'aggiornamento-disponibile')).toEqual(['0.3.12']);
  await controllo(app, ['0.3.12'], null);
  await expect.poll(() => carte(app, 'aggiornamento-disponibile')).toEqual([]);
  await controllo(app, [], '0.3.12');
  await expect.poll(() => carte(app, 'aggiornamento-disponibile'), { timeout: 5000 }).toEqual(['0.3.12']);
});

test('r1 aggiornamenti da solo spenti: ritirata l\'ultima, torna la carta di quella buona già proposta', async ({ app }) => {
  await avvia(app, { piattaforma: 'win32' }, false);
  await controllo(app, [], '0.3.11');
  await expect.poll(() => carte(app, 'aggiornamento-disponibile')).toEqual(['0.3.11']);
  await controllo(app, [], '0.3.12');
  await expect.poll(() => carte(app, 'aggiornamento-disponibile')).toEqual(['0.3.12']);
  await controllo(app, ['0.3.12'], '0.3.11');
  await expect.poll(() => carte(app, 'aggiornamento-disponibile'), { timeout: 5000 }).toEqual(['0.3.11']);
});

test('r1 Mac: la versione rimessa ha di nuovo l\'avviso per scaricarla', async ({ app }) => {
  await avvia(app, { piattaforma: 'darwin' }, true);
  const bloccata = () => app.evaluate(() => globalThis.__filoUpdater.avvisaSeAggiornamentoBloccato('0.3.12'));
  await bloccata();
  await expect.poll(() => carte(app, 'aggiornamento-mac')).toEqual(['0.3.12']);
  await controllo(app, ['0.3.12'], null);
  await expect.poll(() => carte(app, 'aggiornamento-mac')).toEqual([]);
  await controllo(app, [], null);
  await bloccata();
  await expect.poll(() => carte(app, 'aggiornamento-mac'), { timeout: 5000 }).toEqual(['0.3.12']);
});
