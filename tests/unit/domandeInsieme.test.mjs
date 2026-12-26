// #1449.1 — due domande all'Aiuto in volo insieme: ognuna vede la sua parte della cronologia e ci scrive la sua risposta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const I = createRequire(import.meta.url)('../../src/shared/domandeInsieme.js');
const chiede = (content) => ({ role: 'user', kind: 'real', aspetta: true, content });
const dice = (content) => ({ role: 'assistant', content });
const testi = (l) => l.map((h) => h.content);

test('ogni richiesta porta la sua domanda, senza l’altra ancora in volo', () => {
  const uno = chiede('uno');
  const due = chiede('due');
  const storia = [dice('prima'), uno, due];
  assert.deepEqual(testi(I.finoA(storia, uno)), ['prima', 'uno']);
  assert.deepEqual(testi(I.finoA(storia, due)), ['prima', 'due']);
});

test('le risposte vanno sotto la loro domanda anche se arrivano al contrario', () => {
  const uno = chiede('uno');
  const due = chiede('due');
  const storia = [uno, due];
  I.metti(storia, due, dice('per due'));
  I.metti(storia, uno, { role: 'user', kind: 'action', content: 'passo di uno' });
  I.metti(storia, uno, dice('per uno'));
  assert.deepEqual(testi(storia), ['uno', 'passo di uno', 'per uno', 'due', 'per due']);
});

test('una domanda fallita resta per quella dopo, e il suo conto non cambia per la risposta di un’altra', () => {
  const uno = chiede('uno');
  const due = chiede('due');
  const storia = [uno, due];
  uno.aspetta = false;
  assert.deepEqual(testi(I.finoA(storia, due)), ['uno', 'due']);
  const prima = I.lunga(storia, uno);
  I.metti(storia, due, dice('per due'));
  assert.equal(I.lunga(storia, uno), prima);
  I.metti(storia, uno, dice('per uno'));
  assert.equal(I.lunga(storia, uno), prima + 1);
});

test('senza una domanda vale tutta la cronologia', () => {
  const storia = [dice('a')];
  I.metti(storia, null, dice('b'));
  assert.deepEqual(testi(I.finoA(storia, null)), ['a', 'b']);
  assert.equal(I.lunga(storia, null), 2);
});
