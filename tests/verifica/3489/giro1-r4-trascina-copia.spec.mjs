import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

test('r4: trascinando l\'icona Copia esce il file modificato', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await A.modello(app, {});
  await openTab('filo://newtab/');
  const dir = A.cartella();
  copyFileSync(join(A.MARCHI, 'foto-gatto.jpg'), join(dir, 'g.jpg'));
  const p = await A.apriFoto(app, join(dir, 'g.jpg'));
  await A.strumento(p, 'ruota').click(); await A.ferma(p);
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__usciti = [];
    for (const w of BrowserWindow.getAllWindows()) for (const t of w._filoTabs?.tabs || []) { const wc = t.view?.webContents; if (wc) wc.startDrag = (i) => { globalThis.__usciti.push(i.file); }; }
  });
  const porta = async (sel) => {
    const k = await p.locator(sel).boundingBox();
    const [x, y] = [k.x + k.width / 2, k.y + k.height / 2];
    await p.mouse.move(x, y); await p.waitForTimeout(300); await p.mouse.down();
    for (let i = 1; i < 20; i++) { await p.mouse.move(x - i * 10, y - i * 4); await p.waitForTimeout(20); }
    await p.waitForTimeout(800); await p.mouse.up();
    return app.evaluate(() => globalThis.__usciti.splice(0));
  };
  expect(await porta('.fc-tasto[data-id="copia"]')).toEqual([expect.stringMatching(/g - modificata\.jpg$/)]);
  // La stessa strada dalla foto funziona: lo strumento di prova la vede.
  expect(await porta('#foto')).toHaveLength(1);
});
