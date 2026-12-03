// Verifica #1877 giro 2: esplorazione. La porta del giro 1 (Sicurezza), il passaggio dal suonare ai bip sotto gli
// occhi, Ferma dalla barra durante i bip, e le schermate di Preferenze e della carta calmata.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';

function shot(page, name) {
  try { mkdirSync('tests/.shots', { recursive: true }); } catch (_) {}
  return page.screenshot({ path: `tests/.shots/${name}.png`, fullPage: false }).catch(() => {});
}
async function trovaPagina(app, prova, timeout = 10_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { return prova(w.url()); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('pagina non trovata');
}
const homeDi = (app) => trovaPagina(app, (u) => u.startsWith('filo://newtab') && !u.includes('incognito') && !u.includes('accoglienza'));
async function registraSuoni(shell) {
  await shell.evaluate(() => {
    window.__suoni = [];
    window.SN_SOUNDS.ring = (tono, volume) => { window.__suoni.push(['ring', tono, volume, Date.now()]); return true; };
    window.SN_SOUNDS.bip = (tono, volume) => { window.__suoni.push(['bip', tono, volume, Date.now()]); return true; };
    const s = window.SN_SOUNDS.silence;
    window.SN_SOUNDS.silence = () => { window.__suoni.push(['silenzio', null, null, Date.now()]); try { s(); } catch (_) {} };
  });
}

test('giro1 Sicurezza: con la durata a 20 il «Salvato» della protezione impronta resta oltre i 3 s', async ({ shell, openTab }) => {
  test.setTimeout(60_000);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { notifications: { durationSec: 20, breviSec: null, pulsanteSec: null } } }));
  const page = await openTab('filo://security/security.html');
  await page.waitForSelector('#fp-mode-privacy', { state: 'attached' });
  await page.waitForTimeout(800);
  const scelta = (await page.locator('#fp-mode-privacy').isChecked()) ? '#fp-mode-default' : '#fp-mode-privacy';
  await page.locator(scelta).scrollIntoViewIfNeeded();
  await page.locator(scelta).check({ force: true });
  const hint = page.locator('#savedHint');
  await expect(hint).toHaveClass(/sn-show/);
  await page.waitForTimeout(3000);
  await expect(hint).toHaveClass(/sn-show/);
});

test('sotto gli occhi: finita la suoneria la carta smette di pulsare, la barra tace e arriva il bip', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await homeDi(app);
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { suoneriaDurata: { minuti: 1, bipMinuti: 60 } } }));
  await home.reload();
  await home.waitForLoadState('domcontentloaded');
  await registraSuoni(shell);
  // Scaduto 50 s fa: un minuto di suoneria, quindi fra circa 10 s si passa ai bip.
  await app.evaluate(async () => {
    const da = new Date(Date.now() - 50_000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 't-tr', kind: 'timer', label: 'Pasta', createdAt: da, endsAt: da, ringing: true, suonaDa: da }]);
  });
  const carta = home.locator('#accade .dash-carta[data-tipo="timer"]');
  await expect(carta).toHaveAttribute('data-suona', '1', { timeout: 10_000 });
  await expect.poll(() => shell.evaluate(() => window.__suoni.filter((x) => x[0] === 'ring').length), { timeout: 8_000 }).toBeGreaterThan(0);
  await shot(home, 'v1877-carta-suona');
  // Senza ricaricare niente: la fase cambia da sola.
  await expect(carta, 'finita la suoneria la carta dice da quando aspetta').toContainText('non fermato', { timeout: 25_000 });
  await expect(carta).not.toHaveAttribute('data-suona', '1');
  await expect.poll(() => shell.evaluate(() => window.__suoni.filter((x) => x[0] === 'bip').length), { timeout: 10_000 }).toBeGreaterThan(0);
  const suoni = await shell.evaluate(() => window.__suoni.map((x) => x[0]));
  const ultimoRing = suoni.lastIndexOf('ring');
  expect(suoni.slice(ultimoRing + 1), 'dopo l’ultima suoneria c’è il silenzio').toContain('silenzio');
  await shot(home, 'v1877-carta-calmata');

  // Ferma dalla barra, durante i bip: via la carta e l'indicatore.
  await shell.locator('#ring-indicator').click();
  await expect(shell.locator('#ring-indicator')).toBeHidden({ timeout: 5_000 });
  await expect(carta).toHaveCount(0, { timeout: 8_000 });
  const n = await shell.evaluate(() => window.__suoni.length);
  await shell.waitForTimeout(2000);
  expect(await shell.evaluate(() => window.__suoni.slice(0).filter((x) => x[0] !== 'silenzio').length)).toBeLessThanOrEqual(n);
});

test('aspetto: Notifiche, Suoneria e Avanzate in Preferenze, chiaro e scuro', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForSelector('#notifDuration');
  await page.waitForTimeout(600);
  for (const tema of ['light', 'dark']) {
    await app.evaluate(async (_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), tema);
    await page.waitForTimeout(600);
    await page.locator('#notifDuration').scrollIntoViewIfNeeded();
    await shot(page, `v1877-pref-notifiche-${tema}`);
    await page.locator('#timerRingtone').scrollIntoViewIfNeeded();
    await shot(page, `v1877-pref-suoneria-${tema}`);
    await page.locator('#sec-avvisi-tempi').evaluate((el) => { el.closest('details')?.setAttribute('open', ''); el.scrollIntoView(); });
    await page.waitForTimeout(300);
    await shot(page, `v1877-pref-avanzate-${tema}`);
  }
  const esempi = await page.locator('#notifDurataEsempi').textContent();
  console.log('ESEMPI:', esempi);
  await page.fill('#notifBreviSec', '200');
  await page.locator('#notifBreviSec').dispatchEvent('change');
  await page.locator('#notifBreviSec').blur();
  console.log('BREVI dopo 200:', await page.locator('#notifBreviSec').inputValue());
  await page.fill('#notifBreviSec', '-3');
  await page.locator('#notifBreviSec').dispatchEvent('change');
  await page.locator('#notifBreviSec').blur();
  console.log('BREVI dopo -3:', await page.locator('#notifBreviSec').inputValue(), JSON.stringify((await app.evaluate(async () => globalThis.SN_STORAGE.getSettings())).notifications));
});
