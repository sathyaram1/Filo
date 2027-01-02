// #1589.9, giro 2, r1 e r2 — i nomi dei file scaricati da una pagina dove Filo chiede prima, nel messaggio che la home
// scrive da sola: svuotato l'elenco degli Scaricamenti il nome non torna a partire, e toglierlo non riscrive la data.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home } from '../../helpers/chatFinta.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
test.use({ hostInPiu: [SANITA] });

async function modelloHome(app) {
  await app.evaluate(async ({ BrowserWindow, powerMonitor }) => {
    BrowserWindow.getFocusedWindow = () => BrowserWindow.getAllWindows().find((w) => w._filoTabs) || null;
    powerMonitor.getSystemIdleTime = () => 0;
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
      return { text: JSON.stringify({ message: 'Ciao.', suggestions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
}
async function conScaricato({ app, openTab, testServer, nome, corpo }, fai) {
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': corpo.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end(corpo);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    await home(app);
    await modelloHome(app);
    const page = await openTab(testServer.html(`<!doctype html><title>Esami</title><body style="padding:40px">
      <a id="a" href="http://${SANITA}:${srv.address().port}/${nome}">File</a></body>`).replace('127.0.0.1', SANITA));
    await page.locator('#a').click();
    await expect.poll(() => scaricati(app, 'stato'), { timeout: 20_000 }).toEqual([`${nome} completed`]);
    await fai();
  } finally { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); }
}
const scaricati = (app, cosa) => app.evaluate(async (_e, cosa) => {
  const rq = process.mainModule.require;
  const DL = rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js'));
  if (cosa === 'apri') for (const r of DL._records.values()) await DL.openFile(r.id);
  if (cosa === 'svuota') await DL.clearCompleted();
  return [...DL._records.values()].map((r) => `${r.filename} ${r.state}`);
}, cosa);
const giri = (app) => app.evaluate(() => globalThis.__home.length);
const avviso = (app) => app.evaluate(() => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: 'Aggiornamento pronto' }));

test('r1: svuotato l\'elenco degli Scaricamenti, la scheda del foglio scaricato dalla sanità va al modello ancora col solo sito', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await conScaricato({ app, openTab, testServer, nome: 'Esami_Mario_Rossi.csv', corpo: Buffer.from('esame,esito\nglicemia,90\n') }, async () => {
    await scaricati(app, 'apri');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)
      ._filoTabs.tabs.map((t) => t.title)), { timeout: 20_000 }).toContain('Esami_Mario_Rossi.csv');
    expect(await scaricati(app, 'svuota')).toEqual([]);
    const prima = await giri(app);
    await avviso(app);
    await expect.poll(() => giri(app), { timeout: 15_000 }).toBeGreaterThan(prima);
    const prompt = await app.evaluate(() => globalThis.__home.at(-1));
    expect(prompt).toContain('Aggiornamento pronto');
    expect(prompt).not.toContain('Esami_Mario_Rossi');
  });
});

test('r2: un file della sanità che si chiama come l\'anno non toglie l\'anno dalla data che la home dà al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const anno = new Date().getFullYear();
  await conScaricato({ app, openTab, testServer, nome: `${anno}.zip`, corpo: Buffer.from('PK\u0005\u0006' + '\0'.repeat(18), 'latin1') }, async () => {
    const prima = await giri(app);
    await avviso(app);
    await expect.poll(() => giri(app), { timeout: 15_000 }).toBeGreaterThan(prima);
    const riga = (await app.evaluate(() => globalThis.__home.at(-1))).split('\n').find((r) => r.startsWith('ADESSO È'));
    expect(riga).toMatch(new RegExp(`ADESSO È: \\S+ \\d+ \\S+ ${anno},`));
  });
});
