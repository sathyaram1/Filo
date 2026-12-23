// Giro 7 — la carta del timer scaduto, in basso a destra su una pagina, è la stessa scadenza dell'avviso nella fila e
// della carta nella home: il suo tasto destro deve avere le stesse scelte (Posponi, Ripeti), non solo Ferma e Chiudi.
import { test, expect } from '../../fixtures/electron.mjs';
import { vociDelMenu } from '../../helpers/menuLinguetta.mjs';

test('r1 tasto destro sulla carta del timer scaduto in basso a destra: Posponi e Ripeti come sull\'avviso nella fila', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await testServer.openReady(openTab, '<!doctype html><title>Davanti</title><body style="height:1400px"><h1>Davanti</h1></body>');
  await shell.evaluate(() => window.filoShell.message({ type: 'filo_add_timer', label: 'Pasta', seconds: 2 }));
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 30_000 });
  let avvisi = null;
  await expect.poll(async () => {
    avvisi = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/avvisi.html'); } catch (_) { return false; } });
    return avvisi ? avvisi.locator('.shell-notif.show', { hasText: 'Pasta' }).count() : 0;
  }, { timeout: 20_000 }).toBe(1);
  const carta = avvisi.locator('.shell-notif.show', { hasText: 'Pasta' });
  await carta.click({ button: 'right', position: { x: 40, y: 12 } });
  const testi = async () => ((await vociDelMenu(app)) || []).map((v) => v.testo);
  await expect.poll(async () => (await testi()).includes('Ferma'), { timeout: 10_000 }).toBe(true);
  expect(await testi()).toEqual(expect.arrayContaining(['Posponi di 5 minuti', 'Posponi di 10 minuti', 'Ripeti con la stessa durata']));
});
