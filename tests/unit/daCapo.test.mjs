// #2712: il fermo «ramo vecchio» offriva di rifare il lavoro da capo, ma il manutentore non aveva il comando. Qui il
// comando `dacapo` e la regola con cui dispatch non riparte dai tentativi nati prima; il giro vero di dispatch sta in
// ripartenzaDalTentativoMorto.test.mjs, la parte del server in functions/test/da-capo-2712.test.js di filo-security.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseDopoIlDaCapo } from '../../scripts/lib/tentativi.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const M = await import('../../scripts/manutentore.mjs');
const CHIAVE = { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: cartellaTemporanea('manutentore-dacapo') };

/** Il server del manutentore finto: risponde per op, e tiene i corpi e le righe stampate. */
function serverFinto(t, risposte) {
  const corpi = []; const out = []; const err = [];
  const prima = { fetch: globalThis.fetch, log: console.log, error: console.error };
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    corpi.push(b);
    const [status, body] = risposte[b.op] ? risposte[b.op](b) : [400, { ok: false, reason: 'malformed', detail: `op ${b.op}` }];
    return { status, ok: status < 300, text: async () => JSON.stringify(body) };
  };
  console.log = (...a) => out.push(a.join(' ')); console.error = (...a) => err.push(a.join(' '));
  t.after(() => { globalThis.fetch = prima.fetch; console.log = prima.log; console.error = prima.error; });
  return { corpi, out, err };
}

test('un tentativo fa da base solo se è nato dopo il da capo; senza da capo tutti', () => {
  const ms = Date.parse('2026-11-27T10:00:00Z');
  assert.equal(baseDopoIlDaCapo('worker/f1-20261020T090000Z', ms), false, 'quello di prima resta su origin ma non è la base');
  assert.equal(baseDopoIlDaCapo('worker/f1-20261127T100000Z', ms), true, 'lo stesso secondo vale come dopo');
  assert.equal(baseDopoIlDaCapo('origin/worker/f1-20261128T000000Z', ms), true);
  assert.equal(baseDopoIlDaCapo('worker/f1-20261020T090000Z', 0), true);
  assert.equal(baseDopoIlDaCapo('worker/f1-20261020T090000Z', undefined), true);
  assert.equal(baseDopoIlDaCapo('claude/vecchio', ms), false, 'un nome che non dice quando è nato non è una base');
});

test('dacapo: manda il numero al server e dice cosa succede al ramo di prima', async (t) => {
  const s = serverFinto(t, {
    dacapo: (b) => [200, { ok: true, numero: b.dati.numero, ramo: 'worker/f2338-20261020T090000Z', fermoTolto: 'guasto' }],
  });
  assert.equal(await M.main(['dacapo', '2338.3'], CHIAVE), 0, s.err.join('\n'));
  assert.deepEqual(s.corpi.filter((c) => c.op === 'dacapo').map((c) => c.dati), [{ numero: '2338.3' }]);
  assert.match(s.out.join('\n'), /#2338\.3 rifatto da capo: riparte come primo lavoro su un ramo nuovo da main; worker\/f2338-20261020T090000Z resta su GitHub com'era \(fermo tolto\)\./);
});

test('dacapo: un rifiuto del server arriva col suo motivo, e i numeri sbagliati non partono', async (t) => {
  const s = serverFinto(t, {
    dacapo: () => [409, { ok: false, reason: 'fuori_ambito', detail: '#812 è in «revision_capability»: si rifà da capo solo un lavoro in coda per la ripresa' }],
  });
  assert.equal(await M.main(['dacapo', '812'], CHIAVE), 4, 'il rifiuto del server esce con 4, come le altre scritture');
  assert.match(s.err.join('\n'), /solo un lavoro in coda per la ripresa/);
  assert.match(M.controlliLocali('dacapo', ['dacapo', 'abc']), /non è un numero di feedback/);
  assert.match(M.controlliLocali('dacapo', ['dacapo', '812', '700']), /dacapo vuole solo il numero/);
  assert.equal(M.controlliLocali('dacapo', ['dacapo', '812']), '');
  assert.equal(await M.main(['dacapo'], CHIAVE), 1, 'senza numero: l\'uso, e niente al server');
  assert.equal(s.corpi.filter((c) => c.op === 'dacapo').length, 1);
});
