// Esplorazione della verifica #1905.3, giro 2: registra gli esiti, non asserisce.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync, copyFileSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const schedaFile = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => String(x.url || '').endsWith(fine));
  return t ? t.id : null;
}, fine);
const infoScheda = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.id === i);
  return t ? { url: t.url, title: t.title, wc: t.view.webContents.getURL(), numero: tm.tabs.indexOf(t) + 1, attiva: tm.activeId === i } : null;
}, id);
const attiva = (app, id) => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
const log = (...a) => console.log('ESPLORA', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));

function cartella(pref = 'ver19053g2-') {
  const radice = cartellaTemporanea(pref);
  const dir = join(radice, 'Report');
  const fuori = join(radice, 'altrove');
  mkdirSync(dir, { recursive: true });
  mkdirSync(fuori, { recursive: true });
  writeFileSync(join(fuori, 'segreto.html'), '<!doctype html><title>Segreto</title><p>SEGRETO-FUORI</p>');
  return { dir, fuori };
}

test('esplora: collegamenti a file fuori cartella, salti verso la pagina d\'errore e il suo Riprova', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const { dir, fuori } = cartella();
  const segreto = join(fuori, 'segreto.html');
  const errore = (file, extra = '') => `filo://error/error.html?url=${encodeURIComponent(pathToFileURL(file).href)}&code=file&desc=assente${extra}`;
  writeFileSync(join(dir, 'indice.html'), `<!doctype html><meta charset="utf-8"><title>Indice</title>
<a id="fuori" href="${pathToFileURL(segreto).href}">fuori</a>
<a id="passwd" href="file:///etc/hostname">sistema</a>`);
  await home(app);
  const indice = join(dir, 'indice.html');
  expect((await execAction(app, { type: 'NAVIGA', url: indice }, { parole: `aprimi ${indice}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  for (const link of ['fuori', 'passwd']) {
    const p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('file:') && x.url().endsWith('indice.html'));
    await expect(p).toHaveTitle('Indice', { timeout: 10_000 });
    await p.locator(`#${link}`).click({ noWaitAfter: true });
    await p.waitForTimeout(2500).catch(() => {});
    const info = await infoScheda(app, id);
    const err = await paginaDellaScheda(app, id, (x) => x.url().startsWith('filo://error')).catch(() => null);
    let dati = null;
    if (err) {
      dati = await err.evaluate(() => ({ titolo: document.getElementById('err-title')?.textContent, testo: document.body.innerText.slice(0, 300), riprova: !!document.getElementById('err-retry') && getComputedStyle(document.getElementById('err-retry')).display !== 'none' }));
      mkdirSync(SHOTS, { recursive: true });
      await err.screenshot({ path: join(SHOTS, `ver19053g2-link-${link}.png`) });
      if (dati.riprova) {
        await err.locator('#err-retry').click().catch(() => {});
        await err.waitForTimeout(2000).catch(() => {});
      }
    }
    const dopo = await infoScheda(app, id);
    const corpo = await app.evaluate(async ({ BrowserWindow }, i) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
      try { return await t.view.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0, 200) : ""'); } catch (e) { return String(e); }
    }, id);
    log('link', link, info, dati, 'DOPO RIPROVA', dopo, corpo);
    // Torna all'indice.
    await app.evaluate(({ BrowserWindow }, { i, u }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i).view.webContents.loadURL(u), { i: id, u: pathToFileURL(indice).href }).catch(() => {});
    await new Promise((r) => setTimeout(r, 1500));
  }
  // Una pagina locale che salta da sé verso la pagina d'errore col file fuori e riprova=1.
  const p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('file:') && x.url().endsWith('indice.html'));
  await p.evaluate((u) => { location.href = u; }, errore(segreto, '&riprova=1')).catch(() => {});
  await new Promise((r) => setTimeout(r, 2500));
  const corpo2 = await app.evaluate(async ({ BrowserWindow }, i) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
    try { return { u: t.view.webContents.getURL(), testo: await t.view.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0, 200) : ""') }; } catch (e) { return String(e); }
  }, id);
  log('salto da pagina locale verso errore riprova', corpo2);
  // Un sito che salta verso la pagina d'errore col file e riprova=1.
  const sito = await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: true }), testServer.html('<title>Sito</title><p>sito</p>'));
  await new Promise((r) => setTimeout(r, 1500));
  const ps = await paginaDellaScheda(app, sito, (x) => x.url().startsWith('http'));
  await ps.evaluate((u) => { location.href = u; }, errore(segreto, '&riprova=1')).catch(() => {});
  await new Promise((r) => setTimeout(r, 2500));
  const corpo3 = await app.evaluate(async ({ BrowserWindow }, i) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
    try { return { u: t.view.webContents.getURL(), url: t.url, testo: await t.view.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0, 200) : ""') }; } catch (e) { return String(e); }
  }, sito);
  log('salto da sito verso errore riprova', corpo3);
});

test('esplora: lettura della scheda che dice File non trovato, «questa pagina» senza numero, testo e immagine', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const { dir } = cartella();
  const report = join(dir, 'vendite.html');
  writeFileSync(report, '<!doctype html><meta charset="utf-8"><title>Vendite</title><p id="n">x</p><script>document.getElementById("n").textContent = "Totale " + (4000 + 217);</script>');
  const sparito = join(dir, 'sparito.html');
  writeFileSync(sparito, '<!doctype html><meta charset="utf-8"><title>Sparito</title><p>CONTENUTO-VECCHIO</p>');
  const txt = join(dir, 'note.txt');
  writeFileSync(txt, 'Appunti: budget 1234 euro');
  const png = join(dir, 'foto.png');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'provenienza', 'c2pa-ufficiale-ai.png'), png);
  await home(app);
  await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: true }), testServer.html('<title>Sito di prima</title><p>SITO-DI-PRIMA</p>'));
  await new Promise((r) => setTimeout(r, 1000));
  for (const f of [sparito, txt, png, report]) expect((await execAction(app, { type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` })).executed).toBe(true);
  let idS = null;
  await expect.poll(async () => (idS = await schedaFile(app, 'sparito.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(async () => (await infoScheda(app, idS)).title, { timeout: 10_000 }).toBe('Sparito');
  rmSync(sparito);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.reload(i), idS);
  await new Promise((r) => setTimeout(r, 3000));
  for (const fine of ['sparito.html', 'note.txt', 'foto.png', 'vendite.html']) {
    const id = await schedaFile(app, fine);
    const info = await infoScheda(app, id);
    const r = await execAction(app, { type: 'LEGGI_PAGINA', scheda: info.numero }, { parole: 'cosa dice la pagina che ho aperto?' });
    log('leggi per numero', fine, info, JSON.stringify(r.output).slice(0, 400));
  }
  // Senza numero né indirizzo, con la scheda del report davanti e poi dalla home.
  const idR = await schedaFile(app, 'vendite.html');
  await attiva(app, idR);
  const davanti = await execAction(app, { type: 'LEGGI_PAGINA' }, { parole: 'riassumi questa pagina' });
  log('leggi senza bersaglio, report davanti', JSON.stringify(davanti.output || davanti).slice(0, 300));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
  });
  const dallaHome = await execAction(app, { type: 'LEGGI_PAGINA' }, { parole: 'riassumi la pagina che ho aperto' });
  log('leggi senza bersaglio, dalla home', JSON.stringify(dallaHome.output || dallaHome).slice(0, 300));
  // La scheda d'errore davanti: senza bersaglio.
  await attiva(app, idS);
  const errDavanti = await execAction(app, { type: 'LEGGI_PAGINA' }, { parole: 'cosa dice questa pagina' });
  log('leggi senza bersaglio, errore davanti', JSON.stringify(errDavanti.output || errDavanti).slice(0, 300));
  // Altre azioni «sulla pagina davanti» con la scheda del report davanti.
  await attiva(app, idR);
  for (const action of [{ type: 'TIENI_APERTA' }, { type: 'REGOLA_PROXY_DOMINIO', country: 'fr' }, { type: 'ZOOM_PAGINA', livello: 150 }]) {
    const r = await execAction(app, action, { parole: 'questa pagina' }).catch((e) => ({ errore: String(e) }));
    log('azione', action.type, JSON.stringify({ ex: r.executed, nc: r.needsConfirm, out: r.output, d: r.describe }).slice(0, 400));
  }
});

test('esplora: percorsi con sviste, apertura contro lettura', async ({ app }) => {
  test.setTimeout(120_000);
  const radice = cartellaTemporanea('ver19053g2t-');
  const dir = join(radice, 'Società');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'bilancio annuale.html'), '<!doctype html><title>Bilancio</title><p>b</p>');
  writeFileSync(join(dir, 'Report.html'), '<!doctype html><title>Report</title><p>r</p>');
  writeFileSync(join(dir, 'lettera.docx'), 'PK finto');
  mkdirSync(join(dir, 'Cartella – due'), { recursive: true });
  await home(app);
  const casi = [
    join(dir, 'bilancio  annuale.html'),
    join(radice, 'Societa', 'bilancio annuale.html'),
    join(dir, 'report.html'),
    join(dir, 'bilancio annuale.html '),
    join(dir, 'bilancio annuale.html'),
    join(dir, 'lettera.docx'),
    join(dir, 'Cartella - due'),
    pathToFileURL(join(dir, 'bilancio  annuale.html')).href,
    `"${join(dir, 'bilancio annuale.html')}"`,
  ];
  for (const scritto of casi) {
    const parole = `aprimi ${scritto}`;
    const r = await execAction(app, { type: 'NAVIGA', url: scritto }, { parole });
    const lettura = await execAction(app, { type: 'LEGGI_DOCUMENTO', percorso: scritto.startsWith('file:') ? decodeURIComponent(new URL(scritto).pathname) : scritto }, { parole: `leggimi ${scritto}`, confirmed: true });
    const aperte = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
      .filter((t) => /^file:/.test(t.url || '')).map((t) => decodeURIComponent(t.url.split('/').pop()) + ' -> ' + t.view.webContents.getURL().slice(0, 40)));
    log('toll', scritto, { ex: r.executed, nc: r.needsConfirm, out: r.output, desc: JSON.stringify(r.describe || '').slice(0, 160), aperte },
      'LETTURA', { ex: lettura.executed, nc: lettura.needsConfirm, out: JSON.stringify(lettura.output || {}).slice(0, 200) });
  }
});

test('esplora: PDF e immagine spariti e ricaricati, e la sessione riaperta con un PDF spostato', async ({ app }) => {
  test.setTimeout(120_000);
  const { dir } = cartella();
  const pdf = join(dir, 'conto.pdf');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'documenti', 'documento-con-testo.pdf'), pdf);
  const png = join(dir, 'foto.png');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'provenienza', 'c2pa-ufficiale-ai.png'), png);
  await home(app);
  for (const f of [pdf, png]) expect((await execAction(app, { type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` })).executed).toBe(true);
  await new Promise((r) => setTimeout(r, 2500));
  const copiaPdf = readFileSync(pdf);
  rmSync(pdf); rmSync(png);
  for (const fine of ['conto.pdf', 'foto.png']) {
    const id = await schedaFile(app, fine);
    await attiva(app, id);
    await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.reload(i), id);
    await new Promise((r) => setTimeout(r, 3000));
    const info = await infoScheda(app, id);
    const err = await paginaDellaScheda(app, id, (x) => x.url().startsWith('filo://error')).catch(() => null);
    const titolo = err ? await err.locator('#err-title').textContent().catch(() => null) : null;
    if (err) await err.screenshot({ path: join(SHOTS, `ver19053g2-sparito-${fine}.png`) }).catch(() => {});
    log('sparito', fine, info, titolo);
  }
  writeFileSync(pdf, copiaPdf);
  const idP = await schedaFile(app, 'conto.pdf');
  const err = await paginaDellaScheda(app, idP, (x) => x.url().startsWith('filo://error')).catch(() => null);
  if (err) { await err.locator('#err-retry').click().catch(() => {}); await new Promise((r) => setTimeout(r, 3000)); }
  log('pdf dopo riprova', await infoScheda(app, idP));
});
