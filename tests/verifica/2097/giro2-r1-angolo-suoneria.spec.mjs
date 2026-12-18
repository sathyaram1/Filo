// Verifica #2097, giro 2, rilievo 1: a schermo intero l'avviso della suoneria nella fila non c'è, e la carta nell'angolo
// della pagina deve offrire col tasto destro le stesse scelte (Posponi, Ripeti) dell'avviso e della carta nella home.

import { test, expect } from '../../fixtures/electron.mjs';
import { scegli } from '../../helpers/menuLinguetta.mjs';

const MIN = 60_000;
const pagina = '<!doctype html><html><head><title>Suona</title></head><body style="margin:0;height:1400px"><h1>Suona</h1></body></html>';

test('r1 a schermo intero, tasto destro sulla carta del timer che suona nell\'angolo: Posponi di 5 minuti lo pospone', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  await testServer.openReady(openTab, pagina);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true);
  });
  await app.evaluate(async () => {
    const ora = Date.now();
    const fine = new Date(ora - 1000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [
      { id: 't-pasta', label: 'Pasta', kind: 'timer', startedAt: new Date(ora - 10 * MIN_).toISOString(), endsAt: fine, paused: false, ringing: true, suonaDa: fine, durataMs: 10 * MIN_ },
    ].map((t) => t));
    globalThis.SN_BROADCAST_LIVE?.();
  }).catch(() => null);
  // MIN_ non esiste nel main: si riscrive con i numeri.
  await app.evaluate(async () => {
    const ora = Date.now();
    const fine = new Date(ora - 1000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [
      { id: 't-pasta', label: 'Pasta', kind: 'timer', startedAt: new Date(ora - 600000).toISOString(), endsAt: fine, paused: false, ringing: true, suonaDa: fine, durataMs: 600000 },
    ]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });

  let angolo = null;
  await expect.poll(async () => {
    angolo = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avvisi.html'); } catch (_) { return false; } });
    return angolo ? angolo.locator('.shell-notif').filter({ hasText: 'Pasta' }).count() : 0;
  }, { timeout: 10_000, message: 'la carta del timer nell\'angolo' }).toBeGreaterThan(0);
  await angolo.locator('.shell-notif').filter({ hasText: 'Pasta' }).first().click({ button: 'right' });

  let voci = [];
  await expect.poll(async () => {
    const menu = app.windows().find((w) => { try { return w.url().startsWith('data:text/html'); } catch (_) { return false; } });
    voci = menu ? await menu.evaluate(() => [...document.querySelectorAll('.cella, .item')].map((e) => e.getAttribute('aria-label') || e.textContent.trim())).catch(() => []) : [];
    return voci.includes('Posponi di 5 minuti');
  }, { timeout: 8000, message: 'nel tasto destro della carta che suona manca Posponi' }).toBe(true);
  expect(voci, 'un timer si ripete con la sua durata').toContain('Ripeti con la stessa durata');
  await scegli(app, 'Posponi di 5 minuti');

  await expect.poll(() => app.evaluate(async () => {
    const t = ((await globalThis.SN_STORAGE.getRaw('filo_timers')) || []).find((x) => x.id === 't-pasta');
    return t ? { suona: !!t.ringing, ms: new Date(t.endsAt).getTime() - Date.now() } : null;
  }), { timeout: 8000 }).toMatchObject({ suona: false });
  const ms = await app.evaluate(async () => {
    const t = ((await globalThis.SN_STORAGE.getRaw('filo_timers')) || []).find((x) => x.id === 't-pasta');
    return new Date(t.endsAt).getTime() - Date.now();
  });
  expect(ms).toBeGreaterThan(5 * MIN - 15_000);
});
