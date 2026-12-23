// Verifica #1819, giro 4: un campo visibile cliccato dall'utente resta senza proposta se il clic arriva prima che la
// pagina abbia finito di caricare (r4), o se cade sulla sua etichetta dentro il riquadro del campo (r5).
import http from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';

const EMAIL = 'chi-usa-filo@example.com';
async function accountFinto(app) {
  await app.evaluate((_e, email) => {
    const M = process.getBuiltinModule('module');
    const ga = M._cache[Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x))].exports;
    ga.isSignedIn = () => true;
    ga.getProfile = () => ({ email, name: 'Chi Usa Filo', picture: '' });
  }, EMAIL);
}
const mostrata = (app) => app.evaluate(({ BrowserWindow }) => !!BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.propostaEmail.mostrata);

test('r4 clic nel campo mentre la pagina carica: a pagina pronta la proposta c\'è', async ({ app, openTab }) => {
  await accountFinto(app);
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/lento')) { setTimeout(() => { r.setHeader('content-type', 'text/javascript'); r.end(''); }, 4000); return; }
    r.setHeader('content-type', 'text/html');
    r.end('<!doctype html><body style="margin:40px"><input type="email" id="e" style="width:300px;height:30px"><p>x</p><script src="/lento.js"></script></body>');
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    const url = `http://127.0.0.1:${srv.address().port}/`;
    const aperta = openTab(url).catch(() => null);
    let page = null;
    await expect.poll(() => { page = app.windows().find((w) => { try { return w.url() === url; } catch (_) { return false; } }); return !!page; }, { timeout: 10_000 }).toBe(true);
    await page.waitForSelector('#e', { timeout: 5000 });
    await page.waitForTimeout(400);
    await page.mouse.click(150, 55);
    expect(await page.evaluate(() => document.readyState)).toBe('loading');
    await page.waitForLoadState('load', { timeout: 10_000 });
    await aperta;
    expect(await page.evaluate(() => document.activeElement.id)).toBe('e');
    await expect.poll(() => mostrata(app), { timeout: 5000 }).toBe(true);
  } finally { srv.close(); }
});

const ETICHETTE = `<!doctype html><meta charset="utf-8"><body style="margin:40px;font:16px sans-serif">
  <div style="position:relative;width:300px"><input type="email" id="flottante" style="width:300px;height:44px;box-sizing:border-box">
    <label for="flottante" id="scritta" style="position:absolute;left:12px;top:12px;color:#666">Email</label></div>
</body>`;

test('r5 clic sulla scritta «Email» dentro il campo: la proposta compare', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, ETICHETTE);
  await page.click('#scritta');
  expect(await page.evaluate(() => document.activeElement.id)).toBe('flottante');
  await expect.poll(() => mostrata(app), { timeout: 4000 }).toBe(true);
});
