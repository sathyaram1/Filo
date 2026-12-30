// #1905.5 — Quello che una pagina del computer salva per sé si ritrova quando la si riapre: dalla chat, con
// Ctrl+Shift+T, dopo aver chiuso Filo. Un'altra cartella e l'incognito hanno la loro memoria.

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { home } from './helpers/chatFinta.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOTE = `<!doctype html><meta charset="utf-8"><title>Note</title><textarea id="n"></textarea><p id="lista"></p>
  <script>
    const n = document.getElementById('n');
    n.value = localStorage.getItem('nota') || '';
    n.oninput = () => localStorage.setItem('nota', n.value);
    const db = new Promise((ok) => { const r = indexedDB.open('lista', 1); r.onupgradeneeded = () => r.result.createObjectStore('voci'); r.onsuccess = () => ok(r.result); });
    const mostra = async () => { const q = (await db).transaction('voci').objectStore('voci').get('v'); q.onsuccess = () => { document.getElementById('lista').textContent = q.result || 'vuota'; }; };
    window.aggiungi = async (v) => { const t = (await db).transaction('voci', 'readwrite'); t.objectStore('voci').put(v, 'v'); t.oncomplete = mostra; };
    mostra();
  </script>`;

const schede = (app, { incognito = false } = {}) => app.evaluate(({ BrowserWindow }, inc) => BrowserWindow.getAllWindows()
  .find((w) => w._filoTabs && !!w._filoIncognito === inc)._filoTabs.tabs.filter((t) => /^file:/.test(t.url || '')).map((t) => t.id), incognito);
const chiudi = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && w._filoTabs.tabs.some((t) => t.id === i))._filoTabs.closeTab(i);
}, id);
async function note(app, id) {
  let p = null;
  await expect.poll(async () => Boolean(p = await paginaDellaScheda(app, id, (x) => x.url().endsWith('note.html'))), { timeout: 10_000 }).toBe(true);
  await expect(p.locator('#lista')).not.toBeEmpty({ timeout: 10_000 });
  return p;
}
async function apri(app, file) {
  const prima = await schede(app);
  const r = await app.evaluate((_e, f) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` }), file);
  expect(r.executed, JSON.stringify(r)).toBe(true);
  let id = null;
  await expect.poll(async () => (id = (await schede(app)).find((x) => !prima.includes(x)) || null), { timeout: 10_000 }).toBeTruthy();
  return { id, p: await note(app, id) };
}
async function scrive(p, testo) {
  await p.locator('#n').fill(testo);
  await p.evaluate((v) => window.aggiungi(v), testo);
  await expect(p.locator('#lista')).toHaveText(testo);
}
async function ritrova(p, testo, dove) {
  await expect(p.locator('#n'), dove).toHaveValue(testo);
  await expect(p.locator('#lista'), dove).toHaveText(testo || 'vuota');
}

test('una pagina di note del computer ritrova quello che ci si era scritto: riaperta, con Ctrl+Shift+T, dopo aver chiuso Filo', async ({ app, shell }) => {
  test.setTimeout(150_000);
  const radice = cartellaTemporanea('memoria-');
  for (const d of ['mie', 'altre']) { mkdirSync(join(radice, d)); writeFileSync(join(radice, d, 'note.html'), NOTE); }
  const file = join(radice, 'mie', 'note.html');
  await home(app);

  const una = await apri(app, file);
  await scrive(una.p, 'comprare il latte');
  await chiudi(app, una.id);
  const due = await apri(app, file);
  await ritrova(due.p, 'comprare il latte', 'riaperta dalla chat');

  // Due schede della stessa cartella: chiuderne una non toglie niente all'altra.
  const tre = await apri(app, file);
  await chiudi(app, due.id);
  await tre.p.reload();
  await ritrova(tre.p, 'comprare il latte', 'ricaricata con la sorella chiusa');
  await scrive(tre.p, 'comprare il pane');
  await chiudi(app, tre.id);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriChiusa({ tasto: 'ctrl_shift_t' }); });
  await expect.poll(async () => (await schede(app)).length, { timeout: 10_000 }).toBe(1);
  await ritrova(await note(app, (await schede(app))[0]), 'comprare il pane', 'con Ctrl+Shift+T');

  await ritrova((await apri(app, join(radice, 'altre', 'note.html'))).p, '', 'la pagina di un\'altra cartella non la vede');

  await shell.evaluate(() => window.filoShell.openIncognito());
  const inIncognito = async () => {
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoIncognito && w._filoTabs?.tabs.length)), { timeout: 15_000 }).toBe(true);
    const id = await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoIncognito && w._filoTabs)
      ._filoTabs.openTab(u, { fileDelComputer: true }), file);
    return { id, p: await note(app, id) };
  };
  const inc = await inIncognito();
  await ritrova(inc.p, '', 'in incognito parte vuota');
  await scrive(inc.p, 'segreto');
  await chiudi(app, inc.id);
  await ritrova((await inIncognito()).p, 'segreto', 'la stessa finestra incognito la ritrova');

  const userData = await app.evaluate(() => process.env.FILO_USER_DATA);
  await chiudiApp(app);
  const dopo = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' } });
  try {
    await expect.poll(() => dopo.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w._filoTabs?.tabs.length)), { timeout: 20_000 }).toBe(true);
    await ritrova((await apri(dopo, file)).p, 'comprare il pane', 'dopo aver chiuso Filo');
  } finally { await chiudiApp(dopo); }
});
