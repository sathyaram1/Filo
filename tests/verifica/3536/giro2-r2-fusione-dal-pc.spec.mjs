// Verifica #3536 giro 2, rilievo 2: la fusione chiesta dal PC e fermata dal limite di GitHub dice cosa è successo e
// quando riprovare. Logica pura: non apre Filo.
import { test, expect } from '@playwright/test';
import { classifyOwnerMerge, classifyServerMerge, messageForOwnerMerge, messageForServerMerge } from '../../../scripts/lib/owner-merge.mjs';

const ORA = '2026-12-22T16:20:02.000Z';
// Quello che il server manda oggi, più l'ora nel campo suo, come fanno le altre risposte col limite.
const NO = {
  result: {
    ok: false, reason: 'github_limite', riparteAlle: ORA,
    detail: `GitHub ha finito le richieste concesse al server, il lavoro non c’entra: ripartono alle ${ORA}`,
  },
};

for (const [nome, classifica, messaggio] of [
  ['app', classifyOwnerMerge, messageForOwnerMerge],
  ['server', classifyServerMerge, messageForServerMerge],
]) {
  test(`r2 fusione dal PC (${nome}): il limite si legge come limite, con l'ora`, () => {
    const testo = messaggio(classifica(200, NO), 'claude/prova');
    expect(testo).not.toMatch(/non raggiungibile/i);
    expect(testo).toMatch(/16:20|17:20/);
  });
}
