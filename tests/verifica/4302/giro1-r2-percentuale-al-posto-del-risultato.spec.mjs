import { test, expect } from '@playwright/test';
import { conGestione, N } from './_gestione.mjs';

const QUOTE = `function calcola(feedback) {
  const n = {};
  for (const f of feedback) (n[f.categoria] = n[f.categoria] || []).push(f.id);
  return { grafico: { tipo: 'quote', voci: Object.keys(n).map((nome) => ({ nome, valore: n[nome].length, ids: n[nome] })) } };
}`;

test('r2 — un feedback che non si riesce a classificare non toglie dalla griglia il risultato che c’era', async () => {
  test.setTimeout(150_000);
  await conGestione([{ nome: 'Di cosa parlano', capito: 'Quanti feedback per argomento.', codice: QUOTE,
    giudizio: { domanda: 'Di cosa parla?', categorie: [{ nome: 'interfaccia', definizione: 'Ciò che si vede.' }, { nome: 'altro', definizione: 'Il resto.' }] } }],
  async ({ app, page, chiedi, arriva, cella }) => {
    const id = await chiedi('di cosa parlano i feedback', 'Di cosa parlano');
    await expect(page.locator('#panel-app .ga-conta', { hasText: `su ${N} di ${N}` })).toBeVisible({ timeout: 60_000 });
    await expect(cella(id)).toContainText('interfaccia');
    await app.evaluate(() => { globalThis.__guasto = true; });
    await arriva();
    await expect(cella('inbox').locator('.ga-numero')).toHaveText('121', { timeout: 20_000 });
    await page.waitForTimeout(3000);
    await expect(cella(id)).toContainText('interfaccia');
  });
});
