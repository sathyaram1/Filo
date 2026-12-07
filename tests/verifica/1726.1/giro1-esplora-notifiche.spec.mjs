// Verifica #1726.1 giro 1, rilievo 1: un annuncio d'altro sito che ha un suo srcdoc toglie al srcdoc della pagina la
// domanda di Filo sulle notifiche (il sito riceve «default» senza domanda).

import { test, expect, _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const PAGINA = `<!doctype html><meta charset="utf-8"><title>Posta</title>
<button id="vai" style="position:fixed;top:120px;left:20px">Vai</button>
<script>
  const m = (x) => fetch('/esito?m=' + encodeURIComponent(x));
  document.getElementById('vai').addEventListener('click', () => {
    let p;
    try { p = Promise.resolve(window.__azione()); } catch (e) { p = Promise.reject(e); }
    p.then((x) => m(String(x)), (e) => m(e && e.name));
  });
</script>`;

const esiti = [];
let server;
let origine;
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/esito') { esiti.push(u.searchParams.get('m')); res.end('ok'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(PAGINA);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  origine = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async () => {
  try { server.closeAllConnections?.(); } catch (_) {}
  await new Promise((ok) => server.close(ok));
});

let app;
let shell;
let userData;
test.beforeEach(async () => {
  esiti.length = 0;
  userData = cartellaTemporanea('filo-verifica-1726-1-');
  app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
});
test.afterEach(async () => {
  await chiudiApp(app);
  try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
});

const paginaDi = (base) => app.windows().find((w) => w.url().startsWith(base));
const barra = () => shell.locator('#permesso-bar');

async function alClic(p, azione) {
  await p.evaluate((codice) => { window.__azione = new Function(`return (async () => { ${codice} })()`); }, azione);
  await p.locator('#vai').click();
}

const MOSTRA = (chi) => `return await new Promise((ok) => {
  const n = new ${chi}Notification('prova', { body: 'corpo' });
  n.onshow = () => { ok('mostrata'); n.close(); };
  n.onerror = () => ok('errore');
  setTimeout(() => ok('niente'), 5000);
});`;

test('con le notifiche concesse alla pagina, quella del riquadro srcdoc esce come quella della pagina', async () => {
  test.setTimeout(90_000);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `${origine}/posta`);
  await expect.poll(() => Boolean(paginaDi(origine)), { timeout: 10_000 }).toBe(true);
  const p = paginaDi(origine);
  await p.waitForLoadState('load');
  await alClic(p, `return 'permesso:' + (await Notification.requestPermission());`);
  await expect(barra()).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra().getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esiti.slice(), { timeout: 10_000 }).toEqual(['permesso:granted']);
  await alClic(p, `return 'pagina:' + await (async () => { ${MOSTRA('')} })();`);
  await expect.poll(() => esiti.length, { timeout: 10_000 }).toBe(2);
  await alClic(p, `const f = document.createElement('iframe'); f.srcdoc = '<p>scritto dalla pagina</p>';
    await new Promise((ok) => { f.addEventListener('load', ok, { once: true }); document.body.appendChild(f); });
    const w = f.contentWindow; return 'riquadro:' + await (async () => { ${MOSTRA('w.')} })();`);
  await expect.poll(() => esiti.length, { timeout: 10_000 }).toBe(3);
  const pagina = esiti[1].split(':')[1];
  expect(esiti[2], `la pagina dà «${pagina}»`).toBe(`riquadro:${pagina}`);
});

// Un annuncio d'altro sito che si scrive un suo srcdoc dentro (comune nei riquadri pubblicitari) non deve togliere al
// srcdoc della pagina la domanda di Filo.
for (const suoSrcdoc of [true, false]) test(`con un annuncio d'altro sito ${suoSrcdoc ? 'che ha un suo srcdoc' : 'senza srcdoc'}, le notifiche chieste dal srcdoc della pagina passano dalla domanda di Filo`, async () => {
  test.setTimeout(90_000);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `${origine}/posta`);
  await expect.poll(() => Boolean(paginaDi(origine)), { timeout: 10_000 }).toBe(true);
  const p = paginaDi(origine);
  await p.waitForLoadState('load');
  const annuncio = origine.replace('127.0.0.1', 'localhost') + '/annuncio';
  await p.evaluate((src) => new Promise((ok) => {
    const a = document.createElement('iframe');
    a.src = src; a.addEventListener('load', ok, { once: true }); document.body.appendChild(a);
  }), annuncio);
  const ad = p.frames().find((f) => f.url().includes('/annuncio'));
  if (suoSrcdoc) {
    await ad.evaluate(() => new Promise((ok) => {
      const f = document.createElement('iframe'); f.srcdoc = '<p>annuncio</p>';
      f.addEventListener('load', ok, { once: true }); document.body.appendChild(f);
    }));
  }
  expect(p.frames().filter((f) => f.url() === 'about:srcdoc').length).toBe(suoSrcdoc ? 1 : 0);
  await alClic(p, `const f = document.createElement('iframe'); f.srcdoc = '<p>scritto dalla pagina</p>';
    await new Promise((ok) => { f.addEventListener('load', ok, { once: true }); document.body.appendChild(f); });
    return 'notifiche:' + (await f.contentWindow.Notification.requestPermission());`);
  await expect.poll(async () => esiti.length > 0 || await barra().isVisible(), { timeout: 10_000 }).toBe(true);
  expect(esiti, 'il sito ha avuto la risposta senza domanda').toEqual([]);
  await expect(barra()).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra().getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esiti.slice(), { timeout: 10_000 }).toEqual(['notifiche:granted']);
});
