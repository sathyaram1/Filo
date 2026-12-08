// Verifica #1726.2: notifiche chieste dal riquadro srcdoc della pagina con accanto un annuncio d'altro sito che ha il suo srcdoc.

import { test, expect, _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const bottone = (chi) => `<button id="chiedi" style="width:200px;height:60px">Chiedi</button><script>
  const m = (x) => fetch('/esito?m=' + encodeURIComponent(x));
  document.getElementById('chiedi').addEventListener('click', async () => {
    try {
      const x = await (window.__chiedi ? window.__chiedi() : Notification.requestPermission());
      m(${JSON.stringify(chi)} + ':' + x + '/' + Notification.permission);
    } catch (e) { m(${JSON.stringify(chi)} + ':errore ' + (e && e.name)); }
  });
</script>`;

const pagina = (porta, { annuncio = true, sandbox = false } = {}) => `<!doctype html><meta charset="utf-8"><title>Notizie</title>
${annuncio ? `<iframe id="annuncio" src="http://localhost:${porta}/annuncio" style="width:320px;height:120px"></iframe>` : ''}
<script>
  window.__mio = () => {
    const f = document.createElement('iframe');
    f.id = 'mio';
    f.style.cssText = 'width:320px;height:120px';
    ${sandbox ? "f.setAttribute('sandbox', 'allow-scripts allow-same-origin');" : ''}
    f.srcdoc = ${JSON.stringify(bottone('mio'))};
    document.body.append(f);
  };
</script>`;

const ANNUNCIO = `<!doctype html><meta charset="utf-8"><body><script>
  const f = document.createElement('iframe');
  f.id = 'dentro';
  f.style.cssText = 'width:300px;height:90px';
  f.srcdoc = ${JSON.stringify(bottone('annuncio'))};
  document.body.append(f);
</script></body>`;

const esiti = [];
let server;
let porta;
let origine;
let opzioni = {};
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/esito') { esiti.push(u.searchParams.get('m')); res.end('ok'); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(u.pathname === '/annuncio' ? ANNUNCIO : pagina(porta, opzioni));
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  porta = server.address().port;
  origine = `http://127.0.0.1:${porta}`;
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
  opzioni = {};
  userData = cartellaTemporanea('filo-verifica-1726-2-');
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

async function apri({ annuncio = true, sandbox = false } = {}) {
  opzioni = { annuncio, sandbox };
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `${origine}/notizie`);
  await expect.poll(() => Boolean(paginaDi(origine)), { timeout: 10_000 }).toBe(true);
  const p = paginaDi(origine);
  await p.waitForLoadState('load');
  if (annuncio) await expect.poll(() => p.frames().some((f) => f.url() === 'about:srcdoc'), { timeout: 10_000 }).toBe(true);
  await p.evaluate(() => window.__mio());
  await expect(p.frameLocator('#mio').locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  return p;
}

test('con l\'annuncio accanto, Consenti dal riquadro srcdoc della pagina: il sito riceve il sì', async () => {
  test.setTimeout(60_000);
  const p = await apri();
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect(barra()).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await expect(barra()).toContainText(new URL(origine).host);
  await barra().getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esiti.slice(), { timeout: 10_000 }).toEqual(['mio:granted/granted']);
});

test('con l\'annuncio accanto, Non consentire dal riquadro srcdoc della pagina: il sito riceve il no, come in Chrome', async () => {
  test.setTimeout(60_000);
  const p = await apri();
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect(barra()).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra().getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esiti.slice(), { timeout: 10_000 }).toEqual(['mio:denied/denied']);
  expect(await p.evaluate(() => Notification.permission)).toBe('denied');
});

test('senza annuncio, Non consentire dal riquadro srcdoc della pagina: il sito riceve il no', async () => {
  test.setTimeout(60_000);
  const p = await apri({ annuncio: false });
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect(barra()).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra().getByRole('button', { name: 'Non consentire', exact: true }).click();
  await expect.poll(() => esiti.slice(), { timeout: 10_000 }).toEqual(['mio:denied/denied']);
});

test('il srcdoc dell\'annuncio che chiede dopo un clic: nessuna domanda col nome della pagina', async () => {
  test.setTimeout(60_000);
  const p = await apri();
  await p.frameLocator('#annuncio').frameLocator('#dentro').locator('#chiedi').click();
  await expect.poll(() => esiti.length, { timeout: 10_000 }).toBe(1);
  await expect(barra()).toBeHidden();
  expect(esiti[0]).toMatch(/^annuncio:(denied|default)\//);
});

test('a callback e dentro un srcdoc annidato nel srcdoc della pagina: la domanda arriva e il sì torna', async () => {
  test.setTimeout(60_000);
  const p = await apri();
  await p.frameLocator('#mio').locator('body').evaluate((b) => {
    const f = document.createElement('iframe');
    f.id = 'annidato';
    f.srcdoc = document.documentElement.outerHTML.replace("'mio:'", "'annidato:'");
    b.append(f);
  });
  const dentro = p.frameLocator('#mio').frameLocator('#annidato');
  await expect(dentro.locator('#chiedi')).toBeVisible({ timeout: 10_000 });
  await dentro.locator('body').evaluate(() => { window.__chiedi = () => new Promise((ok) => Notification.requestPermission(ok)); });
  await dentro.locator('#chiedi').click();
  await expect(barra()).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra().getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esiti.slice(), { timeout: 10_000 }).toEqual([expect.stringMatching(/:granted\/granted$/)]);
});

test('riquadro srcdoc della pagina con sandbox che tiene l\'origine, annuncio accanto: la domanda arriva', async () => {
  test.setTimeout(60_000);
  const p = await apri({ sandbox: true });
  await p.frameLocator('#mio').locator('#chiedi').click();
  await expect(barra()).toContainText('vuole mandarti notifiche', { timeout: 10_000 });
  await barra().getByRole('button', { name: 'Consenti', exact: true }).click();
  await expect.poll(() => esiti.slice(), { timeout: 10_000 }).toEqual(['mio:granted/granted']);
});
