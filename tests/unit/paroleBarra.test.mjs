// #3450 — le parole imparate dalla barra: come si scrivono, cosa trovano, a quali comandi possono rispondere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require('../../src/shared/paroleBarra.js');
const P = globalThis.SN_PAROLE_BARRA;

test('si aggiunge, si cambia di peso e si toglie; ogni parola è una voce a sé', () => {
  const a = P.daTesto('Bollette = Enel Energia', {});
  assert.deepEqual(a.mappa, { 'bollette = enel energia': 2 });
  const b = P.daTesto('bollette = acea, peso 3', a.mappa);
  assert.deepEqual(b.mappa, { 'bollette = enel energia': 2, 'bollette = acea': 3 });
  assert.deepEqual(P.daTesto('togli bollette = acea', b.mappa).mappa, a.mappa);
  assert.deepEqual(P.daTesto('togli bollette', b.mappa).mappa, {});
  assert.ok(P.daTesto('togli gatti', b.mappa).rifiuto);
  assert.equal(P.daTesto('una frase qualsiasi', {}), null);
  assert.deepEqual(a.mappa, { 'bollette = enel energia': 2 }, 'la mappa di prima non si tocca');
});

test('niente parole vuote, uguali o smisurate', () => {
  for (const t of ['  = x', 'x =  ', 'a = b', 'gatto = Gatto', `${'x'.repeat(200)} = gatto`]) {
    const r = P.daTesto(t, {});
    assert.ok(!r || r.rifiuto, t);
  }
});

test('un comando risponde solo se apre qualcosa: chiudere Filo o le schede resta fuori', () => {
  assert.equal(P.comandoPer('/config', P.daTesto('/config = /preferenze', {}).mappa), '/preferenze');
  assert.equal(P.comandoPer('/config rete', { 'config = /preferenze': 2 }), '', 'con altro testo è un messaggio per Filo');
  assert.equal(P.comandoPer('config', { 'config = /preferenze': 2 }), '', 'senza la barra è un messaggio per Filo');
  for (const c of ['/kill', '/clear all', '/clear', '/pulizia', '/set']) assert.ok(P.daTesto(`ciao = ${c}`, {}).rifiuto, c);
  assert.equal(P.comandoPer('/ciao', { 'ciao = /kill': 3 }), '', 'nemmeno se la voce è arrivata da un file');
});

test('i comandi dell’elenco esistono nella barra', () => {
  const s = readFileSync(join(ROOT, 'src/pages/dashboard/dashboard-comandi.js'), 'utf8');
  for (const c of Object.keys(P.COMANDI)) assert.ok(s.includes(`'${c}': (`), c);
});

test('le ricerche alternative cambiano la parola intera, dalla più pesante', () => {
  const m = { 'bollette = enel': 1, 'bollette = acea ato 2': 3, 'boll = x y': 3, 'bollette = /preferenze': 3 };
  assert.deepEqual(P.alternative('Bollette marzo', m).map((x) => x.q), ['acea ato 2 marzo', 'enel marzo']);
  assert.deepEqual(P.alternative('gatto', m), []);
});
