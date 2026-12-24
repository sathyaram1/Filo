// Barra delle schede, barra laterale, avvisi, menu, fumetto e anteprima in un processo solo; i siti no;
// caduto quello, la barra torna da sola.
import { createServer } from 'node:http';
import { test, expect } from './fixtures/electron.mjs';

const processi = (app) => app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => !w.isDestroyed()).map((w) => ({ url: w.getURL(), pid: w.getOSProcessId() })));
const pidDi = (l, inizio) => l.filter((x) => x.url.startsWith(inizio)).map((x) => x.pid);

test('le tre parti della barra dividono un processo, due pagine dello stesso sito no', async ({ app, openTab }) => {
  const s = createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>pagina</title><p>testo'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  try {
    // Gli avvisi nascono al primo avviso: chi c'è già divide il processo.
    await expect.poll(async () => pidDi(await processi(app), 'filo://shell/barra.html').length, { timeout: 30_000 }).toBe(1);
    const barra = pidDi(await processi(app), 'filo://shell/');
    expect(new Set(barra).size).toBe(1);
    await openTab(`${base}/a`);
    await openTab(`${base}/b`);
    const siti = pidDi(await processi(app), base);
    expect(siti).toHaveLength(2);
    expect(new Set([...siti, barra[0]]).size).toBe(3);
  } finally { s.close(); }
});

test('il fumetto e l\'anteprima si uniscono alla barra; con un sito che sta arrivando no, e due schede sue restano divise', async ({ app, openTab }) => {
  const ferme = [];
  const s = createServer((q, r) => {
    r.setHeader('content-type', 'text/html');
    if (q.url === '/lenta') { ferme.push(r); return; }
    r.end('<title>pagina</title><p>testo');
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  const barra = async () => pidDi(await processi(app), 'filo://shell/shell.html')[0];
  const carta = () => app.evaluate(({ app: a, BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    process.getBuiltinModule('node:module').createRequire(`${a.getAppPath()}/`)('./src/main/popup-anteprima.js').prepara(w);
    return a.commandLine.hasSwitch('process-per-site');
  });
  try {
    await expect.poll(async () => pidDi(await processi(app), 'filo://shell/fumetto.html'), { timeout: 30_000 }).toEqual([await barra()]);
    await openTab(`${base}/a`);
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.openTab(u); }, `${base}/lenta`);
    await expect.poll(() => ferme.length, { timeout: 20_000 }).toBeGreaterThan(0);
    // Accesa adesso, la scheda che arriva finirebbe nel processo dell'altra dello stesso sito.
    expect(await carta(), 'l\'opzione resta spenta mentre un sito arriva').toBe(false);
    await expect.poll(async () => pidDi(await processi(app), 'filo://shell/anteprima.html').length, { timeout: 20_000 }).toBe(1);
    ferme.forEach((r) => r.end('<title>lenta</title><p>testo'));
    await expect.poll(async () => pidDi(await processi(app), `${base}/`).length, { timeout: 20_000 }).toBe(2);
    expect(new Set(pidDi(await processi(app), `${base}/`)).size, 'una scheda, un processo').toBe(2);
  } finally { s.close(); }
});

test('nati mentre un sito arriva, fumetto e anteprima passano nel processo della barra appena c\'è calma, ma non mentre servono', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const ferme = [];
  const s = createServer((q, r) => {
    r.setHeader('content-type', 'text/html');
    if (q.url === '/lenta') { ferme.push(r); return; }
    r.end('<title>pagina</title><p>testo');
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  const pid = async (n) => pidDi(await processi(app), `filo://shell/${n}.html`);
  const chiama = (modulo, cosa, ...a) => app.evaluate(({ app: x, BrowserWindow }, [m, c, args]) => {
    const w = BrowserWindow.getAllWindows().find((k) => k._filoTabs);
    process.getBuiltinModule('node:module').createRequire(`${x.getAppPath()}/`)(`./src/main/${m}.js`)[c](w, ...args);
  }, [modulo, cosa, a]);
  try {
    await expect.poll(async () => (await pid('fumetto')).length, { timeout: 30_000 }).toBe(1);
    await openTab(`${base}/a`);
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.openTab(u); }, `${base}/lenta`);
    await expect.poll(() => ferme.length, { timeout: 20_000 }).toBeGreaterThan(0);
    await app.evaluate(({ BrowserWindow }) => {
      for (const w of BrowserWindow.getAllWindows()) if (/shell\/(fumetto|anteprima)\.html/.test(w.webContents.getURL())) w.destroy();
    });
    await chiama('popup-anteprima', 'prepara');
    await chiama('popup-tooltip', 'showTooltip', 'Indietro', 40, 40);
    const [barra] = await pid('shell');
    await expect.poll(async () => (await pid('anteprima')).length + (await pid('fumetto')).length, { timeout: 20_000 }).toBe(2);
    expect(await pid('anteprima')).not.toEqual([barra]);
    const [fumetto] = await pid('fumetto');
    expect(fumetto).not.toBe(barra);
    ferme.forEach((r) => r.end('<title>lenta</title><p>testo'));
    await expect.poll(() => pid('anteprima'), { timeout: 30_000 }).toEqual([barra]);
    expect(await pid('fumetto'), 'chiesto e non ancora tolto: resta dov\'è').toEqual([fumetto]);
    await chiama('popup-tooltip', 'hideTooltip');
    await expect.poll(() => pid('fumetto'), { timeout: 30_000 }).toEqual([barra]);
  } finally { s.close(); }
});

test('schede dello stesso sito aperte mentre un riquadro nasce tengono un processo ciascuna, e il riquadro finisce nella barra', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const s = createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>pagina</title><p>testo'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  try {
    await expect.poll(async () => pidDi(await processi(app), 'filo://shell/menu.html').length, { timeout: 40_000 }).toBe(1);
    await openTab(`${base}/prima`);
    for (const ritardo of [0, 2, 5]) {
      await app.evaluate(async ({ app: a, BrowserWindow }, [b, ms]) => {
        const M = process.getBuiltinModule('node:module').createRequire(`${a.getAppPath()}/`)('./src/main/popup-menu.js');
        const madre = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
        BrowserWindow.getAllWindows().find((w) => /shell\/menu\.html/.test(w.webContents.getURL())).destroy();
        M.preparaMenu(madre);
        if (ms) await new Promise((ok) => setTimeout(ok, ms));
        for (let k = 0; k < 3; k += 1) madre._filoTabs.openTab(`${b}/r${ms}-${k}`);
      }, [base, ritardo]);
      await expect.poll(async () => pidDi(await processi(app), `${base}/r${ritardo}`).length, { timeout: 20_000 }).toBe(3);
      await expect.poll(async () => { const l = await processi(app); const [m] = pidDi(l, 'filo://shell/menu.html'); return m > 0 && m === pidDi(l, 'filo://shell/shell.html')[0]; }, { timeout: 30_000 }).toBe(true);
      const siti = pidDi(await processi(app), `${base}/`);
      expect(new Set(siti).size, `una scheda, un processo (${ritardo} ms)`).toBe(siti.length);
    }
  } finally { s.close(); }
});

test('il menu della barra sta nel suo processo, e gira solo il suo script', async ({ app }) => {
  await expect.poll(async () => {
    const l = await processi(app);
    const [menu] = pidDi(l, 'filo://shell/menu.html');
    return menu > 0 && menu === pidDi(l, 'filo://shell/shell.html')[0];
  }, { timeout: 40_000 }).toBe(true);
  const r = await app.evaluate(async ({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === 'filo://shell/menu.html').webContents;
    return wc.executeJavaScript(`new Promise((ok) => {
      const s = document.createElement('script'); s.textContent = 'window.__estraneo = 1'; document.body.append(s);
      setTimeout(() => ok({ estraneo: window.__estraneo || 0, api: typeof window.popupApi, node: typeof window.require, chrome: typeof window.chrome?.storage }), 50);
    })`);
  });
  expect(r).toEqual({ estraneo: 0, api: 'object', node: 'undefined', chrome: 'undefined' });
});

test('con un menu aperto nessun riquadro cambia processo: lo fa quando il menu si chiude', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const ferme = [];
  const s = createServer((q, r) => { r.setHeader('content-type', 'text/html'); if (q.url === '/lenta') ferme.push(r); else r.end('<title>pagina</title>'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  const pid = async (n) => pidDi(await processi(app), `filo://shell/${n}.html`);
  try {
    await expect.poll(async () => (await pid('menu')).length, { timeout: 40_000 }).toBe(1);
    await openTab(`${base}/a`);
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.openTab(u); }, `${base}/lenta`);
    await expect.poll(() => ferme.length, { timeout: 20_000 }).toBeGreaterThan(0);
    const conto = () => app.evaluate(() => globalThis.__rifatti);
    await app.evaluate(({ app: x, BrowserWindow }) => {
      const R = process.getBuiltinModule('node:module').createRequire(`${x.getAppPath()}/`);
      const madre = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      globalThis.__rifatti = 0;
      const w = new BrowserWindow({ parent: madre, show: false });
      R('./src/main/processoDellaBarra.js').conLaBarra(madre, w.webContents, 'filo://shell/fumetto.html', { libero: () => true, rifai: () => { globalThis.__rifatti += 1; w.destroy(); } });
      R('./src/main/popup-menu.js').showPopupMenu(madre, [{ label: 'Voce di prova', action: 'prova' }], 40, 40, () => {});
    });
    ferme.forEach((r) => r.end('<title>lenta</title><p>testo'));
    // Due giri del passaggio (uno al secondo) a schede ferme: senza la guardia il riquadro sarebbe già rinato.
    await app.evaluate(({ webContents }) => new Promise((ok) => {
      let fermi = 0;
      const t = setInterval(() => { fermi = webContents.getAllWebContents().some((w) => w.isLoading()) ? 0 : fermi + 1; if (fermi > 12) { clearInterval(t); ok(); } }, 200);
    }));
    expect(await conto()).toBe(0);
    await app.evaluate(({ app: x, BrowserWindow }) => {
      const R = process.getBuiltinModule('node:module').createRequire(`${x.getAppPath()}/`);
      R('./src/main/popup-menu.js').chiudiMenu(BrowserWindow.getAllWindows().find((w) => w._filoTabs));
    });
    await expect.poll(conto, { timeout: 15_000 }).toBe(1);
  } finally { s.close(); }
});

test('con un menu aperto il fumetto e la carta non nascono: su Windows nascendo lo chiuderebbero', async ({ app }) => {
  const nati = async () => (await processi(app)).filter((x) => /shell\/(fumetto|anteprima)\.html/.test(x.url)).length;
  await expect.poll(nati, { timeout: 40_000 }).toBe(2);
  await app.evaluate(async ({ app: x, BrowserWindow }) => {
    const R = process.getBuiltinModule('node:module').createRequire(`${x.getAppPath()}/`);
    const madre = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    for (const w of BrowserWindow.getAllWindows()) if (/shell\/(fumetto|anteprima)\.html/.test(w.webContents.getURL())) w.destroy();
    R('./src/main/popup-menu.js').showPopupMenu(madre, [{ label: 'Voce di prova', action: 'prova' }], 40, 40, () => {});
    globalThis.__nati = false;
    R('./src/main/popup-tooltip.js').preparaSuggerimento(madre).then(() => { R('./src/main/popup-anteprima.js').preparaPrima(madre); globalThis.__nati = true; });
    await new Promise((ok) => { setTimeout(ok, 1500); });
  });
  expect(await app.evaluate(({ BrowserWindow }) => [globalThis.__nati, BrowserWindow.getAllWindows().length])).toEqual([false, 2]);
  await app.evaluate(({ app: x, BrowserWindow }) => {
    const R = process.getBuiltinModule('node:module').createRequire(`${x.getAppPath()}/`);
    R('./src/main/popup-menu.js').chiudiMenu(BrowserWindow.getAllWindows().find((w) => w._filoTabs));
  });
  await expect.poll(nati, { timeout: 15_000 }).toBe(2);
});

test('il menu chiesto proprio mentre passa nel processo della barra compare lo stesso, con le sue voci', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const ferme = [];
  const s = createServer((q, r) => { r.setHeader('content-type', 'text/html'); if (q.url === '/lenta') ferme.push(r); else r.end('<title>pagina</title>'); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`;
  const pid = async (n) => pidDi(await processi(app), `filo://shell/${n}.html`);
  try {
    await expect.poll(async () => (await pid('menu')).length, { timeout: 40_000 }).toBe(1);
    await openTab(`${base}/a`);
    await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.openTab(u); }, `${base}/lenta`);
    await expect.poll(() => ferme.length, { timeout: 20_000 }).toBeGreaterThan(0);
    await app.evaluate(({ app: x, BrowserWindow }) => {
      const M = process.getBuiltinModule('node:module').createRequire(`${x.getAppPath()}/`)('./src/main/popup-menu.js');
      const madre = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      const menu = () => BrowserWindow.getAllWindows().find((w) => /shell\/menu\.html/.test(w.webContents.getURL()));
      menu().destroy();
      M.preparaMenu(madre);
      globalThis.__chiesto = 0;
      const attendi = setInterval(() => {
        const w = menu();
        if (!w) return;
        clearInterval(attendi);
        // La chiusura di questa finestra è l'inizio del passaggio: il clic cade lì, col documento nuovo non ancora letto.
        w.once('closed', () => setImmediate(() => { globalThis.__chiesto = 1; M.showPopupMenu(madre, [{ label: 'Voce di prova', action: 'prova' }], 40, 40, () => {}); }));
      }, 5);
    });
    await expect.poll(async () => (await pid('menu'))[0] > 0, { timeout: 20_000 }).toBe(true);
    expect(await pid('menu')).not.toEqual(await pid('shell'));
    ferme.forEach((r) => r.end('<title>lenta</title><p>testo'));
    await expect.poll(() => app.evaluate(async ({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows().find((k) => /shell\/menu\.html/.test(k.webContents.getURL()));
      if (!globalThis.__chiesto || !w || w.webContents.isLoading() || !w.isVisible()) return '';
      return w.webContents.executeJavaScript('document.querySelector(".menu")?.textContent.trim() || ""');
    }), { timeout: 30_000 }).toBe('Voce di prova');
    expect(await pid('menu')).toEqual(await pid('shell'));
  } finally { s.close(); }
});

test('se quel processo cade, la barra torna con le sue schede', async ({ app, shell }) => {
  await expect(shell.locator('.tab[data-id]')).toHaveCount(1);
  const [pid] = pidDi(await processi(app), 'filo://shell/shell.html');
  await app.evaluate((_e, p) => { process.kill(p, 'SIGKILL'); }, pid);
  // Prima che cambi processo non le si chiede niente: una pagina caduta non risponde mai.
  await expect.poll(async () => { const [n] = pidDi(await processi(app), 'filo://shell/shell.html'); return n > 0 && n !== pid; }, { timeout: 20_000 }).toBe(true);
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    return w.webContents.isLoading() ? null : w.webContents.executeJavaScript('document.querySelectorAll(".tab[data-id]").length');
  }), { timeout: 20_000 }).toBe(1);
  await expect.poll(async () => pidDi(await processi(app), 'filo://shell/barra.html').length, { timeout: 20_000 }).toBe(1);
});
