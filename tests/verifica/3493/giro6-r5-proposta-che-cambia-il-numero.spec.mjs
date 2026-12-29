// La correzione proposta su un JSON rotto non cambia il valore di un numero: «.5» non diventa «5».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const J = createRequire(import.meta.url)('../../../src/shared/jsonConPosti.js');

for (const [scritto, vale] of [['.5', 0.5], ['-.5', -0.5], ['007', 7]]) {
  test(`r5 — la proposta su ${scritto} non dà un altro numero`, () => {
    const t = `{\n  "sconto": ${scritto}\n}\n`;
    const c = J.guasto(t).correzione;
    if (!c) return;
    let dopo;
    try { dopo = JSON.parse(t.slice(0, c.da) + c.con + t.slice(c.a)).sconto; } catch { dopo = null; }
    expect(dopo, c.nome).toBe(vale);
  });
}
