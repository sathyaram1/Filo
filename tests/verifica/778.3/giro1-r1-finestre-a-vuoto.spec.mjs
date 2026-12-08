// Verifica #778.3, giro 1: il sistema che alla prima richiesta delle finestre risponde a vuoto (#778.1). Filo che
// guarda riprova e le trova; l'elenco della registrazione e dei siti che chiedono lo schermo deve trovarle anche lui.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('r1 l\'elenco della registrazione e dei siti ritrova le finestre quando il sistema risponde a vuoto la prima volta', async () => {
  const F = require('../../../src/main/services/fontiSchermo.js');
  let finestre = 0;
  const capturer = {
    getSources: async (o) => {
      if (o.types.includes('screen')) return [{ id: 'screen:1:0', name: 'Entire screen' }];
      finestre += 1;
      return finestre === 1 ? [] : [{ id: 'window:10:0', name: 'Errore - Programma di prova' }, { id: 'window:12:0', name: 'Filo' }];
    },
  };
  const { schermi, finestre: offerte } = await F.elenca({ capturer, proprie: new Set(['window:12:0']) });
  expect(schermi.map((s) => s.nome)).toEqual(['Schermo intero']);
  expect(offerte.map((f) => f.nome), 'le finestre delle altre app si offrono').toEqual(['Errore - Programma di prova']);
});
