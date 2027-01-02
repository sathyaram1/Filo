// Giro 2 (#4309): dove sta il guasto di una rete lenta, e le risposte che si perdono a tratti.
import { test, expect } from '@playwright/test';
import { BUONA, LENTA, casa, voce } from './giro2-banco.mjs';

test('r3 il router risponde subito e Internet è lento: l\'altra banda dello stesso router non serve, e Filo non ci passa', async () => {
  const c = casa({ reti: { Casa: LENTA, 'Casa-5G': LENTA }, vista: [voce('Casa', 60), voce('Casa-5G', 85)] });
  await c.passa(3 * 3600);
  expect(c.cambi).toEqual([]);
});

test('r4 con un pacchetto su cinque perso per venti minuti Filo passa alla rete buona', async () => {
  const c = casa();
  await c.passa(60);
  c.reti.Casa = { ...BUONA, persi: 0.2 };
  await c.passa(1200);
  expect(c.cambi).toEqual(['Ufficio']);
});
