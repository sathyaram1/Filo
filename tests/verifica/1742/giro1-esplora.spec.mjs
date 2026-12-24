// Esplorazione, si cancella.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

let server; let visti = []; let attesa = 0; let ritiri = 0;
const json = (res, s, c) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(c)); };
test.beforeAll(async () => {
  server = createServer((req, res) => {
    let g = ''; req.on('data', (c) => { g += c; });
    req.on('end', () => {
      const u = req.url.split('?')[0];
      if (u === '/accounts:signUp') return json(res, 200, { idToken: 'a', refreshToken: 'r', expiresIn: '3600', localId: 'u' });
      if (u === '/token') return json(res, 200, { id_token: 'a', refresh_token: 'r', expires_in: '3600', user_id: 'u' });
      const d = JSON.parse(g || '{}').data || {};
      visti.push({ u, len: String(d.text || '').length });
      if (u === '/feedbackRitira') { ritiri++; return json(res, 200, { result: { ok: true, stato: 'ritirata' } }); }
      if (u !== '/feedbackSubmit') return json(res, 404, {});
      const r = d.text && d.text.length > 10000 ? { ok: false, reason: 'campo_troppo_lungo', campo: 'text' } : { ok: true, stato: 'in_coda', id: d.id, num: 77 };
      setTimeout(() => json(res, 200, { result: r }), attesa);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = `http://127.0.0.1:${server.address().port}`;
  process.env.FILO_FUNCTIONS_BASE = b; process.env.FILO_IDENTITY_ENDPOINT = `${b}/accounts:signUp`; process.env.FILO_SECURE_TOKEN_ENDPOINT = `${b}/token`;
});
test.afterAll(async () => { await new Promise((r) => server.close(r)); });
test.beforeEach(() => { visti = []; attesa = 0; ritiri = 0; });

async function manda(page, testo) {
  await expect.poll(() => page.evaluate(() => typeof window.SN_FEEDBACK_UI?.open)).toBe('function');
  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await page.locator('.sn-fb-text').fill(testo);
  await page.locator('.sn-fb-send').click();
}

test('lungo, html, emoji', async ({ openTab }) => {
  const p = await openTab('filo://board/board.html');
  await manda(p, 'x'.repeat(9000));
  await p.waitForTimeout(6000);
  console.log('9000 caratteri ->', visti.map((v) => v.len), await p.locator('.sn-fb-status').allTextContents(), await p.locator('#bdMie .bd-mia-stato').allTextContents());
  await p.screenshot({ path: 'tests/.shots/es-lungo.png' });
  await p.keyboard.press('Escape');
});

test('html ed emoji, e ritiro mentre parte', async ({ openTab }) => {
  attesa = 4000;
  const p = await openTab('filo://board/board.html');
  await manda(p, '<img src=x onerror="window.__xss=1"> 😀👩‍👩‍👧 ciao');
  await expect(p.locator('#bdMie .bd-mia')).toHaveCount(1, { timeout: 10_000 });
  const r = p.locator('#bdMie .bd-mia').first();
  await expect.poll(() => visti.length, { timeout: 15_000 }).toBeGreaterThan(0);
  console.log('stato in volo', await r.locator('.bd-mia-stato').textContent());
  await r.locator('.bd-mia-testa').click();
  await r.locator('.bd-mia-ritira').dblclick();
  console.log('dopo doppio clic', await r.locator('.bd-mia-ritira').textContent(), 'ritiri', ritiri);
  await r.locator('.bd-mia-ritira').click();
  await p.waitForTimeout(200);
  console.log('in volo', await r.locator('.bd-mia-ritira').textContent());
  await expect(r.locator('.bd-mia-stato')).toHaveText('ritirata', { timeout: 15_000 });
  console.log('ritiri', ritiri, 'xss', await p.evaluate(() => window.__xss), await r.locator('.bd-mia-titolo').textContent());
  await p.waitForTimeout(1500);
  console.log('stato finale', await r.locator('.bd-mia-stato').textContent());
});
