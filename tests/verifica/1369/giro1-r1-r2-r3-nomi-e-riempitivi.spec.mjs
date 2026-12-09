// #1369 giro 1 — la dettatura ripulita coi nomi che la persona ha insegnato a Filo, e una frase fatta di soli riempitivi.
// Il modello è finto e risponde la frase giusta: si prova cosa entra nel campo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');
require('../../../src/shared/contenutoEsterno.js');
const P = require('../../../src/main/services/dettaturaPulita.js');

const risponde = (testo) => async () => testo;

test('r1 un nome del dizionario che la trascrizione ha scritto con un suono diverso esce scritto giusto', async () => {
  for (const [dettato, giusta, nome] of [
    ['domani chiamo shivon', 'Domani chiamo Siobhan.', 'Siobhan'],
    ['ho scritto a smit per il contratto', 'Ho scritto a Schmidt per il contratto.', 'Schmidt'],
    ['ci sentiamo con gioele', 'Ci sentiamo con Yoel.', 'Yoel'],
  ]) {
    const r = await P.ripulisci({ dettato, campo: {}, nomi: [nome], chiama: risponde(giusta) });
    expect(r.testo, dettato).toBe(giusta);
  }
});

test('r2 il nome aggiunto per ultimo al dizionario arriva al modello anche con un dizionario lungo', async () => {
  const dizionario = Array.from({ length: 400 }, (_, i) => `parola${i}`).concat('Sathyaram');
  let chiesto = '';
  await P.ripulisci({
    dettato: 'ciao satya ram', campo: {}, nomi: dizionario,
    chiama: async (m) => { chiesto = m[1].content; return 'Ciao Sathyaram'; },
  });
  expect(chiesto).toContain('Sathyaram');
});

test('r3 una frase fatta di soli riempitivi non scrive niente nel campo', async () => {
  const r = await P.ripulisci({ dettato: 'Ehm, cioè, tipo.', campo: {}, nomi: [], chiama: risponde('') });
  expect(r.testo).toBe('');
});
