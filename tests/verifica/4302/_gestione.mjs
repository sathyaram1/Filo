// Gestione con Firestore, accesso e modelli finti, per le prove di questo giro. `risposte`: ciò che il modello che scrive
// risponde, in ordine; l'ultima vale anche per le chiamate dopo.
import { expect } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande } from '../../helpers/gestioneGrande.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

export const N = 360;
export const CONTA = 'function calcola(feedback) { return { numero: { valore: feedback.length, ids: feedback.map((f) => f.id) } }; }';

export async function conGestione(risposte, prova, { quanti = N } = {}) {
  const userData = cartellaTemporanea('filo-v4302-');
  const dati = gestioneGrande(quanti, join(userData, 'documenti-finti.json'));
  const app = await avviaGrande(userData, dati);
  try {
    await app.evaluate((_e, risposte) => {
      globalThis.__guasto = false;
      let n = 0;
      process.mainModule.require(`${process.cwd()}/src/main/services/appGestione.js`).imposta({
        scrive: { stima: async () => 0.001, chiama: async () => ({ text: JSON.stringify(risposte[Math.min(n++, risposte.length - 1)]), usd: 0 }) },
        classifica: { stima: async () => 0.0002, chiama: async () => {
          if (globalThis.__guasto) throw new Error('servizio fermo');
          return { text: 'interfaccia', usd: 0.0002 };
        } },
      });
    }, risposte);
    const shell = await primaFinestra(app);
    await shell.evaluate(() => window.filoShell.tabs.open('filo://manage/manage.html'));
    let page = null;
    await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://manage')) || null; return !!page; }, { timeout: 20_000 }).toBe(true);
    await expect(page.locator('.gp-app[data-id="inbox"] .ga-numero')).toHaveText('120', { timeout: 30_000 });
    const cella = (id) => page.locator(`.gp-app[data-id="${id}"]`);
    await prova({
      app, page, cella,
      async chiedi(frase, nome) {
        await page.locator('.gp-piu').click();
        await page.getByPlaceholder('Cosa vuoi sapere?').fill(frase);
        await page.keyboard.press('Enter');
        await expect(page.locator('#panel-app .ga-titolo')).toHaveText(nome, { timeout: 40_000 });
        return page.evaluate((x) => window.__mgTest.scritte().find((a) => a.nome === x).id, nome);
      },
      async arriva(k = 1) {
        await app.evaluate((_e, { nome, k }) => {
          const ora = new Date().toISOString();
          globalThis.__docs.push({ ...globalThis.__docs[globalThis.__docs.length - 1], _id: `nuovo${k}`, seq: 5000 + k, name: nome, createdAt: ora, updatedAt: ora, _updateTime: ora });
        }, { nome: dati.cifra(`Arrivato adesso ${k}`), k });
        await page.evaluate(() => window.__mgTest.pollNow());
      },
    });
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
}
