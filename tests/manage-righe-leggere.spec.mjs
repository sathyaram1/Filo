// #3413: la lista porta un estratto, il dettaglio e la ricerca il testo intero; un gesto senza novità disegna una volta
// sola. I dati passano dal main vero, su un Firestore finto.

import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { chiudiApp } from './fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { documenti, gestioneGrande, avviaGrande, apriGestione, parolaInFondo } from './helpers/gestioneGrande.mjs';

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
  const giudizio = JSON.parse(documenti(N, (x) => x)[101].pipeline);
  for (const v of giudizio.verdicts) await expect(page.locator('#mgDetail')).toContainText(v.reasoning.trim());
});

test('le Statistiche a scheda chiusa non si ridisegnano, e alla riapertura contano quello che è arrivato intanto', async () => {
  const conta = () => page.evaluate(() => Number((/(\d+)\s*Feedback ricevuti/.exec(document.getElementById('mgFsBody').innerText) || [])[1]));
  await page.evaluate(() => window.__mgTest.setTab('fbstats'));
  await expect(page.locator('#mgFsBody')).toBeVisible();
  await quieto();
  const prima = await conta();
  await page.evaluate(() => window.__mgTest.setTab('resolved'));
  await quieto();
  await page.evaluate(() => {
    window.__ridisegni = 0;
    new MutationObserver((l) => { window.__ridisegni += l.length; }).observe(document.getElementById('mgFsBody'), { childList: true, subtree: true });
  });
  await app.evaluate(() => {
    const ora = new Date().toISOString();
    for (let i = 100; i < 107; i += 1) {
      const d = globalThis.__docs.find((x) => x._id === `f${i}`);
      globalThis.__docs.push({ ...d, _id: `n${i}`, seq: 9000 + i, createdAt: ora, _updateTime: ora, updatedAt: ora });
    }
  });
  await page.evaluate(() => window.__mgTest.pollNow());
  await expect(page.locator('#mgList .mg-item[data-id="n101"]')).toHaveCount(1);
  await quieto();
  expect(await page.evaluate(() => window.__ridisegni), 'nessuno le guarda').toBe(0);
  // Subito, prima che la rilettura dell'apertura torni: i conti sono già quelli di adesso.
  const [ridisegni, testo] = await page.evaluate(() => {
    window.__mgTest.setTab('fbstats');
    return [document.getElementById('mgFsBody').hidden, document.getElementById('mgFsBody').innerText.replace(/\s+/g, ' ')];
  });
  expect(ridisegni).toBe(false);
  expect(testo).toContain(`${prima + 7} Feedback ricevuti`);
  await quieto();
  expect(await conta(), 'e la rilettura dell\'apertura dice lo stesso').toBe(prima + 7);
});

test('scorrere non cambia le altezze: una riga non ancora disegnata occupa quanto una disegnata', async () => {
  await page.evaluate(() => { window.__mgTest.setTab('resolved'); window.__mgTest.finisciRighe(); });
  const alti = await page.evaluate(async () => {
    const el = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
    el.scrollTop = 0;
    await new Promise((r) => setTimeout(r, 200));
    const prima = el.scrollHeight;
    for (let y = 0; y < el.scrollHeight; y += el.clientHeight / 2) {
      el.scrollTop = y;
      await new Promise((r) => requestAnimationFrame(() => r()));
    }
    return [prima, el.scrollHeight];
  });
  expect(Math.abs(alti[0] - alti[1]), `lista alta ${alti.join(' poi ')}`).toBeLessThan(alti[1] * 0.02);
});
