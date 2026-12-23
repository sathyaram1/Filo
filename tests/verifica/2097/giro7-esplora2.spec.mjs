// Esplorazione del giro 7: non resta nel ramo.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { aspettaMenu, scegli, vociDelMenu } from '../../helpers/menuLinguetta.mjs';

test.describe.configure({ retries: 0 });
const suonano = (app, voci) => app.evaluate(async (_e, voci) => {
  const fine = new Date(Date.now() - 1000).toISOString();
  await globalThis.SN_STORAGE.setRaw('filo_timers', voci.map((v) => ({ kind: 'timer', startedAt: new Date(Date.now() - 600000).toISOString(),
    endsAt: fine, ringing: true, suonaDa: fine, durataMs: 600000, ...v })));
  globalThis.SN_BROADCAST_LIVE?.();
}, voci);
const timers = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getRaw('filo_timers')) || []);

for (const [voce, nome] of [['Posponi di 5 minuti', 'posponi'], ['Ripeti con la stessa durata', 'ripeti']]) {
  test(`E6 ${nome} con quattro timer che suonano li sposta tutti`, async ({ app, shell }) => {
    test.setTimeout(90_000);
    for (let g = 0; g < 4; g++) {
      await suonano(app, [1, 2, 3, 4].map((i) => ({ id: `g${g}-${i}`, label: `T${g}${i}` })));
      await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
      await shell.waitForTimeout(500);
      await shell.locator('#ring-indicator').click({ button: 'right' });
      await aspettaMenu(app, (v) => v.some((x) => x.testo === voce));
      console.log(JSON.stringify((await vociDelMenu(app)).map((v) => v.testo)));
      await scegli(app, voce);
      await shell.waitForTimeout(1500);
      const t = await timers(app);
      console.log(nome, g, JSON.stringify(t.map((x) => [x.id, !!x.ringing, Math.round((new Date(x.endsAt) - Date.now()) / 1000)])));
      expect(t.filter((x) => x.ringing).length).toBe(0);
    }
  });
}

test('E7 due finestre: posponi in una zittisce l\'altra; incognito', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc; await expect.poll(() => !!(inc = app.windows().find((w) => /shell\.html\?incognito=1/.test(w.url()))), { timeout: 10_000 }).toBe(true);
  await inc.waitForTimeout(1500);
  // un timer nato in incognito
  const r = await inc.evaluate(() => window.filoShell.message({ type: 'filo_add_timer', label: 'Segreto', seconds: 2 }));
  console.log('add', JSON.stringify(r));
  await inc.waitForTimeout(9000);
  console.log('inc', await inc.locator('#ring-indicator').isVisible(), 'norm', await shell.locator('#ring-indicator').isVisible());
  if (await inc.locator('#ring-indicator').isVisible()) {
    await inc.locator('#ring-indicator').click({ button: 'right' });
    await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Posponi di 5 minuti'));
    await scegli(app, 'Posponi di 5 minuti');
    await inc.waitForTimeout(1500);
    console.log('inc dopo', await inc.locator('#ring-indicator').isVisible(), JSON.stringify(await inc.evaluate(() => window.filoShell.message({ type: 'filo_get_timers' }))), 'disco', JSON.stringify(await timers(app)));
  }
  // vuoto della fila in incognito
  await inc.locator('.tab-drag-spacer').click({ button: 'right' });
  await inc.waitForTimeout(700);
  console.log(JSON.stringify(await vociDelMenu(app)));
  await scegli(app, 'Nuova scheda');
  await inc.waitForTimeout(1000);
  console.log('schede inc', await inc.locator('.tab').count());
});

test('E8 comandi a parole eseguiti davvero', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await testServer.openReady(openTab, '<!doctype html><title>X</title><p>x');
  const fai = (a) => app.evaluate(async (_e, a) => { const r = await globalThis.SN_EXECUTE_FILO_ACTION(a); return JSON.stringify(r); }, a);
  for (const c of ['maximize', 'maximize', 'restore', 'restore', 'normal_window', 'download_pause', 'download_link', 'close', 'quit']) console.log(c, await fai({ type: 'COMANDO_FINESTRA', comando: c }));
  for (const a of [{ type: 'MODIFICA_SVEGLIA', posponi: 5 }, { type: 'MODIFICA_SVEGLIA', posponi: -5 }, { type: 'MODIFICA_SVEGLIA', posponi: 'abc' }, { type: 'MODIFICA_SVEGLIA', riparti: true }]) console.log(JSON.stringify(a), await fai(a));
});
