// #3413: la lista porta un estratto, il dettaglio e la ricerca il testo intero; un gesto senza novità disegna una volta
// sola. I dati passano dal main vero, su un Firestore finto.

import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { chiudiApp } from './fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione, parolaInFondo } from './helpers/gestioneGrande.mjs';

const N = 500;
let userData;
let app;
let page;

test.beforeAll(async () => {
  test.setTimeout(180_000);
  userData = cartellaTemporanea('filo-leggere-');
  app = await avviaGrande(userData, gestioneGrande(N, join(userData, 'documenti-finti.json')));
  ({ page } = await apriGestione(app));
});
test.afterAll(async () => {
  if (app) await chiudiApp(app).catch(() => {});
  if (userData) togliCartella(userData);
});

const quieto = () => page.evaluate(() => new Promise((r) => setTimeout(r, 600)));
const disegni = () => page.evaluate(() => window.__mgTest.disegni());

test('un clic su Ricevuti senza novità disegna la lista una volta', async () => {
  await page.evaluate(() => window.__mgTest.setTab('resolved'));
  await quieto();
  const prima = await disegni();
  // Il clic rilegge anche le fusioni: tornano uguali, e non devono ridisegnare.
  await page.locator('[data-tab="inbox"]').first().click();
  await expect(page.locator('#mgList .mg-item').first()).toBeVisible();
  await quieto();
  expect(await disegni() - prima).toBe(1);
});

test('una riga cambiata in un giro passa nella sua scheda, con un disegno solo', async () => {
  await page.evaluate(() => window.__mgTest.setTab('inbox'));
  await quieto();
  const id = `f${N - 1}`;
  await expect(page.locator(`#mgList .mg-item[data-id="${id}"]`)).toHaveCount(1);
  await app.evaluate((_e, { id }) => {
    const ora = new Date().toISOString();
    const archiviata = globalThis.__docs.find((d) => d._id === 'f0');   // f0 nasce archiviata: la sua busta di stato
    Object.assign(globalThis.__docs.find((d) => d._id === id), { status: archiviata.status, statusPublic: 'closed', _updateTime: ora, updatedAt: ora });
  }, { id });
  const prima = await disegni();
  await page.evaluate(() => window.__mgTest.pollNow());
  await expect(page.locator(`#mgList .mg-item[data-id="${id}"]`)).toHaveCount(0);
  await quieto();
  expect(await disegni() - prima, 'gli inneschi del giro si sommano').toBe(1);
  await page.evaluate(() => window.__mgTest.setTab('archived'));
  await expect(page.locator(`#mgList .mg-item[data-id="${id}"]`)).toHaveCount(1);
});

test('il dettaglio mostra testo e giudizio interi, anche se la lettura del resto fallisce', async () => {
  await page.evaluate(() => {
    window.__mgTest.setTab('resolved');
    window.__mgTest.setLiveSources({ getDettagli: async () => { throw new Error('rete giù'); } });
  });
  const id = 'f101';
  await page.locator(`#mgList .mg-item[data-id="${id}"]`).click();
  await expect(page.locator('#mgDetail')).toContainText(parolaInFondo(101));
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: 'tests/.shots/manage-righe-leggere-dettaglio.png' });
  const pareri = await page.evaluate((x) => {
    const el = document.getElementById('mgDetail');
    return { tagliato: el.textContent.includes('…'), testo: el.textContent.length, id: x };
  }, id);
  expect(pareri.testo).toBeGreaterThan(500);
});
