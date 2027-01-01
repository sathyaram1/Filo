// La registrazione per la mappa prova → file (#2502) esiste solo per la suite: l'app di un utente non registra niente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('senza FILO_COPERTURA il main non registra niente', () => {
  const codice = `require(${JSON.stringify(join(ROOT, 'src/main/copertura.js'))}).accendi({ on() { throw new Error('acceso'); } });`;
  const env = { ...process.env };
  delete env.FILO_COPERTURA;
  const r = spawnSync(process.execPath, ['-e', codice], { env, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});
