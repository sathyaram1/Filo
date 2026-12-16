// Esplorazione #1888: elenco e dettaglio in tema chiaro e scuro.

import { test, expect } from '../../fixtures/electron.mjs';

test('aspetto del dettaglio', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await app.evaluate(async () => {
    const conversazione = 'conv-esplora-1888';
    const frase = 'Nel romanzo, quando il narratore descrive la città vecchia, usa una sinestesia che mescola il suono delle campane con il colore del tramonto, e il lettore resta sospeso fra le due immagini per tutta la pagina.';
    await globalThis.SN_HISTORY.append({ action: 'translate_selection', model: 'm', input: { selection: 'Hello world' }, output: 'Ciao mondo', costEur: 0.0004 });
    await globalThis.SN_HISTORY.append({ action: 'explain_selection', model: 'deepseek/deepseek-v4-pro', input: { selection: 'sinestesia', sentence: frase, url: 'https://esempio.it/romanzo', title: 'Il romanzo' }, output: 'La sinestesia è una figura retorica che accosta sensazioni di sensi diversi.', costEur: 0.001, conversazione });
    await globalThis.SN_HISTORY.append({ action: 'explain_selection', model: 'deepseek/deepseek-v4-pro', input: { selection: 'sinestesia', sentence: frase, turniDopo: [{ role: 'user', content: 'Mi fai un esempio?' }] }, output: '«Un urlo nero»: il suono diventa colore.', costEur: 0.001, conversazione });
    await globalThis.SN_HISTORY.append({ action: 'explain_selection', model: 'deepseek/deepseek-v4-pro', input: { selection: 'sinestesia', sentence: frase, turniDopo: [{ role: 'user', content: 'Mi fai un esempio?' }, { role: 'assistant', content: '«Un urlo nero»' }, { role: 'user', content: 'E in Pascoli?' }] }, output: '«Il cielo è tutto un pigolio di stelle».', costEur: 0.001, conversazione });
  });
  for (const tema of ['light', 'dark']) {
    await app.evaluate(async (_e, t) => { await globalThis.SN_STORAGE.updateSettings({ theme: t }); }, tema);
    const page = await openTab('filo://history/history.html');
    await expect(page.locator('.sn-history-item')).toHaveCount(4, { timeout: 20_000 });
    await page.screenshot({ path: `tests/.shots/esplora-1888-elenco-${tema}.png` });
    await page.locator('.sn-history-item', { hasText: 'pigolio' }).click();
    await expect(page.locator('#dettaglio .sn-history-turno')).toHaveCount(3, { timeout: 5000 });
    await page.screenshot({ path: `tests/.shots/esplora-1888-dettaglio-${tema}.png` });
    await page.locator('.sn-history-dettaglio-titolo').click({ button: 'right' });
    await page.waitForTimeout(400);
    await page.screenshot({ path: `tests/.shots/esplora-1888-menu-${tema}.png` });
    await page.close();
  }
});
