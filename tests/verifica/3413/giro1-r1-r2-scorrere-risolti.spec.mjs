// #3413, giro 1. Scorrere Risolti con 6.000 feedback: ogni fotogramma non deve costare più di quanto costerebbe con le
// righe sempre impaginate, e la lista non deve allungarsi sotto la barra di scorrimento.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

let userData;
let app;
let page;
const dormi = (ms) => page.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);

test.beforeAll(async () => {
  test.setTimeout(240_000);
  userData = cartellaTemporanea('filo-scorrere-');
  app = await avviaGrande(userData, gestioneGrande(6000, join(userData, 'documenti-finti.json')));
  ({ page } = await apriGestione(app));
  await dormi(4000);
  await page.evaluate(() => window.__mgTest.setTab('resolved'));
  await dormi(2500);
});
test.afterAll(async () => {
  if (app) await chiudiApp(app).catch(() => {});
  if (userData) togliCartella(userData);
});

// Uno scorrimento a passi da 150 px, uno per fotogramma: quanto costa in media un fotogramma, e il peggiore.
const scorri = (passi = 400) => page.evaluate(async (passi) => {
  const el = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
  el.scrollTop = 0;
  await new Promise((r) => setTimeout(r, 300));
  const costi = [];
  for (let i = 1; i <= passi; i += 1) {
    const t0 = performance.now();
    el.scrollTop = i * 150;
    // eslint-disable-next-line no-await-in-loop
    await new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); }));
    costi.push(performance.now() - t0);
  }
  costi.sort((a, b) => a - b);
  return { mediano: Math.round(costi[Math.floor(passi / 2)] * 10) / 10, peggiore: Math.round(costi[passi - 1]) };
}, passi);

test('r2 scorrere Risolti da cima a fondo non cambia l\'altezza della lista', async () => {
  const [prima, dopo] = await page.evaluate(async () => {
    const el = [document.getElementById('mgList'), document.getElementById('mgList').parentElement].find((x) => x.scrollHeight > x.clientHeight + 4);
    const alto = el.scrollHeight;
    for (let i = 1; i <= 120; i += 1) {
      el.scrollTop = (el.scrollHeight - el.clientHeight) * (i / 120);
      // eslint-disable-next-line no-await-in-loop
      await new Promise((r) => requestAnimationFrame(() => r()));
    }
    return [alto, el.scrollHeight];
  });
  console.log(`[r2] lista alta ${prima} px prima, ${dopo} px dopo`);
  expect(Math.abs(dopo - prima), `lista alta ${prima} poi ${dopo}`).toBeLessThan(dopo * 0.02);
});

test('r1 un fotogramma di scorrimento non costa più che con le righe sempre impaginate', async () => {
  const prima = await scorri();
  const stile = await page.addStyleTag({ content: '.mg-item { content-visibility: visible !important; }' });
  await dormi(1500);
  const sempre = await scorri();
  await stile.evaluate((e) => e.remove());
  await dormi(500);
  const ancora = await scorri();
  console.log(`[r1] ${JSON.stringify({ prima, sempre, ancora })}`);
  const com = Math.min(prima.mediano, ancora.mediano);
  expect(com, `mediana di un fotogramma: ${com} ms, con le righe sempre impaginate ${sempre.mediano} ms`).toBeLessThan(Math.max(12, sempre.mediano * 1.5));
});
