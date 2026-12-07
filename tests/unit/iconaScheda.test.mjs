// Icona della scheda scaricata dal main (#1083): il tipo lo dicono i byte, il tetto si rispetta, gli schemi
// che una pagina non deve poter far leggere al main (file:, filo: da una pagina web) non partono.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { EventEmitter } from 'node:events';

// Il primo salto di un rimando lo dice solo net.request di Electron (la fetch no): qui finto, dalla mappa `rimandi`.
const rimandi = new Map();
const sondate = [];
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request !== 'electron') return caricaOriginale.call(this, request, parent, isMain);
  return { net: { request: (opz) => {
    const req = new EventEmitter();
    sondate.push(opz);
    req.abort = () => {};
    req.end = () => setImmediate(() => (rimandi.has(opz.url) ? req.emit('redirect', 302, 'GET', rimandi.get(opz.url)) : req.emit('response', {})));
    return req;
  } } };
};

const require = createRequire(import.meta.url);
const { iconaPer, dichiarateDalSito, iconeDichiarate, tipoImmagine, bytesDaDataUrl, TETTO_BYTE } = require('../../src/main/services/iconaScheda.js');

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const ICO = Buffer.from([0, 0, 1, 0, 1, 0, 16, 16]);
const SVG = Buffer.from('<?xml version="1.0"?>\n<!-- logo --><svg xmlns="http://www.w3.org/2000/svg"></svg>');

// Una sessione finta: registra gli indirizzi chiesti e risponde dalla mappa.
function sessione(risposte) {
  const chiesti = [];
  return {
    chiesti,
    fetch: async (url, init) => {
      chiesti.push({ url, init });
      const r = risposte[url];
      if (!r) return new Response('no', { status: 404 });
      return new Response(r.body, { status: r.status || 200, headers: r.headers || {} });
    },
  };
}

test('il tipo viene dai byte: png, ico, svg con radice svg; una pagina html con dentro un svg non è un\'icona', () => {
  assert.equal(tipoImmagine(PNG), 'image/png');
  assert.equal(tipoImmagine(ICO), 'image/x-icon');
  assert.equal(tipoImmagine(SVG), 'image/svg+xml');
  assert.equal(tipoImmagine(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), SVG])), 'image/svg+xml');
  assert.equal(tipoImmagine(Buffer.from('<!doctype html><html><body><svg></svg></body></html>')), '');
  assert.equal(tipoImmagine(Buffer.from('not found')), '');
  assert.equal(tipoImmagine(Buffer.alloc(0)), '');
});

test('data: URL in base64 e percent-encoded si leggono byte per byte', () => {
  assert.deepEqual(bytesDaDataUrl('data:image/png;base64,' + PNG.toString('base64')), PNG);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#e00"/></svg>';
  assert.equal(bytesDaDataUrl('data:image/svg+xml,' + encodeURIComponent(svg)).toString('utf8'), svg);
  assert.equal(bytesDaDataUrl('https://x.test/a.png'), null);
});

test('scarica con la sessione data e consegna un data: URL in base64', async () => {
  const ses = sessione({ 'https://sito.test/favicon.ico': { body: ICO } });
  const r = await iconaPer(ses, ['https://sito.test/favicon.ico']);
  assert.equal(r.url, 'https://sito.test/favicon.ico');
  assert.equal(r.dato, 'data:image/x-icon;base64,' + ICO.toString('base64'));
  assert.equal(ses.chiesti.length, 1);
});

// #1272.4: un'icona dichiarata dalla pagina su un altro sito non porta i cookie che quel sito riserva a sé.
test('i cookie vanno solo all\'icona del sito della pagina; a un altro sito, o a chi non ha la pagina aperta, nessuno', async () => {
  const ses = sessione({});
  const credenziali = async (url, opz) => {
    ses.chiesti.length = 0;
    await iconaPer(ses, [url], opz);
    return ses.chiesti[0].init.credentials;
  };
  const pagina = 'https://www.sito.test/articolo?id=3';
  assert.equal(await credenziali('https://sito.test/favicon.ico', { pagina }), 'include');
  assert.equal(await credenziali('https://cdn.sito.test/i.png', { pagina }), 'include');
  assert.equal(await credenziali('https://banca.test/esci?subito=1', { pagina }), 'omit');
  assert.equal(await credenziali('http://www.sito.test/favicon.ico', { pagina }), 'omit', 'da https a http è un altro sito');
  assert.equal(await credenziali('https://sito.test/favicon.ico', { pagina, cookie: false }), 'omit');
  assert.equal(await credenziali('https://sito.test/favicon.ico', {}), 'omit');
});

test('se la prima icona non è un\'immagine passa alla seguente, nell\'ordine della pagina', async () => {
  const ses = sessione({
    'https://sito.test/rotta.png': { body: '<html>404</html>' },
    'https://sito.test/buona.png': { body: PNG },
  });
  const r = await iconaPer(ses, ['https://sito.test/manca.png', 'https://sito.test/rotta.png', 'https://sito.test/buona.png']);
  assert.equal(r.url, 'https://sito.test/buona.png');
  assert.match(r.dato, /^data:image\/png;base64,/);
});

test('oltre il tetto niente icona, dichiarato o no', async () => {
  const grosso = Buffer.concat([PNG, Buffer.alloc(TETTO_BYTE)]);
  const dichiarato = sessione({ 'https://a.test/i.png': { body: grosso, headers: { 'content-length': String(grosso.length) } } });
  assert.deepEqual(await iconaPer(dichiarato, ['https://a.test/i.png']), { url: '', dato: '' });
  const taciuto = sessione({ 'https://a.test/i.png': { body: new Blob([grosso]).stream() } });
  assert.deepEqual(await iconaPer(taciuto, ['https://a.test/i.png']), { url: '', dato: '' });
  const dato = 'data:image/png;base64,' + grosso.toString('base64');
  assert.deepEqual(await iconaPer(sessione({}), [dato]), { url: '', dato: '' });
});

test('file: e javascript: non partono mai; filo: solo da una pagina interna', async () => {
  const ses = sessione({ 'filo://asset/icons/icon-32.png': { body: PNG } });
  assert.deepEqual(await iconaPer(ses, ['file:///etc/passwd', 'javascript:alert(1)', 'filo://asset/icons/icon-32.png']), { url: '', dato: '' });
  assert.equal(ses.chiesti.length, 0);
  const interna = await iconaPer(ses, ['filo://asset/icons/icon-32.png'], { interna: true });
  assert.match(interna.dato, /^data:image\/png;base64,/);
});

test('un\'icona superata da una più nuova smette di cercare', async () => {
  const ses = sessione({ 'https://a.test/2.png': { body: PNG } });
  let vivo = true;
  const giro = iconaPer(ses, ['https://a.test/1.png', 'https://a.test/2.png'], { vivo: () => vivo });
  vivo = false;
  assert.deepEqual(await giro, { url: '', dato: '' });
  assert.ok(ses.chiesti.length <= 1);
});

// #1273.2: chi chiede l'icona una volta sola deve sapere se il sito ha risposto «non c'è» o se la richiesta non è riuscita.
test('il sito che risponde «non c\'è» chiude la domanda; rete giù, server in difficoltà o troppe richieste sono un guasto passeggero', async () => {
  const HTML = Buffer.from('<!doctype html><title>pagina</title>');
  const definitivi = { 'https://a.test/404': { status: 404 }, 'https://a.test/410': { status: 410 }, 'https://a.test/403': { status: 403 }, 'https://a.test/html': { body: HTML } };
  const ses = sessione(Object.fromEntries(Object.entries(definitivi).map(([u, r]) => [u, { body: r.body || 'no', status: r.status }])));
  for (const u of Object.keys(definitivi)) assert.deepEqual(await iconaPer(ses, [u]), { url: '', dato: '' }, u);

  for (const status of [500, 502, 503, 504, 408, 425, 429]) {
    assert.deepEqual(await iconaPer(sessione({ 'https://b.test/i.png': { body: 'giù', status } }), ['https://b.test/i.png']),
      { url: '', dato: '', passeggero: true }, String(status));
  }
  const senzaRete = { fetch: async () => { throw new TypeError('net::ERR_INTERNET_DISCONNECTED'); } };
  assert.deepEqual(await iconaPer(senzaRete, ['https://c.test/favicon.ico']), { url: '', dato: '', passeggero: true });
  const interrotta = { fetch: async () => new Response(new ReadableStream({ pull(c) { c.error(new Error('connessione chiusa')); } })) };
  assert.deepEqual(await iconaPer(interrotta, ['https://c.test/favicon.ico']), { url: '', dato: '', passeggero: true });
  // Un guasto su un candidato non nasconde l'icona trovata dopo.
  const mista = sessione({ 'https://d.test/1.png': { body: 'giù', status: 503 }, 'https://d.test/2.png': { body: PNG } });
  assert.match((await iconaPer(mista, ['https://d.test/1.png', 'https://d.test/2.png'])).dato, /^data:image\/png/);
});

// #1273.2 r2: il Wi-Fi col portale d'accesso rimanda ogni richiesta http alla sua pagina, su un altro sito.
test('una pagina arrivata da un rimando a un altro sito è un guasto passeggero; un rimando dentro lo stesso sito è la sua risposta', async () => {
  const HTML = '<!doctype html><title>Accedi al Wi-Fi</title>';
  const rimandata = (a, body, status = 200) => {
    const r = new Response(body, { status });
    Object.defineProperty(r, 'redirected', { value: true });
    Object.defineProperty(r, 'url', { value: a });
    return r;
  };
  const da = (r) => ({ fetch: async () => r });
  assert.deepEqual(await iconaPer(da(rimandata('http://login.portale-wifi.net/accedi', HTML)), ['http://sito.test/favicon.ico']),
    { url: '', dato: '', passeggero: true }, 'portale con la sua pagina');
  assert.deepEqual(await iconaPer(da(rimandata('http://login.portale-wifi.net/accedi', 'no', 403)), ['http://sito.test/favicon.ico']),
    { url: '', dato: '', passeggero: true }, 'portale che rifiuta');
  assert.deepEqual(await iconaPer(da(rimandata('https://www.sito.test/', HTML)), ['http://sito.test/favicon.ico']),
    { url: '', dato: '', }, 'il sito che rimanda alla sua home ha detto che l’icona non c’è');
  assert.match((await iconaPer(da(rimandata('https://cdn.altro.test/i.png', PNG)), ['http://sito.test/favicon.ico'])).dato, /^data:image\/png/,
    'un’icona su un altro sito resta un’icona');
});
