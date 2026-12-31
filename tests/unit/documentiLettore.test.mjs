// #3781 — il lettore dei documenti nel processo a parte: un file che lo blocca scade da solo, senza portarsi dietro chi
// aspetta, e ciò che l'utente chiede in chat non aspetta l'indice.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module, { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

// Un processo finto: risponde col nome del file, tranne a quelli che lo «bloccano».
const nati = [];
function fork() {
  const su = {};
  const f = {
    on: (ev, cb) => { su[ev] = cb; },
    kill: () => { f.morto = true; },
    postMessage: ({ id, percorso, misure }) => {
      if (f.bloccato || /blocca/.test(percorso)) { f.bloccato = true; return; }
      setImmediate(() => { if (!f.morto) su.message({ id, r: { testo: percorso, errore: '', misure } }); });
    },
  };
  nati.push(f);
  return f;
}
const vero = Module._load;
Module._load = function (r, ...a) { return r === 'electron' ? { utilityProcess: { fork } } : vero.call(this, r, ...a); };
const L = require(join(import.meta.dirname, '..', '..', 'src', 'main', 'services', 'documentiLettore.js'));

test('un documento che blocca il lettore scade lui solo: gli altri in coda si leggono da un lettore nuovo', async () => {
  const l = L.lettore({ tempoMs: 50 });
  const [a, b, c, d] = await Promise.all(['uno', 'blocca', 'due', 'tre'].map((p) => l.estrai(p)));
  assert.deepEqual([a.testo, c.testo, d.testo], ['uno', 'due', 'tre']);
  assert.deepEqual([b.errore, b.scaduto], ['illeggibile', true]);
  assert.equal(nati[0].morto, true);
  l.ferma();
});

test('con l\'indice fermo su un file, un documento chiesto in chat arriva lo stesso, e intero', async () => {
  const indice = L.estrai('blocca');
  const r = await L.estraiSubito('chat', { caratteri: Infinity });
  assert.equal(r.testo, 'chat');
  assert.equal(r.misure.caratteri, Infinity);
  L.ferma();
  assert.equal((await indice).errore, 'illeggibile');
});
