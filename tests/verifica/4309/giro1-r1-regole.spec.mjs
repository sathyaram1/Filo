// Giro 1 (#4309): le regole del cambio, sulla regia vera con letture finte.
import { test, expect } from '@playwright/test';
import { BUONA, LENTA, MORTA, voce, computer, casa, nomeDiTelefono } from './giro1-banco.mjs';

test('r1 Internet che va e viene (22 secondi fermo, 8 buono) per dieci minuti fa passare alla rete buona', async () => {
  const c = casa();
  await c.passa(60);
  for (let i = 0; i < 20; i++) { c.reti.Casa = MORTA; await c.passa(22); c.reti.Casa = BUONA; await c.passa(8); }
  expect(c.cambi).toEqual(['Ufficio']);
});

test('r1 mentre va e viene la riga della rete lo dice', async () => {
  const c = casa();
  await c.passa(60);
  for (let i = 0; i < 60; i++) { c.reti.Casa = MORTA; await c.passa(15); c.reti.Casa = BUONA; await c.passa(5); }
  expect(c.cambi.length ? 'cambiata' : c.regia.perLaHome('Casa').frase).not.toBe('');
});

test('r4 i nomi che i telefoni danno al loro hotspot si riconoscono anche senza modello', () => {
  const sfuggiti = ['POCO X5 Pro', 'OPPO A74', 'realme 8', 'moto g84', 'HONOR 90', 'Nothing Phone (2)', 'Samsung A52', 'Telefono di Anna'].filter((n) => !nomeDiTelefono(n));
  expect(sfuggiti).toEqual([]);
});

test('r5 in chiamata, da una rete morta a una lentissima: Filo non torna su quella morta', async () => {
  const c = casa({ mic: true });
  await c.passa(600);
  c.reti = { Casa: MORTA, Ufficio: LENTA };
  await c.passa(120);
  expect(c.cambi).toEqual(['Ufficio']);
});

test('r6 col segnale al 12% e una conosciuta all\'85% Filo cambia, o almeno lo dice, anche dove il segnale viene dall\'elenco delle reti', async () => {
  const c = computer({ reti: { Casa: BUONA, Garage: BUONA }, vista: [voce('Casa', 12), voce('Garage', 85)] });
  await c.passa(300);
  expect(c.cambi.length || c.regia.perLaHome('Casa').frase).toBeTruthy();
});

test('r7 dopo una chiamata lenta di quaranta minuti il motivo del cambio non è in migliaia di secondi', async () => {
  const c = casa({ mic: true, reti: { Casa: LENTA, Ufficio: BUONA } });
  await c.passa(2400);
  c.mic = false;
  await c.passa(40);
  expect(c.regia.perLaHome('Ufficio').torna.perche).not.toMatch(/\d{3,} secondi/);
});

test('r10 una rete conosciuta che si chiama «constructor» non spegne il cambio', async () => {
  const c = computer({ attuale: 'constructor', reti: { Ufficio: BUONA }, vista: [voce('constructor', 60), voce('Ufficio', 80)] });
  await c.passa(60);
  expect(c.cambi).toEqual(['Ufficio']);
});
