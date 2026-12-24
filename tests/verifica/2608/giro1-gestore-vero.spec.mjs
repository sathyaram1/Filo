// Esplorazione: il quadrato con un gestore di finestre vero (openbox) sullo schermo virtuale, senza stati finti.
import { spawn, execFileSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';

let wm;
test.beforeAll(async () => {
  wm = spawn('openbox', [], { stdio: 'ignore' });
  await expect.poll(() => { try { return execFileSync('wmctrl', ['-m']).toString(); } catch (_) { return ''; } }).toContain('Openbox');
});
test.afterAll(() => { wm?.kill(); });

const FOTO = process.env.FOTO_2608;
const stato = (app, inc = false) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === i);
  return { max: w.isMaximized(), full: w.isFullScreen(), larga: w.getBounds().width };
}, inc);
const fai = (app, cosa, inc = false) => app.evaluate(({ BrowserWindow }, [c, i]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === i);
  if (c === 'full') w._filoTabs.setContentFullscreen(true); else w[c]();
}, [cosa, inc]);
const id = (app, inc = false) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === i);
  return w.getNativeWindowHandle().readUInt32LE(0);
}, inc);
const dice = async (shell, t) => {
  await expect(shell.locator('#win-max')).toHaveAttribute('aria-label', t);
  await expect(shell.locator('#win-max')).toHaveAttribute('data-tip', t);
};

async function giro(app, shell, inc, nome) {
  await fai(app, 'show', inc);
  await dice(shell, 'Massimizza');
  const prima = await stato(app, inc);
  expect(prima.max).toBe(false);
  if (FOTO) await shell.locator('.window-controls').screenshot({ path: `${FOTO}/${nome}-normale.png` });

  let t0 = Date.now();
  await shell.locator('#win-max').click();
  await dice(shell, 'Ripristina');
  console.log(nome, 'ms al cambio', Date.now() - t0);
  expect((await stato(app, inc)).max).toBe(true);
  if (FOTO) await shell.locator('.window-controls').screenshot({ path: `${FOTO}/${nome}-massima.png` });
  await shell.locator('#win-max').click();
  await expect.poll(async () => (await stato(app, inc)).max).toBe(false);
  await dice(shell, 'Massimizza');
  await expect.poll(async () => (await stato(app, inc)).larga).toBe(prima.larga);

  // Da fuori: lo chiede il gestore delle finestre, non Filo.
  const x = `0x${(await id(app, inc)).toString(16)}`;
  execFileSync('wmctrl', ['-i', '-r', x, '-b', 'add,maximized_vert,maximized_horz']);
  await dice(shell, 'Ripristina');

  // Schermo intero sopra la massimizzata, e ritorno.
  await fai(app, 'full', inc);
  await dice(shell, 'Esci da schermo intero');
  await shell.evaluate(() => window.filoShell.window.toggleMaximize());
  await expect.poll(async () => (await stato(app, inc)).full).toBe(false);
  const dopo = await stato(app, inc);
  await dice(shell, dopo.max ? 'Ripristina' : 'Massimizza');
  console.log(nome, 'dopo lo schermo intero', JSON.stringify(dopo));

  // Ridotta a icona e riaperta.
  if (!dopo.max) await fai(app, 'maximize', inc);
  await dice(shell, 'Ripristina');
  await fai(app, 'minimize', inc);
  await shell.waitForTimeout(400);
  await fai(app, 'restore', inc);
  await shell.waitForTimeout(600);
  const riaperta = await stato(app, inc);
  await dice(shell, riaperta.max ? 'Ripristina' : 'Massimizza');
  console.log(nome, 'riaperta', JSON.stringify(riaperta));

  if (riaperta.max) execFileSync('wmctrl', ['-i', '-r', x, '-b', 'remove,maximized_vert,maximized_horz']);
  await dice(shell, 'Massimizza');

  // Schermo intero da finestra normale: uscendo torna «Massimizza».
  await fai(app, 'full', inc);
  await dice(shell, 'Esci da schermo intero');
  await shell.evaluate(() => window.filoShell.window.toggleMaximize());
  await expect.poll(async () => (await stato(app, inc)).full).toBe(false);
  await dice(shell, 'Massimizza');
}

test('finestra normale', async ({ app, shell }) => {
  await giro(app, shell, false, 'normale');
});

test('finestra in incognito', async ({ app, shell }) => {
  await shell.evaluate(() => window.filoShell.openIncognito());
  const conQuadrato = async () => {
    for (const w of app.windows()) if (w !== shell && await w.locator('#win-max').count().catch(() => 0)) return w;
    return null;
  };
  await expect.poll(async () => Boolean(await conQuadrato()), { timeout: 20000 }).toBe(true);
  const inc = await conQuadrato();
  await giro(app, inc, true, 'incognito');
  await dice(shell, 'Massimizza');
});
