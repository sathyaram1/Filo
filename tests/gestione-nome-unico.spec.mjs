// #1051.1 — tolta la posta dei feedback, ogni strada che apre Gestione la chiama Gestione: l'icona della barra (e del
// tasto destro) e la riga di /feedback in /help. La regola sul codice: tests/unit/superficiSoloOwner.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { premiNellaBarra, barraPage, comandaBarra, pannelloFermo } from './helpers/barra.mjs';
import { GESTIONE } from './helpers/gestione.mjs';

async function daOwner(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    M._cache[k].exports.isAdmin = () => true;
    for (const w of BrowserWindow.getAllWindows()) {
      w.webContents.send('filo:broadcast', { type: 'auth_changed', profile: { name: 'Owner', email: 'owner@prova.test' }, isAdmin: true });
    }
  });
}

test('l\'icona della barra si chiama come la scheda che apre: Gestione', async ({ app, shell }) => {
  await daOwner(app);
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const ico = barra.locator('#nav .ico[data-id="feedbackApp"]');
  if (!(await ico.count())) await barra.locator('#nav [data-altro]').click();
  await expect(ico).toHaveAttribute('aria-label', 'Gestione');
  await comandaBarra(app, 'chiudi');
  await premiNellaBarra(app, 'feedbackApp');
  await expect.poll(() => app.windows().some((w) => w.url().startsWith(GESTIONE)), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim()).join('|')),
    { timeout: 10_000 }).toMatch(/Gestione/);
});

test('/help dell\'owner dice che /feedback apre Gestione', async ({ openTab }) => {
  const home = await openTab('filo://newtab/');
  await home.waitForFunction(() => !!window.SN_DASH_COMANDI);
  await home.evaluate(() => {
    const C = window.SN_DASH_COMANDI;
    const imposta = C.setOwner;
    C.setOwner = () => imposta(true);
    imposta(true);
  });
  const input = home.locator('#dashInput, #input, textarea').first();
  await input.fill('/help');
  await input.press('Enter');
  const riga = home.getByText('/feedback —', { exact: false }).first();
  await expect(riga).toBeVisible({ timeout: 10_000 });
  const testo = (await riga.innerText()).split('\n').find((l) => l.includes('/feedback —')) || '';
  expect(testo).toContain('Gestione');
  expect(testo).not.toMatch(/posta/i);
});
