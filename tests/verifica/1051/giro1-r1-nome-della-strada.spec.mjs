// Verifica #1051, giro 1, rilievo 1: le strade rimaste verso Gestione nominano la posta tolta. L'icona della barra si
// chiama «Feedback» e apre una scheda «Gestione»; /help dell'owner promette «la posta delle segnalazioni».

import { test, expect } from '../../fixtures/electron.mjs';
import { premiNellaBarra, barraPage, comandaBarra, pannelloFermo } from '../../helpers/barra.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';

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

test('r1 l\'icona della barra ha lo stesso nome della scheda che apre', async ({ app, shell }) => {
  await daOwner(app);
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const ico = barra.locator('#nav .ico[data-id="feedbackApp"]');
  if (!(await ico.count())) await barra.locator('#nav [data-altro]').click();
  const nomeIcona = await ico.getAttribute('aria-label');
  await comandaBarra(app, 'chiudi');
  await premiNellaBarra(app, 'feedbackApp');
  await expect.poll(() => app.windows().some((w) => w.url().startsWith(GESTIONE)), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim()).join('|')),
    { timeout: 10_000 }).toMatch(/Gestione/);
  expect(nomeIcona, 'l\'icona porta a Gestione ma si chiama in un altro modo').toBe('Gestione');
});

test('r1 /help dell\'owner non promette la posta tolta', async ({ openTab }) => {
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
  await expect(home.getByText('/feedback —', { exact: false }).first()).toBeVisible({ timeout: 10_000 });
  const riga = await home.getByText('/feedback —', { exact: false }).first().innerText();
  const testo = riga.split('\n').find((l) => l.includes('/feedback —')) || riga;
  expect(testo, 'la riga di /feedback nomina la pagina tolta').not.toMatch(/posta/i);
});
