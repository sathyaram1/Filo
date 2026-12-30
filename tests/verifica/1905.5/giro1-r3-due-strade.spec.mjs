// #1905.5, giro 1, rilievo 3: le note scritte arrivando dall'indice si ritrovano aprendo la loro pagina da sola.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)
  ._filoTabs.tabs.filter((t) => /^file:/.test(t.url || '')).map((t) => t.id));
async function apri(app, file) {
  const prima = await schede(app);
  const r = await app.evaluate((_e, f) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` }), file);
  expect(r.executed, JSON.stringify(r)).toBe(true);
  let id = null;
  await expect.poll(async () => (id = (await schede(app)).find((x) => !prima.includes(x)) || null), { timeout: 10_000 }).toBeTruthy();
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, i) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(i); }, id);
  return { id, p };
}

test('r3 — la nota scritta arrivando dall\'indice c\'è anche aprendo direttamente la pagina delle note', async ({ app }) => {
  test.setTimeout(90_000);
  await home(app);
  const d = cartellaTemporanea('strade-');
  mkdirSync(join(d, 'note'));
  writeFileSync(join(d, 'indice.html'), '<!doctype html><title>Indice</title><a id="n" href="note/note.html">note</a>');
  writeFileSync(join(d, 'note', 'note.html'), `<!doctype html><title>Note</title><textarea id="t"></textarea>
    <script>const t = document.getElementById('t'); t.value = localStorage.getItem('nota') || ''; t.oninput = () => localStorage.setItem('nota', t.value);</script>`);
  const una = await apri(app, join(d, 'indice.html'));
  await una.p.locator('#n').click();
  await una.p.waitForURL(/note\.html$/);
  await una.p.locator('#t').fill('comprare il latte');
  await app.evaluate(({ BrowserWindow }, i) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(i); }, una.id);
  await expect((await apri(app, join(d, 'note', 'note.html'))).p.locator('#t')).toHaveValue('comprare il latte');
});
