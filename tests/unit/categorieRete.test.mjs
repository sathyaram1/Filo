// #1811.1 — l'inizio di un popup ancora coperto si legge come una richiesta della scheda (perContoDellaScheda): la sua
// sessione e identità, mai la rete di casa da una pagina che non ci sta, nessun rinvio verso un altro sito; e si estrae
// con l'estrattore delle pagine che Filo legge. Rete finta: DNS della sessione e singolo passo sostituiti.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../../src/main/services/perContoDellaScheda.js');
const { inizioDaRete } = require('../../src/main/tabs/tabCategorie.js');

const DNS = {
  'pubblico.example': '93.184.216.34',
  'cdn.pubblico.example': '93.184.216.35',
  'router.pubblico.example': '192.168.1.1',
  'interno.example': '192.168.1.20',
  'altro.example': '93.184.216.40',
};
let passi = [];
let rotte = {};
P._dip.richiesta = async (ses, url, opz) => {
  passi.push({ ses, url, ...opz });
  const r = rotte[url] || {};
  if (r.rimando) return { rimando: r.rimando };
  return { risposta: new Response(r.html || '<p>vuota</p>', { status: 200, headers: { 'content-type': r.tipo || 'text/html; charset=utf-8' } }) };
};
const sessione = {
  resolveProxy: async () => 'DIRECT',
  resolveHost: async (h) => {
    if (!DNS[h]) throw new Error('ENOTFOUND');
    return { endpoints: [{ address: DNS[h] }] };
  },
};
const scheda = { id: 7, session: sessione, getUserAgent: () => 'Mozilla/5.0 (la scheda)', isDestroyed: () => false };

beforeEach(() => { passi = []; rotte = {}; });

test('#1811.1: il popup si legge dalla sessione della scheda, col suo user agent, senza cookie, e le entità tornano caratteri', async () => {
  rotte['http://pubblico.example/pop'] = {
    html: '<title>Caf&eacute; &amp; film &hellip;</title><meta name="description" content="Scene &laquo;forti&raquo;"><meta name="rating" content="adult"><main><h1>Primo tempo</h1><p>Il testo della pagina.</p></main>',
  };
  const r = await inizioDaRete(scheda, 'http://pubblico.example/pop', 'https://altro.example/');
  assert.equal(r.titolo, 'Café & film …');
  assert.equal(r.descrizione, 'Scene «forti»');
  assert.equal(r.rating, 'adult');
  assert.match(r.testo, /Primo tempo[\s\S]*Il testo della pagina/);
  assert.equal(passi.length, 1);
  assert.equal(passi[0].ses, sessione);
  assert.equal(passi[0].headers['User-Agent'], 'Mozilla/5.0 (la scheda)');
  assert.equal(passi[0].credenziali, 'omit');
});

test('#1811.1: da una pagina pubblica, un nome che porta alla rete di casa non riceve niente; un rinvio verso un altro sito non si segue', async () => {
  // Un nome pubblico che risolve in casa.
  assert.equal(await inizioDaRete(scheda, 'http://interno.example/', 'https://altro.example/'), null);
  // Un rinvio dentro lo stesso sito verso una macchina di casa.
  rotte['http://pubblico.example/r'] = { rimando: 'http://router.pubblico.example/admin' };
  assert.equal(await inizioDaRete(scheda, 'http://pubblico.example/r', 'https://altro.example/'), null);
  // Un rinvio verso un altro sito: il verdetto è del sito chiesto, il resto lo giudica la sua navigazione.
  rotte['http://pubblico.example/accorcia'] = { rimando: 'http://altro.example/film' };
  assert.equal(await inizioDaRete(scheda, 'http://pubblico.example/accorcia', 'https://altro.example/'), null);
  assert.deepEqual(passi.map((p) => p.url), ['http://pubblico.example/r', 'http://pubblico.example/accorcia']);
  // Una pagina che sta già in casa (il pannello del router) apre un popup di casa: quello si legge.
  rotte['http://interno.example/'] = { html: '<title>Pannello</title>' };
  assert.equal((await inizioDaRete(scheda, 'http://interno.example/', 'http://192.168.1.1/')).titolo, 'Pannello');
});

test('#1811.1: un file che non è una pagina non si legge', async () => {
  rotte['http://pubblico.example/video.mp4'] = { tipo: 'video/mp4', html: 'xx' };
  assert.equal(await inizioDaRete(scheda, 'http://pubblico.example/video.mp4', ''), null);
});
