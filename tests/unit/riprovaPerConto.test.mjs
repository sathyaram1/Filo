// #1886.1 — «Riprova» di un «Salva immagine come…» rifà la richiesta dalla stessa porta del primo tentativo
// (perContoDellaScheda), col contesto che quello aveva letto: Referer al massimo l'origine, la politica della pagina
// rispettata, niente rete di casa raggiunta da una pagina pubblica, rimandi vagliati a ogni passo.
// Rete finta: DNS e il singolo passo della richiesta sostituiti, come in perContoDellaScheda.test.mjs.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
process.env.FILO_DOWNLOAD_DIR = cartellaTemporanea('filo-riprova-perconto-');

const DNS = { 'pagina.example': ['93.184.216.35'], 'cdn.example': ['93.184.216.34'], 'interno.example': ['192.168.1.20'] };
require('node:dns').promises.lookup = async (host) => {
  const ip = DNS[String(host).toLowerCase()];
  if (!ip) { const e = new Error('ENOTFOUND ' + host); e.code = 'ENOTFOUND'; throw e; }
  return ip.map((address) => ({ address, family: 4 }));
};

require('../../src/shared/eseguibili.js');
const P = require('../../src/main/services/perContoDellaScheda.js');
const R = require('../../src/main/services/riprovaConPagina.js');
const DL = require('../../src/main/services/downloads.js');

let passi = [];
let rotte = {};
P._dip.richiesta = async (_ses, url, opz) => {
  passi.push({ url, ...opz });
  const r = rotte[url];
  if (r && r.redirect) return { rimando: r.redirect };
  return { risposta: new Response(new Uint8Array([137, 80, 78, 71, 1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } }) };
};
beforeEach(() => { passi = []; rotte = {}; });

const SES = {
  resolveProxy: async () => 'DIRECT',
  resolveHost: async (h) => ({ endpoints: (DNS[h] || []).map((address) => ({ address })) }),
  getUserAgent: () => 'Mozilla/5.0 (Filo)',
};
// Quello che il primo tentativo ha letto dalla scheda (contestoDi), senza la sessione.
const contesto = (over = {}) => ({ pagina: 'https://pagina.example/articolo?id=7&token=abc', politica: '', origine: 'https://pagina.example', ua: 'Mozilla/5.0 (Filo)', politiche: [], kind: 'image', ...over });

// La riga com'è dopo un primo tentativo caduto, e il clic su «Riprova».
let quanti = 0;
async function riprovaFinita({ indirizzo, nome = 'foto.png', perConto, presentata }) {
  const id = `r${++quanti}`;
  DL._records.set(id, {
    id, url: indirizzo, filename: nome, state: 'interrupted', _sessione: SES, _nome: nome, _pagina: 'https://pagina.example/articolo?id=7&token=abc',
    ...(perConto ? { _perConto: perConto } : {}), ...(presentata ? { _presentata: presentata } : {}),
  });
  assert.equal(DL.riprova(id).ok, true);
  const rec = DL._records.get(id);
  for (let i = 0; i < 200 && rec.state === 'progressing'; i++) await new Promise((r) => setTimeout(r, 20));
  return rec;
}

test('dallo stesso sito presenta solo l\'origine della pagina, non il suo indirizzo intero, e l\'immagine arriva', async () => {
  const rec = await riprovaFinita('', { indirizzo: 'https://pagina.example/foto.png', perConto: contesto() });
  assert.equal(rec.state, 'completed');
  assert.ok(existsSync(rec.savePath));
  assert.equal(passi.length, 1);
  assert.equal(passi[0].headers.Referer, 'https://pagina.example/');
  assert.equal(passi[0].headers.Accept.startsWith('image/'), true);
  assert.deepEqual(rec._perConto, contesto(), 'la riga si tiene il contesto per il prossimo «Riprova»');
});

test('una pagina che chiede di non dire da dove arrivi non lo dice nemmeno al nuovo tentativo', async () => {
  await riprovaFinita('', { indirizzo: 'https://cdn.example/a.png', perConto: contesto({ politica: 'no-referrer' }) });
  assert.equal(passi[0].headers.Referer, '');
  passi = [];
  await riprovaFinita('', { indirizzo: 'https://cdn.example/b.png', perConto: contesto({ politiche: ['no-referrer'] }) });
  assert.equal(passi[0].headers.Referer, '');
});

test('un rimando verso la rete di casa da una pagina pubblica si ferma: non parte niente verso casa, e la riga dice non riuscito', async () => {
  rotte['https://cdn.example/c.png'] = { redirect: 'http://interno.example/c.png' };
  const rec = await riprovaFinita('', { indirizzo: 'https://cdn.example/c.png', perConto: contesto() });
  assert.deepEqual(passi.map((p) => p.url), ['https://cdn.example/c.png']);
  assert.equal(rec.state, 'interrupted');
});

test('anche il «Riprova» di un link si ferma se il sito lo rimanda verso la rete di casa', async () => {
  rotte['https://cdn.example/d.pdf'] = { redirect: 'http://interno.example/d.pdf' };
  const presentata = { 'https://cdn.example': 'https://pagina.example/' };
  const rec = await riprovaFinita('', { indirizzo: 'https://cdn.example/d.pdf', nome: 'd.pdf', presentata });
  assert.deepEqual(passi.map((p) => [p.url, p.headers.Referer]), [['https://cdn.example/d.pdf', 'https://pagina.example/']]);
  assert.equal(rec.state, 'interrupted');
});
