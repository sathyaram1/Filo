// `npm run manutentore -- posti` (#3147 § 8): le righe dai numeri del server, un numero che non c'è col trattino.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { righePosti } from '../../scripts/lib/manutentore-posti.mjs';
import { SOTTOCOMANDI } from '../../scripts/manutentore.mjs';

test('posti: credito per chiave, saldo, posti, lista, freno, soglie delle due settimane, formula', () => {
  const r = righePosti({
    giroAt: '2026-12-16T09:00:00.000Z', errori: 2, tipiErrore: ['politica', 'limite di Mario'], maiUsati: 2, maiUsatiTelefono: 1,
    posti: { attivi: 3, totali: 5, massimi: 25 }, inAttesa: 2,
    credito: { totaleUsd: 400, rimastoUsd: 120, finito: false, chiavi: [{ importoUsd: 200, rinnovo: '2026-12-13', prossimo: '2027-01-13', spesoUsd: 80, rimastoUsd: 120 }] },
    saldoPrepagatoUsd: 37.5, freno: { acceso: true, fino: '2026-12-20T00:00:00.000Z' }, guardrail: { assegnato: false },
    soglie: { settimana: '2026-12-14', inCorso: { p50: 2, p90: 1, p100: 0 }, scorsa: null },
    postiNuoviPerGiorno: [{ giorno: '2026-12-15', posti: 2 }],
    limite: { settimanaleUsd: 11, proposto: 11.08, budgetSettimanaUsd: 92.31, moltiplicatore: 3, sogliaLeggeraPct: 90, sogliaFrenoComunePct: 10, ripiegoPagamento: true },
  }).join('\n');
  assert.match(r, /Posti: attivi 3, totali 5, massimi 25; mai usati 2, di cui da telefono 1; in lista d'attesa 2\./);
  assert.match(r, /2 errori nell'ultimo \(politica\)\./);
  assert.match(r, /rimasto 120\.00 \$ di 400\.00 \$/);
  assert.match(r, /chiave 1: 200\.00 \$ dal 2026-12-13, speso 80\.00 \$, rimasto 120\.00 \$, rinnovo 2027-01-13/);
  assert.match(r, /Saldo prepagato OpenRouter: 37\.50 \$/);
  assert.match(r, /Freno comune: acceso fino al 2026-12-20/);
  assert.match(r, /settimana dal 2026-12-14: 50% 2, 90% 1, 100% 0; la scorsa: –/);
  assert.match(r, /dà 11\.08 \$/);
  assert.ok(SOTTOCOMANDI.includes('posti'));
});

test('posti: prima del primo giro, trattini e non zeri', () => {
  const r = righePosti({ posti: {}, credito: null, saldoPrepagatoUsd: null, soglie: {}, limite: {} }).join('\n');
  assert.match(r, /Giro dei posti: – \(non è ancora girato\)/);
  assert.match(r, /Credito Anthropic del mese: –/);
  assert.match(r, /Saldo prepagato OpenRouter: –\./);
  assert.match(r, /Posti: attivi –, totali –, massimi –/);
});
