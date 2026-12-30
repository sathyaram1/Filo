// #1589.7 giro 1 — r1: aziende sanitarie e ospedali coi loro indirizzi veri che restano una pagina qualunque.
// r2: chi chiede solo sulle pagine con una password perdeva la domanda sui siti riconosciuti dal nome.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const PD = require('../../../src/shared/pagineDelicate.js');
const LP = require('../../../src/shared/livelliPrivacy.js');

test('r1: le aziende sanitarie delle Marche, di Vibo Valentia e l\'ospedale universitario di Cagliari sono sanità', () => {
  const fuori = ['astpu.marche.it', 'astancona.marche.it', 'astmc.marche.it', 'astfm.marche.it', 'astap.marche.it',
    'www.aspvv.it', 'refertilab.aoucagliari.it', 'www.aoucagliari.it'].filter((h) => PD.classifica(`https://${h}/`) !== 'sanita');
  expect(fuori).toEqual([]);
});

test('r2: con «chiedi» solo sulle pagine con una password, un\'ASL che l\'ha mostrata chiede ancora', () => {
  const regola = LP.regola({ security: { privacy: { livello: 'anticipo', chiedi: ['campi'] } } });
  const host = 'www.aslroma1.it';
  const motivo = PD.classifica(`https://${host}/`, { campi: () => true });
  expect(LP.chiede(regola, { host, motivo })).not.toBeNull();
});
