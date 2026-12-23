import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmText, clickConfirm, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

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
  return m.filter((x) => x.role === 'tool').map((x) => String(typeof x.content === 'string' ? x.content : JSON.stringify(x.content)).slice(-500));
};

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
const VARIANTI = {
  s3: '/export/mazzo.csv?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=ASIAQ3EGR7EXAMPLE12%2F20260301%2Feu-west-1%2Fs3%2Faws4_request&X-Amz-Date=20260301T101233Z&X-Amz-Expires=300&X-Amz-Signature=5d672d79c15b13162d9279b0855cfba6789a8edb4c82c400e06b5924a6f2b5d7',
  supabase: `/storage/v1/object/sign/exports/mazzo.csv?token=${JWT}`,
  firebase: '/v0/b/x.appspot.com/o/mazzo.csv?alt=media&token=3f2c1a7b-9d4e-4b6a-8c1f-2e5d7a9b0c3d',
  azure: '/exports/mazzo.csv?sv=2022-11-02&se=2026-03-01T10%3A12%3A33Z&sr=b&sp=r&sig=q8Zb%2F1kY7uJr2pXw9vTn4sLm6hGd3fCe5aBiOoPQRsU%3D',
  cloudfront: '/exports/mazzo.csv?Expires=1772356353&Signature=q8Zb1kY7uJr2pXw9vTn4sLm6hGd3fCe5aBiOoPQRsUq8Zb1kY7uJr2pXw9vTn4sLm6hGd3fCe5aBiOoPQRsU~&Key-Pair-Id=K2JCJMDEHXQW5F',
  semplice: '/export/mazzo.csv',
};
for (const letta of [true, false]) {
  test(`E1 link di esportazione su un altro sito, pagina ${letta ? 'letta' : 'non letta'} prima`, async ({ app, shell, openTab }) => {
    test.setTimeout(240_000);
    const altro = await sito();
    const pagine = {};
    for (const [k, v] of Object.entries(VARIANTI)) pagine[`/decks/${k}`] = `<p>Mazzo di Mario</p><a id="e" href="${altro.base}${v}">Export CSV</a>`;
    const s = await sito(pagine);
    try {
      for (const k of Object.keys(VARIANTI)) {
        const url = `${s.base}/decks/${k}`;
        const scheda = await openTab(url);
        await expect(scheda.locator('#e')).toBeVisible({ timeout: 15000 });
        const esegui = (a, c = {}) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, c]);
        let contesto = [];
        if (letta) {
          const l = { type: 'LEGGI_PAGINA', url };
          const r = await esegui(l);
          contesto = [{ ...l, _output: r.output }];
        }
        const a = { type: 'SCARICA_FILE', url, pulsante: 'Export CSV' };
        const r1 = await esegui(a, { contesto });
        ascolta(`${k} letta=${letta}`, `eseguito=${r1.executed} chiede=${r1.needsConfirm} blocco=${r1.output && r1.output.blocked} ${r1.output ? r1.output.reason || r1.output.causa || '' : ''}`);
        if (r1.needsConfirm) { const r2 = await esegui(a, { contesto, confirmed: true }); ascolta(`${k} col sì`, `eseguito=${r2.executed} blocco=${r2.output && r2.output.blocked}`); }
      }
      await shell.waitForTimeout(1500);
      ascolta('download', await voci(shell));
    } finally { await s.chiudi(); await altro.chiudi(); }
  });
}

test('E1b lo stesso link, cliccato dall\'utente', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  const altro = await sito();
  const s = await sito({ '/decks/1': `<a id="e" href="${altro.base}${VARIANTI.supabase}">Export CSV</a>` });
  try {
    const scheda = await openTab(`${s.base}/decks/1`);
    await scheda.locator('#e').click();
    await shell.waitForTimeout(3000);
    ascolta('clic utente', await voci(shell));
  } finally { await s.chiudi(); await altro.chiudi(); }
});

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
      await chiedi(page, `scaricami l'export csv del mazzo ${n} che ho aperto`);
      const b = page.locator('.dash-action-btn-primary').last();
      await expect(b).toBeVisible({ timeout: 30000 });
      await b.click();
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10000 });
      await scrollConfirmToEnd(page).catch(() => {});
      await page.waitForTimeout(1500);
      await clickConfirm(page, 'ok');
      await page.waitForTimeout(6000);
      await page.screenshot({ path: `tests/.shots/g8-cons-${n}-dopo.png` });
      ascolta('modello', await ultimo(app));
      ascolta('download', await voci(shell));
      ascolta('altro sito', altro.chiesti);
      await ripristina(app);
    }
  } finally { await ripristina(app); await s.chiudi(); await altro.chiudi(); }
});

test('E3 due file uno dopo l\'altro da indirizzi, a Normale; poi un sito che l\'utente chiede', async ({ app, shell }) => {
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
