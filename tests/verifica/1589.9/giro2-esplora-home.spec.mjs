// #1589.9, giro 2 — esplorazione: cosa la home manda da sola di file, schede e pagine della sanità.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';
import { home } from '../../helpers/chatFinta.mjs';
import { docx, pdf } from '../../helpers/documentiFinti.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
const OUT = 'tests/.shots/giro2';
mkdirSync(OUT, { recursive: true });
test.use({ hostInPiu: [SANITA] });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function modelloHome(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__home = [];
    globalThis.__altre = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
      if (!tutto.includes('preparare la dashboard')) { globalThis.__altre.push(tutto); throw new Error('solo la home'); }
      globalThis.__home.push(tutto);
      return { text: JSON.stringify({ message: 'Ciao.', suggestions: [] }), model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
}
const davanti = (app, si) => app.evaluate(({ BrowserWindow, powerMonitor }, si) => {
  BrowserWindow.getFocusedWindow = si ? () => BrowserWindow.getAllWindows().find((w) => w._filoTabs) || null : () => null;
  powerMonitor.getSystemIdleTime = () => (si ? 0 : 600);
}, si);
const giri = (app) => app.evaluate(() => globalThis.__home.length);
const avviso = (app, t = 'Aggiornamento pronto') => app.evaluate((_e, t) => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: t }), t);
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => `${t.url} | ${t.title}`));

async function servi(file) {
  const srv = createServer((req, res) => {
    const nome = decodeURIComponent(req.url.split('/').pop());
    const corpo = file[nome] || Buffer.from('ciao');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': corpo.length, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(nome)}` });
    res.end(corpo);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { porta: srv.address().port, close: () => { srv.closeAllConnections?.(); return new Promise((r) => srv.close(r)); } };
}

test('home: molti tipi di file dalla sanità, scheda e pagina salvata', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const FILE = {
    'Referto_Mario_Rossi.docx': docx(['Referto', 'Esito']),
    'Esami Mario Rossi.pdf': pdf([['Esito', 'ok']]),
    'Mario-Rossi.png': PNG,
    'Mario_Rossi.csv': Buffer.from('a,b\n1,2\n'),
    'Mario Rossi.txt': Buffer.from('esito esami'),
    'Mario_Rossi.json': Buffer.from('{"a":1}'),
    'Mario_Rossi.md': Buffer.from('# Esito'),
    'Mario_Rossi.html': Buffer.from('<title>Esito di Mario Rossi</title>ciao'),
    'Mario_Rossi.mp3': Buffer.from('ID3xxxx'),
  };
  const srv = await servi(FILE);
  try {
    await home(app);
    await modelloHome(app);
    await davanti(app, true);
    await app.evaluate(async ({}, h) => {
      await globalThis.SN_SAVED_PAGES.save({ url: `https://${h}/esami/rossi`, title: 'Esami di Mario Rossi' });
      await globalThis.SN_SAVED_PAGES.save({ url: 'http://192.168.1.20/foto', title: 'NAS di casa Rossi' });
    }, SANITA);
    const page = await openTab(testServer.html(`<!doctype html><title>Referti di Mario Rossi</title><body style="padding:40px">
      ${Object.keys(FILE).map((n, i) => `<p><a id="a${i}" href="http://${SANITA}:${srv.porta}/${encodeURIComponent(n)}">${i}</a></p>`).join('')}</body>`).replace('127.0.0.1', SANITA));
    for (let i = 0; i < Object.keys(FILE).length; i++) {
      await app.evaluate(({ BrowserWindow }, u) => {
        const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
        const t = tm.tabs.find((x) => x.url === u); if (t) tm.activate(t.id);
      }, page.url());
      await page.locator(`#a${i}`).click();
      await pausa(1500);
    }
    // ognuno aperto come scheda, come farebbe un clic negli Scaricamenti
    await app.evaluate(async () => {
      const rq = process.mainModule.require;
      const DL = rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js'));
      globalThis.__rec = [...DL._records.values()].map((r) => ({ id: r.id, f: r.filename, p: r.savePath, da: r.da }));
      for (const r of DL._records.values()) { try { await DL.open(r.id); } catch (e) { globalThis.__rec.push(String(e)); } }
    });
    await pausa(3000);
    await avviso(app);
    await expect.poll(() => giri(app), { timeout: 20_000 }).toBeGreaterThan(0);
    await pausa(2500);
    const tutto = await app.evaluate(() => globalThis.__home.join('\n=========\n'));
    writeFileSync(`${OUT}/home-tipi.txt`, `${JSON.stringify(await app.evaluate(() => globalThis.__rec), null, 1)}\n${(await schede(app)).join('\n')}\n\n${tutto}`);
    // tolte dall'elenco le voci, le schede restano
    await app.evaluate(async () => {
      const rq = process.mainModule.require;
      const DL = rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js'));
      for (const r of [...DL._records.values()]) { try { await DL.remove(r.id); } catch (_) {} }
      globalThis.__home = [];
    });
    await avviso(app, 'Altro avviso');
    await expect.poll(() => giri(app), { timeout: 20_000 }).toBeGreaterThan(0);
    writeFileSync(`${OUT}/home-tipi-tolti.txt`, await app.evaluate(() => globalThis.__home.join('\n=========\n')));
  } finally { await srv.close(); }
});

test('home: un file che si chiama come un anno o come una parola', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = await servi({});
  try {
    await home(app);
    await modelloHome(app);
    await davanti(app, true);
    const anno = new Date().getFullYear();
    const page = await openTab(testServer.html(`<!doctype html><title>Esami</title><body style="padding:40px">
      <a id="a" href="http://${SANITA}:${srv.porta}/${anno}.zip">a</a> <a id="b" href="http://${SANITA}:${srv.porta}/esami">b</a></body>`).replace('127.0.0.1', SANITA));
    await page.locator('#a').click();
    await pausa(1500);
    await page.locator('#b').click();
    await pausa(1500);
    await avviso(app, 'Gli esami di guida sono il 3 marzo');
    await expect.poll(() => giri(app), { timeout: 20_000 }).toBeGreaterThan(0);
    writeFileSync(`${OUT}/home-anno.txt`, await app.evaluate(() => globalThis.__home.join('\n=========\n')));
  } finally { await srv.close(); }
});
