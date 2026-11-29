// #2776 giro 2 — una password scritta subito dopo il nome, senza «è» né due punti, e seguita da «e», «poi», «quando»,
// «se», «ma» o un verbo, deve restare coperta per il modello del correttore come su main.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/guardianoStatico.js');
require('../../../src/shared/urlExfil.js');
const R = require('../../../src/main/services/correttoreRiservati.js');

test('r1 la password detta senza annuncio e seguita dal resto della frase non parte in chiaro', () => {
  for (const t of [
    'metti la password gattonero e premi invio',
    'usa la password gattonero e poi entra',
    'inserisci la password gattonero e premi Accedi',
    'scrivi la password gattonero e conferma',
    'la password gattonero e poi entra',
    'metti la password gattonero poi premi invio',
    'metti la password gattonero quando te la chiede',
    'metti la password gattonero se te la chiede',
    'metti la password gattonero ma con la G maiuscola',
    'entra con la password gattonero e prendi i file',
    'la password wifi gattonero e quella del pc merlino',
    'enter the password gattonero and press enter',
    'type the password gattonero then press enter',
  ]) expect(R.oscura(t), t).not.toContain('gattonero');
});
