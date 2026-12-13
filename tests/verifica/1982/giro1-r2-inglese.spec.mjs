// Verifica #1982, giro 1, rilievo 2: con «Segue la lingua» (la scelta di serie) e il computer in inglese, la tastiera su
// schermo deve essere quella inglese, non l'italiana.

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r2 col computer in inglese la tastiera di serie è quella inglese', async () => {
  test.setTimeout(90_000);
  const userData = cartellaTemporanea('filo-tastiera-en-');
  const app = await electron.launch({
    args: [...argomentiScala, '--lang=en-US', '.'], cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', LANG: 'en_US.UTF-8', LANGUAGE: 'en_US' },
  });
  try {
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs))).toBe(true);
    expect(await app.evaluate(({ app: a }) => a.getLocale())).toMatch(/^en/);
    await app.evaluate(async ({ app: a, BrowserWindow }) => {
      const rq = process.mainModule.require;
      const K = rq(rq('node:path').join(a.getAppPath(), 'src', 'main', 'tastieraSchermo.js'));
      await K.comanda(BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito), { aperta: true });
    });
    let tastiera = null;
    await expect.poll(() => { tastiera = app.windows().find((w) => { try { return w.url().startsWith('filo://tastiera/'); } catch (_) { return false; } }) || null; return !!tastiera; },
      { timeout: 15_000 }).toBe(true);
    await tastiera.waitForFunction(() => document.querySelectorAll('.tasto').length > 30, null, { timeout: 10_000 });
    // La disposizione inglese ha [ e ; dove l'italiana ha è e ò.
    await expect(tastiera.locator('.tasto[data-k="["]')).toHaveCount(1);
    await expect(tastiera.locator('.tasto[data-k="à"]')).toHaveCount(0);
  } finally {
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
