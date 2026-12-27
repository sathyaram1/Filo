// #2824, giro 2 (dopo il riallineamento): la soglia Google segue la regola delle bozze arrivata da main (#2249).

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { preparaServer } from '../../helpers/configRoutinesFinta.mjs';

const STIMA = { ok: true, giorno: '2026-12-25', euro: 1.51, piuCare: [], trenta: { euro: 47.04, giorni: 30 }, soglia: null, raccoltaMs: 1, errori: [] };

test('una rilettura non riscrive la soglia non salvata, la riga dice quella del server; senza bozza il campo segue il server', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { cap3: 3, costiTettoGiorno: 25 } });
  await app.evaluate((_e, s) => {
    const prima = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
      if (!String(url).includes('/ownerManutentore')) return prima(url, init);
      const corpo = JSON.parse(init.body).data.op === 'stimaGoogle' ? { result: s } : { error: { status: 'INVALID_ARGUMENT', message: 'no' } };
      return { ok: !!corpo.result, status: corpo.result ? 200 : 400, headers: new Map(), async json() { return corpo; }, async text() { return JSON.stringify(corpo); } };
    };
  }, STIMA);
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.SN_MANAGE_COSTI_GOOGLE);
  await apriScheda(page, 'automation');
  const riga = page.locator('#mgGoogleRiga');
  const campo = page.locator('#mgGoogleSoglia');
  const tetto = page.locator('#mgCostiTetto');
  await expect(riga).toContainText('senza soglia, nessun allarme');
  await expect(tetto).toHaveValue('25');

  const sulServer = (valori) => app.evaluate((_e, v) => {
    const f = globalThis.__g1193.doc.fields;
    f.googleSogliaGiorno = { doubleValue: v.google };
    f.costiTettoGiorno = { integerValue: String(v.tetto) };
  }, valori);
  const rileggi = () => page.evaluate(() => window.__mgTest.loadCaps());

  await campo.fill('3,7');
  await tetto.fill('77');
  await sulServer({ google: 2.5, tetto: 40 });
  await rileggi();
  await expect(riga).not.toContainText('senza soglia');
  await expect(campo).toHaveValue('3,7');
  await expect(tetto).toHaveValue('77');

  await page.locator('#mgGoogleSogliaSave').click();
  await expect(page.locator('#mgGoogleSogliaMsg')).toHaveText('Salvato.');
  await expect(campo).toHaveValue('3,7');
  expect(await app.evaluate(() => globalThis.__g1193.doc.fields.googleSogliaGiorno)).toEqual({ doubleValue: 3.7 });

  // Salvata, non è più una bozza: un cambio fatto altrove si vede.
  await sulServer({ google: 1.25, tetto: 40 });
  await rileggi();
  await expect(campo).toHaveValue('1,25');
  await expect(tetto).toHaveValue('77');
});
