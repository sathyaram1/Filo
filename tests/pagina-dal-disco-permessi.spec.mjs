// #3128 — Una pagina aperta dal disco copia negli appunti e va a schermo intero dopo un clic vero, come in Chrome; ciò che
// Chrome chiede all'utente resta no. Regole: src/main/services/permessiPagine.js.

import { test, expect } from './fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home } from './helpers/chatFinta.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { paginaDellaScheda } from './helpers/schede.mjs';

const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Report</title></head><body style="margin:24px;font:16px sans-serif">
<button id="copia">Copia le risposte</button> <button id="pieno">Schermo intero</button> <button id="leggi">Leggi</button>
<div id="video" style="width:200px;height:100px;background:#09f"></div>
<script>
window.esiti = {};
const segna = (k, p) => p.then((v) => { esiti[k] = 'ok' + (typeof v === 'string' ? ':' + v : ''); }, (e) => { esiti[k] = String(e && e.name); });
document.getElementById('copia').onclick = () => segna('copia', navigator.clipboard.writeText('prova'));
document.getElementById('pieno').onclick = () => segna('pieno', document.getElementById('video').requestFullscreen());
document.getElementById('leggi').onclick = () => segna('leggi', navigator.clipboard.readText());
</script></body></html>`;

let cartella;
test.beforeEach(() => {
  cartella = cartellaTemporanea('filo-3128-');
  writeFileSync(join(cartella, 'icone.html'), PAGINA);
});
test.afterEach(() => togliCartella(cartella));

// Come la apre l'utente: il percorso scritto in chat.
async function apriDalDisco(app) {
  await home(app);
  const file = join(cartella, 'icone.html');
  const r = await app.evaluate((_e, f) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` }), file);
  expect(r.executed).toBe(true);
  const trova = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => /^file:.*icone\.html$/.test(x.view.webContents.getURL()));
    if (t) tm.activate(t.id);
    return t ? t.id : null;
  });
  let id = null;
  await expect.poll(async () => (id = await trova()), { timeout: 10_000 }).toBeTruthy();
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'))), { timeout: 10_000 }).toBe(true);
  await pagina.waitForFunction(() => Boolean(window.esiti));
  return pagina;
}

test('un tasto «copia» di una pagina aperta dal disco copia davvero, e la pagina lo sa', async ({ app }) => {
  const pagina = await apriDalDisco(app);
  await app.evaluate(({ clipboard }) => clipboard.writeText('di prima'));
  await pagina.locator('#copia').click();
  await expect.poll(() => pagina.evaluate(() => window.esiti.copia)).toBe('ok');
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe('prova');
  const stato = await pagina.evaluate(() => navigator.permissions.query({ name: 'clipboard-write' }).then((s) => s.state));
  expect(stato, 'permissions.query dice quello che la richiesta fa').toBe('granted');
  // Leggere gli appunti vuole una risposta dell'utente, e qui non c'è un sito a cui darla.
  await pagina.locator('#leggi').click();
  await expect.poll(() => pagina.evaluate(() => window.esiti.leggi)).toBe('NotAllowedError');
});

test('un elemento di una pagina aperta dal disco va a schermo intero dopo un clic, e ne esce', async ({ app }) => {
  const pagina = await apriDalDisco(app);
  const pieno = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.contentFullscreen);
  expect(await pieno()).toBe(false);
  await pagina.locator('#pieno').click();
  await expect.poll(() => pagina.evaluate(() => window.esiti.pieno)).toBe('ok');
  await expect.poll(pieno).toBe(true);
  await expect.poll(() => pagina.evaluate(() => document.fullscreenElement?.id || null)).toBe('video');
  const frase = () => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return (tm.schermoPieno.parti || []).map((p) => p.t).join('');
  });
  await expect.poll(frase, { message: 'la pillola dice come uscire' }).toMatch(/schermo intero.*Esc/);
  console.log('PILLOLA', await frase());
  await pagina.evaluate(() => document.exitFullscreen());
  await expect.poll(pieno).toBe(false);
});

test('SONDA prompt', async ({ app, openTab, testServer }) => {
  const pagina = await apriDalDisco(app);
  const f = () => { try { return `torna ${window.prompt('x', 'y')} ${window.prompt}`; } catch (e) { return `lancia ${e} ${window.prompt}`; } };
  console.log('PROMPT file', await pagina.evaluate(f));
  const web = await openTab(testServer.html('<p>x</p>'));
  console.log('PROMPT web', await web.evaluate(f));
});
