// #1877 — La durata degli avvisi delle Preferenze vale in ogni pagina (anche Sicurezza), le durate proprie di Avanzate
// arrivano all'angolo della finestra e ai siti, e i minuti della suoneria scritti in Avanzate arrivano alla suoneria.
// Prima: in Sicurezza «Salvato» spariva dopo 1,5 s qualunque durata, e queste strade non avevano una prova.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PAGE = `<!doctype html><html><body style="margin:0;padding:24px;font:16px sans-serif;height:100vh">
  <a id="link" href="https://example.com/articolo">Un collegamento di prova</a>
</body></html>`;

async function notifiche(shell, n) {
  await shell.evaluate((v) => window.filoShell.message({ type: 'update_settings', settings: { notifications: v } }), n);
}
const notificheSalvate = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).notifications);

async function copiaUrl(page) {
  const menu = menuDi(page).locator('.sn-menu');
  for (let i = 0; i < 6; i++) {
    await page.locator('#link').click({ button: 'right', position: { x: 8, y: 8 } });
    const voce = menu.locator('button', { hasText: 'Copia URL' }).filter({ hasNotText: 'immagine' });
    try {
      await voce.first().waitFor({ state: 'visible', timeout: 1500 });
      await voce.first().click();
      await expect(menu).toHaveCount(0);
      return;
    } catch (_) { await page.waitForTimeout(200); }
  }
  throw new Error('voce «Copia URL» non raggiungibile');
}

test('Sicurezza: con la durata a 20 «Salvato» resta oltre i suoi 1,5 s, e le conferme brevi di Avanzate lo accorciano', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  await notifiche(shell, { durationSec: 20, breviSec: null, pulsanteSec: null });
  const page = await openTab('filo://security/security.html');
  await page.waitForSelector('#fp-mode-privacy', { state: 'attached' });
  await page.waitForTimeout(800);
  const scelta = (await page.locator('#fp-mode-privacy').isChecked()) ? '#fp-mode-default' : '#fp-mode-privacy';
  await page.locator(scelta).scrollIntoViewIfNeeded();
  await page.locator(scelta).check({ force: true });
  const hint = page.locator('#savedHint');
  await expect(hint).toHaveClass(/sn-show/);
  await page.waitForTimeout(3000);
  await expect(hint, 'con 20 s di durata «Salvato» c’è ancora dopo 3 s').toHaveClass(/sn-show/);

  // Con le conferme brevi a 1 s se ne va subito, e col puntatore sopra resta.
  await notifiche(shell, { durationSec: 20, breviSec: 1, pulsanteSec: null });
  await expect.poll(() => page.evaluate(() => window.SN_AVVISI.durata(1500))).toBe(1000);
  await page.locator(scelta === '#fp-mode-privacy' ? '#fp-mode-default' : '#fp-mode-privacy').check({ force: true });
  await expect(hint).toHaveClass(/sn-show/);
  await expect(hint).not.toHaveClass(/sn-show/, { timeout: 2500 });
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

test('nell’angolo della finestra un avviso con un pulsante segue la sua durata di Avanzate, gli altri la loro', async ({ app, shell, avvisi, openTab, testServer }) => {
  test.setTimeout(60_000);
  await testServer.openReady(openTab, '<h1>Una pagina</h1>');
  await notifiche(shell, { durationSec: 60, breviSec: null, pulsanteSec: 1 });
  await expect.poll(async () => (await notificheSalvate(app)).pulsanteSec).toBe(1);
  await expect.poll(() => shell.evaluate(() => window.SN_AVVISI.durata(7000, { pulsante: true }))).toBe(1000);
  await shell.evaluate(() => window.filoNotify('Avviso con un pulsante', { actions: [{ label: 'Annulla', onClick() {} }] }));
  await shell.evaluate(() => window.filoNotify('Avviso semplice'));
  const vista = await avvisi();
  await vista.mouse.move(2, 2);
  await expect(vista.locator('.shell-notif-msg', { hasText: 'Avviso con un pulsante' })).toHaveCount(1);
  await expect(vista.locator('.shell-notif-msg', { hasText: 'Avviso con un pulsante' }), 'con 1 s per gli avvisi con un pulsante se ne va subito').toHaveCount(0, { timeout: 4000 });
  await expect(vista.locator('.shell-notif-msg', { hasText: 'Avviso semplice' }), 'l’avviso semplice resta coi suoi 60 s').toHaveCount(1);
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

test('dentro un sito la conferma «Copiato» segue la durata delle conferme brevi di Avanzate', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, PAGE);
  // In proporzione, con la durata a 1, «Copiato» durerebbe meno di mezzo secondo.
  await notifiche(shell, { durationSec: 1, breviSec: 6, pulsanteSec: null });
  await expect.poll(async () => (await notificheSalvate(app)).breviSec).toBe(6);
  await page.waitForTimeout(500);
  await page.mouse.move(2, 2);
  await copiaUrl(page);
  const avviso = page.locator('.sn-toast');
  await expect(avviso).toHaveCount(1);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(3000);
  await expect(avviso, 'le conferme brevi a 6 s arrivano anche ai siti').toHaveCount(1);
  await notifiche(shell, { durationSec: 5, breviSec: null, pulsanteSec: null });
});

test('i minuti scritti in Avanzate arrivano alla frase della suoneria e alla suoneria che suona', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForSelector('#suoneriaMinuti', { state: 'attached' });
  await pref.locator('#suoneriaMinuti').scrollIntoViewIfNeeded();
  await pref.fill('#suoneriaMinuti', '2');
  await pref.locator('#suoneriaMinuti').dispatchEvent('change');
  await pref.fill('#suoneriaBipMinuti', '0');
  await pref.locator('#suoneriaBipMinuti').dispatchEvent('change');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).suoneriaDurata)).toEqual({ minuti: 2, bipMinuti: 0 });
  await expect(pref.locator('#suoneriaDurataTesto')).toContainText('2 minuti');
  await expect(pref.locator('#suoneriaDurataTesto')).not.toContainText('bip al minuto per');

  await shell.evaluate(() => {
    window.__suoni = [];
    window.SN_SOUNDS.ring = (t, v) => { window.__suoni.push(['ring', t, v]); return true; };
    window.SN_SOUNDS.bip = (t, v) => { window.__suoni.push(['bip', t, v]); return true; };
  });
  // Scaduto da 3 minuti: con 10 minuti di serie suonerebbe ancora, con i 2 scritti in Avanzate tace.
  await app.evaluate(async () => {
    const da = new Date(Date.now() - 3 * 60000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 't-av', kind: 'timer', label: 'Pasta', createdAt: da, endsAt: da, ringing: true, suonaDa: da }]);
  });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  await shell.waitForTimeout(3000);
  expect(await shell.evaluate(() => window.__suoni), 'calmata dai minuti di Avanzate: niente suoneria né bip').toEqual([]);
  await shell.locator('#ring-indicator').click();
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
});
