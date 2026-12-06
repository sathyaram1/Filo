// Verifica #2937 giro 1: esplorazione dal lato utente (riavvio vero, nomi di file strani, cornici, Avanti).

import { _electron as electron } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { fn, arg }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (${fn})(tm, arg);`)(t, arg);
}, { fn: fn.toString(), arg });
const schedaSu = (app, url) => tm(app, (t, u) => (t.tabs.find((x) => x.url === u) || {}).id || null, url);
const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const avvia = (userData) => electron.launch({
  args: [...argomentiScala, '.'],
  cwd: RADICE,
  env: { ...process.env, FILO_USER_DATA: userData, FILO_DOWNLOAD_DIR: join(userData, 'downloads'), FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
});

test('riavvio vero: la scheda in vista e quella in attesa tornano con Indietro', async ({ testServer }) => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-verifica-2937-');
  const b1 = testServer.html('<!doctype html><title>B uno</title><p>b1</p>');
  const a1 = testServer.html(`<!doctype html><title>A uno</title><a id="v" href="${b1}">v</a>`);
  const b2 = testServer.html('<!doctype html><title>B due</title><p>b2</p>');
  const a2 = testServer.html(`<!doctype html><title>A due</title><a id="v" href="${b2}">v</a>`);
  let app = await avvia(userData);
  try {
    await primaFinestra(app);
    for (const [a, b] of [[a1, b1], [a2, b2]]) {
      await tm(app, (t, u) => t.openTab(u), a);
      let id = null;
      await expect.poll(async () => (id = await schedaSu(app, a)), { timeout: 15_000 }).toBeTruthy();
      await expect.poll(() => tm(app, (t, i) => (t.tabs.find((x) => x.id === i) || {}).title, id), { timeout: 15_000 }).toBe(a === a1 ? 'A uno' : 'A due');
      let p = null;
      await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url() === a)), { timeout: 10_000 }).toBe(true);
      await p.click('#v');
      await expect.poll(() => schedaSu(app, b), { timeout: 15_000 }).toBeTruthy();
      await expect.poll(() => tm(app, (t, i) => t.puoTornare(t.tabs.find((x) => x.id === i), 'indietro'), id)).toBe(true);
    }
    await new Promise((r) => setTimeout(r, 3000));
    console.log('[esplora] prima di chiudere', JSON.stringify(await tm(app, (t) => t.sessionState().storie)));
    console.log('[esplora] salvata', JSON.stringify(await tm(app, async (t) => ((await globalThis.SN_STORAGE.getRaw(t._sessionKey(), null)) || {}).storie)));
  } finally { await chiudiApp(app); }

  app = await avvia(userData);
  try {
    await primaFinestra(app);
    await new Promise((r) => setTimeout(r, 3000));
    console.log('[esplora] dopo il riavvio', JSON.stringify(await tm(app, (t) => t.tabs.map((x) => ({ url: x.url, storia: x.storia, attesa: !!x._rinviata })))));
    for (const [a, b] of [[a2, b2], [a1, b1]]) {
      let r = null;
      await expect.poll(async () => (r = await schedaSu(app, b)), { timeout: 20_000, message: `la scheda ${b} torna` }).toBeTruthy();
      await tm(app, (t, i) => t.activate(i), r);
      await expect.poll(() => tm(app, (t, i) => t.puoTornare(t.tabs.find((x) => x.id === i), 'indietro'), r), { timeout: 15_000, message: 'Indietro dopo il riavvio' }).toBe(true);
      await tm(app, (t, i) => t.goBack(i), r);
      await expect.poll(() => tm(app, (t, i) => (t.tabs.find((x) => x.id === i) || {}).url, r), { timeout: 15_000 }).toBe(a);
      await expect.poll(() => tm(app, (t, i) => t.puoTornare(t.tabs.find((x) => x.id === i), 'avanti'), r), { timeout: 15_000, message: 'Avanti dopo Indietro' }).toBe(true);
    }
  } finally { await chiudiApp(app); }
});

test('nomi di file strani: la linguetta ha il nome scritto sul disco', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = join(cartellaTemporanea('nomi-'), 'carte');
  mkdirSync(dir, { recursive: true });
  await home(app);
  const nomi = ['a%zz.txt', 'x%23y.txt', '100%25 vero.txt', '#primo.txt', 'nota 😀 è.txt', 'domanda?.txt', 'spazi%20finti.txt'];
  const visti = {};
  for (const nome of nomi) {
    writeFileSync(join(dir, nome), 'x');
    const r = await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` });
    visti[nome] = r.executed ? 'aperto' : `non aperto: ${JSON.stringify(r).slice(0, 200)}`;
  }
  await new Promise((r) => setTimeout(r, 4000));
  const titoli = await tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => ({ url: x.url, title: x.title })));
  console.log('[esplora] aperture', JSON.stringify(visti));
  console.log('[esplora] titoli', JSON.stringify(titoli));
  expect(titoli.map((x) => x.title).sort()).toEqual([...nomi].sort());
});

test('un HTML senza titolo col cancelletto nel nome ha il nome giusto', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('senzatitolo-'), 'carte');
  mkdirSync(dir, { recursive: true });
  await home(app);
  const nome = 'Fattura #12.html';
  writeFileSync(join(dir, nome), '<!doctype html><p>niente titolo</p>');
  expect((await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` })).executed).toBe(true);
  await new Promise((r) => setTimeout(r, 3000));
  const titoli = await tm(app, (t) => t.tabs.filter((x) => /^file:/.test(x.url || '')).map((x) => x.title));
  console.log('[esplora] html senza titolo', JSON.stringify(titoli));
  expect(titoli).toEqual([nome]);
});

test('il nome col cancelletto arriva giusto anche nel filo delle pagine visitate e nell\'elenco di Indietro', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const dir = join(cartellaTemporanea('visite-'), 'carte');
  mkdirSync(dir, { recursive: true });
  await home(app);
  const nome = 'Fattura #12.txt';
  writeFileSync(join(dir, nome), 'importo 12');
  expect((await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await tm(app, (t) => (t.tabs.find((x) => /^file:/.test(x.url || '')) || {}).id || null)), { timeout: 10_000 }).toBeTruthy();
  await tm(app, (t, i) => t.activate(i), id);
  await new Promise((r) => setTimeout(r, 4000));
  await tm(app, (t) => t.openTab('filo://newtab/'));
  await new Promise((r) => setTimeout(r, 4000));
  const visite = await app.evaluate(async () => { try { await globalThis.SN_IL_FILO.quandoFermo(); } catch (_) {} return (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).filter((p) => /^file:/.test(p.url)).map((p) => p.titolo); });
  console.log('[esplora] visite file', JSON.stringify(visite));
  expect(visite.length).toBeGreaterThan(0);
  expect(visite.every((t) => t === nome)).toBe(true);
});

test('il nome col cancelletto nell\'elenco del tasto destro su Indietro, dopo essere passati al web', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const sito = testServer.html('<!doctype html><title>Sul web</title><p>w</p>');
  const dir = join(cartellaTemporanea('indietro-'), 'carte');
  mkdirSync(dir, { recursive: true });
  await home(app);
  const nome = 'Fattura #12.txt';
  writeFileSync(join(dir, nome), 'importo 12');
  expect((await execAction(app, { type: 'NAVIGA', url: join(dir, nome) }, { parole: `apri ${join(dir, nome)}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await tm(app, (t) => (t.tabs.find((x) => /^file:/.test(x.url || '')) || {}).id || null)), { timeout: 10_000 }).toBeTruthy();
  await tm(app, (t, i) => t.activate(i), id);
  await expect.poll(() => tm(app, (t, i) => (t.tabs.find((x) => x.id === i) || {}).title, id), { timeout: 10_000 }).toBe(nome);
  await tm(app, (t, { i, u }) => t.navigate(i, u), { i: id, u: sito });
  await expect.poll(() => tm(app, (t, i) => (t.tabs.find((x) => x.id === i) || {}).title, id), { timeout: 10_000 }).toBe('Sul web');
  const voci = await tm(app, (t, i) => t.vociCronologia('indietro', i), id);
  console.log('[esplora] elenco indietro', JSON.stringify(voci));
  expect(voci.map((v) => v.titolo)).toEqual([nome]);
});

test('cornici: target _blank, _top e window.open verso un sito aprono il sito', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const sito = testServer.html('<!doctype html><title>Sito progetto</title><p>s</p>');
  const dir = join(cartellaTemporanea('cornici-'), 'doc');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'indice.html'), `<!doctype html><title>Indice</title>
    <a id="blank" href="${sito}?blank" target="_blank">b</a>
    <a id="top" href="${sito}?top" target="_top">t</a>
    <a id="parent" href="${sito}?parent" target="_parent">p</a>
    <button id="wo" onclick="window.open('${sito}?wo')">w</button>`);
  await home(app);
  const esiti = {};
  for (const sel of ['blank', 'top', 'parent', 'wo']) {
    const m = `main-${sel}.html`;
    writeFileSync(join(dir, m), `<!doctype html><title>Documentazione</title><iframe id="f" src="indice.html" width="400" height="300"></iframe>`);
    expect((await execAction(app, { type: 'NAVIGA', url: join(dir, m) }, { parole: `apri ${join(dir, m)}` })).executed).toBe(true);
    let id = null;
    await expect.poll(async () => (id = await tm(app, (t, m) => (t.tabs.find((x) => String(x.url || '').endsWith(m)) || {}).id || null, m)), { timeout: 15_000 }).toBeTruthy();
    await tm(app, (t, i) => t.activate(i), id);
    let pagina = null;
    await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (p) => p.url().endsWith(m))), { timeout: 10_000 }).toBe(true);
    let cornice = null;
    await expect.poll(() => Boolean(cornice = pagina.frames().find((f) => f.url().endsWith('indice.html'))), { timeout: 10_000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 1500));
    const box = await cornice.locator(`#${sel}`).boundingBox();
    await pagina.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await new Promise((r) => setTimeout(r, 3000));
    const urls = await tm(app, (t) => t.tabs.map((x) => x.url));
    esiti[sel] = urls.some((u) => String(u).includes(`?${sel}`));
  }
  console.log('[esplora] cornici', JSON.stringify(esiti));
  expect(esiti).toEqual({ blank: true, top: true, parent: true, wo: true });
});
