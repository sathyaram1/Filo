// Esplorazione: si cancella prima della critica.
import { test } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
test('stat', async () => {
  test.setTimeout(200_000);
  const userData = cartellaTemporanea('filo-stat-');
  const dati = gestioneGrande(600, join(userData, 'documenti-finti.json'));
  const app = await avviaGrande(userData, dati);
  try {
    const { page } = await apriGestione(app);
    const corpo = async () => {
      await page.evaluate(() => window.__mgTest.setTab('fbstats'));
      await pausa(3000);
      return page.evaluate(() => document.getElementById('mgFsBody').innerText.replace(/\s+/g, ' ').slice(0, 900));
    };
    const cambia = async (stato, da) => {
      await app.evaluate((_e, { v, da }) => {
        const ora = new Date().toISOString();
        for (let i = da; i < da + 20; i += 1) globalThis.__docs.push({ ...globalThis.__docs.find((d) => d._id === `f${i}`), _id: `n${i}`, seq: 5000 + i, status: v, createdAt: ora, _updateTime: ora, updatedAt: ora });
      }, { v: dati.cifra(stato.padEnd(22)), da });
      await page.evaluate(() => window.__mgTest.pollNow());
      await pausa(2500);
    };
    console.log('PRIMA ', await corpo());
    await page.evaluate(() => { window.__mut = 0; new MutationObserver((l) => { window.__mut += l.length; }).observe(document.getElementById('mgFsBody'), { childList: true, subtree: true }); });
    await page.evaluate(() => window.__mgTest.setTab('resolved'));
    await pausa(500);
    await page.evaluate(() => { window.__mut = 0; });
    await cambia('unlabeled', 100);
    console.log('MUTAZIONI A SCHEDA CHIUSA', await page.evaluate(() => window.__mut));
    console.log('RIAPRE', await corpo());
    await cambia('unlabeled', 200);
    console.log('APERTA', await page.evaluate(() => document.getElementById('mgFsBody').innerText.replace(/\s+/g, ' ').slice(0, 900)));
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
