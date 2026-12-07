// Verifica #2373.1 giro 1: la pagina della registrazione muore a metà; quello che c'è sul disco finisce nei Download.
import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync } from 'node:fs';
import { premiNellaBarra } from '../../helpers/barra.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

const registrazioni = (dir) => { try { return readdirSync(dir).filter((n) => n.endsWith('.webm')).sort(); } catch (_) { return []; } };

for (let giro = 1; giro <= 4; giro++) {
  test(`r1 pagina morta dopo due secondi e mezzo (${giro}): schermo e telecamera nei Download`, async ({ app }) => {
    await app.evaluate(({ app: a }) => {
      const rq = process.mainModule.require;
      globalThis.__reg = rq(rq('node:path').join(a.getAppPath(), 'src', 'main', 'registrazione.js'));
    });
    const dir = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    await premiNellaBarra(app, 'registra');
    let p = null;
    await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://registra/')) || null; return !!p; }, { timeout: 15_000 }).toBe(true);
    await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
    await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
    await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
    await p.waitForTimeout(2_500);
    const lavoro = (await app.evaluate(() => globalThis.__reg._perProve.stato())).dir;
    await app.evaluate(({ BrowserWindow }) => {
      const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('filo://registra/')).webContents;
      process.kill(wc.getOSProcessId(), 'SIGKILL');
    });
    await expect.poll(() => app.evaluate(() => globalThis.__reg._perProve.stato()), { timeout: 20_000 }).toBeNull();
    const resti = await app.evaluate((_e, d) => {
      const fs = process.mainModule.require('node:fs');
      try { return fs.readdirSync(d).map((n) => { const b = fs.readFileSync(`${d}/${n}`); return `${n} ${b.length} ${b.subarray(0, 8).toString('hex')}`; }); } catch (_) { return []; }
    }, lavoro);
    console.log('[verifica] rimasti nel lavoro:', resti);
    await expect.poll(() => registrazioni(dir).map((n) => n.split(' ')[1]), { timeout: 10_000 }).toEqual(['schermo', 'telecamera']);
  });
}
