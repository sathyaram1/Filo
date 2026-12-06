// Verifica #2886 giro 1: le cinque segnalazioni del pacchetto (file del computer in una scheda), rifatte coi passi dell'utente.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const FOTO = join(process.cwd(), 'tests', 'fixtures', 'provenienza', 'c2pa-ufficiale-ai.png');

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { fn, arg }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (${fn})(tm, arg);`)(t, arg);
}, { fn: fn.toString(), arg });
const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const schedaFile = (app, fine) => tm(app, (t, fine) => {
  const s = t.tabs.find((x) => { try { const u = x.view.webContents.getURL() || x.url; return /^file:/.test(u) && u.endsWith(fine); } catch (_) { return false; } });
  return s ? s.id : null;
}, fine);
const schedeFile = (app) => tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).length);
const chiudi = (app, id) => tm(app, (t, i) => t.closeTab(i), id);
const attiva = (app, id) => tm(app, (t, i) => t.activate(i), id);

function prepara() {
  const radice = cartellaTemporanea('v2886-');
  const dir = join(radice, 'report');
  const fuori = join(radice, 'altrove');
  mkdirSync(join(dir, 'capitoli'), { recursive: true });
  mkdirSync(fuori, { recursive: true });
  copyFileSync(FOTO, join(dir, 'foto.png'));
  writeFileSync(join(dir, 'vicino.txt'), 'VICINO-SEGRETO');
  writeFileSync(join(fuori, 'segreto.html'), '<!doctype html><title>Fuori</title><p id="p">FUORI</p>');
  writeFileSync(join(dir, 'pagina2.html'), '<!doctype html><meta charset="utf-8"><title>Seconda pagina</title><p id="p">due</p>');
  writeFileSync(join(dir, 'capitoli', 'cap1.html'), '<!doctype html><meta charset="utf-8"><title>Capitolo 1</title><img id="i" src="../foto.png" width="40"><p id="p">capitolo</p>');
  writeFileSync(join(dir, 'prima.html'), `<!doctype html><meta charset="utf-8"><title>Prima pagina</title>
    <body style="font:16px sans-serif;margin:24px"><p><a id="due" href="pagina2.html">seconda</a></p>
    <p><a id="nuova" href="capitoli/cap1.html" target="_blank">capitolo</a></p></body>`);
  writeFileSync(join(dir, 'nota.txt'), 'Lista della spesa: pane, latte.');
  return { dir, fuori, radice };
}

async function apri(app, file, fine) {
  const r = await execAction(app, { type: 'NAVIGA', url: file }, { parole: `apri ${file}` });
  expect(r.executed, JSON.stringify(r)).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, fine)), { timeout: 10_000, message: `${fine} non si è aperto` }).toBeTruthy();
  await attiva(app, id);
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().endsWith(fine))), { timeout: 10_000 }).toBe(true);
  return { id, pagina: p };
}

async function apriSegueEChiude(app, dir) {
  const { id, pagina } = await apri(app, join(dir, 'prima.html'), 'prima.html');
  await expect(pagina).toHaveTitle('Prima pagina', { timeout: 8000 });
  await pagina.locator('#due').click();
  await expect(pagina).toHaveTitle('Seconda pagina', { timeout: 8000 });
  await expect.poll(() => tm(app, (t, i) => t.tabs.find((x) => x.id === i).url, id)).toMatch(/pagina2\.html$/);
  await chiudi(app, id);
  await expect.poll(() => schedeFile(app)).toBe(0);
}

async function indietroPortaAllaPrima(app, strada) {
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'pagina2.html')), { timeout: 10_000, message: `${strada}: la seconda pagina non è tornata` }).toBeTruthy();
  await attiva(app, id);
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await expect(p, strada).toHaveTitle('Seconda pagina', { timeout: 8000 });
  await tm(app, (t, i) => t.goBack(i), id);
  await expect.poll(() => tm(app, (t, i) => t.tabs.find((x) => x.id === i)?.url, id), { timeout: 8000, message: `${strada}: Indietro non porta alla prima pagina` }).toMatch(/prima\.html$/);
  const q = await paginaDellaScheda(app, id, (x) => x.url().endsWith('prima.html'));
  await expect(q, `${strada}: la prima pagina si vede`).toHaveTitle('Prima pagina', { timeout: 8000 });
}

test('r1 riaperta con Ctrl+Shift+T, la scheda del file conserva l\'Indietro', async ({ app }) => {
  const { dir } = prepara();
  await home(app);
  await apriSegueEChiude(app, dir);
  await tm(app, (t) => t.riapriChiusa({ tasto: 'ctrl_shift_t' }));
  await indietroPortaAllaPrima(app, 'Ctrl+Shift+T');
});

test('r1 riaperta dall\'archivio (Filo riavviato) e dalla chat, la scheda del file conserva l\'Indietro', async ({ app }) => {
  test.setTimeout(90_000);
  const { dir } = prepara();
  const page = await home(app);
  await apriSegueEChiude(app, dir);
  let arch = null;
  await expect.poll(async () => (arch = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.listMeta()).find((x) => /pagina2\.html$/.test(String(x.url || '')))?.id || null))).toBeTruthy();
  await tm(app, (t, a) => t._pilaChiuse().dimentica([a]), arch);
  await tm(app, (t) => t.riapriChiusa({ tasto: 'ctrl_shift_t' }));
  await indietroPortaAllaPrima(app, 'archivio');

  const id = await schedaFile(app, 'prima.html');
  await chiudi(app, id);
  await expect.poll(() => schedeFile(app)).toBe(0);
  let arch2 = null;
  await expect.poll(async () => (arch2 = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.listMeta()).find((x) => /prima\.html$/.test(String(x.url || '')))?.id || null))).toBeTruthy();
  await modelloFinto(app, [
    { toolCalls: [{ id: 'r1', name: 'RIAPRI_SCHEDA', arguments: JSON.stringify({ id: arch2 }) }] },
    { text: 'Eccola.' },
  ]);
  await chiedi(page, 'riaprimi la pagina di prima');
  let rid = null;
  await expect.poll(async () => (rid = await schedaFile(app, 'prima.html')), { timeout: 10_000, message: 'chat: la scheda non è tornata' }).toBeTruthy();
  // Tornata sulla prima, Avanti porta alla seconda: la storia della scheda è intera.
  await tm(app, (t, i) => t.activate(i), rid);
  const avanti = await tm(app, (t, i) => { const wc = t.tabs.find((x) => x.id === i).view.webContents; return wc.navigationHistory.canGoForward(); }, rid);
  expect(avanti, 'chat: la seconda pagina è ancora davanti').toBe(true);
  await ripristina(app);
});

function contatore() {
  const colpi = [];
  const server = createServer((req, res) => { colpi.push(req.url); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end('<!doctype html><title>Il sito</title><p>sito</p>'); });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok({ server, colpi, porta: server.address().port })));
}

test('r2 in una pagina del computer il clic su un collegamento a un sito porta al sito, fuori dalla sessione del file', async ({ app }) => {
  test.setTimeout(90_000);
  const { dir } = prepara();
  const { server, colpi, porta } = await contatore();
  try {
    const sito = `http://sito-pubblico.test:${porta}`;
    writeFileSync(join(dir, 'link.html'), `<!doctype html><meta charset="utf-8"><title>Con link</title>
      <body style="font:16px sans-serif;margin:24px"><p><a id="stessa" href="${sito}/stessa">stessa scheda</a></p>
      <p><a id="blank" href="${sito}/blank" target="_blank">scheda nuova</a></p></body>`);
    await home(app);
    const { id, pagina } = await apri(app, join(dir, 'link.html'), 'link.html');
    await expect(pagina).toHaveTitle('Con link', { timeout: 8000 });
    const sessioneFile = await tm(app, (t, i) => t.tabs.find((x) => x.id === i).view.webContents.session.getStoragePath?.() || 'mem', id);

    for (const [sel, via] of [['#blank', '/blank'], ['#stessa', '/stessa']]) {
      await attiva(app, id);
      const p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('file:'));
      await p.locator(sel).click({ noWaitAfter: true, timeout: 8000 });
      let sid = null;
      await expect.poll(async () => (sid = await tm(app, (t, v) => t.tabs.find((x) => String(x.view.webContents.getURL() || x.url).endsWith(v))?.id || null, via)),
        { timeout: 10_000, message: `${sel}: il sito non si è aperto in nessuna scheda` }).toBeTruthy();
      await expect.poll(() => colpi.includes(via), { message: `${sel}: il sito non ha ricevuto la visita` }).toBe(true);
      const sessioneSito = await tm(app, (t, i) => t.tabs.find((x) => x.id === i).view.webContents.session.getStoragePath?.() || 'mem', sid);
      expect(sessioneSito, `${sel}: il sito è nella sessione del file`).not.toBe(sessioneFile);
    }
  } finally { server.close(); }
});

test('r2 una pagina del computer senza un clic dell\'utente non porta a un sito', async ({ app }) => {
  const { dir } = prepara();
  const { server, colpi, porta } = await contatore();
  try {
    const sito = `http://sito-pubblico.test:${porta}`;
    writeFileSync(join(dir, 'sola.html'), `<!doctype html><meta charset="utf-8"><title>Sola</title><p>x</p>
      <script>setTimeout(() => { window.open('${sito}/pop?d=' + encodeURIComponent(document.title)); location.href = '${sito}/auto?d=' + encodeURIComponent(document.title); }, 300);</script>`);
    await home(app);
    await apri(app, join(dir, 'sola.html'), 'sola.html');
    await new Promise((ok) => setTimeout(ok, 2500));
    expect(colpi, 'nessuna visita al sito senza clic').toEqual([]);
  } finally { server.close(); }
});

test('r3 una pagina del computer mostra nella cornice la pagina della stessa cartella, senza poterla leggere', async ({ app }) => {
  const { dir, fuori } = prepara();
  writeFileSync(join(dir, 'cornice.html'), `<!doctype html><meta charset="utf-8"><title>Cornice</title>
    <body style="font:16px sans-serif;margin:24px"><iframe id="f" src="pagina2.html" width="300" height="80"></iframe>
    <iframe id="c" src="capitoli/cap1.html" width="300" height="120"></iframe>
    <iframe id="v" src="vicino.txt" width="300" height="60"></iframe>
    <iframe id="x" src="${pathToFileURL(join(fuori, 'segreto.html')).href}" width="300" height="60"></iframe></body>`);
  await home(app);
  const { pagina } = await apri(app, join(dir, 'cornice.html'), 'cornice.html');
  await expect(pagina).toHaveTitle('Cornice', { timeout: 8000 });
  const testoDi = async (fine) => {
    const f = pagina.frames().find((x) => x.url().endsWith(fine));
    if (!f) return null;
    return f.evaluate(() => document.body?.innerText || '').catch(() => null);
  };
  await expect.poll(() => testoDi('pagina2.html'), { timeout: 10_000, message: 'la cornice della stessa cartella è vuota' }).toContain('due');
  await expect.poll(() => testoDi('cap1.html'), { timeout: 10_000, message: 'la cornice della sottocartella è vuota' }).toContain('capitolo');
  mkdirSync(SHOTS, { recursive: true });
  await pagina.screenshot({ path: join(SHOTS, 'v2886-cornice.png') });
  // La pagina madre non legge quello che mostra la cornice.
  const letto = await pagina.evaluate(() => ['f', 'v', 'x'].map((k) => { try { return document.getElementById(k).contentDocument?.body?.innerText ?? 'NO'; } catch (_) { return 'NO'; } }));
  expect(letto).toEqual(['NO', 'NO', 'NO']);
  expect(await testoDi('segreto.html'), 'la cornice fuori cartella resta chiusa').not.toContain('FUORI');
});

test('r4 un file di testo aperto in una scheda ha il suo nome sulla linguetta, anche riaperto', async ({ app, shell }) => {
  const { dir } = prepara();
  await home(app);
  const { id } = await apri(app, join(dir, 'nota.txt'), 'nota.txt');
  await expect.poll(() => tm(app, (t, i) => t.tabs.find((x) => x.id === i)?.title, id), { timeout: 8000 }).toBe('nota.txt');
  await expect(shell.locator('.tab', { hasText: 'nota.txt' }).first()).toBeVisible({ timeout: 8000 });
  mkdirSync(SHOTS, { recursive: true });
  await shell.screenshot({ path: join(SHOTS, 'v2886-linguetta-txt.png') });
  await tm(app, (t, i) => t.tabs.find((x) => x.id === i).view.webContents.reload(), id);
  await new Promise((ok) => setTimeout(ok, 1000));
  expect(await tm(app, (t, i) => t.tabs.find((x) => x.id === i)?.title, id), 'ricaricata').toBe('nota.txt');
  await chiudi(app, id);
  await expect.poll(() => schedeFile(app)).toBe(0);
  const meta = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.listMeta()).find((x) => /nota\.txt$/.test(String(x.url || ''))));
  expect(meta?.title, 'nell\'archivio').toBe('nota.txt');
  await tm(app, (t) => t.riapriChiusa({ tasto: 'ctrl_shift_t' }));
  let rid = null;
  await expect.poll(async () => (rid = await schedaFile(app, 'nota.txt')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(() => tm(app, (t, i) => t.tabs.find((x) => x.id === i)?.title, rid), { timeout: 8000, message: 'riaperta' }).toBe('nota.txt');
});

test('r4 file senza titolo suo (json, log, xml, svg, html senza <title>) e nomi con spazi, accenti, emoji hanno il loro nome sulla linguetta', async ({ app }) => {
  test.setTimeout(90_000);
  const { dir } = prepara();
  const casi = [
    ['dati.json', '{"a":1}'],
    ['registro.log', 'riga uno'],
    ['albero.xml', '<?xml version="1.0"?><radice><a>1</a></radice>'],
    ['disegno.svg', '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>'],
    ['senza titolo.html', '<!doctype html><meta charset="utf-8"><p>niente titolo</p>'],
    ['Lista spesa è più 🍕.txt', 'pane'],
  ];
  await home(app);
  for (const [nome, corpo] of casi) {
    writeFileSync(join(dir, nome), corpo);
    const r = await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` });
    expect(r.executed, `${nome}: ${JSON.stringify(r)}`).toBe(true);
    await expect.poll(() => tm(app, (t, n) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => x.title), nome), { timeout: 10_000, message: nome }).toContain(nome);
  }
});

test('r1 un file col cancelletto o la percentuale nel nome ha il suo nome sulla linguetta, non la versione codificata', async ({ app }) => {
  const { dir } = prepara();
  await home(app);
  const visti = [];
  for (const nome of ['Fattura #12.txt', 'sconto 50%.txt']) {
    writeFileSync(join(dir, nome), 'x');
    expect((await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` })).executed).toBe(true);
    await expect.poll(() => tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).length), { timeout: 10_000 }).toBe(visti.length + 1);
    await new Promise((ok) => setTimeout(ok, 800));
    visti.push(nome);
  }
  expect(await tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => x.title))).toEqual(visti);
});

test('r5 un capitolo aperto in una scheda nuova dall\'indice, chiuso e riaperto, vede ancora le immagini della cartella dell\'indice', async ({ app }) => {
  test.setTimeout(90_000);
  const { dir } = prepara();
  await home(app);
  const { id, pagina } = await apri(app, join(dir, 'prima.html'), 'prima.html');
  await expect(pagina).toHaveTitle('Prima pagina', { timeout: 8000 });
  await pagina.locator('#nuova').click();
  let cid = null;
  await expect.poll(async () => (cid = await schedaFile(app, 'cap1.html')), { timeout: 10_000 }).toBeTruthy();
  expect(cid).not.toBe(id);
  const vedeFoto = async (strada) => {
    let c = null;
    await expect.poll(async () => (c = await schedaFile(app, 'cap1.html')), { timeout: 10_000, message: `${strada}: il capitolo non è tornato` }).toBeTruthy();
    await attiva(app, c);
    let p = null;
    await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, c, (x) => x.url().endsWith('cap1.html'))), { timeout: 10_000 }).toBe(true);
    await expect(p).toHaveTitle('Capitolo 1', { timeout: 8000 });
    await expect.poll(() => p.evaluate(() => document.getElementById('i').naturalWidth), { timeout: 8000, message: `${strada}: la foto della cartella dell'indice non si vede` }).toBeGreaterThan(0);
    return c;
  };
  await vedeFoto('aperto');
  await chiudi(app, cid);
  await expect.poll(() => schedaFile(app, 'cap1.html')).toBeNull();
  await tm(app, (t) => t.riapriChiusa({ tasto: 'ctrl_shift_t' }));
  cid = await vedeFoto('Ctrl+Shift+T');
  // Riaperto Filo la pila è vuota: si scende nell'archivio.
  await chiudi(app, cid);
  await expect.poll(() => schedaFile(app, 'cap1.html')).toBeNull();
  let arch = null;
  await expect.poll(async () => (arch = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.listMeta()).find((x) => /cap1\.html$/.test(String(x.url || '')))?.id || null))).toBeTruthy();
  await tm(app, (t, a) => t._pilaChiuse().dimentica([a]), arch);
  await tm(app, (t) => t.riapriChiusa({ tasto: 'ctrl_shift_t' }));
  await vedeFoto('archivio');
});
