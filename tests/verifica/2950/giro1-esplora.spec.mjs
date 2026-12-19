// #2950 giro 1 — un sito mai aperto che tiene l'icona fuori da /favicon.ico: la home e la chat la mostrano anche nei casi
// meno lisci (favicon.ico che risponde con una pagina, home con un rimando, icona su un altro dominio, svg, solo apple-touch).

import { test, expect } from '../../fixtures/electron.mjs';
import { chiudiLaRete } from '../../helpers/reteChiusa.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const NEWTAB = 'filo://newtab/';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQCDgBAAHkAUEYgvCnAAAAAElFTkSuQmCC';
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#c60"/></svg>';

async function sitiFinti(app) {
  await chiudiLaRete(app);
  await app.evaluate(({ session }, { png, svg }) => {
    const richieste = [];
    globalThis.__richiesteSiti = richieste;
    const img = (tipo, corpo) => new Response(corpo, { headers: { 'content-type': tipo } });
    const html = (testa, stato = 200) => new Response(`<!doctype html><html><head><meta charset="utf-8">${testa}</head><body>x</body></html>`,
      { status: stato, headers: { 'content-type': 'text/html; charset=utf-8' } });
    session.defaultSession.protocol.handle('https', (req) => {
      const u = new URL(req.url);
      if (!/\.test$/.test(u.hostname)) return globalThis.__reteChiusa.resto(req);
      richieste.push(`${u.hostname}${u.pathname}`);
      const p = `${u.hostname}${u.pathname}`;
      const bytes = Buffer.from(png, 'base64');
      // Pagina unica: /favicon.ico risponde 200 con la pagina, l'icona vera è dichiarata.
      if (p === 'spa.test/favicon.ico') return html('<title>app</title>');
      if (p === 'spa.test/') return html('<link rel="shortcut icon" href="/build/ico.png">');
      if (p === 'spa.test/build/ico.png') return img('image/png', bytes);
      // La home rimanda a /it/, che dichiara l'icona con un indirizzo relativo.
      if (p === 'rimando.test/') return new Response(null, { status: 302, headers: { location: 'https://rimando.test/it/' } });
      if (p === 'rimando.test/it/') return html('<link rel="icon" href="icona.png">');
      if (p === 'rimando.test/it/icona.png') return img('image/png', bytes);
      // Icona su un altro dominio.
      if (p === 'cdn-sito.test/') return html('<link rel="icon" type="image/png" href="https://statici.test/a/b.png">');
      if (p === 'statici.test/a/b.png') return img('image/png', bytes);
      // Icona svg.
      if (p === 'vettore.test/') return html('<link rel="icon" type="image/svg+xml" href="/v.svg">');
      if (p === 'vettore.test/v.svg') return img('image/svg+xml', svg);
      // Solo l'icona per i telefoni.
      if (p === 'telefono.test/') return html('<link rel="apple-touch-icon" href="/apple.png">');
      if (p === 'telefono.test/apple.png') return img('image/png', bytes);
      // Collegamento della home: icona solo dichiarata.
      if (p === 'collegato.test/') return html('<link rel="icon" href="/static/c.png">');
      if (p === 'collegato.test/static/c.png') return img('image/png', bytes);
      return html('<title>404</title>', 404);
    });
  }, { png: PNG, svg: SVG });
}

async function rigaDiChat(page, id, url) {
  await page.evaluate(({ id, url }) => {
    document.getElementById(id)?.remove();
    const host = document.createElement('div');
    host.id = id;
    document.body.appendChild(host);
    window.__filoDashActions.renderActions(host, [{ type: 'NAVIGA', url }]);
  }, { id, url });
  return page.locator(`#${id} .dash-action-link-chip`);
}

for (const [nome, url, tipo] of [
  ['favicon.ico che risponde con una pagina', 'https://spa.test/pagina', /^data:image\/png;base64,/],
  ['home con un rimando e icona relativa', 'https://rimando.test/articolo', /^data:image\/png;base64,/],
  ['icona su un altro dominio', 'https://cdn-sito.test/x', /^data:image\/png;base64,/],
  ['icona svg', 'https://vettore.test/x', /^data:image\/svg\+xml;base64,/],
  ['solo icona per telefoni', 'https://telefono.test/x', /^data:image\/png;base64,/],
]) {
  test(`la chat mostra l'icona dichiarata: ${nome}`, async ({ app, openTab }) => {
    await sitiFinti(app);
    const pagina = await openTab(NEWTAB);
    const riga = await rigaDiChat(pagina, 'riga', url);
    await pagina.waitForTimeout(4000);
    console.log('RICHIESTE', nome, JSON.stringify(await app.evaluate(() => globalThis.__richiesteSiti.slice())));
    await expect(riga.locator('img')).toHaveAttribute('src', tipo, { timeout: 15000 });
    await expect(riga.locator('img')).toBeVisible();
  });
}

test('DEBUG rimando', async ({ app }) => {
  await sitiFinti(app);
  const esito = await app.evaluate(async ({ session }, dir) => {
    const req = process.mainModule.require(dir + '/src/main/services/iconaScheda.js');
    const ses = session.defaultSession;
    const out = {};
    try {
      const res = await ses.fetch('https://rimando.test/', { credentials: 'omit', redirect: 'follow' });
      out.fetch = { ok: res.ok, status: res.status, url: res.url, redirected: res.redirected, body: (await res.text()).slice(0, 200) };
    } catch (e) { out.fetchErr = String(e && e.stack || e); }
    try { out.dich = await req.dichiarateDalSito(ses, 'https://rimando.test/'); } catch (e) { out.dichErr = String(e); }
    return out;
  }, process.cwd());
  console.log('DEBUG', JSON.stringify(esito));
});

test('un collegamento della home a un sito mai aperto prende l\'icona che la home del sito dichiara', async ({ app }) => {
  await sitiFinti(app);
  await app.evaluate(async () => {
    await chrome.storage.local.set({ filo_barra_siti: [{ id: 'col', tipo: 'sito', url: 'https://collegato.test/', nome: 'Collegato', icona: '' }] });
  });
  let page = await home(app);
  await page.reload();
  page = await home(app);
  const app1 = page.locator('#altro .dash-altro-griglia.vista .dash-altro-app[data-collegamento][aria-label="Collegato"]');
  await expect(app1.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/, { timeout: 15000 });
  const richieste = await app.evaluate(() => globalThis.__richiesteSiti.slice());
  expect(richieste).toContain('collegato.test/static/c.png');
});
