// Sentinella: le prove del rilascio, corse da sole con `node --test`, finiscono rosse e non restano appese quando il
// deposito di prova fallisce dopo che il loro server finto è aperto (#3004.1). Qui git rifiuta per un motivo che non è
// la firma; la firma spenta ha la sua prova in gitSenzaFirma.test.mjs.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { chiudiAlbero } from '../../scripts/run-unit-tests.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILE = join('tests', 'unit', 'routineChannelRilascio.test.mjs');
// Col deposito rotto il file finisce in un paio di secondi; appeso non finirebbe mai.
const TETTO_MS = 60_000;

/** Corre `node --test` sul file con `env`; chiude l'albero dei processi se passa il tetto. */
function corriDaSolo(env) {
  return new Promise((ok) => {
    // Il formato si chiede: da Node 23 il predefinito fuori dal terminale non è più TAP, e le righe cercate sotto sì.
    const c = spawn(process.execPath, ['--test', '--test-reporter=tap', '--test-reporter-destination=stdout', FILE],
      { cwd: REPO, env, windowsHide: true });
    let uscita = '';
    c.stdout.on('data', (d) => { uscita += d; });
    c.stderr.on('data', (d) => { uscita += d; });
    let appeso = false;
    const tetto = setTimeout(() => { appeso = true; chiudiAlbero(c); }, TETTO_MS);
    c.on('close', (codice) => { clearTimeout(tetto); ok({ codice, appeso, uscita }); });
  });
}

test('#3004.1 il deposito di prova rifiutato da git col server finto già aperto: il file finisce rosso, non resta appeso', async (t) => {
  const casa = cartellaTemporanea('filo-rilascio-deposito-rotto-');
  t.after(() => togliCartella(casa));
  const ganci = join(casa, 'ganci');
  mkdirSync(ganci);
  const gancio = join(ganci, 'pre-commit');
  writeFileSync(gancio, '#!/bin/sh\necho "deposito rifiutato dalla prova" >&2\nexit 1\n');
  chmodSync(gancio, 0o755);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  // In coda alle voci che ci sono: ogni commit dei depositi di prova passa dal gancio che rifiuta.
  const n = Number(env.GIT_CONFIG_COUNT || 0);
  Object.assign(env, { GIT_CONFIG_COUNT: String(n + 1), [`GIT_CONFIG_KEY_${n}`]: 'core.hooksPath', [`GIT_CONFIG_VALUE_${n}`]: ganci });

  const r = await corriDaSolo(env);
  assert.equal(r.appeso, false, `dopo ${TETTO_MS / 1000} s il file non era ancora finito:\n${r.uscita.slice(-3000)}`);
  assert.equal(r.codice, 1, r.uscita.slice(-3000));
  assert.match(r.uscita, /^ {4}not ok \d+ - spinge il ramo, poi rilascia col rapporto allegato/m,
    'la prova che apre il server finto prima del deposito è rossa');
  assert.match(r.uscita, /deposito rifiutato dalla prova/, 'il rosso viene dal rifiuto di git, non da altro');
});
