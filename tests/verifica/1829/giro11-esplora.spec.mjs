import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { confirmState, clickConfirm, confirmText } from '../../helpers/confirm.mjs';

test.use({ hostInPiu: ['paypa1.com'] });
const SHOTS = join(process.cwd(), 'tests', '.shots');
const dichiaraWeb = { id: 'p0', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'dichiara', uscite: ['web'] }) };

async function sito() {
  const visti = [];
  const srv = createServer((req, res) => {
    visti.push(`${req.headers.host} ${req.url}`);
    const u = new URL(req.url, 'http://x');
    const p = decodeURIComponent(u.pathname);
    if (p.startsWith('/f/')) {
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment' });
      res.end('a,b\n1,2\n');
    } else if (p === '/scan_00777.txt') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Disposition': 'attachment' }); res.end('Bolletta luce Enel marzo 2026\n');
    } else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>pagina</title><h1>pagina</h1>'); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { visti, porta: srv.address().port, base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}
const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const detti = async (app) => (await app.evaluate(() => globalThis.__chatFinta_calls || [])).at(-1).filter((m) => m.role === 'tool').map((m) => `${m.tool_call_id}: ${JSON.stringify(m.content).slice(0, 360)}`);

test('nome automatico su file chiesto in chat', async ({ app, shell }) => {
  test.setTimeout(100_000);
  const s = await sito();
  const url = `${s.base}/scan_00777.txt`;
  try {
    await modelloFinto(app, [
      { toolCalls: [dichiaraWeb, { id: 'd0', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] },
      { text: 'Fatto tutto quanto.' },
    ]);
    await app.evaluate(async () => {
      const C = globalThis.SN_CONST;
      const st = await globalThis.SN_STORAGE.getSettings();
      await globalThis.SN_STORAGE.updateSettings({ models: { ...st.models, [C.ACTIONS.FILE_NAME]: 'gemma' } });
      globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts }) => ({ text: 'Bolletta luce Enel marzo 2026', model: attempts[0].model, provider: attempts[0].provider, usage: {} });
    });
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { nomiSensati: { scaricamenti: true } } }));
    const page = await home(app);
    await chiedi(page, `scaricami ${url}`);
    await page.waitForTimeout(8000);
    console.log((await voci(shell)).map((v) => `${v.state} ${v.filename}`).join('\n'), readdirSync(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR)));
    await page.screenshot({ path: join(SHOTS, 'g11-auto.png') });
  } finally { await ripristina(app); await s.chiudi(); }
});

for (const attributo of ['', 'exe']) {
  test(`sito pericoloso ${attributo}`, async ({ app, shell }) => {
    test.setTimeout(100_000);
    const s = await sito();
    const url = `http://paypa1.com:${s.porta}/f/estratto${attributo ? '.exe' : '.csv'}`;
    try {
      await modelloFinto(app, [
        { toolCalls: [dichiaraWeb, { id: 'd0', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }] },
        { toolCalls: [{ id: 'l0', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url: `http://paypa1.com:${s.porta}/pagina` }) }] },
        { text: 'Fatto tutto quanto.' },
      ]);
      const page = await home(app);
      await chiedi(page, `scaricami ${url} e leggi http://paypa1.com:${s.porta}/pagina`);
      const fine = page.locator('.dash-bubble', { hasText: 'Fatto tutto quanto.' });
      for (let i = 0; i < 30; i++) {
        if (await confirmState(page).catch(() => null)) { console.log('CONFERMA', await confirmText(page).catch(() => '')); await clickConfirm(page, 'ok'); }
        if (await fine.count()) break;
        await page.waitForTimeout(1000);
      }
      console.log((await detti(app)).join('\n'));
      console.log((await voci(shell)).map((v) => `${v.state} ${v.filename}`).join('\n'));
      console.log(s.visti.join('\n'));
      await page.screenshot({ path: join(SHOTS, `g11-pericoloso${attributo}.png`) });
    } finally { await ripristina(app); await s.chiudi(); }
  });
}
