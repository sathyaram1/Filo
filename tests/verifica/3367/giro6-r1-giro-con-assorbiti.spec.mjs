// #3367 giro 6: la Gestione grande di #3413 con dentro dei pacchetti. Il giro dal vivo chiede la sezione di ogni riga, e
// per ogni assorbito la regola ricostruiva l'indice di tutte le altre. Stesso tetto di tests/manage-seimila.spec.mjs.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

const N = 6000;

async function compitoDelGiro(assorbiti) {
  const userData = cartellaTemporanea('filo-giro-assorbiti-');
  const file = join(userData, 'documenti-finti.json');
  const dati = gestioneGrande(N, file);
  const json = JSON.parse(readFileSync(file, 'utf8'));
  // Ogni archiviato (uno su quattro) sta nel pacchetto fuso che lo segue.
  for (const elenco of [json.docs, json.chiari]) {
    for (let k = 1; k <= assorbiti; k += 1) {
      const i = k * 4;
      elenco[i].unitoIn = `f${i + 1}`;
      elenco[i + 1].unisce = [{ id: `f${i}`, num: `#${i + 1}` }];
    }
  }
  writeFileSync(file, JSON.stringify(json));
  const app = await avviaGrande(userData, dati);
  try {
    const { page } = await apriGestione(app);
    await page.evaluate(() => new Promise((r) => setTimeout(r, 5000)));
    await page.evaluate(() => { window.__mgTest.setAdmin(true); window.__mgTest.setTab('resolved'); });
    await page.evaluate(() => new Promise((r) => setTimeout(r, 3000)));
    const misure = [];
    for (const giro of [1, 2, 3]) {
      const nome = dati.cifra(`Riscritto giro${giro}`);
      await app.evaluate((_e, name) => {
        const ora = new Date().toISOString();
        Object.assign(globalThis.__docs.find((d) => d._id === 'f5003'), { name, _updateTime: ora, updatedAt: ora });
      }, nome);
      await page.evaluate(() => {
        window.__lunghi = [];
        window.__oss = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lunghi.push(e.duration); });
        window.__oss.observe({ type: 'longtask' });
      });
      await page.evaluate(() => window.__mgTest.pollNow());
      await expect(page.locator('.mg-item-title', { hasText: `giro${giro}` })).toHaveCount(1, { timeout: 20_000 });
      misure.push(await page.evaluate(async () => {
        await new Promise((r) => setTimeout(r, 500));
        window.__oss.disconnect();
        return Math.round(Math.max(0, ...window.__lunghi));
      }));
    }
    console.log(`[misura] assorbiti ${assorbiti}: compito più lungo del giro ${misure.join(', ')} ms`);
    return misure.sort((a, b) => a - b)[1];
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
}

// Con 500 il giro sta a cavallo del tetto (da 290 a 480 ms, contro 100 su main): con 1000 il rosso non dipende dal carico.
test('r1 un giro dal vivo con 1000 segnalazioni assorbite non ferma la pagina', async () => {
  test.setTimeout(400_000);
  expect(await compitoDelGiro(1000)).toBeLessThan(400);
});

test('senza assorbite lo stesso giro sta nel tetto', async () => {
  test.setTimeout(400_000);
  expect(await compitoDelGiro(0)).toBeLessThan(400);
});
