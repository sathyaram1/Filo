// Verifica #2097, giro 1: esplorazione.

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const MIN = 60_000;

test('parole: con un timer che suona, «posponi di 5 minuti» arriva a lui', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
    const ora = Date.now();
    const fine = new Date(ora - 1000).toISOString();
    await globalThis.SN_STORAGE.setRaw('filo_timers', [
      { id: 't-pasta', label: 'Pasta', kind: 'timer', startedAt: new Date(ora - 10 * 60000).toISOString(), endsAt: fine, paused: false, ringing: true, suonaDa: fine, durataMs: 10 * 60000 },
      { id: 't-forno', label: 'Forno', kind: 'timer', startedAt: new Date(ora).toISOString(), endsAt: new Date(ora + 40 * 60000).toISOString(), paused: false, durataMs: 40 * 60000 },
    ]);
    globalThis.SN_BROADCAST_LIVE?.();
  });
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  const testo = await app.evaluate(async () => {
    const S = globalThis.SN_FILO_STATE;
    const a = await S.assemble();
    const st = a && a.time ? a : (a.state || a);
    return st.time ? S.renderForPrompt(st) : `CHIAVI ${Object.keys(a).join(',')}`;
  });
  console.log('CONTESTO-TIMER', testo.split('\n').filter((r) => /Pasta|Forno|PROCESSI|suona|scadut/i.test(r)).join('\n'));
  const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'MODIFICA_SVEGLIA', posponi: 5 }));
  console.log('SENZA-NOME', JSON.stringify(r));
  const l = await app.evaluate(async () => (await globalThis.SN_STORAGE.getRaw('filo_timers')) || []);
  console.log('DOPO', JSON.stringify(l.map((t) => ({ id: t.id, ringing: t.ringing, resta: Math.round((new Date(t.endsAt) - Date.now()) / 1000) }))));
});

test.skip('fila a schermo intero con molte schede: foto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  let page;
  for (let i = 0; i < 14; i++) {
    page = await testServer.openReady(openTab, `<!doctype html><title>Scheda numero ${i} con un titolo davvero molto lungo che non ci sta</title><body style="height:1400px">x</body>`);
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true));
  await page.mouse.move(400, 300);
  await page.mouse.move(400, 0);
  let fila = null;
  await expect.poll(() => {
    fila = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } });
    return !!fila;
  }, { timeout: 8000 }).toBe(true);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const f = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.filaSchermoIntero;
    return !!(f && f.mostrata());
  }), { timeout: 8000 }).toBe(true);
  await page.waitForTimeout(500);
  await fila.screenshot({ path: join(SHOTS, 'verifica-2097-fila-molte.png') });
  const attivaVisibile = await fila.evaluate(() => {
    const a = document.querySelector('.tab.active');
    const s = document.getElementById('schede').getBoundingClientRect();
    const r = a.getBoundingClientRect();
    return { a: [r.left, r.right], s: [s.left, s.right], n: document.querySelectorAll('.tab').length, w: r.width };
  });
  console.log('ATTIVA', JSON.stringify(attivaVisibile));
  // Rotella sulla fila: le schede nascoste si raggiungono?
  const box = await fila.locator('#schede').boundingBox();
  await fila.mouse.move(box.x + 50, box.y + 10);
  await fila.mouse.wheel(0, -600);
  await page.waitForTimeout(300);
  console.log('SCROLL', await fila.evaluate(() => document.getElementById('schede').scrollLeft));
});
