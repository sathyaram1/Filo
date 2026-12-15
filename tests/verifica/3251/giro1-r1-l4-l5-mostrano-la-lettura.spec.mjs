// #3251 giro 1: il verdetto della lettura del diff che il server manda in l4 e l5 deve arrivare a chi le lancia
// (il manutentore legge le righe stampate, non il JSON): verdetto, e con «oltre» i nomi delle voci.
import { test, expect } from '@playwright/test';

const M = await import('../../../scripts/manutentore.mjs');
const SHA = 'a'.repeat(40);

test('r1 l4 stampa il verdetto della lettura e le voci oltre la richiesta', () => {
  const righe = M.righeL4({
    bocciature: [{
      num: '#950', sha: SHA, titolo: 'Un lavoro', motivo: 'Allarga il manutentore.', fidatoDallOwner: true, testoChiuso: true,
      lettura: { verdetto: 'oltre', sha: SHA, voci: ['campoNuovo', 'l4.elenco'] },
    }],
  }).join('\n');
  expect(righe).toMatch(/oltre/);
  expect(righe).toMatch(/campoNuovo/);
  expect(righe).toMatch(/l4\.elenco/);
});

test('r1 l5 stampa il verdetto della lettura, anche quando non c\'è', () => {
  const r = { id: 'r1', numero: '#950', repo: 'app', sha: SHA, ramo: 'worker/x', controlli: ['guard_the_guards'], file: [], fidatoDallOwner: true, testoChiuso: true };
  expect(M.righeL5({ richieste: [{ ...r, lettura: { verdetto: 'chiesto', sha: SHA } }] }).join('\n')).toMatch(/chiesto/);
  expect(M.righeL5({ richieste: [{ ...r, lettura: { verdetto: 'non_letto', perche: 'nessuna_lettura' } }] }).join('\n')).toMatch(/nessuna_lettura|nessuna lettura/);
});
