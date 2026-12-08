// Chi firma una spinta lo dice l'ambiente che riceve, più i marcatori della cartella che gli si passa (#2869.1): una
// prova lanciata dentro un giro di routine, con un ambiente pulito, non eredita il biglietto del processo.

import '../helpers/senzaSessione.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { chiSpinge } from '../../scripts/lib/spinte.mjs';
import { writeTicket } from '../../scripts/lib/routine-ticket.mjs';

const DEL_PROCESSO = `biglietto-del-processo-${'p'.repeat(40)}`;
const PASSATO = `biglietto-passato-${'q'.repeat(40)}`;
const DEL_MARCATORE = `biglietto-del-marcatore-${'m'.repeat(40)}`;

const base = cartellaTemporanea('filo-chi-spinge-');
after(() => rmSync(base, { recursive: true, force: true }));

function copia(nome) {
  const dir = join(base, nome);
  mkdirSync(dir, { recursive: true });
  execFileSync('git', ['init', '-q', '--initial-branch=main'], { cwd: dir, stdio: 'ignore' });
  return dir;
}

/** Il biglietto del giro nel processo che lancia, come dentro una routine. */
function colBigliettoDelProcesso(fn) {
  const prima = process.env.FILO_ROUTINE_TICKET;
  process.env.FILO_ROUTINE_TICKET = DEL_PROCESSO;
  try { return fn(); } finally {
    if (prima === undefined) delete process.env.FILO_ROUTINE_TICKET; else process.env.FILO_ROUTINE_TICKET = prima;
  }
}

test('un ambiente pulito, in una cartella senza marcatori, non firma col biglietto del processo', () => {
  const dir = copia('pulita');
  assert.equal(colBigliettoDelProcesso(() => chiSpinge({ root: dir, env: {} })), null);
});

test('il biglietto dell\'ambiente passato vale anche se il processo ne ha un altro', () => {
  const dir = copia('passato');
  const chi = colBigliettoDelProcesso(() => chiSpinge({ root: dir, env: { FILO_ROUTINE_TICKET: PASSATO } }));
  assert.deepEqual([chi && chi.tipo, chi && chi.ticket], ['routine', PASSATO]);
});

test('senza biglietto nell\'ambiente firma il marcatore della cartella passata, non il processo', () => {
  const dir = copia('marcata');
  writeTicket(dir, DEL_MARCATORE);
  const chi = colBigliettoDelProcesso(() => chiSpinge({ root: dir, env: {} }));
  assert.deepEqual([chi && chi.tipo, chi && chi.ticket], ['routine', DEL_MARCATORE]);
});

test('senza `env` vale l\'ambiente del processo, come negli hook di git', () => {
  const dir = copia('hook');
  const chi = colBigliettoDelProcesso(() => chiSpinge({ root: dir }));
  assert.deepEqual([chi && chi.tipo, chi && chi.ticket], ['routine', DEL_PROCESSO]);
});
