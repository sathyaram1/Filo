// Verifica #2097, giro 5: esplorazione, tema scuro e tasto destro sul quadrato.
import { test } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { vociDelMenu } from '../../helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'g5');
const nelMain = (app, corpo) => app.evaluate(new Function('e', `const { BrowserWindow } = e; const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; ${corpo}`));

test('scuro', async ({ app, shell, openTab, testServer }) => {
  await testServer.openReady(openTab, '<!doctype html><title>Una</title><h1>Una</h1>');
  await nelMain(app, "return globalThis.SN_STORAGE.updateSettings ? globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }) : null;").catch((e) => console.log(e.message));
  await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = 'dark'; });
  await nelMain(app, 'tm.setContentFullscreen(true);');
  await shell.waitForTimeout(1200);
  await nelMain(app, 'tm.schedeInAlto.mostra();');
  await shell.waitForTimeout(500);
  const fila = app.windows().find((w) => { try { return w.url().includes('fila-schermo-intero.html'); } catch { return false; } });
  const leggi = (p) => p.evaluate(() => {
    const c = (s, k) => getComputedStyle(document.querySelector(s))[k];
    return [matchMedia('(prefers-color-scheme: dark)').matches, getComputedStyle(document.documentElement).getPropertyValue('--bg-deep'), c('.tab.active', 'backgroundColor'), c('.tab.active', 'color'), c('.tab:not(.active)', 'backgroundColor'), c('.tab-new', 'color')];
  });
  console.log('fila', JSON.stringify(await leggi(fila)));
  console.log('shell', JSON.stringify(await leggi(shell)));
  await fila.screenshot({ path: join(SHOTS, '30-scuro.png') });
  await nelMain(app, 'tm.schedeInAlto.mostra();');
  await fila.locator('#esci').click({ button: 'right' });
  await shell.waitForTimeout(900);
  console.log('quadrato', JSON.stringify((await vociDelMenu(app)).map((v) => v.testo)));
});
