// #3128 giro 1 — La richiesta rifatta da utente: la pagina del report col tasto «Copia le risposte», aperta dal disco.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

// Le stesse richieste fatte dalla pagina all'apertura: `evaluate` di Playwright varrebbe come gesto.
const SOLA = `<!doctype html><meta charset="utf-8"><title>Sola</title><p>ciao</p><script>
window.esiti = {};
const nome = (p) => p.then(() => 'ok', (e) => String(e && e.name));
addEventListener('load', () => setTimeout(async () => {
  const copia = await nome(navigator.clipboard.writeText('rubato'));
  const pieno = await nome(document.body.requestFullscreen());
  document.title = 'esiti copia ' + copia + ', schermo intero ' + pieno;
}, 500));
</script>`;
const COPIA = `<textarea id="r">prima
seconda è così</textarea><button id="copia">Copia le risposte</button>
<script>
window.esiti = {};
const segna = (k, p) => p.then(() => { esiti[k] = 'ok'; }, (e) => { esiti[k] = String(e && e.name); });
document.getElementById('copia').onclick = () => segna('copia', navigator.clipboard.writeText(document.getElementById('r').value));
</script>`;
const PAGINA = `<!doctype html><html><head><meta charset="utf-8"><title>Icone</title></head><body>
${COPIA}
<video id="v" controls style="width:320px;height:180px;background:#000"></video><button id="pieno">Intero</button>
<button id="micro">Microfono</button><button id="dove">Posizione</button><button id="avvisi">Avvisi</button>
<iframe src="cornice.html" allow="clipboard-write" style="width:400px;height:120px"></iframe>
<script>
document.getElementById('pieno').onclick = () => segna('pieno', document.getElementById('v').requestFullscreen());
document.getElementById('micro').onclick = () => segna('micro', navigator.mediaDevices.getUserMedia({ audio: true }));
document.getElementById('dove').onclick = () => segna('dove', new Promise((s, n) => navigator.geolocation.getCurrentPosition(s, (e) => n({ name: 'codice ' + e.code }))));
document.getElementById('avvisi').onclick = () => Notification.requestPermission().then((x) => { esiti.avvisi = x; });
</script></body></html>`;

let cartella;
test.beforeEach(() => {
  cartella = cartellaTemporanea('filo-3128-v-');
  writeFileSync(join(cartella, '2026-12-11-icone.html'), PAGINA);
  writeFileSync(join(cartella, 'cornice.html'), `<!doctype html><meta charset="utf-8">${COPIA}`);
});
test.afterEach(() => togliCartella(cartella));

const appunti = (app) => app.evaluate(async ({ clipboard }) => (await clipboard.readText()).replace(/\r\n/g, '\n'));
const azzera = (app) => app.evaluate(({ clipboard }) => clipboard.writeText('di prima'));

async function apri(app, nome = '2026-12-11-icone.html') {
  await home(app);
  const file = join(cartella, nome);
  await app.evaluate((_e, f) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` }), file);
  let id = null; let pagina = null;
  await expect.poll(async () => {
    id = await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const t = tm.tabs.find((x) => /^file:.*icone\.html$/.test(x.view.webContents.getURL()));
      if (t) tm.activate(t.id);
      return t ? t.id : null;
    });
    pagina = id && await paginaDellaScheda(app, id, (p) => p.url().startsWith('file:'));
    return Boolean(pagina);
  }, { timeout: 15_000 }).toBe(true);
  await pagina.waitForFunction(() => Boolean(window.esiti));
  return pagina;
}

test('«Copia le risposte» copia col clic e con Invio, anche dopo una ricarica e dentro una cornice', async ({ app }) => {
  const pagina = await apri(app);
  const copiato = async (dove, gesto) => {
    await azzera(app);
    await gesto();
    await expect.poll(() => dove.evaluate(() => window.esiti.copia)).toBe('ok');
    expect(await appunti(app)).toBe('prima\nseconda è così');
  };
  await copiato(pagina, () => pagina.locator('#copia').click());
  await pagina.reload();
  await copiato(pagina, () => pagina.locator('#copia').press('Enter'));
  const cornice = pagina.frames().find((f) => f.url().endsWith('cornice.html'));
  await copiato(cornice, () => cornice.locator('#copia').click());
});

test('un video va a schermo intero e Esc lo riporta indietro', async ({ app }) => {
  const pagina = await apri(app);
  const pieno = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.contentFullscreen);
  await pagina.locator('#pieno').click();
  await expect.poll(() => pagina.evaluate(() => window.esiti.pieno)).toBe('ok');
  await expect.poll(pieno).toBe(true);
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((x) => /icone\.html$/.test(x.view.webContents.getURL())).view.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    wc.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  });
  await expect.poll(pieno).toBe(false);
  await expect.poll(() => pagina.evaluate(() => Boolean(document.fullscreenElement))).toBe(false);
});

test('microfono, posizione e notifiche restano no, senza domanda e senza niente di ricordato', async ({ app }) => {
  const pagina = await apri(app);
  for (const id of ['micro', 'dove', 'avvisi']) await pagina.locator(`#${id}`).click();
  await expect.poll(() => pagina.evaluate(() => Object.keys(window.esiti).length)).toBe(3);
  const e = await pagina.evaluate(() => window.esiti);
  expect(e.micro).toMatch(/NotAllowedError|NotFoundError/);
  expect(e.dove).toBe('codice 1');
  expect(e.avvisi).toBe('denied');
});

test('senza un gesto la pagina del disco non ha più di un sito', async ({ app, openTab, testServer }) => {
  const esito = async (inizio) => {
    let letto = null;
    await expect.poll(async () => (letto = await app.evaluate(({ webContents }, i) => {
      const wc = webContents.getAllWebContents().find((x) => x.getURL().startsWith(i) && /^esiti /.test(x.getTitle()));
      return wc ? wc.getTitle() : null;
    }, inizio)), { timeout: 15_000 }).toBeTruthy();
    return letto;
  };
  await home(app);
  const file = join(cartella, 'sola-icone.html');
  writeFileSync(file, SOLA);
  await app.evaluate((_e, f) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: f }, { parole: `aprimi ${f}` }), file);
  const disco = await esito('file:');
  await openTab(testServer.html(SOLA));
  const sito = await esito('http://127.0.0.1');
  console.log('senza gesto:', JSON.stringify({ disco, sito }));
  expect(disco).toBe(sito);
});
