// #4314: la domanda di un worker arriva al manutentore intera, col consiglio che sta in fondo.
import { test, expect } from '@playwright/test';
import { righeSegnale } from '../../../scripts/lib/stato-pause.mjs';

test('r1 una domanda di 4.000 caratteri si legge intera nel quadro del manutentore, consiglio compreso', () => {
  const consiglio = ' CONSIGLIO: lo scrivo.';
  const testo = `Il rilievo 2 chiede uno spec che non esiste: lo scrivo o lo segnalo? ${'x'.repeat(4000)}`.slice(0, 4000 - consiglio.length) + consiglio;
  const righe = righeSegnale({ id: 'sg1', tipo: 'domanda_processo', atMs: Date.now(), dettaglio: { numero: '#900', ruolo: 'verifier', testo, fiducia: 'fidato' } }).join('\n');
  expect(righe).toContain(testo);
});
