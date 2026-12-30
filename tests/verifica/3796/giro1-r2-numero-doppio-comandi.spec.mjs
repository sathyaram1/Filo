// Giro 1, rilievo 2: col numero scritto su due feedback `priorita` e `archivia` devono dire gli id fra cui scegliere,
// come gli altri comandi. Il server finto risponde come quello vero (schede e leggi col numero doppio).
import { test, expect } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as M from '../../../scripts/manutentore.mjs';

const VERO = 'AAAAvero0000000000AA';
const COPIA = 'ZZZZcopia000000000ZZ';
const CHIAVE = { env: { FILO_MANUTENTORE_KEY: 'chiave-di-prova' }, root: mkdtempSync(join(tmpdir(), 'giro1-3796-')) };

const doppio = { ok: false, reason: 'numero_ambiguo', detail: `numero: #900 è scritto su 2 feedback: usa l’id (${VERO}, ${COPIA})` };

async function lancia(argv) {
  const [prima, l, e] = [globalThis.fetch, console.log, console.error];
  const righe = [];
  const scritte = [];
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body);
    const n = b.dati && b.dati.numero;
    let r = [409, doppio];
    if (b.op === 'schede') {
      r = [200, { ok: true, schede: (b.dati.numeri || []).map((x) => (String(x) === '900' ? { num: '900', illeggibile: true, motivo: 'numero_ambiguo' } : { num: String(x), priorita: 1 })) }];
    } else if (b.op !== 'leggi') scritte.push(b.op);
    else if (String(n) !== '900') r = [200, { ok: true, scheda: { num: String(n), priorita: 1 } }];
    return { status: r[0], ok: r[0] < 300, text: async () => JSON.stringify(r[1]) };
  };
  console.log = (...a) => righe.push(a.join(' '));
  console.error = (...a) => righe.push(a.join(' '));
  try { return { codice: await M.main(argv, CHIAVE), detto: righe.join('\n'), scritte }; } finally {
    globalThis.fetch = prima; console.log = l; console.error = e;
  }
}

for (const argv of [['priorita', '900', '2'], ['archivia', '900', '901']]) {
  test(`r2 ${argv.join(' ')}: il rifiuto dice che il numero è doppio e dà gli id`, async () => {
    const r = await lancia(argv);
    expect(r.codice).not.toBe(0);
    expect(r.detto).toContain(VERO);
    expect(r.detto).toContain(COPIA);
  });
}

test('r2 di controllo: nota e dacapo col numero doppio danno gli id', async () => {
  const r = await lancia(['dacapo', '900']);
  expect(r.detto).toContain(VERO);
});
