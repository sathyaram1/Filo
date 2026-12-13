// Verifica #1051, giro 1: la vecchia posta dei feedback è tolta; le strade che la aprivano arrivano a Gestione, mai a
// una pagina vuota. Icona della barra (owner), collegamento interno, scheda col vecchio indirizzo e il suo nome.

import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { premiNellaBarra } from '../../helpers/barra.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';

const SHOTS = 'tests/.shots';

async function finestraSu(app, prefisso, tetto = 15_000) {
  let w = null;
  await expect.poll(() => Boolean(w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } })),
    { message: `nessuna pagina su ${prefisso}`, timeout: tetto }).toBe(true);
  return w;
}

test('l\'icona Feedback della barra, per l\'owner, apre Gestione sui feedback', async ({ app }) => {
  await app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const k = Object.keys(M._cache).find((x) => /auth[\\/]google-auth\.js$/.test(x));
    M._cache[k].exports.isAdmin = () => true;
  });
  await premiNellaBarra(app, 'feedbackApp');
  const page = await finestraSu(app, GESTIONE);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('.mg-sezione--active[data-sezione="feedback"]')).toBeVisible({ timeout: 10_000 });
  expect(app.windows().some((w) => w.url().startsWith('filo://feedback/'))).toBe(false);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/v1051-icona-gestione.png` }).catch(() => {});
});

test('un collegamento al vecchio indirizzo, cliccato in una pagina di Filo, porta a Gestione e la scheda si chiama Gestione', async ({ app, shell, openTab }) => {
  const bacheca = await openTab('filo://board/board.html');
  await bacheca.evaluate(() => {
    const a = document.createElement('a');
    a.id = 'vecchio'; a.href = 'filo://feedback/'; a.textContent = 'posta';
    document.body.prepend(a);
  });
  await bacheca.locator('#vecchio').click();
  const page = await finestraSu(app, GESTIONE);
  await page.waitForLoadState('domcontentloaded');
  // Chi non è owner trova il riquadro che lo dice e il collegamento alle sue segnalazioni, non una pagina bianca.
  await expect(page.locator('#mgBanner')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#mgMie')).toBeVisible();
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/v1051-banner-chiaro.png` }).catch(() => {});
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.screenshot({ path: `${SHOTS}/v1051-banner-scuro.png` }).catch(() => {});
  await expect.poll(() => shell.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim()).join('|')),
    { timeout: 10_000 }).toMatch(/Gestione/);
  const nomi = await shell.evaluate(() => [...document.querySelectorAll('.tab')].map((t) => t.textContent.trim()));
  expect(nomi.some((n) => /^Feedback$|feedback\.html/.test(n))).toBe(false);
});
