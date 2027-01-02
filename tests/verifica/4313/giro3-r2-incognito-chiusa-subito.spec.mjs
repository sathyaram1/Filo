import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { aspettaConfermaPronta, clickConfirm } from '../../helpers/confirm.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { vivo } from '../../helpers/processi.mjs';

test('r2: una finestra in incognito chiusa appena partito un comando lo ferma', async ({ app, shell }) => {
  const dir = join(cartellaTemporanea('filo-verifica-'), 'lavoro');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'copia.js');
  const pidFile = join(dir, 'pid.txt');
  writeFileSync(file, `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));
setInterval(() => console.log('copiata'), 300);`);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await shell.evaluate(() => window.filoShell.openIncognito());
  const incognito = () => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return w && w._filoTabs.tabs[0] ? { scheda: w._filoTabs.tabs[0].id, id: w.id } : null;
  });
  await expect.poll(incognito, { timeout: 15_000 }).not.toBeNull();
  const info = await incognito();
  const page = await home(app, { scheda: info.scheda });
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true)).toBe(true);
  await chiedi(page, `/node "${file}"`);
  await aspettaConfermaPronta(page);
  await clickConfirm(page);
  await expect.poll(() => existsSync(pidFile) && readFileSync(pidFile, 'utf8') !== '', { timeout: 10_000, intervals: [50] }).toBe(true);
  const pid = Number(readFileSync(pidFile, 'utf8'));
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id).close(), info.id);
  try {
    await expect.poll(() => vivo(pid), { timeout: 10_000 }).toBe(false);
  } finally {
    if (vivo(pid)) process.kill(pid);
  }
});
