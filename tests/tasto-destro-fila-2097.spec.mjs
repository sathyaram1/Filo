// #2097 — il tasto destro funziona su ogni punto della fila delle schede: il vuoto (anche dove su Windows il sistema
// lo tiene per sé), il segno dell'incognito, i pulsanti della finestra, le righe del pannello degli scaricamenti in corso,
// e un punto senza menu suo apre quello della fila, mai niente.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { aspettaGriglia, scegli, fotoDelMenu } from './helpers/menuLinguetta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const menuInVista = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .some((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html')));
const quante = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.tabs.length);
const urlAttiva = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
  return tm.tabs.find((t) => t.id === tm.activeId).url;
});

test('vuoto della fila: Nuova scheda, Riapri scheda chiusa (la stessa del «+»), Barra laterale', async ({ app, shell, openTab, testServer }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const n = await quante(app);
  const spazio = await shell.locator('.tab-drag-spacer').boundingBox();
  await shell.locator('.tab-drag-spacer').click({ button: 'right' });
  await aspettaGriglia(app, ['Nuova scheda', 'Riapri scheda chiusa', 'Barra laterale']);
  await fotoDelMenu(app, join(SHOTS, 'tasto-destro-fila-vuoto-2097.png'));
  await scegli(app, 'Nuova scheda');
  await expect.poll(() => quante(app)).toBe(n + 1);
  await expect.poll(() => menuInVista(app)).toBe(false);

  // Chiusa una pagina, la voce del vuoto la riapre come quella del «+» (una scheda nuova vuota non si riapre).
  await testServer.openReady(openTab, '<!doctype html><title>Da riaprire</title><p>x</p>');
  await expect.poll(() => quante(app)).toBe(n + 2);
  await shell.locator('.tab.active .close').click();
  await expect.poll(() => quante(app)).toBe(n + 1);
  await shell.locator('.tab-drag-spacer').click({ button: 'right' });
  await aspettaGriglia(app, ['Riapri scheda chiusa']);
  await scegli(app, 'Riapri scheda chiusa');
  await expect.poll(() => quante(app)).toBe(n + 2);
  await expect.poll(() => urlAttiva(app)).toMatch(/^http/);

  // Su Windows la zona di trascinamento la tiene il sistema: il suo tasto destro arriva come evento della finestra.
  const fermato = await app.evaluate(({ BrowserWindow }, s) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const cb = w.getContentBounds();
    const e = { fermato: false, preventDefault() { this.fermato = true; } };
    w.emit('system-context-menu', e, { x: cb.x + Math.round(s.x + s.width / 2), y: cb.y + Math.round(s.y + s.height / 2) });
    return e.fermato;
  }, spazio);
  expect(fermato, 'il menu della finestra del sistema non si apre').toBe(true);
  await aspettaGriglia(app, ['Nuova scheda', 'Barra laterale']);
  await scegli(app, 'Barra laterale');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.aperta)).toBe(true);
});

test('pulsanti della finestra: Minimizza, Massimizza, Chiudi la finestra, Esci da Filo; un punto senza menu apre quello della fila', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    globalThis.__ridotta = 0;
    w.minimize = () => { globalThis.__ridotta += 1; };
  });
  await shell.locator('#win-close').click({ button: 'right' });
  await aspettaGriglia(app, ['Minimizza', 'Massimizza', 'Chiudi la finestra', 'Esci da Filo']);
  await fotoDelMenu(app, join(SHOTS, 'tasto-destro-finestra-2097.png'));
  await scegli(app, 'Minimizza');
  await expect.poll(() => app.evaluate(() => globalThis.__ridotta)).toBe(1);
  await expect.poll(() => menuInVista(app)).toBe(false);

  // Il bordo della fila sopra le schede, che non ha un menu suo: quello della fila, non il silenzio.
  await shell.mouse.click(300, 2, { button: 'right' });
  await aspettaGriglia(app, ['Nuova scheda', 'Barra laterale']);
});

test('la maniglia della barra laterale cresce sotto il puntatore senza spostare le schede e il «+»', async ({ shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const m = shell.locator('#barra-maniglia');
  await expect(m).toBeVisible();
  const dove = () => shell.evaluate(() => ['.tab', '.tab-new'].map((s) => document.querySelector(s).getBoundingClientRect().left));
  const larga = async () => (await m.boundingBox()).width;
  await shell.mouse.move(400, 60);
  const [prima, stretta] = [await dove(), await larga()];
  await m.hover();
  await expect.poll(larga, { message: 'la maniglia non cresce' }).toBeGreaterThan(stretta + 2);
  expect(await dove(), 'la prima scheda e il «+» restano dove sono').toEqual(prima);
});

test('segno dell\'incognito: Apri una finestra normale, Chiudi la finestra in incognito', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  await expect.poll(() => {
    inc = app.windows().find((w) => { try { return /shell\.html\?incognito=1/.test(w.url()); } catch (_) { return false; } });
    return !!inc;
  }, { timeout: 10_000 }).toBe(true);
  await expect(inc.locator('#incognito-badge')).toBeVisible({ timeout: 8_000 });
  await inc.locator('#incognito-badge').click({ button: 'right' });
  await aspettaGriglia(app, ['Chiudi la finestra in incognito', 'Apri una finestra normale']);
  await scegli(app, 'Chiudi la finestra in incognito');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w.isDestroyed() && w._filoTabs && w._filoIncognito).length), { timeout: 10_000 }).toBe(0);
});

test('«Esci da Filo» dai pulsanti della finestra esce; «Apri una finestra normale» dall\'incognito la ridà anche se era chiusa', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await app.evaluate(({ app: a }) => { globalThis.__uscite = 0; a.quit = () => { globalThis.__uscite += 1; }; });
  await shell.locator('#win-min').click({ button: 'right' });
  await aspettaGriglia(app, ['Esci da Filo']);
  await scegli(app, 'Esci da Filo');
  await expect.poll(() => app.evaluate(() => globalThis.__uscite)).toBe(1);

  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  await expect.poll(() => {
    inc = app.windows().find((w) => { try { return /shell\.html\?incognito=1/.test(w.url()); } catch (_) { return false; } });
    return !!inc;
  }, { timeout: 10_000 }).toBe(true);
  await expect(inc.locator('#incognito-badge')).toBeVisible({ timeout: 8_000 });
  const normali = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w.isDestroyed() && w._filoTabs && !w._filoIncognito).length);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).destroy());
  await expect.poll(normali).toBe(0);
  await inc.locator('#incognito-badge').click({ button: 'right' });
  await aspettaGriglia(app, ['Apri una finestra normale']);
  await scegli(app, 'Apri una finestra normale');
  await expect.poll(normali, { timeout: 15_000, message: 'la finestra normale è tornata' }).toBe(1);
});

// Un file che scende piano: abbastanza da restare in corso mentre lo si usa.
async function serverLento() {
  const srv = createServer((req, res) => {
    const pezzo = Buffer.alloc(16 * 1024, 0x61);
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pezzo.length * 60,
      'Content-Disposition': 'attachment; filename="lento-2097.pdf"' });
    let n = 0;
    const t = setInterval(() => {
      if (res.destroyed) { clearInterval(t); return; }
      res.write(pezzo);
      if (++n >= 60) { clearInterval(t); res.end(); }
    }, 1000);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return {
    base: `http://127.0.0.1:${srv.address().port}`,
    async close() { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); },
  };
}

test('riga in corso del pannello degli scaricamenti: Copia link e Mostra negli Scaricamenti', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const srv = await serverLento();
  try {
    const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="l" href="${srv.base}/lento.pdf">Scarica</a></body></html>`);
    await page.locator('#l').click();
    const lento = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || [])
      .find((r) => r.filename === 'lento-2097.pdf') || null;
    await expect.poll(async () => (await lento())?.state, { timeout: 15_000 }).toBe('progressing');
    // Il pannello si apre da solo quando una riga chiede qualcosa: qui lo apre la stessa strada.
    await app.evaluate(({ BrowserWindow }, it) => {
      BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).webContents.send('shell:download', { kind: 'ask', item: it });
    }, await lento());
    const riga = shell.locator('#dl-panel .dl-row', { hasText: 'lento-2097.pdf' });
    await expect(riga).toBeVisible({ timeout: 10_000 });
    await riga.click({ button: 'right' });
    await aspettaGriglia(app, ['Pausa', 'Copia link', 'Mostra negli Scaricamenti']);
    await scegli(app, 'Copia link');
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(`${srv.base}/lento.pdf`);

    await riga.click({ button: 'right' });
    await aspettaGriglia(app, ['Mostra negli Scaricamenti']);
    await scegli(app, 'Mostra negli Scaricamenti');
    await expect.poll(() => urlAttiva(app), { timeout: 8_000 }).toMatch(/^filo:\/\/downloads\/downloads\.html/);
    let pagina = null;
    await expect.poll(() => {
      pagina = app.windows().find((w) => { try { return w.url().startsWith('filo://downloads/downloads.html'); } catch (_) { return false; } });
      return !!pagina;
    }, { timeout: 8_000 }).toBe(true);
    await expect(pagina.locator('.dl-item:focus')).toContainText('lento-2097.pdf', { timeout: 8_000 });
    await shell.evaluate(async () => {
      const r = ((await window.filoShell.downloads.list()) || {}).items.find((x) => x.filename === 'lento-2097.pdf');
      if (r) await window.filoShell.downloads.cancel(r.id);
    });
  } finally {
    await srv.close();
  }
});
