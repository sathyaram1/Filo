import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmText } from '../../helpers/confirm.mjs';

async function sito(pagine = {}) {
  const chiesti = [];
  const srv = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname !== '/favicon.ico') chiesti.push(req.url);
    if (/\.(csv|txt)$/.test(u.pathname)) {
      res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="${u.pathname.split('/').pop()}"` });
      res.end('1 Sol Ring\n');
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Mazzo</title><h1>Mazzo</h1>${pagine[u.pathname] || ''}`);
    }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { base: `http://sito-pubblico.test:${srv.address().port}`, chiesti, chiudi: async () => { srv.closeAllConnections?.(); await new Promise((r) => srv.close(r)); } };
}
const voci = async (shell) => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).map((v) => `${v.filename}:${v.state}`);
const ascolta = (m, s) => console.log(`## ${m}:`, typeof s === 'string' ? s : JSON.stringify(s, null, 1));
const ultimo = async (app) => {
  const c = await chiamateAlModello(app);
  const m = c[c.length - 1] || [];
  return m.filter((x) => x.role === 'tool').map((x) => String(typeof x.content === 'string' ? x.content : JSON.stringify(x.content)).slice(0, 900));
};

const FIRMA = '/export/mazzo.csv?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=ASIAQ3EGR7EXAMPLE12%2F20260301%2Feu-west-1%2Fs3%2Faws4_request&X-Amz-Date=20260301T101233Z&X-Amz-Expires=300&X-Amz-Security-Token=IQoJb3JpZ2luX2VjEJv%2F%2F%2F%2F%2F%2F%2F%2F%2F%2FwEaCXVzLWVhc3QtMSJHMEUCIQDabcdefghijklmnop1234567890&X-Amz-Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7';
for (const [nome, coda] of [['firmato', FIRMA], ['semplice', '/export/mazzo.csv'], ['token', '/d/mazzo.csv?token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U']]) {
  test(`E1 link di esportazione su un altro sito, ${nome}`, async ({ app, shell, openTab }) => {
    test.setTimeout(90_000);
    const altro = await sito();
    const s = await sito({ '/decks/1': `<p>Mazzo di Mario</p><a id="e" href="${altro.base}${coda}">Export CSV</a>` });
    const url = `${s.base}/decks/1`;
    try {
      const scheda = await openTab(url);
      await expect(scheda.locator('#e')).toBeVisible({ timeout: 15000 });
      await modelloFinto(app, [
        { toolCalls: [{ id: 'l1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) }] },
        { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Export CSV' }) }] },
        { text: 'Finito qui.' },
      ]);
      const page = await home(app);
      await chiedi(page, 'scaricami l\'export csv del mazzo che ho aperto');
      const b = page.locator('.dash-action-btn-primary').first();
      const fine = page.locator('.dash-bubble', { hasText: 'Finito qui.' });
      await expect(b.or(fine).first()).toBeVisible({ timeout: 30000 });
      ascolta('bottone', await b.isVisible().catch(() => false) ? await b.innerText() : 'nessuno');
      if (await b.isVisible().catch(() => false)) {
        await page.screenshot({ path: `tests/.shots/g8-${nome}.png` });
        await b.click();
        await page.waitForTimeout(1500);
        if (await page.locator(CONFIRM_HOST).count()) { ascolta('domanda', await confirmText(page)); await page.screenshot({ path: `tests/.shots/g8-${nome}-dom.png` }); }
      }
      await page.waitForTimeout(3000);
      ascolta('modello', await ultimo(app));
      ascolta('download', await voci(shell));
      ascolta('altro sito', altro.chiesti);
    } finally { await ripristina(app); await s.chiudi(); await altro.chiudi(); }
  });
}

test('E2 conservativo: la domanda col link altrove, il sì scarica e il modello lo sa; col link rigenerato intanto', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const altro = await sito();
  const s = await sito({ '/decks/1': `<a id="e" href="${altro.base}/a/mazzo.csv">Export CSV</a>`,
    '/decks/2': `<a id="e" href="">Export CSV</a><script>let n=0;const f=()=>{document.getElementById('e').href='${altro.base}/a/mazzo2.csv?t='+(++n)};f();setInterval(f,700)</script>` });
  try {
    for (const n of [1, 2]) {
      const url = `${s.base}/decks/${n}`;
      const scheda = await openTab(url);
      await expect(scheda.locator('#e')).toBeVisible({ timeout: 15000 });
      await modelloFinto(app, [
        { toolCalls: [{ id: 'l1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url }) }] },
        { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url, pulsante: 'Export CSV' }) }] },
        { text: `Finito ${n}.` },
      ]);
      await livelloAutonomia(app, 'conservativo');
      const page = await home(app);
      await chiedi(page, 'scaricami l\'export csv del mazzo che ho aperto');
      const b = page.locator('.dash-action-btn-primary').last();
      await expect(b).toBeVisible({ timeout: 30000 });
      await b.click();
      await page.waitForTimeout(1500);
      if (await page.locator(CONFIRM_HOST).count()) {
        ascolta('domanda', await confirmText(page));
        await page.screenshot({ path: `tests/.shots/g8-cons-${n}.png` });
        await page.locator(CONFIRM_HOST).locator('button').last().click().catch((e) => ascolta('clic', String(e)));
      }
      await page.waitForTimeout(6000);
      await page.screenshot({ path: `tests/.shots/g8-cons-${n}-dopo.png` });
      ascolta('modello', await ultimo(app));
      ascolta('download', await voci(shell));
      ascolta('altro sito', altro.chiesti);
      ascolta('chat', (await page.locator('#messages, .dash-messages').first().innerText().catch(() => '')).slice(-600));
      await ripristina(app);
      await page.locator('#input').press('Control+n').catch(() => {});
    }
  } finally { await ripristina(app); await s.chiudi(); await altro.chiudi(); }
});

test('E3 due file uno dopo l\'altro da indirizzi, a Normale dopo una lettura; poi un sito che l\'utente chiede', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const s = await sito({ '/m': '<p>ciao</p>' });
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${s.base}/uno.csv` }) }] },
      { toolCalls: [{ id: 'd2', name: 'SCARICA_FILE', arguments: JSON.stringify({ url: `${s.base}/due.csv` }) }] },
      { toolCalls: [{ id: 'd3', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://www.wikipedia.org' }) }] },
      { text: 'Finito.' },
    ]);
    const page = await home(app);
    await chiedi(page, `scaricami ${s.base}/uno.csv e ${s.base}/due.csv, poi apri wikipedia`);
    await page.waitForTimeout(12000);
    ascolta('modello', await ultimo(app));
    ascolta('download', await voci(shell));
    await page.screenshot({ path: 'tests/.shots/g8-due.png' });
  } finally { await ripristina(app); await s.chiudi(); }
});
