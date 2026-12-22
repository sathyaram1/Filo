// Dopo una compattazione il worker ritrova ruolo e payload interi dal biglietto (#2792).
// Rosso se dispatch smette di scriverli a ogni consegna o se il biglietto non porta più alla sua cartella.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { sorgenteDispatch } from '../helpers/sorgenteDispatch.mjs';
import { conservaConsegna, fileFascicolo, fileRuolo, scaricaPayload } from '../../scripts/lib/consegna-file.mjs';
import { cartelleCandidate, testoFascicolo, trovaFascicolo } from '../../scripts/lib/fascicolo.mjs';

const RADICE = resolve(import.meta.dirname, '..', '..');
const BASE = cartellaTemporanea('filo-fascicolo-test-');
test.after(() => togliCartella(BASE));

function clone(nome, ticket) {
  const c = join(BASE, 'cloni', nome);
  mkdirSync(join(c, '.claude'), { recursive: true });
  if (ticket) writeFileSync(join(c, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket, since: new Date().toISOString() }));
  return c;
}

test('ogni consegna lascia ruolo e payload interi in file, anche quando la stampa li porta già', () => {
  const root = clone('a');
  const payload = scaricaPayload({ id: 'x', feedback: { text: 'testo àè' } }, { root, base: BASE });
  const r = conservaConsegna({ root, base: BASE, istruzioni: '# Ruolo: resolver\n\nregole', payload });
  assert.equal(r.ruolo, fileRuolo(root, BASE));
  assert.equal(readFileSync(r.ruolo, 'utf8'), '# Ruolo: resolver\n\nregole');
  assert.deepEqual(JSON.parse(readFileSync(fileFascicolo(root, BASE), 'utf8')), { id: 'x', feedback: { text: 'testo àè' } });
});

test('un ruolo già uscito in file col rimando non si riscrive col rimando', () => {
  const root = clone('b');
  const f = fileRuolo(root, BASE);
  conservaConsegna({ root, base: BASE, istruzioni: 'ruolo intero', payload: {} });
  const r = conservaConsegna({ root, base: BASE, istruzioni: 'solo il rimando', payload: { a: 1 }, giaScritto: f });
  assert.equal(r.ruolo, f);
  assert.equal(readFileSync(f, 'utf8'), 'ruolo intero');
});

test('dispatch conserva ruolo e fascicolo dopo aver scaricato il payload e prima di stampare', () => {
  const s = sorgenteDispatch(RADICE);
  const scarica = s.indexOf('payload = scarica(misuraCon(instructions))');
  const conserva = s.indexOf('conservaConsegna({ root: ROOT, istruzioni: instructions, payload, giaScritto: fileIstr })');
  const stampa = s.indexOf('const out = stampaCon(payload, istr, fileIstr)');
  assert.ok(scarica > 0 && conserva > scarica && stampa > conserva, 'ordine: scarica, conserva, stampa');
});

test('il biglietto porta alla sua cartella, al ramo e ai due file; un altro biglietto no', () => {
  const giusto = clone('c', 'biglietto-giusto');
  clone('d', 'altro-biglietto');
  conservaConsegna({ root: giusto, base: BASE, istruzioni: 'r', payload: {} });
  const cartelle = cartelleCandidate({ cloni: join(BASE, 'cloni'), progetto: '' });
  const r = trovaFascicolo(' biglietto-giusto ', { cartelle, base: BASE, ramo: () => 'worker/x' });
  assert.deepEqual(r, { ok: true, clone: resolve(giusto), ramo: 'worker/x', ruolo: fileRuolo(giusto, BASE), fascicolo: fileFascicolo(giusto, BASE) });
  const testo = testoFascicolo(r);
  assert.match(testo, /Ramo: worker\/x/);
  assert.ok(testo.includes(fileRuolo(giusto, BASE)) && testo.includes(fileFascicolo(giusto, BASE)));
  assert.match(testo, /per intero/);

  const no = trovaFascicolo('nessuno', { cartelle, base: BASE, ramo: () => '' });
  assert.equal(no.ok, false);
  assert.match(testoFascicolo(no), /--ripresa/);
  assert.match(trovaFascicolo('  ', { cartelle, base: BASE }).why, /manca il biglietto/);
});

test('senza cartella dei cloni restano solo il progetto e nessun errore', () => {
  assert.deepEqual(cartelleCandidate({ cloni: join(BASE, 'non-esiste'), progetto: join(BASE, 'p') }), [resolve(BASE, 'p')]);
});
