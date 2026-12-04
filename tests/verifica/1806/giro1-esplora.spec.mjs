// Verifica #1806, giro 1: finestrelle di accesso in incognito e scheda dell'accesso con Google.
import { test, expect } from '../../fixtures/electron.mjs';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { googleFinto, schedeSu, indirizzoDellAccesso } from '../../helpers/googleFinto.mjs';

const MONDO_CONTENT_SCRIPT = 999;

async function apriIncognitoCon(app, shell, url) {
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
    return w ? w._filoTabs.tabs.length : 0;
  }), { timeout: 15000 }).toBe(1);
  await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
    w._filoTabs.openTab(u); w.show(); w.focus();
  }, url);
}

async function shellIncognito(app) {
  let inc = null;
  await expect.poll(() => {
    inc = app.windows().find((p) => { try { return /shell\.html\?incognito=1/.test(p.url()); } catch (_) { return false; } });
    return !!inc;
  }, { timeout: 15000 }).toBe(true);
  await inc.waitForFunction(() => !!(window.filoShell && window.filoShell.message));
  return inc;
}

function sitoConAccesso(testServer, marca) {
  const login = `${testServer.html('<h1>accedi</h1>')}?client_id=${marca}&redirect_uri=http%3A%2F%2Fsito.example%2Fcb`;
  return testServer.html(`<!doctype html><title>Sito ${marca}</title>
    <button id="accedi" onclick='window.open(${JSON.stringify(login)}, "_blank", "width=480,height=600")'>Accedi con…</button>`);
}

async function apriFinestrella(app, sito, marca) {
  let pagina = null;
  await expect.poll(async () => {
    pagina = app.windows().find((w) => { try { return w.url() === sito; } catch (_) { return false; } });
    return pagina ? pagina.evaluate(() => document.documentElement.dataset.filoContentReady === '1').catch(() => false) : false;
  }, { timeout: 10000 }).toBe(true);
  await pagina.click('#accedi');
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }, m) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(`client_id=${m}`));
    if (!w) return 'nessuna finestrella';
    try { return await w.webContents.executeJavaScript('document.documentElement.dataset.filoContentReady || "non pronta"'); } catch (_) { return 'non pronta'; }
  }, marca), { timeout: 10000 }).toBe('1');
}

function fileSotto(dir) {
  const out = [];
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    let st;
    try { st = statSync(p); } catch (_) { continue; }
    if (st.isDirectory()) out.push(...fileSotto(p));
    else out.push(p);
  }
  return out;
}

test('spiegazione chiesta nella finestrella di accesso in incognito: chiuso l\'incognito, la cronologia AI non la mostra e il disco non la tiene', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  const MARCA = 'segretofinestrella1806';
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.EXPLAIN_LINK]: 'deepseek-flash', [C.ACTIONS.EXPLAIN]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      const text = 'spiegazione finta segretofinestrella1806';
      try { onDelta && onDelta(text); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
  const sito = sitoConAccesso(testServer, 'filo1806s');
  await apriIncognitoCon(app, shell, sito);
  await apriFinestrella(app, sito, 'filo1806s');
  const codice = `(() => {
    window.__esito1806 = 'in corso';
    const port = chrome.runtime.connect({ name: SN_MSG.PORTS.AI_STREAM });
    port.onMessage.addListener((m) => { if (m.type === 'done') window.__esito1806 = 'done'; if (m.type === 'error') window.__esito1806 = 'error ' + (m.error || ''); });
    port.postMessage({ type: 'start', action: 'explain_link', payload: { url: 'https://esempio.test/${MARCA}', anchorText: '${MARCA}' }, origin: location.href });
    return true;
  })()`;
  const nellaFinestrella = (c) => app.evaluate(async ({ webContents }, { c, mondo }) => {
    const wc = webContents.getAllWebContents().find((w) => !w.isDestroyed() && String(w.getURL()).includes('client_id=filo1806s'));
    return wc.executeJavaScriptInIsolatedWorld(mondo, [{ code: c }]);
  }, { c, mondo: MONDO_CONTENT_SCRIPT });
  await nellaFinestrella(codice);
  await expect.poll(() => nellaFinestrella('window.__esito1806'), { timeout: 15000 }).toBe('done');

  // Dentro l'incognito la voce c'è: la richiesta è passata davvero di lì.
  const inIncognito = await app.evaluate(async () => globalThis.__filoStorage.runIncognito(async () => JSON.stringify(await globalThis.SN_HISTORY.list())));
  expect(inIncognito).toContain(MARCA);

  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs).close(); });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs)), { timeout: 10000 }).toBe(false);

  const normale = await app.evaluate(async () => JSON.stringify(await globalThis.SN_HISTORY.list()));
  expect(normale, 'la cronologia AI della finestra normale non mostra la spiegazione dell\'incognito').not.toContain(MARCA);
  const dati = await app.evaluate(async () => { await globalThis.__filoStorage.whenSettled(); return process.env.FILO_USER_DATA; });
  await new Promise((r) => setTimeout(r, 1500));
  const conMarca = fileSotto(dati).filter((f) => { try { return readFileSync(f, 'latin1').includes(MARCA); } catch (_) { return false; } });
  expect(conMarca, 'nessun file della cartella dati tiene la spiegazione chiesta in incognito').toEqual([]);
});

test('con l\'accesso in attesa, il clic sull\'icona del profilo nella finestra incognito riporta davanti la scheda di Google', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate(() => window.filoShell.tabs.open('filo://history/history.html'));
  await expect.poll(() => schedeSu(app, pagina).then((s) => s[0] && s[0].attiva)).toBe(false);
  await shell.evaluate(() => window.filoShell.openIncognito());
  const inc = await shellIncognito(app);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    globalThis.__davanti = 0;
    const focus = w.focus.bind(w);
    w.focus = (...a) => { globalThis.__davanti++; return focus(...a); };
  });
  await expect.poll(() => inc.evaluate(() => document.getElementById('nav-account').dataset.tip || ''), { timeout: 8000 }).toMatch(/Accesso in corso/);
  await inc.evaluate(() => document.getElementById('nav-account').click());
  await expect.poll(() => schedeSu(app, pagina).then((s) => s.map((x) => `${x.id}:${x.attiva}`).join()), { timeout: 5_000 })
    .toBe(`${scheda.id}:true`);
  expect(await app.evaluate(() => globalThis.__davanti), 'la finestra normale con la scheda di Google viene davanti').toBeGreaterThan(0);
});

test('la scheda d\'accesso portata sulla home di Filo è dell\'utente: chiusa, nessun «Accesso annullato»', async ({ app, shell, testServer }) => {
  const pagina = await googleFinto(app, testServer);
  await shell.evaluate(() => { window.__esito = window.filoShell.auth.signIn(); });
  await indirizzoDellAccesso(app, pagina);
  const [scheda] = await schedeSu(app, pagina);
  await shell.evaluate((id) => window.filoShell.tabs.navigate(id, 'filo://newtab/'), scheda.id);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, id) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === id);
    return t ? String(t.url || '') : 'chiusa';
  }, scheda.id), { timeout: 8000 }).toMatch(/^filo:\/\/newtab/);
  await shell.evaluate(() => { window.__chiuso = null; window.__esito.then((r) => { window.__chiuso = r; }, (e) => { window.__chiuso = { errore: String(e && e.message) }; }); });
  await shell.evaluate((id) => window.filoShell.tabs.close(id), scheda.id);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await shell.evaluate(() => window.__chiuso), 'una scheda che mostra la home non annulla l\'accesso').toBe(null);
});
