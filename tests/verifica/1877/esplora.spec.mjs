// Esplorazione della verifica #1877: si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';

function shot(page, name) {
  try { mkdirSync('tests/.shots', { recursive: true }); } catch (_) {}
  return page.screenshot({ path: `tests/.shots/${name}.png`, fullPage: false }).catch(() => {});
}
const chiedi = (app, k, v) => app.evaluate((_e, [a, b]) =>
  globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: a, valore: b }), [k, v]);
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());

async function homeDi(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { const u = w.url(); return u.startsWith('filo://newtab') && !u.includes('incognito') && !u.includes('accoglienza'); } catch (_) { return false; } });
    if (p) return p;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home');
}

test('a parole: durate della suoneria, valori strani', async ({ app }) => {
  const out = [];
  for (const [k, v] of [['durata suoneria', '5'], ['durata suoneria', '0'], ['durata suoneria', 'mezz\'ora'], ['durata suoneria', '1000'],
    ['durata bip', '0'], ['durata bip', 'due ore'], ['durata bip', '-3'], ['durata suoneria', ''], ['durata conferme brevi', '0'],
    ['durata avvisi con pulsante', '🙂'], ['quanto suona la sveglia', '15 minuti']]) {
    const r = await chiedi(app, k, v);
    const s = await impostazioni(app);
    out.push([k, v, JSON.stringify(r && r.output), JSON.stringify(s.suoneriaDurata), s.notifications.breviSec, s.notifications.pulsanteSec]);
  }
  console.log(out.map((x) => x.join(' | ')).join('\n'));
});

test('calmata del tutto: niente suoni, carta e Ferma restano; screenshot', async ({ app, shell, openTab }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const home = await homeDi(app);
  await shell.evaluate(() => {
    window.__suoni = [];
    window.SN_SOUNDS.ring = (t, v) => { window.__suoni.push(['ring', t, v]); return true; };
    window.SN_SOUNDS.bip = (t, v) => { window.__suoni.push(['bip', t, v]); return true; };
  });
  await chiedi(app, 'durata suoneria', '1');
  await chiedi(app, 'durata bip', '1');
  await shell.waitForTimeout(500);
  await app.evaluate(async () => {
    const da = new Date(Date.now() - 5 * 60000);
    await globalThis.SN_STORAGE.setRaw('filo_timers', [{ id: 's1', kind: 'alarm', label: 'Pane', createdAt: da.toISOString(), endsAt: da.toISOString(), ringing: true, suonaDa: da.toISOString() }]);
  });
  const carta = home.locator('#accade .dash-carta[data-tipo="sveglia"]');
  await expect(carta).toContainText('non fermata', { timeout: 10_000 });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 8_000 });
  await home.waitForTimeout(6000);
  console.log('suoni', JSON.stringify(await shell.evaluate(() => window.__suoni)));
  await home.bringToFront();
  await shot(home, 'v1877-home-calmata');
  // Timer nuovo durante la quiete: la suoneria riparte intera.
  const type = await home.evaluate(() => window.SN_MSG.MSG.FILO_ADD_TIMER);
  await home.evaluate(async (t) => new Promise((r) => chrome.runtime.sendMessage({ type: t, label: 'Uova', seconds: 2 }, r)), type);
  await expect.poll(() => shell.evaluate(() => window.__suoni.filter((x) => x[0] === 'ring').length), { timeout: 10_000 }).toBeGreaterThan(0);
  await shell.locator('#ring-indicator').click();
  await expect(home.locator('#accade .dash-carta[data-tipo="sveglia"]')).toHaveCount(0, { timeout: 5000 });

  const pref = await openTab('filo://preferences/preferences.html');
  await pref.waitForSelector('#notifDuration');
  await pref.locator('#notifDuration').scrollIntoViewIfNeeded();
  await shot(pref, 'v1877-pref-durata');
  await pref.locator('#timerRingtone').scrollIntoViewIfNeeded();
  await shot(pref, 'v1877-pref-suoneria');
  await pref.locator('#suoneriaMinuti').scrollIntoViewIfNeeded();
  await shot(pref, 'v1877-pref-avanzate-suoneria');
  await pref.locator('#notifBreviSec').scrollIntoViewIfNeeded();
  await shot(pref, 'v1877-pref-avanzate-avvisi');
  await pref.emulateMedia({ colorScheme: 'dark' });
  await shot(pref, 'v1877-pref-avanzate-avvisi-scuro');
  console.log('testo durata', await pref.locator('#suoneriaDurataTesto').textContent());
});
