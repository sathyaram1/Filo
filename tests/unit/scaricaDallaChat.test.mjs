// #426 / #1829 — lo scaricamento chiesto in chat: i conti che il modello sente vengono da un posto solo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = (f) => readFileSync(join(ROOT, f), 'utf8');

test('i secondi d\'attesa che il modello sente sono quelli che il gestore aspetta davvero', () => {
  const oss = leggi('src/main/services/osservazioniPerModello.js');
  assert.doesNotMatch(oss, /entro \d+ secondi/, 'un numero di secondi scritto a mano nella frase');
  assert.match(oss, /entro \$\{o\.secondi\} secondi/);
  const dl = leggi('src/main/services/downloads.js');
  assert.match(dl, /causa: 'nessuna_risposta', secondi: Math\.round\(attesa \/ 1000\)/);
});

test('uno scaricamento riuscito non chiude il turno: dopo, il modello può chiedere il file seguente', async () => {
  globalThis.SN_URL_NAV = globalThis.SN_URL_NAV || {};
  await import(join(ROOT, 'src', 'shared', 'actionLevels.js'));
  const L = globalThis.SN_ACTION_LEVELS;
  assert.equal(L.parlaDaSe('SCARICA_FILE', { executed: true, output: { avviato: true } }), false);
});
