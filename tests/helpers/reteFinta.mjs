// Rete finta con nomi veri per gli spec della lista dei siti bloccati (#590): un server
// locale risponde per nome e percorso agli host mappati qui (www.ecosia.org, blocked.test…).
// Non parla con la rete vera; ogni host nuovo va aggiunto a HOSTS.

import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { electron } from './electronAlTurno.mjs';
import { test as filoTest, expect, chiudiApp } from '../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from './percorsi.mjs';
import { argomentiScala } from './scala.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(__dirname, '..', '..');

export const HOSTS = [
  'blocked.test', 'www.blocked.test', 'sito.test', 'accorcia.test', 'tracker.test', 'articolo.test',
  // Un motore di ricerca vero che Chromium lascia in http: bing.com da Electron 44 si apre solo in https.
  'libero.test', 'www.ecosia.org',
  // Nomi internazionali nella forma che arriva alla rete: münchen.de e сайт.рф.
  'xn--mnchen-3ya.de', 'xn--80aswg.xn--p1ai',
  // Le due schede dello stesso sito dell'Aiuto di una scheda (#826).
  'example.org',
  // Due nomi dello stesso sito: la lista dei bloccati vale per il nome, le eccezioni per il sito intero (#1813.1).
  'm.sito.test', 'www.sito.test',
  // Due siti di una piattaforma che ospita i siti di chiunque: per l'«Apri comunque» sono due (#1811.1).
  // jimdofree.com perché Chromium non lo porta da sé in https.
  'uno.jimdofree.com', 'due.jimdofree.com',
];

export const test = filoTest.extend({
  rete: async ({}, use) => {
    const pagine = new Map();
    const colpi = new Map();
    const server = createServer((req, res) => {
      const host = String(req.headers.host || '').split(':')[0];
      const path = req.url.split('?')[0];
      const k = `${host}${path}`;
      colpi.set(k, (colpi.get(k) || 0) + 1);
      const r = pagine.get(k);
      if (!r) { res.writeHead(404); res.end('no'); return; }
      if (r.to) { setTimeout(() => { res.writeHead(302, { Location: r.to }); res.end(); }, r.ritardoMs || 0); return; }
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(typeof r.html === 'function' ? r.html(colpi.get(k)) : r.html);
      }, r.ritardoMs || 0);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    await use({
      port,
      // `ritardoMs`: la risposta arriva dopo, per le prove su una navigazione ancora in corso.
      // `html` può essere una funzione del numero della richiesta (1, 2…): una pagina che vale una volta sola.
      pagina(host, path, html, { ritardoMs = 0 } = {}) {
        const testa = '<!doctype html><meta charset="utf-8">';
        pagine.set(`${host}${path}`, { html: typeof html === 'function' ? (n) => testa + html(n) : testa + html, ritardoMs });
        return `http://${host}${path}`;
      },
      // Quante richieste ha ricevuto la pagina.
      colpi: (host, path) => colpi.get(`${host}${path}`) || 0,
      rimbalzo(host, path, to, { ritardoMs = 0 } = {}) { pagine.set(`${host}${path}`, { to, ritardoMs }); return `http://${host}${path}`; },
    });
    try { server.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => server.close(r));
  },
  app: async ({ rete, accoglienzaFatta }, use) => {
    const userData = cartellaTemporanea('filo-test-');
    const app = await avviaFilo(rete, userData, { accolto: accoglienzaFatta });
    await use(app);
    await chiudiApp(app);
    try { togliCartella(userData); } catch (_) {}
  },
});

// Filo sulla rete finta con una cartella dati scelta da chi chiama: due avvii sulla stessa
// cartella sono una riapertura di Filo. Come nella fixture, parte già accolto se non chiede il profilo nuovo.
export function avviaFilo(rete, userData, { accolto = true } = {}) {
  const rules = HOSTS.map((h) => `MAP ${h} 127.0.0.1:${rete.port}`).join(', ');
  return electron.launch({
    args: [...argomentiScala, `--host-resolver-rules=${rules}`, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test', FILO_TEST_ACCOLTO: accolto ? '1' : '0' },
  });
}

export { chiudiApp, cartellaTemporanea };

export { expect };

export async function lista(shell, blacklist, { useAdblockLists = false } = {}) {
  await shell.evaluate(([l, ual]) => window.filoShell.message({
    type: 'update_settings',
    settings: { security: { siteBlock: { enabled: true, useAdblockLists: ual, blacklist: l } } },
  }), [blacklist, useAdblockLists]);
  await shell.evaluate(() => new Promise((r) => setTimeout(r, 300)));
}

// Gli indirizzi davvero caricati dalle schede (non quelli chiesti).
export const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  return w ? w._filoTabs.tabs.map((t) => t.view.webContents.getURL()) : [];
});

// Ogni finestra aperta, schede comprese, con l'indirizzo che mostra.
export const finestre = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => {
  try { return w.webContents.getURL(); } catch (_) { return ''; }
}));

export const idAttiva = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.activeId);

export async function apri(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  const host = new URL(url).hostname;
  await expect.poll(async () => (await schede(app)).some((u) => { try { return new URL(u).hostname === host; } catch (_) { return false; } }), { timeout: 8000 }).toBe(true);
}

// Conta le notifiche «Sito bloccato» mandate alla shell, anche quelle che la pila butta fuori.
export async function contaAvvisi(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    globalThis.__avvisi590 = [];
    const orig = w.webContents.send.bind(w.webContents);
    w.webContents.send = (ch, ...a) => {
      if (ch === 'shell:toast' && a[0] && /Sito bloccato/.test(a[0].text || '')) globalThis.__avvisi590.push(a[0].text);
      return orig(ch, ...a);
    };
  });
  return () => app.evaluate(() => globalThis.__avvisi590.slice());
}

// La scheda (indirizzo per l'utente e indirizzo caricato) che sta sul sito `host`, anche dalla pagina «Sito bloccato».
export const schedaSu = (app, host) => app.evaluate(({ BrowserWindow }, h) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
  const t = w && w._filoTabs.tabs.find((x) => String(x.url || '').includes(h));
  return t ? { id: t.id, url: t.url, caricata: t.view.webContents.getURL() } : null;
}, host);
