// #1589.9, giro 3 — porte vicine, fuori dal lavoro: r4 la home a «Chiedi sempre», r5 il riquadro di un sito di sanità
// dentro un altro sito, r6 il nome del referto aperto in una scheda quando l'utente scrive in chat.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
const NEUTRO = 'sito-qualunque.test';
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
test.use({ hostInPiu: [SANITA, NEUTRO] });

async function prepara(app, impostazioni = {}) {
  await app.evaluate(async (_e, impostazioni) => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models }, modelRegistry: { ...globalThis.SN_TEST_MODELS.registry }, ...impostazioni,
    });
    globalThis.__m = [];
    const f = async ({ messages }) => {
      globalThis.__m.push(messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n'));
      return { text: '[famigla][famiglia][Manca una i.][errore]', provider: 'openrouter', model: 'stub', usage: {}, toolCalls: [] };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = f;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = f;
  }, impostazioni);
}
const partiti = (app, che) => app.evaluate((_e, che) => globalThis.__m.filter((m) => m.includes(che)).length, che);

test('r4: a «Chiedi sempre» ciò che si scrive nella home non va al correttore prima dell\'invio', async ({ app }) => {
  await prepara(app, { security: { privacy: { livello: 'sempre' } } });
  const casa = await home(app);
  await casa.locator('#input').click();
  await casa.keyboard.type('esami Mario Rossi famigla oggi', { delay: 15 });
  await pausa(3000);
  expect(await partiti(app, 'Mario Rossi')).toBe(0);
});

test('r5: in un riquadro di un sito di sanità dentro un altro sito il tasto destro su una parola non manda il testo', async ({ app, openTab, testServer }) => {
  await prepara(app);
  const dentro = testServer.html('<!doctype html><title>Prenota</title><body style="margin:0;padding:30px"><input id="riga" lang="it" style="width:600px;font:22px monospace">').replace('127.0.0.1', SANITA);
  const page = await openTab(testServer.html(`<!doctype html><title>Comune</title><body style="margin:0"><iframe src="${dentro}" style="width:900px;height:400px;border:0"></iframe>`).replace('127.0.0.1', NEUTRO));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  const riga = page.frameLocator('iframe').locator('#riga');
  await riga.click();
  await page.keyboard.type('esami Mario Rossi famigla oggi', { delay: 15 });
  await pausa(1000);
  await riga.click({ button: 'right', position: { x: 13.2 * 21, y: 14 } });
  await expect(menuDi(page).pannelli.first()).toBeVisible({ timeout: 10_000 });
  await pausa(1500);
  expect(await partiti(app, 'Mario Rossi')).toBe(0);
});

test('r6: il nome di un referto aperto in una scheda non parte con ogni messaggio della chat', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const corpo = docx(['Referto', 'Esito']);
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="Referto_Mario_Rossi.docx"', 'Content-Length': corpo.length });
    res.end(corpo);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    await prepara(app);
    const casa = await home(app);
    const page = await openTab(testServer.html(`<!doctype html><title>P</title><a id="a" href="http://${SANITA}:${srv.address().port}/x">scarica</a>`).replace('127.0.0.1', SANITA));
    await page.locator('#a').click();
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)
      ._filoTabs.tabs.map((t) => t.title)), { timeout: 20_000 }).toContain('Referto_Mario_Rossi.docx');
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((x) => x.url.startsWith('filo://newtab')).id);
    });
    await casa.locator('#input').click();
    await casa.keyboard.type('che ore sono?');
    await casa.keyboard.press('Enter');
    await expect.poll(() => partiti(app, 'che ore sono?'), { timeout: 15_000 }).toBeGreaterThan(0);
    await pausa(1500);
    expect(await partiti(app, 'Referto_Mario_Rossi')).toBe(0);
  } finally { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); }
});
