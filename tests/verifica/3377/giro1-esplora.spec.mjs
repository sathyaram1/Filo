import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { statoDi, scrivi } from '../../helpers/riquadri.mjs';

const campi = (app) => app.evaluate(async () => {
  const rq = process.mainModule.require;
  return (await rq(rq('node:path').join(process.cwd(), 'src/main/services/testoDeiCampi.js')).stato()).campi;
});

for (const [nome, impostazioni, attesi] of [
  ['qualunque', {}, 1],
  ['delicata dell\'utente', { security: { pagineDelicate: { siti: ['sito-pubblico.test'] } } }, 0],
  ['spenta', { blocklist: ['sito-pubblico.test'] }, 0],
]) {
  test(`riquadro di un altro sito dentro una pagina ${nome}`, async ({ app, openTab, testServer }) => {
    await app.evaluate(async (_e, s) => { await globalThis.SN_STORAGE.updateSettings(s); }, impostazioni);
    const interno = testServer.html('<!doctype html><body><textarea name="t" style="width:300px;height:60px"></textarea></body>');
    const dentro = testServer.html(`<!doctype html><body style="margin:0"><textarea name="commento" style="width:300px;height:80px"></textarea><iframe src="${interno}"></iframe></body>`);
    const page = await openTab(testServer.html(`<!doctype html><body><iframe src="${dentro}" style="width:400px;height:300px"></iframe></body>`, { pubblico: true }));
    const f = () => page.frames().find((x) => x.url() === dentro);
    await expect.poll(() => Boolean(f())).toBe(true);
    await f().locator('textarea').click();
    await page.keyboard.type('il mio conto');
    await page.waitForTimeout(3000);
    expect(await campi(app)).toBe(attesi);
  });
}

test('mentre scrivi in un riquadro di Filo il testo torna e le battute restano lì', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:20px">
    <textarea id="su" style="width:400px;height:60px">un comento con erori</textarea><div id="posto"></div>
    <script>setTimeout(() => { document.getElementById('posto').innerHTML = '<textarea name="commento" style="width:400px;height:80px"></textarea>'; }, 6000);</script></body>`);
  await page.locator('[name=commento]').click({ timeout: 12000 });
  await page.keyboard.type('commento salvato');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.locator('#su').evaluate((el) => el.select());
  await page.locator('#su').click({ button: 'right' });
  await menuDi(page).locator('.sn-menu .sn-menu-item', { hasText: 'Modifica' }).click();
  await expect.poll(() => statoDi(app, page, '.sn-editbox')).not.toBeNull();
  const campo = await app.evaluate(() => null) || '.sn-editbox textarea, .sn-editbox input[type=text], .sn-editbox [contenteditable]';
  const dove = await scrivi(app, page, campo, 'primo ');
  await expect.poll(() => page.locator('[name=commento]').inputValue({ timeout: 500 }).catch(() => ''), { timeout: 12000 }).toBe('commento salvato');
  await dove.keyboard.type('secondo');
  const s = await statoDi(app, page, campo);
  console.log('RIQUADRO', JSON.stringify({ v: s.valore, t: s.testo.slice(0, 80), su: await page.locator('#su').inputValue(), c: await page.locator('[name=commento]').inputValue() }));
  expect(`${s.valore}${s.testo}`).toContain('primo secondo');
});

test('una risposta inviata senza modulo, con la casella che sparisce, non torna alla riapertura', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<!doctype html><body style="padding:24px"><p>Carla: porto io il dolce, qualcuno è allergico alle noci?</p>
    <button id="r">Rispondi</button><script>
    document.getElementById('r').addEventListener('click', () => {
      const b = document.createElement('div'); b.innerHTML = '<textarea name="risposta" style="width:400px;height:60px"></textarea><button type="button" id="i">Invia</button>';
      document.body.append(b); b.firstChild.focus();
      b.querySelector('#i').addEventListener('click', () => { b.remove(); });
    });</script></body>`);
  await page.locator('#r').click();
  await page.keyboard.type('nessuno');
  await expect.poll(() => campi(app), { timeout: 8000 }).toBe(1);
  await page.locator('#i').click();
  await page.waitForTimeout(3000);
  const rimasti = await campi(app);
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.locator('#r').click();
  await page.waitForTimeout(1200);
  console.log('INVIATA', rimasti, await page.locator('textarea').inputValue());
  expect(await page.locator('textarea').inputValue()).toBe('');
});
