// #1810 (#866.1, #866.2, #825.1) — cancellare la cronologia toglie davvero: pagine visitate e schede chiuse del periodo,
// la cache dei loro siti, e un backup di prima non riporta niente. Quello che si visita entra sempre, anche se Filo si
// chiude mentre la pagina carica ancora. Ogni prova guarda quello che l'utente ritroverebbe (filo, archivio, rete).

import { test, expect, chiudiApp, argomentiScala, aspettaFinestra } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import http from 'node:http';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const leggiFilo = (userData) => {
  const f = join(userData, 'filo', 'eventi.jsonl');
  return existsSync(f) ? readFileSync(f, 'utf8') : '';
};

// Un sito locale: pagine con un'immagine in cache per un anno, e una pagina che non finisce mai di caricarsi.
async function sito() {
  const richieste = new Map();
  const appese = new Set();
  const server = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    richieste.set(p, (richieste.get(p) || 0) + 1);
    if (p === '/risorsa.png') {
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' });
      res.end(PNG);
      return;
    }
    if (p === '/lenta') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.write('<!doctype html><meta charset="utf-8"><title>Pagina lenta</title><p>ancora in caricamento');
      appese.add(res);
      return;
    }
    if (p.startsWith('/pagina/')) {
      const nome = p.slice('/pagina/'.length);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`<!doctype html><meta charset="utf-8"><title>${nome}</title><img src="/risorsa.png">`);
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base,
    conta: (p) => richieste.get(p) || 0,
    chiudi: async () => {
      for (const r of appese) { try { r.destroy(); } catch (_) {} }
      try { server.closeAllConnections?.(); } catch (_) {}
      await new Promise((r) => server.close(r));
    },
  };
}

async function avvia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test', FILO_TEST_ACCOLTO: '1' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  return { app, shell };
}

const apri = (shell, url) => shell.evaluate((u) => window.filoShell.tabs.open(u), url).then((r) => r && r.id);
const caricata = (app, id) => app.evaluate(({ BrowserWindow }, id) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const t = w && w._filoTabs.tabs.find((x) => x.id === id);
  return t && t.view ? t.view.webContents.getURL() : '';
}, id);
const chiudiScheda = (app, id) => app.evaluate(({ BrowserWindow }, id) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.closeTab(id);
}, id);
const archivio = (app) => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).map((t) => t.url));
const pagine = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine()).map((p) => p.url));

// Apre la pagina, aspetta che l'immagine sia arrivata e chiude la scheda (che va fra le schede chiuse).
async function visitaEChiudi(app, shell, rete, url) {
  const immagini = rete.conta('/risorsa.png');
  const id = await apri(shell, url);
  await expect.poll(() => caricata(app, id), { timeout: 15_000 }).toBe(url);
  await expect.poll(() => pagine(app), { timeout: 20_000 }).toContain(url);
  // La prima volta l'immagine arriva dalla rete; dopo, dalla cache.
  if (!immagini) await expect.poll(() => rete.conta('/risorsa.png'), { timeout: 15_000 }).toBe(1);
  await chiudiScheda(app, id);
  await expect.poll(() => archivio(app), { timeout: 15_000 }).toContain(url);
}

test('#866.2 una pagina ancora in caricamento quando si chiude Filo entra fra le pagine visitate', async () => {
  test.setTimeout(120_000);
  const rete = await sito();
  const userData = cartellaTemporanea('filo-1810-lenta-');
  const url = `${rete.base}/lenta`;
  let { app, shell } = await avvia(userData);
  try {
    const id = await apri(shell, url);
    await expect.poll(() => caricata(app, id), { timeout: 15_000 }).toBe(url);
    // La pagina si vede ma carica ancora: la visita aspetta il caricamento, che non arriva.
    expect(await pagine(app)).not.toContain(url);
    // L'utente chiude la finestra di Filo.
    const uscita = app.waitForEvent('close', { timeout: 30_000 });
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).close(); });
    await uscita;
  } finally {
    await chiudiApp(app);
  }
  expect(leggiFilo(userData)).toContain(url);
  ({ app, shell } = await avvia(userData));
  try {
    await expect.poll(() => pagine(app), { timeout: 15_000 }).toContain(url);
  } finally {
    await chiudiApp(app);
    await rete.chiudi();
    rmSync(userData, { recursive: true, force: true });
  }
});

test('#866.1 #825.1 «cancella la cronologia di oggi» toglie pagine e schede chiuse di oggi e la cache dei loro siti', async ({ app, shell }) => {
  test.setTimeout(120_000);
  const rete = await sito();
  try {
    const uno = `${rete.base}/pagina/oggi-uno`;
    const due = `${rete.base}/pagina/oggi-due`;
    await visitaEChiudi(app, shell, rete, uno);
    // La seconda pagina dello stesso sito prende l'immagine dalla cache: senza cancellare, il sito non la rivede.
    await visitaEChiudi(app, shell, rete, due);
    expect(rete.conta('/risorsa.png')).toBe(1);
    const ieri = new Date(Date.now() - 30 * 3600e3).toISOString();
    await app.evaluate(async (_e, ieri) => {
      await globalThis.SN_ARCHIVED_TABS.archive({ url: 'https://ieri.test/articolo', title: 'Scheda di ieri', openedAt: ieri, closedAt: ieri });
      await globalThis.SN_FILO_CHATS.append('chat-resta', { role: 'user', text: 'Una chat che deve restare' });
    }, ieri);

    const chiesta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'oggi' }, { richiesta: 'cancella la cronologia di oggi' }));
    expect(chiesta.describe).toContain('le 2 pagine visitate e le 2 schede chiuse di oggi');
    expect(chiesta.describe).not.toContain('schede chiuse restano');
    const fatta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'oggi' }, { confirmed: true, richiesta: 'cancella la cronologia di oggi' }));
    expect(fatta.output).toMatchObject({ cancellate: 2, schede: 2 });

    // Le schede chiuse di oggi non ci sono più, quella di ieri sì, e la chat resta.
    expect(await archivio(app)).toEqual(['https://ieri.test/articolo']);
    expect(await pagine(app)).not.toContain(uno);
    expect(await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.get('chat-resta'))?.messages.length)).toBe(1);
    // La cache del sito è vuota: riaprendo, l'immagine si chiede di nuovo.
    const id = await apri(shell, uno);
    await expect.poll(() => caricata(app, id), { timeout: 15_000 }).toBe(uno);
    await expect.poll(() => rete.conta('/risorsa.png'), { timeout: 15_000 }).toBe(2);
  } finally {
    await rete.chiudi();
  }
});

test('#825.1 togliere una scheda chiusa dalla home o dall’archivio toglie anche la cache del suo sito', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const rete = await sito();
  try {
    const url = `${rete.base}/pagina/da-togliere`;
    const altra = `${rete.base}/pagina/altra`;
    await visitaEChiudi(app, shell, rete, url);
    expect(rete.conta('/risorsa.png')).toBe(1);
    const home = await openTab('filo://newtab/');
    // «Togli dal filo» col tasto destro su una pagina della home.
    const ids = await app.evaluate(async (_e, u) => (await globalThis.SN_IL_FILO.pagine()).filter((p) => p.url === u).map((p) => p.id), url);
    const r = await home.evaluate((ids) => chrome.runtime.sendMessage({ type: 'filo_coda_togli_pagine', ids }), ids);
    expect(r && r.ok).toBe(true);
    await expect.poll(() => archivio(app), { timeout: 10_000 }).toEqual([]);
    const id = await apri(shell, url);
    await expect.poll(() => caricata(app, id), { timeout: 15_000 }).toBe(url);
    await expect.poll(() => rete.conta('/risorsa.png'), { timeout: 15_000 }).toBe(2);
    await chiudiScheda(app, id);

    // L'eliminazione dall'archivio che la chat propone (una scheda per id).
    await visitaEChiudi(app, shell, rete, altra);
    expect(rete.conta('/risorsa.png')).toBe(2);
    const voce = await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.url === u).id, altra);
    const d = await home.evaluate((id) => chrome.runtime.sendMessage({ type: 'delete_archived_tabs', ids: [id] }), voce);
    expect(d && d.ok).toBe(true);
    await expect.poll(() => archivio(app), { timeout: 10_000 }).not.toContain(altra);
    const id2 = await apri(shell, altra);
    await expect.poll(() => caricata(app, id2), { timeout: 15_000 }).toBe(altra);
    await expect.poll(() => rete.conta('/risorsa.png'), { timeout: 15_000 }).toBe(3);
  } finally {
    await rete.chiudi();
  }
});

test('#866.1 #825.1 la pagina Sicurezza conta pagine e schede chiuse, e «Svuota la cache» svuota la cache e lascia i cookie', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const rete = await sito();
  try {
    const url = `${rete.base}/pagina/sicurezza`;
    await visitaEChiudi(app, shell, rete, url);
    await app.evaluate(async ({ session }, base) => {
      await session.defaultSession.cookies.set({ url: base, name: 'resta', value: 'si', expirationDate: Math.floor(Date.now() / 1000) + 3600 });
    }, rete.base);

    const page = await openTab('filo://security/security.html');
    await expect(page.locator('#sec-cache-btn')).toHaveText('Svuota la cache');
    await page.locator('#sec-visite').screenshot({ path: 'tests/.shots/1810-sicurezza.png' }).catch(() => {});

    await page.locator('#sec-visite-oggi').click();
    await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain('Cancellare la pagina visitata e la scheda chiusa di oggi');
    // Pulsante e chat chiedono con le stesse parole (#872.3).
    const inChat = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'oggi' }, { richiesta: 'cancella la cronologia di oggi' }));
    expect(await confirmText(page)).toContain(inChat.describe);
    expect(await confirmText(page)).not.toContain('schede chiuse restano');
    await page.screenshot({ path: 'tests/.shots/1810-sicurezza-conferma.png' }).catch(() => {});
    await clickConfirm(page, 'ok');
    await expect(page.locator('#sec-visite-hint')).toHaveText('Cancellate 1 pagina visitata e 1 scheda chiusa');
    expect(await archivio(app)).toEqual([]);

    // La cache si riempie di nuovo, poi «Svuota la cache».
    const id = await apri(shell, url);
    await expect.poll(() => caricata(app, id), { timeout: 15_000 }).toBe(url);
    await expect.poll(() => rete.conta('/risorsa.png'), { timeout: 15_000 }).toBe(2);
    await chiudiScheda(app, id);
    await page.locator('#sec-cache-btn').click();
    await expect.poll(() => confirmText(page), { timeout: 10_000 }).toContain('Cookie, accessi e cronologia restano');
    await clickConfirm(page, 'ok');
    await expect(page.locator('#sec-visite-hint')).toHaveText('Cache svuotata');
    const id2 = await apri(shell, url);
    await expect.poll(() => caricata(app, id2), { timeout: 15_000 }).toBe(url);
    await expect.poll(() => rete.conta('/risorsa.png'), { timeout: 15_000 }).toBe(3);
    const cookie = await app.evaluate(async ({ session }, base) => (await session.defaultSession.cookies.get({ url: base })).map((c) => c.name), rete.base);
    expect(cookie).toContain('resta');
    // Anche a parole: la stessa porta.
    const chiesta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'SVUOTA_CACHE' }, { richiesta: 'svuota la cache' }));
    expect(chiesta.executed, JSON.stringify(chiesta)).toBe(false);
    expect(chiesta.describe).toContain('Cookie, accessi e cronologia restano');
    const fatta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'SVUOTA_CACHE' }, { confirmed: true, richiesta: 'svuota la cache' }));
    expect(fatta.executed, JSON.stringify(fatta)).toBe(true);
    const id3 = await apri(shell, url);
    await expect.poll(() => caricata(app, id3), { timeout: 15_000 }).toBe(url);
    await expect.poll(() => rete.conta('/risorsa.png'), { timeout: 15_000 }).toBe(4);
  } finally {
    await rete.chiudi();
  }
});

test('#866.1 #866.2 un backup di prima non riporta, dopo un riavvio, le schede chiuse cancellate per periodo né una chat cancellata', async () => {
  test.setTimeout(180_000);
  const rete = await sito();
  const userData = cartellaTemporanea('filo-1810-backup-');
  const zip = join(userData, 'backup.zip');
  const url = `${rete.base}/pagina/nel-backup`;
  let { app, shell } = await avvia(userData);
  try {
    await visitaEChiudi(app, shell, rete, url);
    await app.evaluate(async () => {
      await globalThis.SN_FILO_CHATS.append('chat-via', { role: 'user', text: 'TESTO-DELLA-CHAT-CANCELLATA' });
      await globalThis.SN_FILO_CHATS.close('chat-via');
    });
    await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }); }, zip);
    const sec = await (async () => {
      await shell.evaluate((u) => window.filoShell.tabs.open(u), 'filo://security/security.html');
      const p = await aspettaFinestra(app, (w) => w.url().startsWith('filo://security/'), 'la pagina Sicurezza non si è aperta');
      await p.waitForLoadState('domcontentloaded');
      return p;
    })();
    await sec.locator('#sec-export-btn').click();
    await expect.poll(() => existsSync(zip), { timeout: 15_000 }).toBe(true);
    await app.evaluate(async () => {
      await globalThis.SN_IL_FILO.cancellaPagine(globalThis.SN_FILO_EVENTI.periodo('oggi'));
      await globalThis.SN_FILO_CHATS.remove('chat-via');
    });
    expect(await archivio(app)).toEqual([]);
  } finally {
    await chiudiApp(app);
  }

  ({ app, shell } = await avvia(userData));
  try {
    await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, zip);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), 'filo://security/security.html');
    const sec = await aspettaFinestra(app, (w) => w.url().startsWith('filo://security/'), 'la pagina Sicurezza non si è aperta');
    await sec.waitForLoadState('domcontentloaded');
    await sec.locator('#sec-import-btn').click();
    await expect.poll(() => confirmText(sec), { timeout: 15_000 }).toBeTruthy();
    await clickConfirm(sec, 'ok');
    await expect(sec.locator('#sec-import-hint')).toHaveText('Dati importati', { timeout: 20_000 });
    await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
    expect(await archivio(app)).not.toContain(url);
    expect(await pagine(app)).not.toContain(url);
    expect(await app.evaluate(async () => globalThis.SN_FILO_CHATS.get('chat-via'))).toBeNull();
    expect(leggiFilo(userData)).not.toContain('TESTO-DELLA-CHAT-CANCELLATA');
  } finally {
    await chiudiApp(app);
    await rete.chiudi();
    rmSync(userData, { recursive: true, force: true });
  }
});
