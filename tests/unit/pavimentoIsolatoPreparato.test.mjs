// #3078 — il thread del pavimento si scalda dopo l'avvio (main.js): la prima chiamata a un modello non aspetta che le
// regole si compilino. File a sé: il thread deve partire freddo, e in pavimentoIsolato.test.mjs l'ha già scaldato la prima prova.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Isolato = require('../../src/main/services/pavimentoIsolato.js');

test('dopo prepara la prima lettura vera non paga la compilazione delle regole', async () => {
  const t0 = performance.now();
  assert.deepEqual(await Isolato.prepara(), [], 'il thread ha risposto');
  const scaldatura = performance.now() - t0;
  const t1 = performance.now();
  const fuori = await Isolato.oscuraTutto([{ role: 'user', content: 'La mia password è Tr7#kq29Lm, il sito non carica.' }]);
  const lettura = performance.now() - t1;
  assert.ok(!JSON.stringify(fuori).includes('Tr7#kq29Lm'), 'la password non esce');
  assert.ok(lettura < Math.max(150, scaldatura / 3), `prima lettura in ${Math.round(lettura)} ms, scaldatura ${Math.round(scaldatura)} ms`);
});
