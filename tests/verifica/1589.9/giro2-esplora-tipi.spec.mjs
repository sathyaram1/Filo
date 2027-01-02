// #1589.9, giro 2 — esplorazione: ogni tipo di file aperto in Filo, con la voce e senza.
import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';
import { home } from '../../helpers/chatFinta.mjs';
import { docx, pdf } from '../../helpers/documentiFinti.mjs';

const SANITA = 'fascicolosanitario.regione-di-prova.test';
mkdirSync('tests/.shots/giro2', { recursive: true });
test.use({ hostInPiu: [SANITA] });
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const FILE = {
  'Rossi_doc.docx': docx(['Referto']), 'Rossi_pdf.pdf': pdf([['Esito']]), 'Rossi_img.png': PNG, 'Rossi_fog.csv': Buffer.from('a,b\n1,2\n'),
  'Rossi_txt.txt': Buffer.from('esito'), 'Rossi_md.md': Buffer.from('# Esito'), 'Rossi_htm.html': Buffer.from('<title>Esito di Rossi</title>ciao'),
  'Rossi_son.mp3': Buffer.from('ID3xxxx'), 'Rossi_vid.mp4': Buffer.from('xxxxftypisom'), 'Rossi_zip.zip': Buffer.from('PK\u0005\u0006' + '\0'.repeat(18), 'latin1'),
};

test('tipi', async ({ app, openTab, testServer }) => {
  test.setTimeout(200_000);
  const srv = createServer((req, res) => {
    const n = req.url.slice(1);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': FILE[n].length, 'Content-Disposition': `attachment; filename="${n}"` });
    res.end(FILE[n]);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  try {
    await home(app);
    await app.evaluate(async ({ BrowserWindow, powerMonitor }) => {
      BrowserWindow.getFocusedWindow = () => BrowserWindow.getAllWindows().find((w) => w._filoTabs) || null;
      powerMonitor.getSystemIdleTime = () => 0;
      const C = globalThis.SN_CONST;
      await globalThis.SN_STORAGE.updateSettings({
        useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
        models: { [C.ACTIONS.FILO_DASHBOARD]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
      });
      globalThis.__home = [];
      globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
        const tutto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
        if (!tutto.includes('preparare la dashboard')) throw new Error('no');
        globalThis.__home.push(tutto);
        return { text: '{"message":"Ciao.","suggestions":[]}', model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      };
    });
    const page = await openTab(testServer.html(`<!doctype html><title>Esami</title><body style="padding:40px">
      ${Object.keys(FILE).map((n, i) => `<p><a id="a${i}" href="http://${SANITA}:${srv.address().port}/${n}">${i}</a></p>`).join('')}</body>`).replace('127.0.0.1', SANITA));
    const u = page.url();
    for (let i = 0; i < Object.keys(FILE).length; i++) {
      await app.evaluate(({ BrowserWindow }, u) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.find((x) => x.url === u).id); }, u);
      await page.locator(`#a${i}`).click();
      await pausa(1300);
    }
    const out = [];
    out.push(await app.evaluate(async () => {
      const rq = process.mainModule.require;
      const DL = rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js'));
      const e = [];
      for (const r of [...DL._records.values()]) { try { e.push(`${r.filename} ${r.state} ${JSON.stringify(await DL.openFile(r.id))}`); } catch (x) { e.push(`${r.filename} ${x.message}`); } }
      return e.join('\n');
    }));
    await pausa(4000);
    const schede = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => `${t.url} | ${t.title}`).join('\n'));
    out.push(await schede());
    for (const passo of ['con voce', 'senza voce']) {
      if (passo === 'senza voce') {
        await app.evaluate(async () => {
          const rq = process.mainModule.require;
          await rq(rq('node:path').join(process.cwd(), 'src/main/services/downloads.js')).clearCompleted();
        });
      }
      await pausa(2000);
      const n = await app.evaluate(() => globalThis.__home.length);
      await app.evaluate((_e, t) => globalThis.SN_FILO_MEMORY.addNotification({ kind: 'info', text: t }), passo);
      await expect.poll(() => app.evaluate(() => globalThis.__home.length), { timeout: 20_000 }).toBeGreaterThan(n);
      const p = await app.evaluate(() => globalThis.__home.at(-1));
      out.push(`${passo}\n${p.slice(p.indexOf('TAB APERTE'), p.indexOf('ZOOM DELLA'))}`);
    }
    writeFileSync('tests/.shots/giro2/tipi.txt', out.join('\n\n'));
  } finally { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); }
});
