// #810.30 giro 1 — una password con più di otto segni attaccata a un'etichetta prima E a una dopo («rete casa/…/5GHz»)
// diventa un segreto letto quando un sito la rimostra; con l'etichetta da un lato solo resta dell'utente.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil']) require(`../../../src/shared/${f}.js`);
const SL = require('../../../src/main/services/segretiLetti.js');

const FONTE = 'dalla pagina example.com';
const PW = 'a!b@c#d$e%f^g&h*i(j';

test('r3 password fra due etichette attaccate: nella sessione e dopo un riavvio resta dell\'utente', () => {
  let salvato = null;
  const d = { leggi: () => salvato, scrivi: (t) => { salvato = t; } };
  SL.usaDeposito(d);
  SL.immessoDallUtente('nota', `rete casa/${PW}/5GHz`, Date.now());
  SL.ricorda(`Password: ${PW}`, FONTE);
  expect(SL.tutti().some((x) => x.valore === PW), 'nella sessione').toBe(false);
  SL.svuota();
  SL.usaDeposito(d);
  SL.ricorda(`Password: ${PW}`, FONTE);
  expect(SL.tutti().some((x) => x.valore === PW), 'dopo un riavvio').toBe(false);
});
