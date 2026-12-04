// Verifica #1810, giro 1: esplorazione dei tre punti dal lato dell'utente.

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { _electron as electron, test as base } from '@playwright/test';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

// Server con il conto delle richieste per indirizzo e una pagina che non finisce mai di caricarsi.
async function serverContato() {
  const conti = new Map();
  const appese = new Set();
  const server = createServer((req, res) => {
    const p = req.url.split('?')[0];
    conti.set(p, (conti.get(p) || 0) + 1);
    if (p.startsWith('/lenta')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.write(`<!doctype html><html><head><title>Pagina lenta ${p}</title></head><body><p>si vede ma carica ancora</p>`);
      appese.add(res);
      return;
    }
    if (p.startsWith('/res')) {
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=31536000, immutable' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>');
      return;
    }
    if (p.startsWith('/terza')) {
      const porta = String(req.headers.host).split(':')[1];
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><title>Terza ${p}</title><img src="http://localhost:${porta}/res${p}-cdn.svg"><img src="/res${p}.svg">`);
      return;
    }
    if (p.startsWith('/pagina')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'tieni=si; Max-Age=86400; Path=/' });
      res.end(`<!doctype html><title>Pagina ${p}</title><img src="/res${p}.svg">`);
      return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return {
    origin, conti,
    chiudi: async () => { for (const r of appese) { try { r.destroy(); } catch (_) {} } server.closeAllConnections?.(); await new Promise((r) => server.close(r)); },
  };
}

async function lancia(userData) {
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  const shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
  await expect.poll(() => app.evaluate(() => !!globalThis.SN_IL_FILO), { timeout: 30_000 }).toBe(true);
  return { app, shell };
}

const pagineDelFilo = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.pagine({ da: null, a: null })).map((p) => p.url));
const commessa = (app, url) => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => { try { return w.getURL() === u; } catch (_) { return false; } }), url);

base.describe('866.2 A: pagina ancora in caricamento alla chiusura', () => {
  for (const modo of ['quit', 'finestra', 'kill']) {
    base(`visita registrata chiudendo con ${modo}`, async () => {
      base.setTimeout(120_000);
      const srv = await serverContato();
      const userData = cartellaTemporanea('filo-1810-');
      try {
        let { app, shell } = await lancia(userData);
        const url = `${srv.origin}/lenta-${modo}`;
        await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
        await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
        await new Promise((r) => setTimeout(r, 1500));
        const pid = app.process().pid;
        const uscita = new Promise((r) => app.process().once('exit', r));
        if (modo === 'quit') await app.evaluate(({ app: a }) => { setTimeout(() => a.quit(), 0); }).catch(() => {});
        else if (modo === 'finestra') await app.evaluate(({ BrowserWindow }) => { setTimeout(() => { for (const w of BrowserWindow.getAllWindows()) w.close(); }, 0); }).catch(() => {});
        else { try { process.kill(-pid, 'SIGKILL'); } catch (_) { process.kill(pid, 'SIGKILL'); } }
        await Promise.race([uscita, new Promise((r) => setTimeout(r, 20_000))]);
        await chiudiApp(app);
        ({ app } = await lancia(userData));
        try {
          await expect.poll(() => pagineDelFilo(app), { timeout: 10_000 }).toContain(url);
        } finally { await chiudiApp(app); }
      } finally {
        await srv.chiudi();
        try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
      }
    });
  }
});

base('866.2 B: chat cancellata non torna dal backup importato dopo un riavvio', async () => {
  base.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-1810-');
  try {
    let { app } = await lancia(userData);
    await app.evaluate(async () => {
      await globalThis.SN_FILO_CHATS.append('chat-segreta', { role: 'user', text: 'Parliamo di Zibaldone QWX' });
      await globalThis.SN_FILO_CHATS.append('chat-segreta', { role: 'filo', text: 'Certo, Zibaldone QWX' });
      await globalThis.SN_FILO_CHATS.append('chat-resta', { role: 'user', text: 'Questa resta' });
    });
    const backup = await app.evaluate(async () => (await globalThis.SN_IL_FILO.esporta()).toString('utf8'));
    expect(backup).toContain('Zibaldone QWX');
    const via = await app.evaluate(async (_e, modulo) => process.mainModule.require(modulo).cancellaChatPerSempre('chat-segreta'),
      join(APP_ROOT, 'src', 'main', 'services', 'archivioChat.js'));
    console.log('VIA', via);
    expect(via).toBeTruthy();
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).some((c) => c.id === 'chat-segreta'))).toBe(false);
    await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
    await chiudiApp(app);
    ({ app } = await lancia(userData));
    try {
      await app.evaluate(async (testo) => globalThis.SN_IL_FILO.importa(testo), backup);
      const chats = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list({ nascoste: true })).map((c) => c.id));
      expect(chats).toContain('chat-resta');
      expect(chats).not.toContain('chat-segreta');
      await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
      const file = await app.evaluate(async () => (await globalThis.SN_IL_FILO.esporta()).toString('utf8'));
      expect(file).not.toContain('Zibaldone QWX');
    } finally { await chiudiApp(app); }
  } finally {
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

base('866.1: le schede chiuse cancellate per periodo non tornano da un backup dopo un riavvio', async () => {
  base.setTimeout(120_000);
  const userData = cartellaTemporanea('filo-1810-');
  try {
    let { app } = await lancia(userData);
    const prima = new Date(Date.now() - 20 * 60e3).toISOString();
    const dopo = new Date(Date.now() - 10 * 60e3).toISOString();
    await app.evaluate(async (_e, { prima, dopo }) => {
      await globalThis.SN_ARCHIVED_TABS.importa([{ id: 'oggi-bk', url: 'https://oggi-backup.test/', title: 'Scheda del backup', openedAt: prima, closedAt: dopo }]);
    }, { prima, dopo });
    const voci = await app.evaluate(async () => globalThis.SN_ARCHIVED_TABS.list());
    expect(voci.map((t) => t.id)).toContain('oggi-bk');
    await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'oggi' }, { richiesta: 'cancella la cronologia di oggi' }));
    const fatta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'oggi' }, { confirmed: true, richiesta: 'cancella la cronologia di oggi' }));
    console.log('FATTA', JSON.stringify(fatta));
    expect(fatta.output.schede).toBe(1);
    await app.evaluate(() => globalThis.SN_IL_FILO.quandoFermo());
    await chiudiApp(app);
    ({ app } = await lancia(userData));
    try {
      const entrate = await app.evaluate(async (_e, v) => globalThis.SN_ARCHIVED_TABS.importa(v), voci);
      expect(entrate).toBe(0);
      const ora = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).map((t) => t.id));
      expect(ora).not.toContain('oggi-bk');
    } finally { await chiudiApp(app); }
  } finally {
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('866.1: cancella oggi toglie le schede chiuse di oggi, tiene ieri e le chat, e la conferma le conta', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    for (const n of [1, 2]) {
      const aperta = await shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.origin}/pagina-oggi-${n}`);
      await expect.poll(() => commessa(app, `${srv.origin}/pagina-oggi-${n}`), { timeout: 20_000 }).toBe(true);
      await new Promise((r) => setTimeout(r, 800));
      await shell.evaluate((id) => window.filoShell.tabs.close(id), aperta.id);
    }
    const ieri = new Date(Date.now() - 26 * 3600e3);
    await app.evaluate(async (_e, { aperta, chiusa }) => {
      await globalThis.SN_ARCHIVED_TABS.importa([{ id: 'ieri-1', url: 'https://ieri.test/', title: 'Scheda di ieri', openedAt: aperta, closedAt: chiusa }]);
      await globalThis.SN_FILO_CHATS.append('chat-tieni', { role: 'user', text: 'Chat da tenere' });
    }, { aperta: new Date(ieri.getTime() - 60e3).toISOString(), chiusa: ieri.toISOString() });
    await expect.poll(() => app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => /pagina-oggi/.test(t.url)).length), { timeout: 15_000 }).toBe(2);

    const chiesta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'oggi' }, { richiesta: 'cancella la cronologia di oggi' }));
    const testo = JSON.stringify(chiesta.describe);
    console.log('DOMANDA', testo);
    expect(testo).toMatch(/2 schede chiuse/);
    expect(testo).toMatch(/pagine visitate/);
    const fatta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CANCELLA_PAGINE', periodo: 'oggi' }, { confirmed: true, richiesta: 'cancella la cronologia di oggi' }));
    console.log('FATTA', JSON.stringify(fatta.output));
    const resto = await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).map((t) => t.url));
    expect(resto.filter((u) => /pagina-oggi/.test(u))).toEqual([]);
    expect(resto).toContain('https://ieri.test/');
    const chats = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).map((c) => c.id));
    expect(chats).toContain('chat-tieni');
  } finally { await srv.chiudi(); }
});

test('825.1: cancellare la scheda chiusa toglie la sua copia in cache', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const url = `${srv.origin}/pagina-cache`;
    const apri = async () => {
      const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
      await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
      await expect.poll(() => srv.conti.get('/res/pagina-cache.svg') || 0, { timeout: 10_000 }).toBeGreaterThan(0);
      await new Promise((r) => setTimeout(r, 800));
      await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
      await new Promise((r) => setTimeout(r, 500));
    };
    await apri();
    await apri();
    expect(srv.conti.get('/res/pagina-cache.svg'), 'la seconda volta la risorsa arriva dalla cache').toBe(1);
    const ids = await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).map((t) => t.id), url);
    expect(ids.length).toBeGreaterThan(0);
    const page = await (async () => {
      await shell.evaluate(() => window.filoShell.tabs.open('filo://security/security.html'));
      return expect.poll(() => app.windows().find((w) => w.url().startsWith('filo://security')) || null, { timeout: 15_000 }).not.toBeNull()
        .then(() => app.windows().find((w) => w.url().startsWith('filo://security')));
    })();
    const r = await page.evaluate((ids) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DELETE_ARCHIVED_TABS, ids }), ids);
    expect(r.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 1500));
    await apri();
    expect(srv.conti.get('/res/pagina-cache.svg'), 'dopo la cancellazione la risorsa si richiede').toBe(2);
  } finally { await srv.chiudi(); }
});

test('825.1: Svuota la cache in Sicurezza svuota la cache e lascia i cookie', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const srv = await serverContato();
  try {
    const url = `${srv.origin}/pagina-sec`;
    const apri = async () => {
      const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
      await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
      await expect.poll(() => srv.conti.get('/res/pagina-sec.svg') || 0, { timeout: 10_000 }).toBeGreaterThan(0);
      await new Promise((r) => setTimeout(r, 800));
      return t;
    };
    const t1 = await apri();
    await shell.evaluate((id) => window.filoShell.tabs.close(id), t1.id);
    const t2 = await apri();
    expect(srv.conti.get('/res/pagina-sec.svg')).toBe(1);
    await shell.evaluate((id) => window.filoShell.tabs.close(id), t2.id);
    const cookiePrima = await app.evaluate(async ({ webContents }) => {
      const out = [];
      const viste = new Set();
      for (const w of webContents.getAllWebContents()) { if (viste.has(w.session)) continue; viste.add(w.session); out.push(...(await w.session.cookies.get({ name: 'tieni' }))); }
      return out.length;
    });
    await shell.evaluate(() => window.filoShell.tabs.open('filo://security/security.html'));
    await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://security')), { timeout: 15_000 }).toBe(true);
    const page = app.windows().find((w) => w.url().startsWith('filo://security'));
    await page.locator('#sec-cache-btn').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'tests/.shots/1810-sicurezza.png', fullPage: false });
    await page.locator('#sec-cache-btn').click();
    await page.screenshot({ path: 'tests/.shots/1810-sicurezza-conferma.png' });
    await clickConfirm(page, 'ok');
    await expect(page.locator('#sec-visite-hint')).toHaveText(/Cache svuotata/, { timeout: 10_000 });
    await page.screenshot({ path: 'tests/.shots/1810-sicurezza-fatto.png' });
    await apri();
    expect(srv.conti.get('/res/pagina-sec.svg'), 'dopo Svuota la cache la risorsa si richiede').toBe(2);
    const cookieDopo = await app.evaluate(async ({ webContents }) => {
      const out = [];
      const viste = new Set();
      for (const w of webContents.getAllWebContents()) { if (viste.has(w.session)) continue; viste.add(w.session); out.push(...(await w.session.cookies.get({ name: 'tieni' }))); }
      return out.length;
    });
    console.log('COOKIE', cookiePrima, cookieDopo);
    expect(cookiePrima).toBeGreaterThan(0);
    expect(cookieDopo).toBe(cookiePrima);
  } finally { await srv.chiudi(); }
});

for (const via of ['scheda', 'sicurezza-oggi']) {
  test(`825.1: cancellando (${via}) va via la cache del sito e quella che il sito ha preso da altri`, async ({ app, shell }) => {
    test.setTimeout(90_000);
    const srv = await serverContato();
    try {
      const url = `${srv.origin}/terza-${via}`;
      const res = `/res/terza-${via}.svg`;
      const cdn = `/res/terza-${via}-cdn.svg`;
      const apri = async () => {
        const t = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
        await expect.poll(() => commessa(app, url), { timeout: 20_000 }).toBe(true);
        await expect.poll(() => (srv.conti.get(res) || 0) > 0 && (srv.conti.get(cdn) || 0) > 0, { timeout: 10_000 }).toBe(true);
        await new Promise((r) => setTimeout(r, 800));
        await shell.evaluate((id) => window.filoShell.tabs.close(id), t.id);
        await new Promise((r) => setTimeout(r, 500));
      };
      await apri();
      await apri();
      expect([srv.conti.get(res), srv.conti.get(cdn)], 'la seconda volta tutto dalla cache').toEqual([1, 1]);
      await shell.evaluate(() => window.filoShell.tabs.open('filo://security/security.html'));
      await expect.poll(() => app.windows().some((w) => w.url().startsWith('filo://security')), { timeout: 15_000 }).toBe(true);
      const page = app.windows().find((w) => w.url().startsWith('filo://security'));
      if (via === 'scheda') {
        const ids = await app.evaluate(async (_e, u) => (await globalThis.SN_ARCHIVED_TABS.list()).filter((t) => t.url === u).map((t) => t.id), url);
        const r = await page.evaluate((ids) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.DELETE_ARCHIVED_TABS, ids }), ids);
        expect(r.ok).toBe(true);
      } else {
        await page.locator('#sec-visite-oggi').click();
        await clickConfirm(page, 'ok');
        await expect(page.locator('#sec-visite-hint')).toHaveText(/Cancellat/, { timeout: 10_000 });
        console.log('HINT', await page.locator('#sec-visite-hint').textContent());
      }
      await new Promise((r) => setTimeout(r, 1500));
      await apri();
      console.log('CONTI', via, srv.conti.get(res), srv.conti.get(cdn));
      expect(srv.conti.get(res), 'la copia del sito è andata').toBe(2);
      expect(srv.conti.get(cdn), 'la copia presa da altri è andata').toBe(2);
    } finally { await srv.chiudi(); }
  });
}

test('825.1: «svuota la cache» chiesto a Filo', async ({ app }) => {
  const chiesta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'SVUOTA_CACHE' }, { richiesta: 'svuota la cache' }));
  console.log('SVUOTA chiesta', JSON.stringify({ n: chiesta.needsConfirm, d: chiesta.describe, e: chiesta.executed }));
  const fatta = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'SVUOTA_CACHE' }, { confirmed: true, richiesta: 'svuota la cache' }));
  console.log('SVUOTA fatta', JSON.stringify({ e: fatta.executed, o: fatta.output }));
  expect(fatta.executed).toBe(true);
});
