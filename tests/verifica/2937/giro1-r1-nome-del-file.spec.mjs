// Verifica #2937 giro 1, rilievo 1: il nome di un file col cancelletto resta codificato fuori dalla linguetta,
// nel filo delle pagine visitate e nell'elenco di Indietro (che è anche la cronologia che la scheda chiusa si porta).

import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { fn, arg }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (${fn})(tm, arg);`)(t, arg);
}, { fn: fn.toString(), arg });
const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
const NOME = 'Fattura #12.txt';

async function apriFattura(app) {
  const dir = join(cartellaTemporanea('r1-'), 'carte');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, NOME), 'importo 12');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: join(dir, NOME) }, { parole: `apri ${join(dir, NOME)}` })).executed).toBe(true);
  let id = null;
  await expect.poll(async () => (id = await tm(app, (t) => (t.tabs.find((x) => /^file:/.test(x.url || '')) || {}).id || null)), { timeout: 10_000 }).toBeTruthy();
  await tm(app, (t, i) => t.activate(i), id);
  await expect.poll(() => tm(app, (t, i) => (t.tabs.find((x) => x.id === i) || {}).title, id), { timeout: 10_000, message: 'sulla linguetta' }).toBe(NOME);
  return id;
}

test('r1 il filo delle pagine visitate ricorda il file col suo nome, non codificato', async ({ app }) => {
  test.setTimeout(60_000);
  await apriFattura(app);
  await tm(app, (t) => t.openTab('filo://newtab/'));
  const titoli = () => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null }))
    .filter((p) => /^file:/.test(p.url)).map((p) => p.titolo));
  await expect.poll(() => titoli().then((l) => l.length), { timeout: 15_000, message: 'la visita è registrata' }).toBeGreaterThan(0);
  expect(await titoli()).toEqual([NOME]);
});

test('r1 passati dal file al web, l\'elenco del tasto destro su Indietro ha il nome del file', async ({ app, testServer }) => {
  test.setTimeout(60_000);
  const sito = testServer.html('<!doctype html><title>Sul web</title><p>w</p>');
  const id = await apriFattura(app);
  await tm(app, (t, { i, u }) => t.navigate(i, u), { i: id, u: sito });
  await expect.poll(() => tm(app, (t, i) => (t.tabs.find((x) => x.id === i) || {}).title, id), { timeout: 10_000 }).toBe('Sul web');
  const voci = await tm(app, (t, i) => t.vociCronologia('indietro', i), id);
  expect(voci.map((v) => v.titolo)).toEqual([NOME]);
});
