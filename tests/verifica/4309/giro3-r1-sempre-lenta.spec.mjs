// Giro 3 (#4309), r1: una rete che va male si confronta con l'altra conosciuta, non solo con sé stessa.
import { test, expect } from '@playwright/test';
import { casa, risponde, voce } from './giro3-banco.mjs';

test('r1 una rete che risponde sempre in 0,9 secondi si lascia per una conosciuta che risponde sempre in 20 ms', async () => {
  const c = casa({ reti: { Casa: risponde(900), Ufficio: risponde(20) }, solito: { Casa: 900, Ufficio: 20 } });
  await c.passa(3600);
  expect(c.cambi).toEqual(['Ufficio']);
});

test('r1 lo stesso se oggi va anche peggio del suo solito', async () => {
  const c = casa({ reti: { Casa: risponde(2250), Ufficio: risponde(20) }, solito: { Casa: 900, Ufficio: 20 } });
  await c.passa(3600);
  expect(c.cambi).toEqual(['Ufficio']);
});

test('r1 dopo un\'ora lenta senza alternative, la rete buona che torna in vista si prende', async () => {
  const c = casa({ reti: { Casa: risponde(900), Ufficio: risponde(20) }, vista: [voce('Casa', 60)] });
  await c.passa(5400);
  c.vista.push(voce('Ufficio', 80));
  await c.passa(1800);
  expect(c.cambi).toEqual(['Ufficio']);
});
