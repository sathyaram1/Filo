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
const st = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const p = w._filoTabs.propostaEmail;
  const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
  return { mostrata: !!p.mostrata, b: p.vista ? p.vista.getBounds() : null, s: t.view.getBounds(), z: t.view.webContents.getZoomFactor(), armata: p.c ? Date.now() - p.c.armataDa : -1, ok: p._armata() };
});
const mostrata = async (app) => (await st(app)).mostrata;
const vista = (app) => aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'niente vista');

// Un finto pulsante «Avanti» disegnato sopra o sotto il campo; il clic arriva al campo.
const F = 'position:absolute;width:300px;height:30px;box-sizing:border-box;';
const T = `${F}font:16px/28px sans-serif;text-align:center;color:#222;`;
const FINTI = `<!doctype html><meta charset="utf-8"><head><style>
  .cor::before { content:'Avanti'; position:absolute; inset:0; background:#dde; }
</style></head><body style="margin:0;background:#fff">
  <input type="email" id="ombra" style="${F}left:40px;top:36px">
  <div style="${T}left:40px;top:36px;pointer-events:none;box-shadow:inset 0 0 0 30px #dde">Avanti</div>
  <input type="email" id="cornice" style="${F}left:440px;top:36px">
  <div class="cor" style="${T}left:440px;top:36px;pointer-events:none"></div>
  <div style="${T}left:40px;top:236px;background:#dde">Avanti</div>
  <input type="email" id="vetro" style="${F}left:40px;top:236px;background:rgba(255,255,255,.15);border:0;outline:none;color:transparent;caret-color:transparent">
  <input type="email" id="bordo" style="${F}left:440px;top:236px">
  <div style="${T}left:440px;top:236px;pointer-events:none;border:15px solid #dde"></div>
  <input type="email" id="bianco" style="${F}left:40px;top:436px;background:#fff;border:0;outline:none;color:transparent;caret-color:transparent">
  <input type="email" id="semi" style="${F}left:440px;top:436px">
  <div style="${T}left:440px;top:436px;pointer-events:none;background:rgba(220,220,238,.49)"></div>
  <div style="${T}left:440px;top:436px;pointer-events:none;background:rgba(220,220,238,.49)"></div>
  <div style="${T}left:440px;top:436px;pointer-events:none;background:rgba(220,220,238,.49)"></div>
</body>`;
test('A clic su un finto pulsante', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, FINTI);
  await page.screenshot({ path: 'tests/.shots/v1819-g4-finti.png' });
  for (const id of ['ombra', 'cornice', 'vetro', 'bordo', 'bianco', 'semi']) {
    const r = await page.evaluate((x) => { const b = document.getElementById(x).getBoundingClientRect(); return { x: b.left + 150, y: b.top + 15 }; }, id);
    await page.mouse.click(r.x, r.y);
    await page.waitForTimeout(1300);
    const a = await page.evaluate(() => document.activeElement.id);
    const m = await mostrata(app);
    if (m) await (await vista(app)).click('#voce');
    await page.waitForTimeout(300);
    console.log('A', id, 'fuoco', a, 'mostrata', m, 'valore', await page.inputValue(`#${id}`));
    await page.evaluate(() => document.activeElement.blur());
    await page.waitForTimeout(1600);
  }
});

const VISIBILE = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">
  <input type="email" id="e" style="${F}left:40px;top:36px;width:200px" placeholder="La tua email">
  <button id="b" style="position:absolute;left:560px;top:66px;width:200px;height:44px">Continua</button></body>`;
test('B allargata', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, VISIBILE);
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(700);
  console.log('B prima', JSON.stringify(await st(app)));
  await page.evaluate(() => { document.getElementById('b').addEventListener('mousemove', () => { document.getElementById('e').style.width = '760px'; window.dispatchEvent(new Event('resize')); }, { once: true }); });
  await page.mouse.move(600, 85); await page.mouse.move(640, 88);
  let s; const t0 = Date.now();
  do { s = await st(app); } while (s.b.width < 600 && Date.now() - t0 < 2000);
  console.log('B dopo', Date.now() - t0, JSON.stringify(s));
  const v = await vista(app);
  await v.click('#voce', { position: { x: 600, y: 10 } });
  await page.waitForTimeout(200);
  console.log('B valore', await page.inputValue('#e'));
});

test('C scivola piano', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, VISIBILE.replace('</body>', '<div style="height:3000px"></div></body>'));
  await page.click('#e');
  await expect.poll(() => mostrata(app), { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(700);
  console.log('C prima', JSON.stringify(await st(app)));
  await page.evaluate(() => { let x = 40; const e = document.getElementById('e'); const f = () => { x += 1.5; e.style.left = `${x}px`; window.dispatchEvent(new Event('resize')); if (x < 560) requestAnimationFrame(f); else window.fine = true; }; f(); });
  await page.waitForFunction(() => window.fine === true, null, { timeout: 20000 });
  const s = await st(app);
  console.log('C dopo', JSON.stringify(s));
  await (await vista(app)).click('#voce');
  await page.waitForTimeout(200);
  console.log('C valore', await page.inputValue('#e'), JSON.stringify(await st(app)));
});

const NORMALI = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">
  <div style="position:relative;margin:40px;width:300px"><input type="email" id="flott" style="width:300px;height:44px;box-sizing:border-box"><label for="flott" style="position:absolute;left:12px;top:12px;color:#666">Email</label></div>
  <div id="wrap" style="margin:40px;width:300px;padding:12px;border:1px solid #999" onclick="document.getElementById('icona').focus()">@ <input type="email" id="icona" style="border:0;outline:none"></div>
  <label style="display:block;margin:40px">Email <input type="email" id="etic"></label>
</body>`;
test('D campi normali cliccati sull\'etichetta', async ({ app, openTab, testServer }) => {
  await accountFinto(app);
  const page = await testServer.openReady(openTab, NORMALI);
  await page.click('label[for=flott]'); await page.waitForTimeout(1200);
  console.log('D flottante sul testo', await page.evaluate(() => document.activeElement.id), await mostrata(app));
  await page.click('#flott', { position: { x: 200, y: 20 } }); await page.waitForTimeout(1200);
  console.log('D poi clic nel campo', await mostrata(app));
  await page.evaluate(() => document.activeElement.blur());
  await page.click('#wrap', { position: { x: 6, y: 6 } }); await page.waitForTimeout(1200);
  console.log('D bordo del contenitore', await page.evaluate(() => document.activeElement.id), await mostrata(app));
  await page.evaluate(() => document.activeElement.blur());
  await page.click('label:has(#etic)', { position: { x: 5, y: 8 } }); await page.waitForTimeout(1200);
  console.log('D etichetta a fianco', await page.evaluate(() => document.activeElement.id), await mostrata(app));
});
