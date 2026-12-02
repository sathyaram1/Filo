// Esplorazione della verifica #1905.3, giro 1 (seconda parte): registra gli esiti, non asserisce.
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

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
const dalFile = (app, fine) => (m) => app.evaluate(async ({ BrowserWindow }, { fine, m }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => String(x.url || '').endsWith(fine));
  return t.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: `chrome.runtime.sendMessage(${JSON.stringify(m)})` }]);
}, { fine, m });

test('esplora: aiuto sopra il file, lettura senza indirizzo, titolo del testo, tieni aperta', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = join(cartellaTemporanea('ver19053b-'), 'Report');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'vendite.html');
  writeFileSync(file, '<!doctype html><meta charset="utf-8"><title>Vendite</title><p id="n">x</p><script>document.getElementById("n").textContent = "Totale " + (40 + 2);</script>');
  const txt = join(dir, 'note.txt');
  writeFileSync(txt, 'Appunti budget');
  await home(app);
  for (const f of [txt, file]) expect((await execAction(app, { type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'vendite.html')), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(async () => (await infoScheda(app, id)).title, { timeout: 10_000 }).toBe('Vendite');
  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i), id);
  await new Promise((r) => setTimeout(r, 1500));
  console.log('ESPLORA titolo txt', JSON.stringify(await infoScheda(app, await schedaFile(app, 'note.txt'))));
  const manda = dalFile(app, 'vendite.html');
  await expect.poll(() => manda({ type: 'ping' }).then(() => true, () => false), { timeout: 10_000 }).toBe(true);
  const r1 = await manda({ type: 'filo_run_action', action: { type: 'LEGGI_PAGINA' } });
  console.log('ESPLORA aiuto leggi senza url', JSON.stringify(r1).slice(0, 400));
  const r2 = await manda({ type: 'filo_run_action', action: { type: 'LEGGI_PAGINA', url: pathToFileURL(file).href } });
  console.log('ESPLORA aiuto leggi con url', JSON.stringify(r2).slice(0, 400));
  const r3 = await execAction(app, { type: 'LEGGI_PAGINA' }, { parole: 'riassumi questa pagina' });
  console.log('ESPLORA home leggi senza url', JSON.stringify(r3).slice(0, 400));
  const r4 = await execAction(app, { type: 'TIENI_APERTA' }, { parole: 'tieni sempre aperta questa pagina' });
  console.log('ESPLORA tieni aperta', JSON.stringify(r4).slice(0, 500));
  const r5 = await execAction(app, { type: 'REGOLA_PROXY_DOMINIO', paese: 'US' }, { parole: 'usa sempre il proxy americano per questo sito' });
  console.log('ESPLORA proxy dominio', JSON.stringify(r5).slice(0, 300));
});

test('esplora: la pagina locale prova a mettersi la pagina d\'errore di un altro file', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('ver19053c-'), 'Scaricati');
  const altrove = join(cartellaTemporanea('ver19053d-'), 'Documenti');
  mkdirSync(dir, { recursive: true });
  mkdirSync(altrove, { recursive: true });
  writeFileSync(join(altrove, 'privato.html'), '<!doctype html><title>Privato</title><p>PRIVATO</p>');
  const bersaglio = pathToFileURL(join(altrove, 'privato.html')).href;
  writeFileSync(join(dir, 'ostile.html'), `<!doctype html><title>Ostile</title><script>
setTimeout(() => { location.href = 'filo://error/error.html?url=' + encodeURIComponent(${JSON.stringify(bersaglio)}) + '&code=file&desc=assente'; }, 300);
</script>`);
  await home(app);
  const file = join(dir, 'ostile.html');
  expect((await execAction(app, { type: 'NAVIGA', url: file }, { parole: `aprimi ${file}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await schedaFile(app, 'ostile.html')), { timeout: 10_000 }).toBeTruthy();
  await new Promise((r) => setTimeout(r, 2500));
  console.log('ESPLORA salto verso errore', JSON.stringify(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => [t.url, t.view.webContents.getURL()]))));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => /ostile|privato|error/.test(String(x.url || '') + x.view.webContents.getURL()));
    if (t) tm.reload(t.id);
  });
  await new Promise((r) => setTimeout(r, 2500));
  console.log('ESPLORA dopo ricarica', JSON.stringify(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.map((t) => [t.url, t.title, t.view.webContents.getURL()]))));
});

test('esplora: due file quasi uguali, lettura e apertura', async ({ app }) => {
  const dir = join(cartellaTemporanea('ver19053e-'), 'Piani');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Piano – uno.txt'), 'uno');
  writeFileSync(join(dir, 'Piano — uno.txt'), 'due');
  await home(app);
  const scritto = join(dir, 'Piano - uno.txt');
  const parole = `aprimi ${scritto}`;
  const apri = await execAction(app, { type: 'NAVIGA', url: scritto }, { parole });
  const leggi = await execAction(app, { type: 'LEGGI_DOCUMENTO', percorso: scritto }, { parole: `leggimi ${scritto}` });
  const motivi = await app.evaluate((_e, [a, b]) => [globalThis.SN_ESITO.motivo({ type: 'NAVIGA', _output: a }), JSON.stringify(b)], [apri.output, leggi]);
  console.log('ESPLORA ambigui', JSON.stringify(apri.output), JSON.stringify(motivi).slice(0, 900));
});
