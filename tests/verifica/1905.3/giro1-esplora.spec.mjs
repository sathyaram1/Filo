// Esplorazione della verifica #1905.3, giro 1: registra gli esiti, non asserisce.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const tmDi = 'BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs';
const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const schedaFile = (app, fine) => app.evaluate(({ BrowserWindow }, fine) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => String(x.url || '').endsWith(fine));
  return t ? t.id : null;
}, fine);
const infoScheda = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.id === i);
  return t ? { url: t.url, title: t.title, wc: t.view.webContents.getURL(), numero: tm.tabs.indexOf(t) + 1 } : null;
}, id);

function cartella() {
  const dir = join(cartellaTemporanea('ver19053-'), 'Report');
  mkdirSync(dir, { recursive: true });
  return dir;
}

test('esplora: indietro, frammento, nome con markup e accenti, PDF mancante', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartella();
  writeFileSync(join(dir, 'indice.html'), `<!doctype html><meta charset="utf-8"><title>Indice</title>
<a id="c3" href="capitolo3.html#sez">tre</a><a id="mk" href="%3Cb%3Ex%3C%2Fb%3E%20%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E.html">mk</a>
<a id="acc" href="Perch%C3%A9%20marzo.html">acc</a><a id="pdf" href="manca.pdf">pdf</a>`);
  await home(app);
  const indice = join(dir, 'indice.html');
  expect((await execAction(app, { type: 'NAVIGA', url: indice }, { parole: `aprimi ${indice}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'indice.html')), { timeout: 10_000 }).toBeTruthy();
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  for (const link of ['c3', 'mk', 'acc', 'pdf']) {
    const p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('file:'));
    await expect(p).toHaveTitle('Indice', { timeout: 10_000 });
    await p.locator(`#${link}`).click();
    let err = null;
    await expect.poll(async () => Boolean(err = await paginaDellaScheda(app, id, (x) => x.url().startsWith('filo://error'))), { timeout: 10_000 }).toBe(true);
    await err.waitForTimeout(800);
    const dati = await err.evaluate(() => ({
      titolo: document.getElementById('err-title')?.textContent,
      host: document.getElementById('err-host')?.textContent,
      hostHtml: document.getElementById('err-host')?.innerHTML,
      img: document.querySelectorAll('img').length,
      b: document.querySelectorAll('#err-host b').length,
      testo: document.body.innerText.slice(0, 400),
    }));
    console.log('ESPLORA', link, JSON.stringify(dati), JSON.stringify(await infoScheda(app, id)));
    mkdirSync(SHOTS, { recursive: true });
    await err.screenshot({ path: join(SHOTS, `ver19053-err-${link}.png`) });
    // Indietro dalla pagina d'errore.
    const tornato = await app.evaluate(({ BrowserWindow }, i) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const t = tm.tabs.find((x) => x.id === i);
      const wc = t.view.webContents;
      const puo = wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack();
      if (typeof tm.goBack === 'function') tm.goBack(i); else if (wc.navigationHistory) wc.navigationHistory.goBack(); else wc.goBack();
      return puo;
    }, id);
    await err.waitForTimeout(1500).catch(() => {});
    console.log('ESPLORA indietro', link, tornato, JSON.stringify(await infoScheda(app, id)));
  }
});

test('esplora: lettura di una scheda PDF, di testo e di una con file sparito', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartella();
  const pdf = join(dir, 'conto.pdf');
  copyFileSync(join(process.cwd(), 'tests', 'fixtures', 'documenti', 'documento-con-testo.pdf'), pdf);
  const txt = join(dir, 'note.txt');
  writeFileSync(txt, 'Appunti della riunione: budget 1234 euro');
  const sparito = join(dir, 'sparito.html');
  writeFileSync(sparito, '<!doctype html><title>Sparito</title><p>contenuto sparito</p>');
  await home(app);
  for (const f of [pdf, txt, sparito]) expect((await execAction(app, { type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` })).executed).toBe(true);
  let idS = null;
  await expect.poll(async () => (idS = await schedaFile(app, 'sparito.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(async () => (await infoScheda(app, idS)).title, { timeout: 10_000 }).toBe('Sparito');
  rmSync(sparito);
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.reload(i), idS);
  await new Promise((r) => setTimeout(r, 3000));
  for (const fine of ['conto.pdf', 'note.txt', 'sparito.html']) {
    const id = await schedaFile(app, fine);
    const info = await infoScheda(app, id);
    const r = await execAction(app, { type: 'LEGGI_PAGINA', scheda: info.numero }, { parole: 'cosa dice la pagina che ho aperto?' });
    console.log('ESPLORA leggi', fine, JSON.stringify(info), JSON.stringify(r.output).slice(0, 600));
    const perUrl = await execAction(app, { type: 'LEGGI_PAGINA', url: info.url }, { parole: 'leggi' });
    console.log('ESPLORA leggi url', fine, JSON.stringify(perUrl.output).slice(0, 300));
  }
  // Il percorso nudo, come lo scriverebbe il modello copiandolo dall'utente.
  const perPercorso = await execAction(app, { type: 'LEGGI_PAGINA', url: txt }, { parole: `leggi ${txt}` });
  console.log('ESPLORA leggi percorso nudo', JSON.stringify(perPercorso.output).slice(0, 300));
});

test('esplora: percorso tollerante, spazi doppi, cartella sbagliata, due candidati, maiuscole', async ({ app }) => {
  test.setTimeout(120_000);
  const radice = cartellaTemporanea('ver19053t-');
  const dir = join(radice, 'Società');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'bilancio annuale.html'), '<!doctype html><title>Bilancio</title><p>b</p>');
  writeFileSync(join(dir, 'Report.html'), '<!doctype html><title>Report</title><p>r</p>');
  writeFileSync(join(dir, 'Piano – uno.html'), '<!doctype html><title>Uno</title>');
  writeFileSync(join(dir, 'Piano — uno.html'), '<!doctype html><title>Due</title>');
  await home(app);
  const casi = [
    join(dir, 'bilancio  annuale.html'),
    join(radice, 'Societa', 'bilancio annuale.html'),
    join(dir, 'report.html'),
    join(dir, 'Piano - uno.html'),
    pathToFileURL(join(dir, 'bilancio  annuale.html')).href,
  ];
  for (const scritto of casi) {
    const parole = `aprimi ${scritto}`;
    const r = await execAction(app, { type: 'NAVIGA', url: scritto }, { parole });
    const motivo = await app.evaluate((_e, o) => { try { return globalThis.SN_ESITO.motivo({ type: 'NAVIGA', _output: o }); } catch (e) { return String(e); } }, r.output);
    const lettura = await execAction(app, { type: 'LEGGI_DOCUMENTO', percorso:scritto.startsWith('file:') ? decodeURIComponent(new URL(scritto).pathname) : scritto }, { parole });
    console.log('ESPLORA toll', scritto, JSON.stringify({ ex: r.executed, nc: r.needsConfirm, out: r.output, desc: JSON.stringify(r.describe || '').slice(0, 200), motivo }),
      'LETTURA', JSON.stringify({ ex: lettura.executed, out: JSON.stringify(lettura.output || {}).slice(0, 250) }));
  }
});

test('esplora: una pagina del computer ostile prova object, embed e link di stile su un file accanto', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartella();
  writeFileSync(join(dir, 'segreto.txt'), 'PAROLA-SEGRETA');
  writeFileSync(join(dir, 'altra.html'), '<!doctype html><title>Altra</title><p>ALTRA-SEGRETA</p>');
  writeFileSync(join(dir, 'ostile.html'), `<!doctype html><meta charset="utf-8"><title>Ostile</title>
<object id="o" data="segreto.txt" type="text/plain"></object><embed id="e" src="altra.html" type="text/html">
<script>
const esito = {};
const segna = (k, v) => { esito[k] = v; document.body.dataset.esito = JSON.stringify(esito); };
window.addEventListener('load', async () => {
  await new Promise((r) => setTimeout(r, 1500));
  try { segna('object', document.getElementById('o').contentDocument ? document.getElementById('o').contentDocument.body.innerText : 'NULL'); } catch (e) { segna('object', e.name); }
  try { segna('embed', document.getElementById('e').getSVGDocument ? String(document.getElementById('e').getSVGDocument()) : 'NULL'); } catch (e) { segna('embed', e.name); }
  try { const w = window.open('altra.html'); await new Promise((r) => setTimeout(r, 1000)); segna('open', w ? (w.document && w.document.body ? w.document.body.innerText : 'VUOTO') : 'NULL'); } catch (e) { segna('open', e.name); }
  segna('fine', 1);
});
</script>`);
  await home(app);
  const file = join(dir, 'ostile.html');
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'ostile.html')), { timeout: 10_000 }).toBeTruthy();
  const pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
  await expect.poll(async () => JSON.parse((await pagina.locator('body').getAttribute('data-esito')) || '{}').fine, { timeout: 20_000 }).toBe(1);
  console.log('ESPLORA ostile', await pagina.locator('body').getAttribute('data-esito'));
});
