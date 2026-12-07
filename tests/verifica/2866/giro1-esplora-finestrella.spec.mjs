// #2866, verifica giro 1: le scorciatoie di Filo con davanti una finestrella di accesso nata da una finestra incognito.
import { test, expect } from '../../fixtures/electron.mjs';

function sitoConAccesso(testServer, marca) {
  const login = `${testServer.html('<h1>accedi</h1><input id="u">')}?client_id=${marca}&redirect_uri=http%3A%2F%2Fsito.example%2Fcb`;
  return testServer.html(`<!doctype html><title>Sito ${marca}</title>
    <button id="accedi" onclick='window.open(${JSON.stringify(login)}, "_blank", "width=480,height=600")'>Accedi con…</button>`);
}

async function preparaFinestrella(app, shell, openTab, testServer) {
  await testServer.openReady(openTab, '<!doctype html><title>Normale</title><h1>Normale</h1>');
  const sito = sitoConAccesso(testServer, 'filo2866v');
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return w ? w._filoTabs.tabs.length : 0;
  }), { timeout: 15000 }).toBe(1);
  await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    w._filoTabs.openTab(u); w.show(); w.focus();
  }, sito);
  let pagina = null;
  await expect.poll(async () => {
    pagina = app.windows().find((w) => { try { return w.url() === sito; } catch (_) { return false; } });
    return pagina ? pagina.evaluate(() => document.documentElement.dataset.filoContentReady === '1').catch(() => false) : false;
  }, { timeout: 10000 }).toBe(true);
  await pagina.click('#accedi');
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes('client_id=filo2866v'));
    if (!w) return 'nessuna';
    try { return await w.webContents.executeJavaScript('document.documentElement.dataset.filoContentReady || "no"'); } catch (_) { return 'no'; }
  }), { timeout: 10000 }).toBe('1');
  // Le scelte della barra laterale (l'Aiuto) per finestra.
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aiuti = [];
    for (const w of BrowserWindow.getAllWindows().filter((x) => x._filoTabs)) {
      const tm = w._filoTabs;
      const orig = tm._sbScelta.bind(tm);
      tm._sbScelta = (t, s, d) => { globalThis.__aiuti.push(`${w._filoIncognito ? 'incognito' : 'normale'}:${s}`); return orig(t, s, d); };
    }
  });
  return sito;
}

const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
  .map((w) => `${w._filoIncognito ? 'incognito' : 'normale'}: ${w._filoTabs.tabs.map((t) => t.url).join(' ')}`).sort());

// `dove`: 'strato' (il menu di Filo nella finestrella) o 'pagina' (il sito dell'accesso).
function premi(app, passi, dove) {
  return app.evaluate(async ({ BrowserWindow }, { passi, dove }) => {
    const f = BrowserWindow.getAllWindows().find((w) => !w._filoTabs && w._filoOrigine && w._filoOrigine._filoIncognito);
    const wc = dove === 'pagina' ? f.webContents : f._filoStrato && f._filoStrato.vista && f._filoStrato.vista.webContents;
    if (!wc || wc.isLoading()) return false;
    for (const p of passi) {
      if (p === 'tocco') {
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] });
        await new Promise((r) => setTimeout(r, 40));
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Control' });
        await new Promise((r) => setTimeout(r, 80));
        continue;
      }
      const [k, mod] = p;
      wc.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: mod || [] });
      wc.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: mod || [] });
    }
    return true;
  }, { passi, dove });
}

test.describe('finestrella', () => {
  test.use({ stratoDelMenu: true });

  test('Ctrl, Ctrl, A dal menu di Filo nella finestrella non salva né chiude le schede dietro, come Alt+S', async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(90_000);
    await preparaFinestrella(app, shell, openTab, testServer);
    const prima = await schede(app);
    await expect.poll(() => premi(app, ['tocco', 'tocco', ['A']], 'strato'), { timeout: 10000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 5000));
    expect(await schede(app)).toEqual(prima);
  });

  test('Ctrl, Ctrl, F dal menu di Filo nella finestrella non manda a schermo intero la finestra dietro, come F11', async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(90_000);
    await preparaFinestrella(app, shell, openTab, testServer);
    await expect.poll(() => premi(app, ['tocco', 'tocco', ['F']], 'strato'), { timeout: 10000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 3000));
    const pieni = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs && (w.isFullScreen() || w._filoTabs.contentFullscreen || w._filoTabs._contentFullscreen))
      .map((w) => (w._filoIncognito ? 'incognito' : 'normale')));
    expect(pieni).toEqual([]);
  });

  test('Alt+H dal menu di Filo nella finestrella apre l\'Aiuto nella finestra incognito', async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(90_000);
    await preparaFinestrella(app, shell, openTab, testServer);
    await expect.poll(() => premi(app, [['H', ['alt']]], 'strato'), { timeout: 10000 }).toBe(true);
    const toccate = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
      .filter((w) => { const tm = w._filoTabs; const a = tm.tabs.find((t) => t.id === tm.activeId); return !!(a && a.view.webContents._filoScorciatoiaAlle); })
      .map((w) => (w._filoIncognito ? 'incognito' : 'normale')));
    await expect.poll(toccate, { timeout: 5000 }).toEqual(['incognito']);
  });

  test('Alt+H nella pagina del sito dentro la finestrella', async ({ app, shell, openTab, testServer }) => {
    test.setTimeout(90_000);
    await preparaFinestrella(app, shell, openTab, testServer);
    const prima = await schede(app);
    await expect.poll(() => premi(app, [['H', ['alt']]], 'pagina'), { timeout: 10000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 2000));
    const aiuti = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
      .filter((w) => { const tm = w._filoTabs; const a = tm.tabs.find((t) => t.id === tm.activeId); return !!(a && a.view.webContents._filoScorciatoiaAlle); })
      .map((w) => (w._filoIncognito ? 'incognito' : 'normale')));
    await expect.poll(() => premi(app, [['S', ['alt']]], 'pagina'), { timeout: 10000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 5000));
    expect(await schede(app)).toEqual(prima);
    expect(aiuti).toEqual(['incognito:chiedi']);
  });
});
