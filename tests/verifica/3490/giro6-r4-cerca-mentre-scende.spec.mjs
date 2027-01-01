// Giro 6, rilievo 4: Ctrl+F premuto mentre il PDF si sta ancora aprendo va perso, con le lettere scritte dopo.
import { createServer } from 'node:http';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

test('r4 chi cerca mentre il PDF scende trova la parola appena il PDF è pronto', async ({ app }) => {
  await home(app);
  const dati = Buffer.from(pdf(Array.from({ length: 12 }, (_, i) => [i === 6 ? 'La buona fede del terzo' : `Capitolo ${i + 1}`])));
  let finisci = () => {};
  const server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', dati.length);
    res.write(dati.subarray(0, 400));
    finisci = () => res.end(dati.subarray(400));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), `http://127.0.0.1:${server.address().port}/dispensa.pdf`);
    let p = null;
    await expect.poll(async () => {
      const t = await app.evaluate(({ BrowserWindow }) => {
        const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
        const x = tm.tabs.find((y) => y.id === tm.activeId);
        return { id: x.id, url: x.url };
      });
      if (!t.url.includes('dispensa.pdf')) return false;
      return Boolean(p = await paginaDellaScheda(app, t.id, (x) => x.url().startsWith('filo://pdf/')));
    }, { timeout: 15_000 }).toBe(true);
    await p.waitForTimeout(1000);
    await p.keyboard.press('Control+f');
    await p.keyboard.type('buona fede');
    finisci();
    await expect(p.locator('.page canvas').first()).toBeVisible({ timeout: 15_000 });
    await expect(p.locator('#numero')).toHaveText('7 di 12', { timeout: 5000 });
  } finally { server.close(); }
});
