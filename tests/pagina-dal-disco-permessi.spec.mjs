// #3128 — Una pagina aperta dal disco copia negli appunti e va a schermo intero dopo un clic vero, come in Chrome; ciò che
// Chrome chiede all'utente resta no. Regole: src/main/services/permessiPagine.js.

import { test, expect } from './fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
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

async function apriDalDisco(app, shell) {
  const url = pathToFileURL(join(cartella, 'icone.html')).href;
  const id = await app.evaluate(({ BrowserWindow }, u) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u);
    return t && typeof t === 'object' ? t.id : t;
  }, url);
  let pagina = null;
  await expect.poll(async () => Boolean(pagina = await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'))), { message: 'la scheda col file' }).toBe(true);
  await pagina.waitForFunction(() => document.readyState === 'complete');
  await expect(shell.locator('body')).toBeVisible();
  return pagina;
}

test('un tasto «copia» di una pagina aperta dal disco copia davvero, e la pagina lo sa', async ({ app, shell }) => {
  const pagina = await apriDalDisco(app, shell);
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

test('un elemento di una pagina aperta dal disco va a schermo intero dopo un clic, e ne esce', async ({ app, shell }) => {
  const pagina = await apriDalDisco(app, shell);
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

test('SONDA prompt', async ({ app, shell }) => {
  const pagina = await apriDalDisco(app, shell);
  console.log('PROMPT', await pagina.evaluate(() => { try { return `torna ${window.prompt('x', 'y')}`; } catch (e) { return String(e); } }));
});
