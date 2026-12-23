// #1476.3 — dopo un riavvio Ctrl/Cmd+Shift+T non ridà una scheda già tornata (dal tasto, dal filo della home), ma
// quella persa davvero. #1476.4, #2376 — una chiusura in blocco torna con una pressione, nel suo ordine.
// Logica pura: tests/unit/schedeChiuse.test.mjs.

import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function urls(app) {
  return app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.tabs.map((t) => t.url));
}

// Il tasto vero: before-input-event della scheda attiva.
function premi(app, keyCode, modifiers) {
  return app.evaluate(({ BrowserWindow }, { keyCode, modifiers }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId);
    t.view.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
  }, { keyCode, modifiers });
}
const riapri = (app) => premi(app, 'T', ['control', 'shift']);

function apriEAspetta(app, url) {
  return app.evaluate(async ({ BrowserWindow }, url) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    const id = tm.openTab(url);
    const t0 = Date.now();
    while (Date.now() - t0 < 10_000) {
      const tab = tm.tabs.find((t) => t.id === id);
      if (tab && tab.url === url && !tab.loading) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    return id;
  }, url);
}

const archiviata = (app, url) => expect.poll(() => app.evaluate(async (_e, u) =>
  (await globalThis.SN_ARCHIVED_TABS.list()).some((t) => t.url === u), url), { timeout: 10_000 }).toBe(true);

// Due avvii sulla stessa cartella dati: nel primo `prima(app)`, poi Filo si chiude e si riapre.
async function dueAvvii(prima, dopo) {
  const userData = cartellaTemporanea('filo-riapri-riavvio-');
  const avvia = async () => {
    const app = await electron.launch({
      args: [...argomentiScala, '.'],
      cwd: RADICE,
      env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
    });
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    return app;
  };
  let app = null;
  try {
    app = await avvia();
    await prima(app);
    // Il salvataggio della sessione aspetta un attimo dopo l'ultima modifica.
    await sleep(1500);
    await chiudiApp(app);
    app = await avvia();
    await dopo(app);
  } finally {
    if (app) await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
}

// Chiude A poi B: B è la più recente. Per id: appena avviato, il fuoco può non essere ancora sulla scheda aperta.
const chiudiScheda = (app, id) => app.evaluate(({ BrowserWindow }, id) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.closeTab(id, { via: 'tasto' });
}, id);

async function chiudiAPoiB(app, a, b) {
  await chiudiScheda(app, await apriEAspetta(app, a));
  await expect.poll(() => urls(app).then((u) => u.includes(a)), { timeout: 10_000 }).toBe(false);
  await chiudiScheda(app, await apriEAspetta(app, b));
  await expect.poll(() => urls(app).then((u) => u.includes(b)), { timeout: 10_000 }).toBe(false);
  await archiviata(app, a);
  await archiviata(app, b);
}

// Dopo il riavvio: B è tornata con la sessione, e il tasto ridà A, senza un secondo B.
async function dopoIlRiavvioTornaA(app, a, b) {
  await expect.poll(() => urls(app).then((u) => u.includes(b)), { timeout: 20_000 }).toBe(true);
  const prima = (await urls(app)).length;
  await riapri(app);
  await expect.poll(() => urls(app).then((u) => u.length), { timeout: 10_000 }).toBe(prima + 1);
  const fine = await urls(app);
  expect(fine).toContain(a);
  expect(fine.filter((u) => u === b)).toHaveLength(1);
}

test('#1476.3 dopo un riavvio Ctrl+Shift+T non ridà la scheda già riaperta col tasto, ma quella persa', async ({ testServer }) => {
  test.setTimeout(150_000);
  const a = testServer.html('<title>A</title><h1>A</h1>');
  const b = testServer.html('<title>B</title><h1>B</h1>');
  await dueAvvii(async (app) => {
    await chiudiAPoiB(app, a, b);
    await riapri(app);
    await expect.poll(() => urls(app).then((u) => u.includes(b)), { timeout: 10_000 }).toBe(true);
  }, (app) => dopoIlRiavvioTornaA(app, a, b));
});

for (const strada of [
  { nome: 'dalla sua voce nel filo della home', msg: (b, id) => ({ type: 'reopen_archived_tab', id }) },
  { nome: 'dal suo indirizzo nel filo della home', msg: (b) => ({ type: 'reopen_archived_tab', url: b, perIndirizzo: true }) },
]) {
  test(`#1476.3 dopo un riavvio Ctrl+Shift+T non ridà la scheda riaperta ${strada.nome}`, async ({ testServer }) => {
    test.setTimeout(150_000);
    const a = testServer.html('<title>A</title><h1>A</h1>');
    const b = testServer.html('<title>B</title><h1>B</h1>');
    await dueAvvii(async (app) => {
      await chiudiAPoiB(app, a, b);
      const id = await app.evaluate(async (_e, u) =>
        (await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.url === u).id, b);
      const home = await apriEAspetta(app, 'filo://newtab/');
      let pagina = null;
      await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, home)), { timeout: 10_000 }).toBe(true);
      const r = await pagina.evaluate((m) => chrome.runtime.sendMessage(m), strada.msg(b, id));
      expect(r && r.ok).toBe(true);
      await expect.poll(() => urls(app).then((u) => u.includes(b)), { timeout: 10_000 }).toBe(true);
    }, (app) => dopoIlRiavvioTornaA(app, a, b));
  });
}

// Una pressione: tornano tutte insieme (#2376), e si guarda l'ordine.
async function riapriTutte(app, attese, chiuse) {
  const prima = (await urls(app)).length;
  await riapri(app);
  await expect.poll(() => urls(app).then((v) => attese.every((x) => v.includes(x))), { timeout: 10_000 }).toBe(true);
  const fine = await urls(app);
  expect(fine.length - prima, 'una pressione sola le ha ridate tutte').toBe(chiuse);
  return fine.filter((u) => attese.includes(u));
}

// Per ogni indirizzo: la scheda davanti, e se la sua pagina si è caricata (una rinviata non ha ancora un indirizzo).
function stato(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    return {
      davanti: (tm.tabs.find((t) => t.id === tm.activeId) || {}).url,
      caricate: tm.tabs.filter((t) => { try { return t.view.webContents.getURL() === t.url; } catch (_) { return false; } }).map((t) => t.url),
      ids: Object.fromEntries(tm.tabs.map((t) => [t.url, t.id])),
    };
  });
}

const attiva = (app, id) => app.evaluate(({ BrowserWindow }, id) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activate(id);
}, id);

// «Chiudi tutte» dalla home dopo aver guardato per ultima Y: il messaggio di «/clear all» scritto nella home.
async function chiudiTutteDallaHome(app, x, y, z) {
  const ids = {};
  for (const u of [x, y, z]) ids[u] = await apriEAspetta(app, u);
  await attiva(app, ids[y]);
  const home = await apriEAspetta(app, 'filo://newtab/');
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, home)), { timeout: 10_000 }).toBe(true);
  // La home si chiude con le altre, la risposta non arriva, e la pagina può sparire prima che `evaluate` torni: conta
  // la verifica sotto.
  await pagina.evaluate(() => { chrome.runtime.sendMessage({ type: 'close_all_tabs' }); }).catch(() => {});
  await expect.poll(() => urls(app).then((u) => [x, y, z].some((v) => u.includes(v))), { timeout: 10_000 }).toBe(false);
}

test('#2376 dopo «chiudi tutte» dalla home, una pressione di Ctrl+Shift+T ridà X, Y, Z in ordine e carica solo quella davanti', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const [x, y, z] = ['X', 'Y', 'Z'].map((n) => testServer.html(`<title>${n}</title><h1>${n}</h1>`));
  await chiudiTutteDallaHome(app, x, y, z);
  const prima = (await urls(app)).length;
  const t0 = Date.now();
  await riapri(app);
  await expect.poll(() => urls(app).then((u) => u.filter((v) => [x, y, z].includes(v))), { timeout: 10_000 }).toEqual([x, y, z]);
  console.log(`[#2376] gruppo di tre riaperto in ${Date.now() - t0} ms`);
  expect((await urls(app)).length).toBe(prima + 3);
  // Davanti torna quella guardata per ultima, ed è la sola caricata; le altre si caricano quando le si guarda.
  await expect.poll(() => stato(app).then((s) => s.davanti), { timeout: 10_000 }).toBe(y);
  await expect.poll(() => stato(app).then((s) => s.caricate.includes(y)), { timeout: 10_000 }).toBe(true);
  const s = await stato(app);
  expect(s.caricate).not.toContain(x);
  expect(s.caricate).not.toContain(z);
  await attiva(app, s.ids[z]);
  await expect.poll(() => stato(app).then((v) => v.caricate.includes(z)), { timeout: 10_000 }).toBe(true);
  expect((await stato(app)).caricate).not.toContain(x);
});

test('#2376 chiuse una alla volta, ogni pressione di Ctrl+Shift+T ne riapre una', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const [p, q] = ['P', 'Q'].map((n) => testServer.html(`<title>${n}</title><h1>${n}</h1>`));
  await chiudiScheda(app, await apriEAspetta(app, p));
  await chiudiScheda(app, await apriEAspetta(app, q));
  await expect.poll(() => urls(app).then((u) => u.includes(p) || u.includes(q)), { timeout: 10_000 }).toBe(false);
  const prima = (await urls(app)).length;
  await riapri(app);
  await expect.poll(() => urls(app).then((u) => u.length), { timeout: 10_000 }).toBe(prima + 1);
  expect(await urls(app)).toContain(q);
  expect(await urls(app)).not.toContain(p);
  await riapri(app);
  await expect.poll(() => urls(app).then((u) => u.includes(p)), { timeout: 10_000 }).toBe(true);
  expect((await urls(app)).length).toBe(prima + 2);
});

test('#2376 dopo un riavvio, il gruppo di «chiudi tutte» torna ancora con una pressione, nel suo ordine', async ({ testServer }) => {
  test.setTimeout(150_000);
  const [x, y, z] = ['X', 'Y', 'Z'].map((n) => testServer.html(`<title>${n}</title><h1>${n}</h1>`));
  await dueAvvii(async (app) => {
    await chiudiTutteDallaHome(app, x, y, z);
    for (const u of [x, y, z]) await archiviata(app, u);
  }, async (app) => {
    // La sessione rimessa: il tasto arriva alla scheda davanti, che c'è solo da lì.
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
      return tm.tabs.some((t) => t.id === tm.activeId);
    }), { timeout: 20_000 }).toBe(true);
    await riapri(app);
    await expect.poll(() => urls(app).then((u) => u.filter((v) => [x, y, z].includes(v))), { timeout: 15_000 }).toEqual([x, y, z]);
    await expect.poll(() => stato(app).then((s) => s.davanti), { timeout: 10_000 }).toBe(y);
  });
});

test('#1476.4 chiuse insieme dalla chat fra altre che restano, tornano ognuna fra le sue vicine', async ({ app, shell, testServer }) => {
  await shell.waitForLoadState('domcontentloaded');
  const [a, x, b, y, c] = ['A', 'X', 'B', 'Y', 'C'].map((n) => testServer.html(`<title>${n}</title><h1>${n}</h1>`));
  const ids = {};
  for (const [n, u] of [['a', a], ['x', x], ['b', b], ['y', y], ['c', c]]) ids[n] = await apriEAspetta(app, u);
  const tutte = [a, x, b, y, c];
  const prima = (await urls(app)).filter((u) => tutte.includes(u));
  expect(prima).toEqual(tutte);
  // La porta della chat (CHIUDI_SCHEDE): più schede in un colpo.
  await app.evaluate(({ BrowserWindow }, chiuse) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.chiudiSchede(chiuse, { via: 'chat' });
  }, [ids.x, ids.y]);
  await expect.poll(() => urls(app).then((u) => u.includes(x) || u.includes(y)), { timeout: 10_000 }).toBe(false);

  expect(await riapriTutte(app, tutte, 2)).toEqual(tutte);
});
