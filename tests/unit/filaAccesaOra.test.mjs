// L'ora dell'accensione della fila si salva accanto all'interruttore (#3394): `fila migrazione` del manutentore la dice da
// lì anche quando ad accendere è l'owner dalla Gestione. Spegnere, o cambiare altro, non la tocca.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const Defaults = require(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services', 'defaultsStore.js'));

async function scrittaDa(patch) {
  const vero = global.fetch;
  let scritta = null;
  global.fetch = async (url, opts = {}) => {
    if (opts.method === 'PATCH') scritta = { mask: new URL(String(url)).searchParams.getAll('updateMask.fieldPaths'), fields: JSON.parse(opts.body).fields };
    return { ok: true, status: 200, async json() { return { fields: (scritta && scritta.fields) || {} }; }, async text() { return ''; } };
  };
  try { await Defaults.setRoutineSessions(patch, 'tok'); } finally { global.fetch = vero; }
  return scritta;
}

test('accendere la fila salva anche l\'ora; spegnerla o cambiare il tetto no', async () => {
  const prima = Date.now();
  const s = await scrittaDa({ filaAccesa: true });
  assert.deepEqual(s.mask, ['filaAccesa', 'filaAccesaMs']);
  const ms = Number(s.fields.filaAccesaMs.integerValue ?? s.fields.filaAccesaMs.doubleValue);
  assert.ok(ms >= prima && ms <= Date.now(), `l'ora di adesso: ${ms}`);
  assert.deepEqual((await scrittaDa({ filaAccesa: false })).mask, ['filaAccesa']);
  assert.deepEqual((await scrittaDa({ filaTetto: 150 })).mask, ['filaTetto']);
});
