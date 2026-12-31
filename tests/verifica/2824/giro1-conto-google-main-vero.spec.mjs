// #2824, giro 1: la riga del conto Google e la soglia sul main vero; finti sono solo Firestore e la risposta del server.

import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
import { preparaServer } from '../../helpers/configRoutinesFinta.mjs';

const ieri = () => { const d = new Date(); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const PIU_CARE = [['pacemaker', 0.3971], ['onFeedbackScritto', 0.227], ['routineTicket', 0.0993], ['routineDeliver', 0.05], ['localTicket', 0.002]].map(([nome, euro]) => ({ nome, euro }));
const COMANDO = 'gcloud projects add-iam-policy-binding prova --member="serviceAccount:42-compute@developer.gserviceaccount.com" --role="roles/monitoring.viewer"';

async function conServer(app, stima, routines = {}) {
  await preparaServer(app, { routines });
  await app.evaluate((_e, s) => {
    const prima = globalThis.fetch;
    globalThis.__stima = s;
    globalThis.__op = [];
    globalThis.fetch = async (url, init = {}) => {
      if (!String(url).includes('/ownerManutentore')) return prima(url, init);
      const { data } = JSON.parse(init.body);
      globalThis.__op.push(data.op);
      const corpo = data.op === 'stimaGoogle' ? { result: globalThis.__stima } : { error: { status: 'INVALID_ARGUMENT', message: 'no' } };
      return { ok: !!corpo.result, status: corpo.result ? 200 : 400, headers: new Map(), async json() { return corpo; }, async text() { return JSON.stringify(corpo); } };
    };
  }, stima);
}

async function apri(openTab) {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.SN_MANAGE_COSTI_GOOGLE);
  await apriScheda(page, 'automation');
  return page;
}

test('la stima arriva, la soglia si salva davvero, resta alla riapertura e si toglie; il tasto destro dà le cinque funzioni', async ({ app, openTab }) => {
  await conServer(app, { ok: true, giorno: ieri(), euro: 1.51, piuCare: PIU_CARE, trenta: { euro: 47.04, giorni: 30 }, soglia: null, raccoltaMs: Date.now(), errori: [] }, { cap3: 3, costiTettoGiorno: 25, treAttesaMinuti: 60 });
  const page = await apri(openTab);
  const riga = page.locator('#mgGoogleRiga');
  await expect(riga).toHaveText('Conto Google, ieri 1,51 € · ultimi 30 giorni 47,04 € · senza soglia, nessun allarme');
  await expect(page.locator('#mgCostiTetto')).toHaveValue('25');
  await expect(page.locator('#mgTreAttesa')).toHaveValue('60');

  await page.locator('#mgGoogleSoglia').fill('2,5');
  await page.locator('#mgGoogleSogliaSave').click();
  await expect(page.locator('#mgGoogleSogliaMsg')).toHaveText('Salvato.');
  const doc = () => app.evaluate(() => globalThis.__g1193.doc.fields);
  expect((await doc()).googleSogliaGiorno).toEqual({ doubleValue: 2.5 });

  await page.reload();
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgGoogleSoglia')).toHaveValue('2,5');
  await expect(riga).toHaveText('Conto Google, ieri 1,51 € · ultimi 30 giorni 47,04 €');

  await riga.click({ button: 'right' });
  for (const { nome } of PIU_CARE) await expect(page.locator('.mg-ctxmenu-nota')).toContainText(nome);
  await page.locator('#mgManutentoreBlock').screenshot({ path: 'tests/.shots/verifica-2824-riga.png' });
  await page.screenshot({ path: 'tests/.shots/verifica-2824-destro.png' });
  await page.keyboard.press('Escape');

  await page.locator('#mgGoogleSoglia').fill('');
  await page.locator('#mgGoogleSoglia').press('Enter');
  await expect(riga).toContainText('senza soglia, nessun allarme');
  const dopo = await doc();
  expect(dopo.googleSogliaGiorno).toBeUndefined();
  // Gli altri numeri dell'owner restano com'erano.
  expect([dopo.cap3, dopo.costiTettoGiorno, dopo.treAttesaMinuti].map((x) => x.integerValue)).toEqual(['3', '25', '60']);
});

test('senza il permesso la riga ha i trattini e dice il comando da lanciare', async ({ app, openTab }) => {
  await conServer(app, { ok: true, giorno: ieri(), euro: null, piuCare: [], trenta: { euro: null, giorni: 0 }, soglia: null, raccoltaMs: Date.now(), errori: [{ cosa: 'consumi', motivo: 'permesso', comando: COMANDO }] });
  const page = await apri(openTab);
  await expect(page.locator('#mgGoogleRiga')).toHaveText('Conto Google, ieri – · ultimi 30 giorni – · senza soglia, nessun allarme');
  await expect(page.locator('#mgGoogleErrori code')).toHaveText(COMANDO);
});
