import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { confirmState, clickConfirm, confirmText } from '../../helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const dichiaraWeb = { id: 'p0', name: 'filo_su_di_se', arguments: JSON.stringify({ azione: 'dichiara', uscite: ['web'] }) };

async function sito() {
  const visti = [];
  const srv = createServer((req, res) => {
    visti.push(`${req.headers.host} ${req.url} auth=${req.headers.authorization || ''}`);
    const u = new URL(req.url, 'http://x');
    const p = decodeURIComponent(u.pathname);
    if (p.startsWith('/f/')) {
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment' });
      res.end('a,b\n1,2\n');
    } else if (p === '/vuoto.csv') { res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Length': '0' }); res.end();
    } else if (p === '/rimando') { res.writeHead(302, { Location: '/f/dopo-rimando.csv' }); res.end();
    } else if (p === '/lento.csv') { setTimeout(() => { res.writeHead(200, { 'Content-Type': 'text/csv' }); res.end('a\n'); }, 6000);
    } else if (p === '/scan_00777.txt') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Disposition': 'attachment' }); res.end('Bolletta luce Enel marzo 2026\n');
    } else { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<!doctype html><title>pagina</title><h1>pagina</h1>'); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { visti, porta: srv.address().port, base: `http://sito-pubblico.test:${srv.address().port}`, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}
const voci = async (shell) => ((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [];
const detti = async (app) => (await app.evaluate(() => globalThis.__chatFinta_calls || [])).at(-1).filter((m) => m.role === 'tool').map((m) => `${m.tool_call_id}: ${JSON.stringify(m.content).slice(0, 260)}`);

test('indirizzi strani', async ({ app, shell }) => {
  test.setTimeout(150_000);
  const s = await sito();
  const urls = [
    `${s.base}/f/ancora.csv#foglio2`,
    `${s.base}/f/con spazio.csv`,
    `${s.base}/f/accentò.csv`,
    `${s.base}/f/q.csv?nome='Atraxa'|x^y&b={1}`,
    `${s.base}/vuoto.csv`,
    `${s.base}/rimando`,
    `${s.base}/lento.csv`,
    `http://utente:segreta@sito-pubblico.test:${s.porta}/f/credenziali.csv`,
    `HTTP://SITO-PUBBLICO.TEST:${s.porta}/f/maiuscolo.csv`,
  ];
  try {
    await modelloFinto(app, [
      { toolCalls: [dichiaraWeb, ...urls.map((url, i) => ({ id: `d${i}`, name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }))] },
      { text: 'Fatto tutto quanto.' },
    ]);
    const page = await home(app);
    const t0 = Date.now();
    await chiedi(page, `scaricami ${urls.join(' e ')}`);
    const fine = page.locator('.dash-bubble', { hasText: 'Fatto tutto quanto.' });
    for (let i = 0; i < 90; i++) {
      if (await confirmState(page).catch(() => null)) { console.log('CONFERMA', await confirmText(page).catch(() => '')); await clickConfirm(page, 'ok'); }
      if (await fine.count()) break;
      await page.waitForTimeout(1000);
    }
    console.log('durata', Date.now() - t0);
    console.log((await detti(app)).join('\n'));
    console.log((await voci(shell)).map((v) => `${v.state} ${v.filename} ${v.url}`).join('\n'));
    console.log(s.visti.join('\n'));
    await page.screenshot({ path: join(SHOTS, 'g11-strani.png') });
  } finally { await ripristina(app); await s.chiudi(); }
});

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
      await globalThis.SN_STORAGE.updateSettings({ models: { ...st.models, [C.ACTIONS.FILE_NAME]: 'gemma' }, downloads: { ...(st.downloads || {}), autoRename: true, nomeAutomatico: true, nomiSensati: true } });
      globalThis.SN_PROVIDERS.completeWithFallback = async () => ({ text: 'Bolletta luce Enel marzo 2026', model: 'x', provider: 'openrouter', usage: {} });
    });
    const page = await home(app);
    await chiedi(page, `scaricami ${url}`);
    await page.waitForTimeout(9000);
    console.log((await voci(shell)).map((v) => `${v.state} ${v.filename}`).join('\n'), readdirSync(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR)));
    await page.screenshot({ path: join(SHOTS, 'g11-auto.png') });
  } finally { await ripristina(app); await s.chiudi(); }
});

test('sito bloccato', async ({ app, shell }) => {
  test.setTimeout(100_000);
  const s = await sito();
  const url = `${s.base}/f/bloccato.csv`;
  try {
    await app.evaluate(async () => {
      const st = await globalThis.SN_STORAGE.getSettings();
      const sec = st.security || {};
      console.log(JSON.stringify(Object.keys(sec)));
      await globalThis.SN_STORAGE.updateSettings({ security: { ...sec, blockedSites: ['sito-pubblico.test'], blocklist: { ...(sec.blocklist || {}), custom: ['sito-pubblico.test'] } } });
    });
    await modelloFinto(app, [
      { toolCalls: [dichiaraWeb, { id: 'd0', name: 'SCARICA_FILE', arguments: JSON.stringify({ url }) }, { id: 'n0', name: 'NAVIGA', arguments: JSON.stringify({ url: `${s.base}/pagina` }) }] },
      { text: 'Fatto tutto quanto.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami ${url} e apri ${s.base}/pagina`);
    await page.waitForTimeout(9000);
    console.log((await detti(app)).join('\n'));
    console.log((await voci(shell)).map((v) => `${v.state} ${v.filename}`).join('\n'));
  } finally { await ripristina(app); await s.chiudi(); }
});
