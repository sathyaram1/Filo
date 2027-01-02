// #4307 — le regole con cui un download caduto riprende: mai due versioni attaccate, e pause che crescono.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const R = require('../../src/main/services/ripresaRegole.js');

const risposta = (stato, h, da, prima) => R.leggiRisposta({ stato, leggi: (k) => h[k] || '', da, prima });
const V1 = { etag: '"v1"', lastModified: 'Mon, 01 Jan 2027 10:00:00 GMT', totale: 1000 };

test('si continua solo un pezzo che si dimostra dello stesso file', () => {
  assert.equal(R.intestazioni({ da: 400, ...V1 })['If-Range'], '"v1"');
  assert.equal(R.intestazioni({ da: 400, etag: 'W/"v1"', lastModified: V1.lastModified })['If-Range'], V1.lastModified);
  // Senza un segno certo non si chiede un pezzo: si rifà il file intero.
  assert.equal(R.intestazioni({ da: 400, etag: 'W/"v1"' }).Range, undefined);
  assert.equal(R.intestazioni({ da: 0, ...V1 }).Range, undefined);
});

test('la risposta del sito: continua, da capo, o da richiedere intera', () => {
  const casi = [
    ['stesso file', 206, { 'content-range': 'bytes 400-999/1000', etag: '"v1"' }, 'continua', ''],
    ['un altro file con lo stesso nome', 206, { 'content-range': 'bytes 400-999/1000', etag: '"v2"' }, 'rifai', 'cambiato'],
    ['cambiata la data', 206, { 'content-range': 'bytes 400-999/1000', 'last-modified': 'Tue, 02 Jan 2027 10:00:00 GMT' }, 'rifai', 'cambiato'],
    ['cambiata la misura', 206, { 'content-range': 'bytes 400-1199/1200' }, 'rifai', 'cambiato'],
    ['un altro punto', 206, { 'content-range': 'bytes 0-999/1000', etag: '"v1"' }, 'rifai', 'nonRiprende'],
    ['senza dire il punto', 206, {}, 'rifai', 'nonRiprende'],
    ['pezzo compresso', 206, { 'content-range': 'bytes 400-999/1000', 'content-encoding': 'gzip' }, 'rifai', 'cambiato'],
    ['file intero, cambiato', 200, { etag: '"v2"', 'content-length': '1200' }, 'capo', 'cambiato'],
    ['file intero, il sito non riprende', 200, { etag: '"v1"', 'content-length': '1000' }, 'capo', 'nonRiprende'],
  ];
  for (const [nome, stato, h, come, perche] of casi) {
    const r = risposta(stato, h, 400, V1);
    assert.deepEqual([r.come, r.perche], [come, perche], nome);
  }
  assert.equal(risposta(200, { 'content-length': '1200' }, 400, V1).totale, 1200);
});

test('le pause crescono fino a un tetto, e il sito può chiederne una sua', () => {
  for (const motivo of ['rete', 'sito', 'occupato', 'rifiuto']) {
    const p = Array.from({ length: 12 }, (_, i) => R.pausaMs(motivo, i));
    assert.ok(p.every((x, i) => i === 0 || x >= p[i - 1]), motivo);
    assert.ok(p.at(-1) <= 30 * 60_000 && p.at(-1) === p.at(-2));
  }
  assert.equal(R.retryAfterMs('120'), 120_000);
  assert.equal(R.retryAfterMs('Fri, 01 Jan 2027 00:01:00 GMT', Date.parse('2027-01-01T00:00:00Z')), 60_000);
  assert.equal(R.retryAfterMs('boh'), 0);
});

test('si ferma e chiede solo per ciò che può fare l\'utente', () => {
  assert.deepEqual(R.verdettoStato(404), { causa: 'sparito' });
  assert.deepEqual(R.verdettoStato(401), { causa: 'accesso' });
  for (const [s, motivo] of [[403, 'rifiuto'], [408, 'sito'], [425, 'sito'], [500, 'sito'], [429, 'occupato'], [503, 'occupato'], [511, 'rete']]) assert.deepEqual(R.verdettoStato(s), { motivo }, `${s}`);
  const stessoSito = (a, b) => new URL(a).hostname === new URL(b).hostname;
  const pagina = (o) => R.verdettoPagina({ stessoSito, ...o });
  assert.deepEqual(pagina({ chiesto: 'https://a.it/f', arrivato: 'https://a.it/login' }), { causa: 'accesso' });
  assert.deepEqual(pagina({ chiesto: 'https://a.it/f', arrivato: 'https://a.it/f', inizio: '<input name=p type="password">' }), { causa: 'accesso' });
  assert.deepEqual(pagina({ chiesto: 'https://a.it/f', arrivato: 'https://a.it/f', inizio: '<h1>Scaduto' }), { causa: 'modulo' });
  assert.deepEqual(pagina({ chiesto: 'https://a.it/f', arrivato: 'https://a.it/scaduto' }), { causa: 'modulo' });
  // Il wi-fi dell'albergo risponde al posto del sito: la rete non c'è ancora.
  assert.deepEqual(pagina({ chiesto: 'http://a.it/f', arrivato: 'http://wifi.hotel/entra' }), { motivo: 'rete' });
});

test('un collegamento scaduto si ritrova nella sua pagina solo se è uno e porta lo stesso file', () => {
  const base = 'https://a.it/corso/';
  const cerca = (html, vecchio = 'https://a.it/f.zip?firma=1&t=2') => R.collegamentoRinnovato({ html, base, vecchio });
  assert.deepEqual(cerca('<a href="/f.zip?firma=9&amp;t=8">'), { ancora: false, nuovo: 'https://a.it/f.zip?firma=9&t=8' });
  assert.deepEqual(cerca("<a href='/f.zip?firma=9&t=8'><a href=/f.zip?firma=1&t=2>"), { ancora: true, nuovo: '' });
  assert.deepEqual(cerca('<a href="/v2/abc/f.zip">', 'https://a.it/v1/xyz/f.zip'), { ancora: false, nuovo: 'https://a.it/v2/abc/f.zip' });
  // Due candidati, un altro sito, altri campi, un nome che non è di un file: non si sceglie a caso.
  for (const html of ['<a href="/f.zip?firma=8&t=8"><a href="/f.zip?firma=9&t=9">', '<a href="https://b.it/f.zip?firma=9&t=8">', '<a href="https://a.it/scarica?x=1">', '']) {
    assert.deepEqual(cerca(html), { ancora: false, nuovo: '' }, html);
  }
  assert.equal(R.stessoFile({ come: 'continua', perche: '', totale: 10 }, { totale: 10 }), true);
  for (const [r, prima] of [[{ come: 'capo', perche: '', totale: 9 }, { totale: 10 }], [{ come: 'capo', perche: 'cambiato', totale: 10 }, { totale: 10 }], [{ come: 'capo', perche: '', totale: 0 }, { totale: 0 }]]) {
    assert.equal(R.stessoFile(r, prima), false);
  }
});

test('di un corpo compresso non c’è un punto da cui continuare', () => {
  assert.deepEqual(R.intestazioni({ da: 5, etag: '"a"', compresso: true }), {});
  const l = R.leggiRisposta({ stato: 200, leggi: (k) => ({ etag: '"a"', 'content-encoding': 'gzip', 'content-length': '9' })[k] });
  assert.equal(R.validatore(l), '');
  assert.equal(l.totale, 0);
});

test('senza risposta: manca la rete, o manca il sito', () => {
  assert.equal(R.motivoDaErrore('net::ERR_CONNECTION_REFUSED', { inRete: false }), 'rete');
  assert.equal(R.motivoDaErrore('net::ERR_CONNECTION_REFUSED'), 'sito');
  assert.equal(R.motivoDaErrore('net::ERR_NAME_NOT_RESOLVED', { volta: 1 }), 'rete');
  assert.equal(R.motivoDaErrore('net::ERR_NAME_NOT_RESOLVED', { volta: 20 }), 'sito');
});
