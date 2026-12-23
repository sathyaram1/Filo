import http from 'node:http';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';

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
const vista = (app) => aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'niente vista');

test('E clic prima che la pagina finisca di caricare', async ({ app, openTab }) => {
  await accountFinto(app);
  const srv = http.createServer((q, r) => {
    if (q.url.startsWith('/lento')) { setTimeout(() => { r.setHeader('content-type', 'text/javascript'); r.end('window.lento=1'); }, 6000); return; }
    r.setHeader('content-type', 'text/html');
    r.end('<!doctype html><body style="margin:40px"><input type="email" id="e" style="width:300px;height:30px"><p>x</p><script src="/lento.js"></script></body>');
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const apri = openTab(url).catch((e) => { console.log('E openTab', String(e).slice(0, 200)); return null; });
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => { try { return w.url() === url; } catch { return false; } }); return !!page; }, { timeout: 10000 }).toBe(true);
  await page.waitForSelector('#e', { timeout: 5000 });
  await page.waitForTimeout(500);
  console.log('E stato', await page.evaluate(() => document.readyState));
  await page.mouse.click(150, 55);
  await page.waitForTimeout(1200);
  console.log('E durante', await page.evaluate(() => [document.readyState, document.activeElement.id]), await mostrata(app));
  await page.waitForTimeout(6500);
  console.log('E dopo', await page.evaluate(() => [document.readyState, document.activeElement.id]), await mostrata(app));
  await apri; srv.close();
});

test('H spostato e coperto dopo il clic', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, `<!doctype html><body style="margin:0"><input type="email" id="e" style="position:absolute;left:40px;top:36px;width:240px;height:30px">
   <button style="position:absolute;left:600px;top:366px;width:240px;height:44px">Accetta</button>
   <div id="v" style="display:none;position:absolute;left:600px;top:334px;width:240px;height:30px;pointer-events:none;box-shadow:inset 0 0 0 30px #fff"></div></body>`);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await page.evaluate(() => { const e = document.getElementById('e'); e.style.left = '600px'; e.style.top = '334px'; document.getElementById('v').style.display = 'block'; });
  await page.waitForTimeout(1200);
  console.log('H', await mostrata(app));
  await (await vista(app)).click('#voce'); await page.waitForTimeout(200);
  console.log('H valore', await page.inputValue('#e'));
});

const LOGIN = `<!doctype html><meta charset="utf-8"><body style="margin:40px;font:16px sans-serif">
  <label style="display:block;width:300px;border:1px solid #999;border-radius:6px;padding:6px 12px"><span style="display:block;font-size:12px;color:#666">Email</span><input type="email" id="e" style="width:100%;border:0;outline:none;font-size:16px"></label>
</body>`;
test('I etichetta che fa da riquadro', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, LOGIN);
  await page.screenshot({ path: 'tests/.shots/v1819-g4-etichetta.png' });
  await page.click('span'); await page.waitForTimeout(1200);
  console.log('I', await page.evaluate(() => document.activeElement.id), await mostrata(app));
});
