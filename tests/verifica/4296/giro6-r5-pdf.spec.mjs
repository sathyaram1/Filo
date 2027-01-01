// Giro 6 di #4296: dopo l'aggiornamento da solo un PDF si riapre dove si leggeva, ogni volta e non una sì e una no.
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { pdfConModulo } from '../../helpers/pdfConModulo.mjs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const lancia = (dati, inPiu = []) => electron.launch({
  args: [...argomentiScala, '.', ...inPiu], cwd: ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' },
});
const chiudiBene = (app) => app.evaluate(async (_e, f) => process.mainModule.require(f).chiudiBene(process.mainModule.require('electron').app.getVersion()),
  join(ROOT, 'src', 'main', 'chiusuraPerAggiornare.js'));

test('r5 un PDF torna dove si leggeva in tutte le riaperture', async () => {
  test.setTimeout(200_000);
  const corpo = pdfConModulo();
  const sito = createServer((_q, r) => { r.writeHead(200, { 'content-type': 'application/pdf', 'content-length': corpo.length }); r.end(corpo); });
  await new Promise((r) => sito.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${sito.address().port}/modulo.pdf`;
  const lettore = (app, cosa) => app.evaluate(async ({ BrowserWindow }, [u, js]) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u);
    const f = t && t.view.webContents.mainFrame.framesInSubtree.find((x) => x.url.startsWith('chrome-extension:'));
    return f ? f.executeJavaScript(`(()=>{const v=document.querySelector('pdf-viewer');return v&&v.loadProgress_===100?${js}:null})()`).catch(() => null) : null;
  }, [url, cosa]);
  const punto = (app) => lettore(app, 'Math.round(v.viewport.position.y)');
  const esiti = [];
  try {
    for (let i = 0; i < 5; i++) {
      const dati = cartellaTemporanea('filo-g6-');
      let app = await lancia(dati);
      try {
        const shell = await primaFinestra(app);
        await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
        await expect.poll(() => punto(app), { timeout: 20_000 }).not.toBe(null);
        await lettore(app, '(v.viewport.setZoom(1.4),v.viewport.setPosition({x:0,y:3000}),1)');
        expect(await punto(app)).toBe(3000);
        expect(await chiudiBene(app)).toBe(true);
        await chiudiApp(app);
        app = await lancia(dati, ['--updated']);
        await primaFinestra(app);
        try { await expect.poll(() => punto(app), { timeout: 10_000 }).toBe(3000); } catch (_) {}
        esiti.push(await punto(app));
      } finally { await chiudiApp(app); }
    }
    expect(esiti, 'il punto in cui si riapre, in cinque riaperture').toEqual([3000, 3000, 3000, 3000, 3000]);
  } finally { sito.closeAllConnections(); sito.close(); }
});
