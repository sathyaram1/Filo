// #2805: una consegna che il server non registra per un guasto suo (GitHub che non risponde) porta la sua frase, che
// dice cosa fare; senza frase resta «il server non risponde». Il server: functions/test/verdetti-sha-1502.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testoGuasto } from '../../scripts/dispatch.mjs';

test('con la frase del server: il motivo e la frase, non «il server non risponde»', () => {
  const t = testoGuasto('critica non registrata', { reason: 'github_unreachable', detail: 'GitHub non ha risposto. Rilancia la stessa consegna fra qualche minuto' });
  assert.equal(t, 'critica non registrata: guasto che passa (github_unreachable: GitHub non ha risposto. Rilancia la stessa consegna fra qualche minuto)');
});

test('senza frase (pagina HTML, rete giù): come prima', () => {
  assert.equal(testoGuasto('critica non registrata', { reason: 'malformed_response', detail: '' }),
    'critica non registrata: il server non risponde (malformed_response)');
});
