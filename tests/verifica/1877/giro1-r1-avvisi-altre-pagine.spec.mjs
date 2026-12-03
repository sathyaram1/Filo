// Verifica #1877 giro 1, rilievo 1: «Salvato» e gli altri avvisi disegnati dalle pagine seguono la durata delle
// Preferenze ovunque, non solo in Preferenze e Scaricamenti. Sicurezza e Modelli tengono ancora il loro tempo fisso.

import { test, expect } from '../../fixtures/electron.mjs';

async function notifiche(shell, n) {
  await shell.evaluate((v) => window.filoShell.message({ type: 'update_settings', settings: { notifications: v } }), n);
}

test('r1 Preferenze (riferimento): con la durata a 20 il «Salvato» resta oltre i 3 s', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  await notifiche(shell, { durationSec: 20, breviSec: null, pulsanteSec: null });
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#notifDuration');
  await page.waitForTimeout(500);
  await page.evaluate(() => { document.getElementById('savedHint').classList.add('sn-show'); });
  await page.evaluate(() => window.SN_AVVISI.aTempo(document.getElementById('savedHint'), 1200, () => document.getElementById('savedHint').classList.remove('sn-show')));
  await page.waitForTimeout(3000);
  await expect(page.locator('#savedHint')).toHaveClass(/sn-show/);
});

test('r1 Sicurezza: con la durata a 20 il «Salvato» della protezione impronta resta oltre i 3 s', async ({ shell, openTab }) => {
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
  await expect(hint, 'con 20 s di durata, «Salvato» c’è ancora dopo 3 s come in Preferenze').toHaveClass(/sn-show/);
});
