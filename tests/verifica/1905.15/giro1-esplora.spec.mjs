// Verifica #1905.15, giro 1: strade non provate dal lavoro per i tre rilievi (Word e cartelle, trascinamento sulla fila).

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');

function prepara() {
  const radice = cartellaTemporanea('v1905-');
  const dir = join(radice, 'libro');
  mkdirSync(join(dir, 'capitoli'), { recursive: true });
  writeFileSync(join(dir, 'lettera.docx'), 'PK finto');
  writeFileSync(join(dir, 'CONTI.XLSX'), 'PK finto');
  writeFileSync(join(dir, 'lettera #2.docx'), 'PK finto');
  writeFileSync(join(dir, 'capitoli', 'nota.docx'), 'PK finto');
  writeFileSync(join(dir, 'installa.sh'), '#!/bin/sh\necho ciao\n');
  writeFileSync(join(dir, 'archivio.zip'), 'PK');
  for (const n of [1, 2, 3]) writeFileSync(join(dir, 'capitoli', `cap${n}.html`), `<!doctype html><meta charset="utf-8"><title>Capitolo ${n}</title><p>${n}</p>`);
  writeFileSync(join(dir, 'indice.html'), `<!doctype html><html><head><meta charset="utf-8"><title>Indice</title></head>
    <body style="font:16px sans-serif;margin:24px">
    <p><a id="lettera" href="lettera.docx">lettera</a></p>
    <p><a id="nuovaLettera" href="lettera.docx" target="_blank">lettera nuova</a></p>
    <p><a id="capitoliSenza" href="capitoli">capitoli senza barra</a></p>
    <p><a id="capitoli" href="capitoli/">capitoli</a></p>
    <p><a id="conti" href="CONTI.XLSX">conti</a></p>
    <p><a id="cancelletto" href="lettera%20%232.docx">lettera 2</a></p>
    <p><a id="nota" href="capitoli/nota.docx">nota</a></p>
    <p><a id="sh" href="installa.sh">installa</a></p>
    <p><a id="zip" href="archivio.zip">archivio</a></p>
    <p><a id="cap3" href="capitoli/cap3.html">cap3</a></p>
    </body></html>`);
  return { dir, file: join(dir, 'indice.html') };
}

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { f, a }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'a', `return (${f})(tm, a)`)(t, a);
}, { f: fn.toString(), a: arg });
const schedaFile = (app, fine) => tm(app, (t, fine) => {
  const x = t.tabs.find((s) => { try { const u = s.view.webContents.getURL() || s.url; return /^file:/.test(u) && u.endsWith(fine); } catch (_) { return false; } });
  return x ? x.id : null;
}, fine);
const schedeFile = (app) => tm(app, (t) => t.tabs.filter((s) => /^file:/.test(s.url || '')).length);
const attiva = (app, id) => tm(app, (t, i) => t.activate(i), id);

async function apriIndice(app, file) {
  await home(app);
  const r = await app.evaluate((_e, f) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: f }, { parole: `apri ${f}` }), file);
  expect(r.executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await attiva(app, id);
  let indice = null;
  await expect.poll(async () => Boolean(indice = await paginaDellaScheda(app, id, (p) => p.url().endsWith('indice.html'))), { timeout: 10_000 }).toBe(true);
  await expect(indice).toHaveTitle('Indice', { timeout: 10_000 });
  return { id, indice };
}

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

test('strade in più: Maiusc+clic, target, cartella senza barra, maiuscole, cancelletto, sottocartella, programmi', async ({ app }) => {
  test.setTimeout(120_000);
  const { dir, file } = prepara();
  const { id, indice } = await apriIndice(app, file);
  await app.evaluate(({ shell }) => { globalThis.__aperti = []; shell.openPath = async (p) => { globalThis.__aperti.push(p); return ''; }; });
  const mandati = await registraAvvisi(app);
  const punti = {};
  for (const sel of ['#lettera', '#nuovaLettera', '#capitoliSenza', '#conti', '#cancelletto', '#nota', '#sh', '#zip', '#cap3', '#capitoli']) {
    const b = await indice.locator(sel).boundingBox();
    punti[sel] = [b.x + b.width / 2, b.y + b.height / 2];
  }
  const esiti = {};
  const prova = async (nome, fai) => {
    await attiva(app, id);
    await mandati();
    await fai();
    const arrivati = [];
    await new Promise((ok) => setTimeout(ok, 2500));
    arrivati.push(...await mandati());
    esiti[nome] = arrivati.map((a) => ({ testo: a.text, azioni: (a.opts?.actions || []).map((x) => x.label) }));
  };
  const clic = (sel, o) => indice.mouse.click(...punti[sel], o);
  const conTasto = async (tasto, sel) => { await indice.keyboard.down(tasto); try { await clic(sel); } finally { await indice.keyboard.up(tasto); } };

  await prova('shift Word', () => conTasto('Shift', '#lettera'));
  await prova('shift cartella', () => conTasto('Shift', '#capitoli'));
  const primaCap = await schedeFile(app);
  await prova('shift capitolo', () => conTasto('Shift', '#cap3'));
  esiti['shift capitolo: schede in più'] = (await schedeFile(app)) - primaCap;
  await prova('target Word', () => clic('#nuovaLettera'));
  await prova('Ctrl cartella senza barra', () => conTasto(process.platform === 'darwin' ? 'Meta' : 'Control', '#capitoliSenza'));
  await prova('Ctrl XLSX maiuscolo', () => conTasto(process.platform === 'darwin' ? 'Meta' : 'Control', '#conti'));
  await prova('Ctrl cancelletto', () => conTasto(process.platform === 'darwin' ? 'Meta' : 'Control', '#cancelletto'));
  await prova('Ctrl Word in sottocartella', () => conTasto(process.platform === 'darwin' ? 'Meta' : 'Control', '#nota'));
  await prova('Ctrl sh', () => conTasto(process.platform === 'darwin' ? 'Meta' : 'Control', '#sh'));
  await prova('Ctrl zip', () => conTasto(process.platform === 'darwin' ? 'Meta' : 'Control', '#zip'));
  await prova('clic cartella senza barra', () => clic('#capitoliSenza'));
  await prova('clic sh', () => clic('#sh'));
  console.log('ESITI', JSON.stringify(esiti, null, 1));
  console.log('APERTI', JSON.stringify(await app.evaluate(() => globalThis.__aperti)));
  console.log('DIR', dir);
});

test('trascinamenti in più: Word e cartella sul «+», capitolo fra due schede', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const { dir, file } = prepara();
  const { id } = await apriIndice(app, file);
  const mandati = await registraAvvisi(app);
  const esiti = {};
  const prova = async (nome, url, dove) => {
    await attiva(app, id);
    await mandati();
    const n = await schedeFile(app);
    await trascinaSullaFila(shell, url, await dove());
    await new Promise((ok) => setTimeout(ok, 3000));
    esiti[nome] = { avvisi: (await mandati()).map((a) => ({ testo: a.text, azioni: (a.opts?.actions || []).map((x) => x.label) })), schedeInPiu: (await schedeFile(app)) - n };
  };
  const piu = () => centroDi(shell.locator('#tab-new'));
  await prova('Word sul +', pathToFileURL(join(dir, 'lettera.docx')).href, piu);
  await prova('cartella sul +', pathToFileURL(join(dir, 'capitoli')).href + '/', piu);
  await prova('capitolo che non c\'è sul +', pathToFileURL(join(dir, 'capitoli', 'cap9.html')).href, piu);
  await prova('Word al centro della scheda', pathToFileURL(join(dir, 'lettera.docx')).href, () => centroDi(shell.locator(`.tab[data-id="${id}"]`)));
  // Fra due schede: bordo sinistro della scheda dell'indice.
  await prova('capitolo al bordo di una scheda', pathToFileURL(join(dir, 'capitoli', 'cap1.html')).href, async () => {
    const b = await shell.locator(`.tab[data-id="${id}"]`).boundingBox();
    return { x: b.x + 3, y: b.y + b.height / 2 };
  });
  esiti.ordine = await tm(app, (t) => t.tabs.map((s) => String(s.url).split('/').pop()));
  console.log('TRASCINA', JSON.stringify(esiti, null, 1));
  mkdirSync(SHOTS, { recursive: true });
  await shell.screenshot({ path: join(SHOTS, 'v1905-15-fila.png') });
});
