// Esplorazione del giro 9: non resta nel ramo.
import { test, expect } from '../../fixtures/electron.mjs';

test('scuro', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>Due</title><h1>Due</h1>');
  const col = (p) => p.evaluate(() => JSON.stringify({ m: matchMedia('(prefers-color-scheme: dark)').matches, bg: getComputedStyle(document.documentElement).getPropertyValue('--bg-deep'), inline: document.documentElement.getAttribute('style')?.slice(0, 200), row: getComputedStyle(document.querySelector('.tab-row')).backgroundColor, body: getComputedStyle(document.body).backgroundColor }));
  console.log('chiaro', await col(shell));
  console.log(JSON.stringify(await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }))).slice(0, 200));
  await page.waitForTimeout(1500);
  console.log('scuro', await col(shell));
  console.log(await app.evaluate(({ nativeTheme }) => [nativeTheme.themeSource, nativeTheme.shouldUseDarkColors]));
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.setContentFullscreen(true); });
  await page.waitForTimeout(800);
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.schedeInAlto.mostra(); });
  await page.waitForTimeout(800);
  const fila = app.windows().find((w) => w.url().startsWith('filo://shell/fila-schermo-intero.html'));
  await fila.emulateMedia({ colorScheme: 'dark' }); await shell.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(500);
  console.log('shell', await col(shell));
  await shell.screenshot({ path: 'tests/.shots/shell-scura.png' });
  if (fila) { console.log('fila', await col(fila)); await fila.screenshot({ path: 'tests/.shots/fila-scura.png' }); }
  expect(1).toBe(1);
});
