// #758.2 — i cookie partizionati con scadenza messi dallo script di un riquadro si tolgono anche dopo uno spegnimento
// brusco: l'elenco sta su disco a ogni cambio, e all'avvio quelli rimasti se ne vanno (sito fidato o con accesso a parte).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-riquadri-avvio-');
const FILE = join(userData, 'cookie-riquadri-da-togliere.json');

// Un barattolo come quello di Chromium per quanto serve qui: un set già scaduto toglie solo il cookie normale con quel
// posto, la rimozione per indirizzo toglie anche il partizionato.
const host = (url) => new URL(url).hostname;
const delDominio = (c, d) => { const x = c.domain.replace(/^\./, ''); return x === d || x.endsWith('.' + d); };
const barattolo = [];
const cookies = {
  on() {},
  async flushStore() {},
  async get({ domain } = {}) { return barattolo.filter((c) => !domain || delDominio(c, domain)).map((c) => ({ ...c })); },
  async set(d) {
    const domain = d.domain || host(d.url);
    const i = barattolo.findIndex((c) => !c.partitioned && c.name === d.name && c.domain.replace(/^\./, '') === domain && (c.path || '/') === (d.path || '/'));
    if (i >= 0) barattolo.splice(i, 1);
    if (d.expirationDate && d.expirationDate <= Date.now() / 1000) return;
    barattolo.push({ name: d.name, value: d.value, domain, path: d.path || '/', session: !d.expirationDate, expirationDate: d.expirationDate });
  },
  async remove(url, name) {
    for (let i = barattolo.length - 1; i >= 0; i--) if (barattolo[i].name === name && delDominio(barattolo[i], host(url))) barattolo.splice(i, 1);
  },
};
const ascolti = {};
const defaultSession = { cookies, webRequest: new Proxy({}, { get: (_t, k) => (...a) => { ascolti[k] = a.at(-1); } }), on() {} };
const electronFinto = {
  app: { getPath: () => userData, on() {}, isReady: () => false, whenReady: () => new Promise(() => {}) },
  session: { defaultSession, fromPartition: () => defaultSession },
  BrowserWindow: { getAllWindows: () => [] },
  webContents: { getAllWebContents: () => [], fromId: () => null },
  protocol: { handle() {} },
  net: {},
};
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronFinto;
  return caricaOriginale.call(this, request, parent, isMain);
};

const Inc = require(join(ROOT, 'src', 'main', 'services', 'cookieIncorporati.js'));
const ora = () => Math.floor(Date.now() / 1000);
const partizionato = (domain, name) => ({ name, value: 'v', domain, path: '/', session: false, expirationDate: ora() + 3600, partitioned: true });
const impostazioni = (trustedSites = [], loggedSites = []) => ({ security: { cookies: { mode: 'default', trustedSites, loggedSites } } });

test('dopo uno spegnimento brusco il cookie con scadenza del riquadro non sopravvive al riavvio', async () => {
  barattolo.length = 0;
  barattolo.push(partizionato('instagram.com', 'ig_did'), partizionato('disqus.com', 'disqus_unique'));
  // Un cookie normale dello stesso sito, non partizionato e con lo stesso nome di uno della lista, resta.
  barattolo.push({ name: 'altro', value: 'x', domain: 'instagram.com', path: '/', session: false, expirationDate: ora() + 3600 });
  writeFileSync(FILE, JSON.stringify({ 'instagram.com': ['ig_did'], 'disqus.com': ['disqus_unique'] }));
  await Inc.init(impostazioni());
  await Inc.salvato();
  assert.deepEqual(barattolo.map((c) => c.name), ['altro'], 'i cookie del riquadro sono ancora lì dopo il riavvio');
  assert.deepEqual(JSON.parse(readFileSync(FILE, 'utf8')), {}, 'l\'elenco tolto resta su disco');
});

test('un sito diventato fidato (anche scritto col sottodominio) o con accesso tiene i suoi cookie', async () => {
  barattolo.length = 0;
  barattolo.push(partizionato('google.com', 'NID'), partizionato('linkedin.com', 'li_gc'), partizionato('disqus.com', 'd'));
  writeFileSync(FILE, JSON.stringify({ 'google.com': ['NID'], 'linkedin.com': ['li_gc'], 'disqus.com': ['d'] }));
  await Inc.init(impostazioni(['mail.google.com'], ['linkedin.com']));
  await Inc.salvato();
  assert.deepEqual(barattolo.map((c) => c.name).sort(), ['NID', 'li_gc']);
});

test('l\'elenco va su disco appena un riquadro riceve un cookie partizionato, e un file rovinato non ferma l\'avvio', async () => {
  writeFileSync(FILE, '{rotto');
  barattolo.length = 0;
  await Inc.init(impostazioni());
  await Inc.salvato();
  let risposta = null;
  ascolti.onHeadersReceived({
    resourceType: 'subFrame', url: 'https://www.instagram.com/embed', webContentsId: 1,
    frame: { top: { url: 'https://articolo.it/pezzo' } },
    responseHeaders: { 'set-cookie': ['ig_did=1; Max-Age=3600; Path=/; Secure; SameSite=None; Partitioned'] },
  }, (r) => { risposta = r; });
  assert.ok(risposta && risposta.responseHeaders, 'l\'intestazione del riquadro non è passata dal servizio');
  await Inc.salvato();
  assert.ok(existsSync(FILE));
  assert.deepEqual(JSON.parse(readFileSync(FILE, 'utf8')), { 'instagram.com': ['ig_did'] }, 'il cookie del riquadro non è su disco');
});
