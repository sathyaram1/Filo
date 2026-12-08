// #2914.3 giro 1 — altri modi comuni di dire «in cima» e «in fondo» («in alto», «sopra le altre», «giù in fondo»):
// la carta chiesta in chat deve arrivare lì, a destra, a sinistra e nella griglia, invece del rifiuto «verso sconosciuto».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');
require('../../../src/shared/carteHome.js');
const C = globalThis.SN_CARTE_HOME;

const IN_CIMA = ['in alto', 'su in cima', 'sopra le altre', 'sopra tutte le altre', 'davanti a tutte', 'nella posizione più alta'];
const IN_FONDO = ['in basso', 'giù in fondo', 'sotto le altre', 'sotto tutte le altre', 'dietro a tutte'];

test('r1 le carte di destra vanno in cima o in fondo', () => {
  const base = C.normalizza(C.predefinita());
  const ultima = base.destra.at(-1);
  const prima = base.destra[0];
  for (const verso of IN_CIMA) {
    const r = C.applica(base, { tipo: 'sposta', carta: ultima, verso });
    expect(r.errore, verso).toBeUndefined();
    expect(r.layout.destra[0], verso).toBe(ultima);
  }
  for (const verso of IN_FONDO) {
    const r = C.applica(base, { tipo: 'sposta', carta: prima, verso });
    expect(r.errore, verso).toBeUndefined();
    expect(r.layout.destra.at(-1), verso).toBe(prima);
  }
});

test('r1 le carte di sinistra (Pasta e Forno) vanno in cima o in fondo', () => {
  for (const verso of IN_CIMA) expect(C.postoInLista(['pasta', 'forno'], 'forno', C.versoDi(verso)), verso).toBe(0);
  for (const verso of IN_FONDO) expect(C.postoInLista(['pasta', 'forno'], 'pasta', C.versoDi(verso)), verso).toBe(1);
});
