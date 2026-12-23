// Verifica #2097, giro 5: esplorazione.
import { test } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'g5');
const foto = (nome) => { try { execFileSync('scrot', ['-o', join(SHOTS, nome + '.png')]); } catch (e) { console.log('scrot', e.message); } };
const pagina = (t) => `<!doctype html><title>${t}</title><body style="height:1400px"><h1>${t}</h1>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
  const f = tm.filaSchermoIntero;
  return [tm.tabs.length, 'fs', !!tm.contentFullscreen, 'vis', tm.schedeInAlto.visibili, 'fila', !!(f && f.mostrata())];
});
const forza = (app, on) => app.evaluate(({ BrowserWindow }, v) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
  if (v === 'su') tm.schedeInAlto.mostra(); else tm.setContentFullscreen(v);
}, on);
const bg = (p) => p.evaluate(() => [matchMedia('(prefers-color-scheme: dark)').matches, getComputedStyle(document.querySelector('.tab-row')).backgroundColor, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.querySelector('.tab.active')).backgroundColor, getComputedStyle(document.querySelector('.tab.active')).color]);

test('scuro e +', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(150000);
  await testServer.openReady(openTab, pagina('Una pagina qualunque'));
  const page = await testServer.openReady(openTab, pagina('Seconda pagina'));
  const n0 = (await stato(app))[0];
  for (let i = 0; i < 5; i++) await shell.locator('#tab-new').click();
  await shell.waitForTimeout(1500);
  console.log('shell + x5: da', n0, 'a', JSON.stringify(await stato(app)));
  await forza(app, true); await shell.waitForTimeout(900);
  await forza(app, 'su'); await shell.waitForTimeout(500);
  const fila = app.windows().find((w) => { try { return w.url().includes('fila-schermo-intero.html'); } catch { return false; } });
  console.log('pronta', JSON.stringify(await stato(app)));
  for (let i = 0; i < 5; i++) { await fila.locator('#nuova').click(); console.log(i, JSON.stringify(await stato(app))); }
  await fila.waitForTimeout(1500);
  console.log('dopo', JSON.stringify(await stato(app)));
  for (let i = 0; i < 4; i++) {
    await forza(app, 'su');
    await fila.locator('#nuova').click({ timeout: 4000 }).catch((e) => console.log(e.message.slice(0, 200)));
    await fila.waitForTimeout(100); console.log('lento 100', JSON.stringify(await stato(app)));
    await fila.waitForTimeout(700); console.log('lento 800', JSON.stringify(await stato(app)));
  }
  foto('6-fs-piu');
  await forza(app, 'su');
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; });
  await fila.waitForTimeout(1000);
  console.log('scuro fila', JSON.stringify(await bg(fila)), 'shell', JSON.stringify(await bg(shell)));
  foto('5-fs-scuro');
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'light'; });
  await fila.waitForTimeout(500);
  for (let i = 0; i < 40 && (await stato(app))[0] > 1; i++) {
    await forza(app, 'su');
    await fila.locator('.tab.active .close').click({ timeout: 4000 }).catch((e) => console.log(e.message.slice(0, 200)));
    await fila.waitForTimeout(150);
  }
  console.log('una', JSON.stringify(await stato(app)));
  await forza(app, 'su');
  await fila.locator('.tab .close').click({ timeout: 4000 }).catch((e) => console.log(e.message.slice(0, 300)));
  await new Promise((r) => setTimeout(r, 2500));
  console.log('ultima', JSON.stringify(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).map((w) => [w._filoTabs.tabs.map((t) => t.url), w._filoTabs.contentFullscreen]))));
  foto('7-fs-ultima');
});
