// #1589.9, giro 1, r1 — il nome di un file arrivato da una pagina dove Filo chiede prima non va al modello della home
// nemmeno dalle altre parti dello stesso messaggio: il titolo della scheda dove il file si è aperto, e ciò che Filo ha
// già scritto quando il livello era più largo.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';
import { docx } from '../../helpers/documentiFinti.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
test.use({ hostInPiu: [SANITA] });

async function modelloHome(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__home = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      if (!tutto.includes('preparare la dashboard')) throw new Error('solo la home ha un modello finto');
      globalThis.__home.push(tutto);
      const file = (tutto.match(/è finito il download di ([\w-]+\.\w+)/) || [])[1];
      const text = JSON.stringify({ message: file ? `È arrivato ${file}.` : 'Ciao.', suggestions: [] });
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
}
const davanti = (app, si) => app.evaluate(({ BrowserWindow, powerMonitor }, si) => {
  BrowserWindow.getFocusedWindow = si ? () => BrowserWindow.getAllWindows().find((w) => w._filoTabs) || null : () => null;
  powerMonitor.getSystemIdleTime = () => (si ? 0 : 600);
}, si);
async function serveFile(corpo, tipo) {
  const srv = createServer((req, res) => {
    const nome = req.url.split('/').pop();
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': corpo.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end(corpo);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { porta: srv.address().port, close: () => { srv.closeAllConnections?.(); return new Promise((r) => srv.close(r)); } };
}
const giri = (app) => app.evaluate(() => globalThis.__home.length);
const avviso = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: 'Aggiornamento pronto' }));

test('r1: un referto Word scaricato dalla sanità e aperto in Filo non porta il suo nome nel messaggio della home', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = await serveFile(docx(['Referto', 'Esito']), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  try {
    await home(app);
    await modelloHome(app);
    await davanti(app, true);
    const page = await openTab(testServer.html(`<!doctype html><title>Esami</title><body style="padding:40px">
      <a id="a" href="http://${SANITA}:${srv.porta}/Referto_Mario_Rossi.docx">Referto</a></body>`).replace('127.0.0.1', SANITA));
    await page.locator('#a').click();
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)
      ._filoTabs.tabs.map((t) => t.title)), { timeout: 20_000 }).toContain('Referto_Mario_Rossi.docx');
    await avviso(app);
    await expect.poll(() => giri(app), { timeout: 15_000 }).toBe(1);
    expect(await app.evaluate(() => globalThis.__home.join('\n'))).not.toContain('Referto_Mario_Rossi');
  } finally { await srv.close(); }
});

test('r1: alzato il livello a «Chiedi sempre», il messaggio dopo non rimanda al modello il nome del file già raccontato', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = await serveFile(Buffer.from('%PDF-1.4\n' + 'x'.repeat(4096)), 'application/pdf');
  try {
    await home(app);
    await modelloHome(app);
    await davanti(app, false);
    const page = await openTab(testServer.html(`<!doctype html><title>Studio</title><body style="padding:40px">
      <a id="a" href="http://sito-pubblico.test:${srv.porta}/Analisi_Mario_Rossi.pdf">File</a></body>`).replace('127.0.0.1', 'sito-pubblico.test'));
    await page.locator('#a').click();
    await expect.poll(() => giri(app), { timeout: 20_000 }).toBe(1);
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.chats())
      .flatMap((c) => c.messages.filter((m) => m.spontaneo).map((m) => m.text))), { timeout: 10_000 }).toEqual(['È arrivato Analisi_Mario_Rossi.pdf.']);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: 'sempre' } } }));
    await avviso(app);
    await expect.poll(() => giri(app), { timeout: 15_000 }).toBe(2);
    expect(await app.evaluate(() => globalThis.__home[1])).not.toContain('Analisi_Mario_Rossi');
  } finally { await srv.close(); }
});
