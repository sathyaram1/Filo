// Verifica #1982, giro 1, rilievo 1: col cursore nel campo della finestrella di accesso («Accedi con Google»), i tasti
// della tastiera su schermo devono scrivere lì, non nella scheda dietro.

import { test, expect } from '../../fixtures/electron.mjs';
import { serviSiti } from '../../helpers/reteChiusa.mjs';

const GOOGLE = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=1&redirect_uri=x';

async function paginaTastiera(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => { try { return w.url().startsWith('filo://tastiera/'); } catch (_) { return false; } }) || null; return !!p; },
    { timeout: 15_000 }).toBe(true);
  await p.waitForFunction(() => document.querySelectorAll('.tasto').length > 30, null, { timeout: 10_000 });
  return p;
}

test('r1 col cursore nel campo della finestrella di accesso, i tasti scrivono lì', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await serviSiti(app, { 'accounts.google.com/o/oauth2/v2/auth': '<title>Accedi</title><input id="email">' }, { schemi: ['https'] });
  await app.evaluate(() => { globalThis.SN_SAFEBROWSE.setProviders({ gsb: null, rdap: null, ct: null, sandbox: null, llm: null }); });
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require;
    globalThis.__tastiera = rq(rq('node:path').join(a.getAppPath(), 'src', 'main', 'tastieraSchermo.js'));
  });
  const page = await testServer.openReady(openTab, `<button id="b" style="width:220px;height:60px"
    onclick="window.open('${GOOGLE}','login','width=420,height=520')">Accedi con Google</button><input id="q">`);
  await page.click('#b');
  let pop = null;
  await expect.poll(() => {
    pop = app.windows().find((w) => { try { return w.url().startsWith('https://accounts.google.com'); } catch (_) { return false; } }) || null;
    return !!pop;
  }, { timeout: 10_000 }).toBe(true);
  await pop.waitForSelector('#email');
  await pop.locator('#email').focus();
  await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    await globalThis.__tastiera.comanda(w, { aperta: true, via: 'scorciatoia' });
  });
  const tastiera = await paginaTastiera(app);
  for (const k of ['c', 'i', 'a', 'o']) {
    const t = tastiera.locator(`.tasto[data-k="${k}"]`).first();
    await t.dispatchEvent('pointerdown', { button: 0, pointerId: 1 });
    await t.dispatchEvent('pointerup', { button: 0, pointerId: 1 });
  }
  await expect.poll(() => pop.locator('#email').inputValue()).toBe('ciao');
});
