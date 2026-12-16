// #1589.1 — il pavimento copre solo i codici che aprono qualcosa: ogni altro «codice di qualcosa» arriva al modello col
// suo numero. Una password già riconosciuta si toglie a parola intera, maiuscole o no: non spezza le parole che la
// contengono («casa» in «casalinga»).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const P = require('../../src/shared/pavimento.js');
const S = P.SEGNAPOSTO;

test('i codici che non aprono niente arrivano col numero; verifica, OTP e PIN restano coperti', () => {
  for (const t of ['Codice abbonamento 48291375', 'Il tuo codice utente è 551902', 'Codice evento 739204', 'Il codice del corso è 4829',
    'Codice gara 482913', 'Codice identificativo 482913', 'Il codice del modello è 4829', 'Il codice dell\'esame è 48291',
    'Codice aula 1203']) {
    assert.equal(P.oscura(t), t, t);
  }
  for (const [t, s] of [['codice di verifica 482913', '482913'], ['OTP 4829', '4829'], ['PIN 1234', '1234'],
    ['Codice di accesso 482913', '482913'], ['Codice di sblocco 4829', '4829'], ['Codice di recupero 48291736', '48291736'],
    ['Codice 2FA 482913', '482913'], ['Il tuo codice di conferma è 482913', '482913']]) {
    const fuori = P.oscura(t);
    assert.ok(!fuori.includes(s) && fuori.includes(S), t);
  }
});

test('una password corta si toglie al suo posto e non taglia le parole che la contengono', () => {
  assert.equal(P.oscura('Password del wifi: casa\nLa casalinga del piano di sopra'), `Password del wifi: ${S}\nLa casalinga del piano di sopra`);
  assert.equal(P.oscura('Password: rosa\nLa prosa di Rosalba.'), `Password: ${S}\nLa prosa di Rosalba.`);
  assert.equal(P.oscura('Password: Rosa\nLa prosa di Rosalba.'), `Password: ${S}\nLa prosa di Rosalba.`);
});

test('una password con la sua forma si toglie ovunque come parola intera, maiuscole o no, mai dentro un\'altra parola', () => {
  assert.equal(P.oscura('Password del wifi: Casa77\nLa casa77 è su CASA77, non su Casa777 né su xCasa77.'),
    `Password del wifi: ${S}\nLa ${S} è su ${S}, non su Casa777 né su xCasa77.`);
});
