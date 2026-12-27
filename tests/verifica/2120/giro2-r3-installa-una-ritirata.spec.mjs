// #2120, giro 2, rilievo 3: «Installa» si fida dell'elenco letto all'ultimo controllo.
import { test, expect } from '@playwright/test';
import { avvia, calma, carte, U } from './banco.mjs';

for (const piattaforma of ['win32', 'linux']) {
  test(`r3 «Installa» su una versione ritirata dopo l'ultimo controllo non la scarica (${piattaforma})`, async () => {
    const { u, mondo } = await avvia({ piattaforma, automatici: false });
    mondo.ritirate = ['0.3.12'];
    await U.installaAggiornamento();
    await calma();
    expect(u.scaricate).not.toContain('0.3.12');
    expect(carte.filter((n) => !n.dismissed && n.action.versione === '0.3.12')).toEqual([]);
  });
}
