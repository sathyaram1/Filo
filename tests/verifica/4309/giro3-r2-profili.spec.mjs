// Giro 3 (#4309), r2 e r3: ciò che il computer dice delle reti salvate (a consumo, protette), quando si legge e se non arriva.
import { test, expect } from '@playwright/test';
import { MORTA, casa, risponde, voce } from './giro3-banco.mjs';

test('r2 una rete a consumo si sa a consumo anche se la rete in uso non è mai andata male', async () => {
  const c = casa({ reti: { Casa: risponde(20), Ufficio: risponde(20) } });
  c.profili = () => ({ consumo: ['Ufficio'], protette: ['Casa', 'Ufficio'] });
  await c.passa(1800);
  expect(c.regia.maiDaSola(c.vista[1])).toBe('consumo');
});

test('r2 una rete con password imparata dopo un guasto non passa per una senza password', async () => {
  const c = casa({ reti: { Casa: risponde(900) }, vista: [voce('Casa', 60)] });
  await c.passa(60);
  c.reti.Casa = risponde(20);
  c.reti.Nuova = risponde(20);
  c.vista.push(voce('Nuova', 80));
  await c.passa(7200);
  expect(c.regia.maiDaSola(c.vista[1])).toBe('');
});

test('r3 se la lettura delle reti salvate fallisce una volta, su una rete morta il cambio arriva lo stesso in un minuto e mezzo', async () => {
  const c = casa({ reti: { Casa: risponde(20), Ufficio: risponde(20) } });
  c.profili = () => (c.letture < 2 ? null : { consumo: [], protette: ['Casa', 'Ufficio'] });
  await c.passa(60);
  c.reti.Casa = MORTA;
  await c.passa(90);
  expect(c.cambi).toEqual(['Ufficio']);
});
