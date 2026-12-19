// #2673.25, #2678.11 — la riga sotto un'etichetta sola si legge in un modo solo per la parola e per la frase, e la frase
// lì conta fra virgolette o con la forma di una password; dopo «Password:» un avviso del modulo o un'indicazione restano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');
const S = P.SEGNAPOSTO;
const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;
const cancelli = [['pavimento', P.oscura], ['correttore', alCorrettore], ['correttore intero', (t) => R.oscura(t)]];

test('sotto un\'etichetta sola una riga di testo qualunque arriva al modello', () => {
  for (const t of ['Password:\n1. Apri le impostazioni\n2. Premi Cambia', 'Password:\n- Apri le impostazioni',
    'Password:\nTe la mando dopo', '**Password:**\nWifi di casa', 'Password =\nMario Rossi', 'Password:\n\nTe la mando dopo',
    'Password:\nMostra\nTe la mando dopo', 'Password:\nil campo è obbligatorio']) {
    for (const a of ['\n', '\r\n']) {
      const testo = t.replaceAll('\n', a);
      for (const [nome, fn] of cancelli) assert.equal(fn(testo), testo, `${nome}: ${JSON.stringify(testo)}`);
    }
  }
});

test('sotto l\'etichetta la password di più parole si toglie dopo i bottoni e le righe vuote come quella di una parola', () => {
  for (const v of ['Nyckel 2024 casa', '"Nyckel 2024 casa"', 'Nyckel!2024', '"Nyckel? 2024 casa"', '«Nyckel? 2024 casa»']) {
    for (const sopra of ['Password:\n', 'Password:\nMostra\n', 'Password:\n\n\n', 'Password:\nMostra\n\n', '**Password:**\n']) {
      const testo = `${sopra}${v}`;
      for (const [nome, fn] of cancelli) assert.doesNotMatch(fn(testo), /Nyckel|2024|casa/, `${nome}: ${JSON.stringify(testo)}`);
    }
  }
  assert.equal(P.oscura('Password:\nMostra\nNyckel 2024 casa'), `Password:\nMostra\n${S}`);
  assert.equal(P.oscura('Password:\n\n"Nyckel? 2024 casa"'), `Password:\n\n"${S}"`);
  // Fra virgolette senza etichetta sopra resta: è una citazione.
  assert.equal(P.oscura('Nota:\n"Nyckel? 2024 casa"'), 'Nota:\n"Nyckel? 2024 casa"');
});

test('la frase sotto un\'etichetta con parole davanti a «password» si toglie come sotto «Password:»', () => {
  const etichette = ['Wi-Fi password:', 'La password del wifi è:', 'Nuova password:', 'Admin password:', 'Ecco la password:', 'La mia password:'];
  const valori = ['Nyckel 2024 casa', '"Nyckel 2024 casa"', '«Nyckel 2024 casa»'];
  for (const e of etichette) {
    for (const v of valori) {
      for (const sopra of [`${e}\n`, `${e}\n\n`, `${e}\nMostra\n`, `Utente: mario\n${e}\n`]) {
        const testo = `${sopra}${v}`;
        for (const [nome, fn] of cancelli) assert.doesNotMatch(fn(testo), /Nyckel|2024/, `${nome}: ${JSON.stringify(testo)}`);
      }
    }
    // Il testo qualunque sotto resta, come sotto «Password:».
    assert.equal(P.oscura(`${e}\nTe la mando dopo`), `${e}\nTe la mando dopo`, e);
  }
});

test('la frase fra virgolette sotto l\'etichetta si toglie anche col segno dopo la virgoletta', () => {
  for (const v of ['"Nyckel 2024 casa".', '"casa mia al mare",', '"casa mia al mare"!', '«casa mia al mare».', '“casa mia al mare”?']) {
    const testo = `Password:\n${v}`;
    for (const [nome, fn] of cancelli) assert.doesNotMatch(fn(testo), /Nyckel|casa mia/, `${nome}: ${JSON.stringify(testo)}`);
  }
});

test('una password con cifre o simboli non passa per avviso o indicazione anche se ne contiene le parole', () => {
  for (const t of ['Password: Campo Santo 88!', 'Password: Field of Dreams 1989', 'Password: strawberry fields forever 67',
    'Password: password del gatto 77', 'Password:\nIl nome della rosa 1980', 'Password: the name of the wind #7']) {
    assert.doesNotMatch(P.oscura(t), /Santo|Dreams|strawberry|gatto|rosa|wind/, t);
  }
  // Il punto esclamativo in fondo a un avviso non lo fa password.
  for (const t of ['Password: campo obbligatorio!', 'Password: the field is required!']) assert.equal(P.oscura(t), t, t);
});

test('il pallino d\'elenco è lo stesso per la riga sotto l\'etichetta e per la fine del valore', () => {
  for (const p of ['·', '•', '◦', '▪']) {
    for (const [nome, fn] of cancelli) {
      assert.equal(fn(`Password:\n${p} Nyckel!2024`), `Password:\n${p} ${S}`, `${nome}: ${p}`);
    }
    assert.equal(P.oscura(`Password: tramonto ${p} Utente: mario`), `Password: ${S} ${p} Utente: mario`, p);
  }
});

test('un blocco di codice sotto l\'etichetta con l\'a capo di Windows non lascia la password al modello', () => {
  for (const [apre, chiude] of [['```', '```'], ['~~~', '~~~'], ['```text', '```']]) {
    for (const etichetta of ['Password:', '**Password:**']) {
      const testo = `${etichetta}\r\n${apre}\r\nNyckel!2024\r\n${chiude}`;
      for (const [nome, fn] of cancelli) assert.equal(fn(testo), `${etichetta}\r\n${apre}\r\n${S}\r\n${chiude}`, `${nome}: ${JSON.stringify(testo)}`);
    }
  }
});

test('dopo «Password:» l\'avviso del modulo e l\'indicazione di dove trovarla arrivano al modello', () => {
  for (const t of ['Password: la password inserita non è corretta', 'Password: il campo è obbligatorio',
    'Password: the field is required', 'Password: the password you entered is incorrect', 'Password: password errata',
    'Password: campo obbligatorio', 'Password: la password non è valida', 'Password: is not valid',
    'Password: il codice sul retro della scheda', 'Password: la data di nascita del titolare',
    'Password: il nome del tuo primo animale', 'Password: la solita', 'Password: the name of your first pet',
    'Password: the code on the back of the card', 'Utente: mario\nPassword: il campo è obbligatorio']) {
    assert.equal(P.oscura(t), t, t);
  }
  // La password con gli spazi resta tolta, anche con una negazione o un articolo in testa.
  for (const [t, atteso] of [['Password: una rondine non fa primavera', `Password: ${S}`], ['Password: la casa al mare', `Password: ${S}`],
    ['Password: il mio cane non è mai stanco', `Password: ${S}`], ['Password: casa mia al mare 2019', `Password: ${S}`]]) {
    assert.equal(P.oscura(t), atteso, t);
  }
});

test('nel correttore la frase fra virgolette con l\'articolo in testa non parte, dopo i due punti o dopo il verbo', () => {
  for (const t of ['Password: "la casa al mare"', 'la password è "la casa al mare"', 'Password: «la casa al mare»',
    'the password is "the quick brown fox"']) {
    for (const [nome, fn] of cancelli) assert.doesNotMatch(fn(t), /casa al mare|quick brown/, `${nome}: ${t}`);
  }
  // Fra virgolette resta solo quella che dice dov'è o com'è.
  for (const t of ['Password: "la stessa di prima"', 'la password è "la solita"']) assert.equal(P.oscura(t), t, t);
});
