// #756.1 — in Privacy massima «Dimentica questo sito adesso» (tasto destro sulla scheda e chat) butta subito la sessione
// del sito, e la pagina riparte senza i suoi cookie; il margine prima di dimenticare un sito lasciato si sceglie in
// Preferenze → Avanzate e in chat.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { pdf } from './helpers/documentiFinti.mjs';
import { tastoDestro, aspettaMenu, scegli, fotoDelMenu } from './helpers/menuLinguetta.mjs';
import { confermaSopraPagina, confirmText, clickConfirm } from './helpers/confirm.mjs';

let server;
let port;

// /p?set mette il cookie; ogni pagina scrive nel titolo quello che il sito ha ricevuto.
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const head = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
    if (u.pathname.endsWith('.pdf')) { res.writeHead(200, { 'Content-Type': 'application/pdf' }); res.end(pdf([['Totale da pagare']])); return; }
    if (u.searchParams.has('set')) head['Set-Cookie'] = 'sess=abc; Max-Age=86400; Path=/';
    res.writeHead(200, head);
    res.end(`<!doctype html><meta charset="utf-8"><title>C=${(req.headers.cookie || '-').replace(/[<&]/g, '')}</title><p>pagina`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});

test.afterAll(async () => {
  try { server.closeAllConnections?.(); } catch (_) {}
  await new Promise((r) => server.close(r));
});

const sito = (p) => `http://127.0.0.1:${port}${p}`;

async function privacy(app, shell) {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: [] } } } }));
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .some((w) => w._filoTabs && w._filoTabs.cookieMode === 'privacy')), { timeout: 5000 }).toBe(true);
}

async function apri(app, url) {
  return app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.openTab(u), url);
}

async function titolo(app, id) {
  let t = '';
  await expect.poll(async () => {
    t = await app.evaluate(({ BrowserWindow }, i) => {
      for (const w of BrowserWindow.getAllWindows()) {
        const tab = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === i);
        const wc = tab && tab.view && tab.view.webContents;
        if (wc && !wc.isDestroyed() && !wc.isLoading()) return wc.getTitle();
      }
      return '';
    }, id);
    return t.startsWith('C=');
  }, { timeout: 15_000 }).toBe(true);
  return t;
}

const partizione = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const tab = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === i);
    if (tab) return tab.partition || null;
  }
  return null;
}, id);

const chiudi = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.closeTab(i);
}, id);

// Dal menu si chiede prima (#2556): i cookie buttati non tornano.
async function rispondi(app, come) {
  const domanda = await confermaSopraPagina(app);
  expect(await confirmText(domanda)).toMatch(/Dimenticare .*127\.0\.0\.1/);
  await clickConfirm(domanda, come);
}

test('dal tasto destro sulla scheda: chiede, poi il sito si dimentica subito e la pagina riparte senza i suoi cookie', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await privacy(app, shell);
  const primo = await apri(app, sito('/p?set'));
  await titolo(app, primo);
  const id = await apri(app, sito('/p'));
  expect(await titolo(app, id)).toBe('C=sess=abc');
  await chiudi(app, primo);
  const prima = await partizione(app, id);
  expect(prima).toMatch(/^filo-priv-127\.0\.0\.1/);

  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
  await fotoDelMenu(app, 'tests/.shots/menu-dimentica-sito.png');
  await scegli(app, 'Dimentica questo sito adesso');
  await rispondi(app, 'cancel');
  await shell.waitForTimeout(500);
  expect(await partizione(app, id), 'detto di no, resta tutto').toBe(prima);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
  await scegli(app, 'Dimentica questo sito adesso');
  const t0 = Date.now();
  await rispondi(app, 'ok');
  await expect.poll(() => partizione(app, id), { timeout: 10_000 }).not.toBe(prima);
  expect(await titolo(app, id), 'la pagina è ancora dentro coi cookie buttati').toBe('C=-');
  test.info().annotations.push({ type: 'tempo', description: `dimentica e ricarica: ${Date.now() - t0} ms` });
  // Ricaricando, il cookie non torna: il jar vecchio è buttato, non solo lasciato.
  await app.evaluate(({ BrowserWindow }, i) => {
    const tab = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.find((x) => x.id === i);
    tab.view.webContents.reload();
  }, id);
  expect(await titolo(app, id)).toBe('C=-');
});

// #3490 — la scheda che mostra un PDF del sito nel lettore di Filo è ancora una scheda del sito.
test('leggere un PDF del sito tiene l\'accesso oltre il margine, e dalla sua scheda il sito si dimentica', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await privacy(app, shell);
  const laScheda = (id, fai, url) => app.evaluate(({ BrowserWindow }, [i, f, u]) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    if (f) tm[f](i, u);
    return tm.tabs.find((x) => x.id === i).view.webContents.getURL();
  }, [id, fai, url]);
  const id = await apri(app, sito('/p?set'));
  await titolo(app, id);
  await laScheda(id, 'navigate', sito('/p'));
  await expect.poll(() => titolo(app, id)).toBe('C=sess=abc');
  // Il margine vero è di minuti.
  await app.evaluate(() => globalThis.__filoCookies.impostaMargineUscita(2_000));
  const alPdf = async () => {
    await laScheda(id, 'navigate', sito('/bolletta.pdf'));
    await expect.poll(() => laScheda(id), { timeout: 15_000 }).toContain('filo://pdf/');
  };
  await alPdf();
  await new Promise((r) => setTimeout(r, 5_000));
  await laScheda(id, 'goBack');
  expect(await titolo(app, id), 'leggendo il PDF il sito è stato dimenticato').toBe('C=sess=abc');

  await alPdf();
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
  await scegli(app, 'Dimentica questo sito adesso');
  await rispondi(app, 'ok');
  await expect(shell.locator(`.tab[data-id="${id}"]`), 'il PDF resta aperto').toContainText('bolletta');
  await laScheda(id, 'goBack');
  expect(await titolo(app, id)).toBe('C=-');
});

// #1805.2 — in incognito il jar del sito è della sola finestra e non cambia nome: «Dimentica» lo svuota con la stessa
// pulizia della finestra normale, permessi dati in quella sessione compresi.
test('in incognito con Privacy massima: dal tasto destro il sito riparte senza cookie e senza i permessi dati', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await privacy(app, shell);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  await expect.poll(async () => {
    inc = await app.evaluate(({ BrowserWindow }) => (BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs) || {}).id || null);
    return !!inc;
  }, { timeout: 15_000 }).toBe(true);
  const apriInc = (u) => app.evaluate(({ BrowserWindow }, a) => BrowserWindow.fromId(a.w)._filoTabs.openTab(a.u), { w: inc, u });
  const primo = await apriInc(sito('/p?set'));
  await titolo(app, primo);
  const id = await apriInc(sito('/p'));
  expect(await titolo(app, id)).toBe('C=sess=abc');
  const part = await partizione(app, id);
  expect(part).toMatch(/^filo-incognito-.*-priv-127\.0\.0\.1/);
  // Un permesso dato al sito in questa sessione, come lo ricorda Filo.
  const scelte = () => app.evaluate(({ BrowserWindow }, i) => {
    const tab = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).find((x) => x.id === i);
    const s = tab.view.webContents.session._filoScelte;
    return s ? [...s.keys()] : [];
  }, id);
  await app.evaluate(({ BrowserWindow }, a) => {
    const tab = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).find((x) => x.id === a.id);
    tab.view.webContents.session._filoScelte = new Map([[`${a.origine}|media`, true]]);
  }, { id, origine: sito('') });
  expect(await scelte()).toHaveLength(1);

  const shellInc = app.windows().find((w) => { try { return w.url().includes('shell.html?incognito=1'); } catch (_) { return false; } });
  await shellInc.waitForSelector(`.tab[data-id="${id}"]`, { timeout: 10_000 });
  await tastoDestro(shellInc, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Dimentica questo sito adesso'));
  await fotoDelMenu(app, 'tests/.shots/menu-dimentica-sito-incognito.png');
  const t0 = Date.now();
  await scegli(app, 'Dimentica questo sito adesso');
  await rispondi(app, 'ok');
  await expect.poll(() => titolo(app, id), { timeout: 15_000 }).toBe('C=-');
  test.info().annotations.push({ type: 'tempo', description: `dimentica e ricarica in incognito: ${Date.now() - t0} ms` });
  expect(await scelte(), 'il sito tiene il permesso dato prima di «Dimentica»').toEqual([]);
  expect(await partizione(app, id), 'il jar dell\'incognito resta della sua finestra').toBe(part);
});

test('la voce non c\'è in Automatico né per un sito dove l\'accesso resta', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const id = await apri(app, sito('/p'));
  await titolo(app, id);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const voci = await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  expect(voci.map((x) => x.testo)).not.toContain('Dimentica questo sito adesso');
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: ['127.0.0.1'] } } } }));
  await expect.poll(() => partizione(app, id), { timeout: 10_000 }).toMatch(/^persist:/);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const fidato = await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Duplica'));
  expect(fidato.map((x) => x.testo)).not.toContain('Dimentica questo sito adesso');
  const r = await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'DIMENTICA_SITO' }, {}));
  expect(r.executed).toBe(false);
});

test('in chat «dimentica questo sito» fa lo stesso della voce del menu', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await privacy(app, shell);
  const primo = await apri(app, sito('/p?set'));
  await titolo(app, primo);
  await chiudi(app, primo);
  const id = await apri(app, sito('/p'));
  expect(await titolo(app, id)).toBe('C=sess=abc');
  const r = await app.evaluate((_e) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'DIMENTICA_SITO' }, {}));
  expect(r.executed).toBe(true);
  await expect.poll(() => titolo(app, id), { timeout: 15_000 }).toBe('C=-');
});

test('il margine si sceglie in Preferenze → Avanzate: con «Subito» il sito si dimentica appena ne chiudi l\'ultima scheda', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await privacy(app, shell);
  const pref = await openTab('filo://preferences/preferences.html');
  const scelta = pref.locator('#dimenticaSitoDopo');
  await expect(scelta).toHaveValue('5');
  await scelta.scrollIntoViewIfNeeded();
  await pref.screenshot({ path: 'tests/.shots/preferenze-dimentica-sito.png' });
  await scelta.selectOption('0');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cookies.dimenticaDopoMin)).toBe(0);

  const primo = await apri(app, sito('/p?set'));
  await titolo(app, primo);
  await chiudi(app, primo);
  // Nessuna scheda del sito: con «Subito» la sessione se ne va senza aspettare i cinque minuti.
  await expect.poll(async () => {
    const id = await apri(app, sito('/p?guarda=' + Date.now()));
    const t = await titolo(app, id);
    await chiudi(app, id);
    return t;
  }, { timeout: 20_000 }).toBe('C=-');

  // E dalla chat si torna a un'ora.
  const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'dimentica_sito_dopo', valore: 'un\'ora' }, {}));
  expect(r.executed).toBe(true);
  await expect(scelta).toHaveValue('60');
});
