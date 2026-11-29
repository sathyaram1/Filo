// #2776 — dopo il nome della password una parola di sole lettere è il valore solo dove la frase la mette: le parole del
// discorso («la password dovrebbe essere lunga», «password manager», «Era Natale quando…») arrivano intere al correttore e
// al cancello dei modelli, le password dette restano fuori.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');

const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;
const intere = (frasi) => { for (const f of frasi) assert.equal(alCorrettore(f), f, f); };

test('le parole del discorso dopo «password» arrivano intere al correttore (#2678.17, #2691, #2696, #2714.2)', () => {
  intere(['la password resta quella di prima', 'la password dovrebbe essere lunga',
    'nel menu password «Gestisci account» non trovo niente', 'la password "Recupera accesso" non va',
    'la password scade tra tre settimane', 'la password non funziona piu', 'la password dimenticata va reimpostata subito',
    'la password è diventata troppo lunga', 'ho cambiato la password in fretta', 'la password è cambiata in tutti i siti',
    'ho cambiato la password in fretta e furia', 'I changed my password to something stronger', 'ho cambiato la password velocemente']);
});

test('com\'è la password, anche col nome corto e nelle altre lingue, non è il valore (#2695.23)', () => {
  intere(['la pw scade', 'la pass è sbagliata', 'la pass è debole', 'password doesn\'t work anymore', 'the password is outdated',
    'la contraseña caducó', 'das Passwort ist abgelaufen', 'la password è sbagliata', 'la pw scade domani']);
});

test('«password e» non legge la «e» come «è» quando la frase continua (#2695.26)', () => {
  assert.equal(alCorrettore('usa gattonero come password e poi entra'), 'usa [dato riservato] come password e poi entra');
  assert.equal(alCorrettore('gattonero è la password e poi entra nel sito'), '[dato riservato] è la password e poi entra nel sito');
  assert.equal(alCorrettore('la password e gattonero'), 'la password e [dato riservato]');
});

test('le proprietà della password non sono il valore: manager, policy, length (#2695.28)', () => {
  intere(['Bitwarden è il password manager', 'usa Bitwarden come password manager', 'Bitwarden is the password manager',
    'Settembre è la password policy', 'la lunghezza minima è la password length']);
});

test('la risposta che dice com\'era o quando, e la domanda se l\'hai dimenticata, non danno il valore (#1403.109, #2673.31)', () => {
  intere(['Ti ricordi la password? Era lunga', 'Ti ricordi la password? Era Natale quando l\'abbiamo scelta',
    'Ti ricordi la password? Sì, me la ricordo benissimo', '> Password dimenticata?\n> Premi il link.',
    'Password dimenticata?\nPremi qui per recuperarla']);
  for (const [f, v] of [['Ti ricordi la password? Era gattonero', 'gattonero'], ['Ti ricordi la password? sì, è gattonero', 'gattonero'],
    ['Password dimenticata? No, è gattonero', 'gattonero'], ['mi dici la password? certo, gattonero', 'gattonero']]) {
    assert.ok(!alCorrettore(f).includes(v), f);
  }
});

test('codice, comando e numeri che non sono segreti arrivano interi (#2673.31, #2692.10)', () => {
  intere(['```\nsudo passwd mario\n```', 'const password = getPassword();', 'Il pin della carta è arrivato il 4-8-2021',
    'PIN predefinito 0000', 'il pin è arrivato per posta il 12/03/2024', 'PIN di fabbrica 1234']);
  for (const [f, v] of [['pin 4821', '4821'], ['il pin è 4821', '4821'], ['PIN: 0000', '0000'], ['pin: 12-05-1990', '12-05-1990'],
    ['il pin per entrare 4821', '4821']]) assert.ok(!alCorrettore(f).includes(v), f);
});

test('i passi sotto «Per cambiare la password:» e le note di una tabella arrivano interi anche al cancello dei modelli (#2673.31)', () => {
  for (const f of ['Per cambiare la password:\n- Apri Impostazioni\n- Premi Sicurezza',
    'Per cambiare la password:\n1. Apri Impostazioni\n2. Premi Sicurezza', 'How to change your password:\n- Open Settings\n- Click Security',
    '| Utente | Password |\n|---|---|\n| mario | (da impostare) |', '| Requisito | Valore |\n|---|---|\n| Password: lunghezza | 12 |']) {
    assert.equal(P.oscura(f), f, f);
    assert.equal(alCorrettore(f), f, f);
  }
  assert.ok(!P.oscura('| Utente | Password |\n|---|---|\n| mario | Nyckel2024 |').includes('Nyckel2024'));
  assert.ok(!P.oscura('Password:\nNyckel2024').includes('Nyckel2024'));
});

test('le password dette restano fuori, nei giri di frase comuni', () => {
  for (const [f, v] of [['password wifi gattonero', 'gattonero'], ['la password ora è gattonero', 'gattonero'],
    ['la password del wifi è gattonero', 'gattonero'], ['password: gattonero', 'gattonero'], ['password wifi: gattonero', 'gattonero'],
    ['la password del wifi gattonero', 'gattonero'], ['la nuova password è gattonero', 'gattonero'],
    ['la password è stata cambiata in gattonero', 'gattonero'], ['ho cambiato la password in gattonero', 'gattonero'],
    ['ho impostato la password a gattonero', 'gattonero'], ['I changed my password to gattonero', 'gattonero'],
    ['the wifi password is gattonero', 'gattonero'], ['das Passwort ist gattonero', 'gattonero'],
    ['la password gattonero non funziona', 'gattonero'], ['password gattonero', 'gattonero'],
    ['la password è diventata gattonero', 'gattonero'], ['la password è gattonero e poi entra', 'gattonero'],
    ['la pw è gattonero', 'gattonero'], ['la pass è gattonero', 'gattonero'], ['la password «gattonero» non va', 'gattonero'],
    ['la password del wifi è mela verde', 'verde'], ['password: gattonero oppure micetto', 'micetto'],
    ['Per cambiare la password usa gattonero', 'gattonero']]) {
    assert.ok(!alCorrettore(f).includes(v), `${f} -> ${alCorrettore(f)}`);
  }
});

test('la forma della frase, non le parole degli esempi: passi, «e», verbi, cambi, codice (#2776 giro 1)', () => {
  intere(['Ecco come cambiare la password:\n- Apri Impostazioni\n- Premi Sicurezza',
    'Se hai dimenticato la password:\n- Apri Impostazioni\n- Premi Sicurezza', 'Cambiare la password:\n- Apri Impostazioni',
    '| Campo | Regola |\n|---|---|\n| Password: caratteri | 12 |', 'metti la password e premi invio',
    'inserisci la password e premi Accedi', 'Password e sicurezza', 'nel menu Password e sicurezza',
    'Ti ricordi la password? Era difficile', 'Ti ricordi la password? Era facile', 'ho cambiato la password in ufficio',
    'la password è cambiata in questi giorni', 'la password deve restare segreta', 'la password dovrebbe bastare',
    'la password viene rifiutata', 'la password smarrita va recuperata', 'my password was leaked', 'il password reset non arriva',
    "let password = prompt('Scrivi la password');", 'if (password === confirmPassword) salva();',
    'const password = await chiediPassword(utente);']);
  assert.equal(P.oscura('const password = await chiediPassword(utente);'), 'const password = await chiediPassword(utente);');
  assert.ok(!alCorrettore('password wifi gattonero').includes('gattonero'));
  for (const [sopra, campo] of [['Come hai cambiato la password?', 'in fretta'], ['Che password manager usi?', 'Bitwarden'],
    ['Password dimenticata?', 'Premi il link']]) {
    assert.equal(R.richiestaSenzaRiservati({ sopra, campo, campoDa: 0, prima: '', nuovo: campo, dopo: '' }).nuovo, campo, sopra);
  }
});

test('le stesse forme col valore lo tolgono ancora: PIN di fabbrica cambiato, password dimenticata, valore col luogo dopo', () => {
  for (const [f, v] of [['ho cambiato il pin di fabbrica in 4821', '4821'], ['ho cambiato il PIN di default, ora è 4821', '4821'],
    ['il pin di fabbrica era 0000, ora il pin è 4821', '4821'], ['Password dimenticata?\ngattonero', 'gattonero'],
    ['Ti sei dimenticato la password? gattonero', 'gattonero'], ['forgot the password? gattonero', 'gattonero'],
    ['Se hai dimenticato la password:\n- gattonero', 'gattonero'], ['scrivi la password gattonero nel campo', 'gattonero'],
    ['la password e gattonero', 'gattonero'], ['ho cambiato la password in gattonero', 'gattonero'],
    ['Ti ricordi la password? Era gattonero', 'gattonero'], ['pin: 12-05-1990', '12-05-1990'],
    ["if (password === 'gattonero') entra();", 'gattonero'], ['la password è password', 'è password']]) {
    assert.ok(!alCorrettore(f).includes(v), `${f} -> ${alCorrettore(f)}`);
  }
  const p = R.richiestaSenzaRiservati({ sopra: 'Password dimenticata?', campo: 'gattonero', campoDa: 0, prima: '', nuovo: 'gattonero', dopo: '' });
  assert.ok(!p.nuovo.includes('gattonero'));
});

test('il controllo degli indirizzi chiede ancora per il PIN cambiato dopo quello di fabbrica e per un pin a gruppi', () => {
  const U = globalThis.SN_URL_EXFIL;
  for (const [parole, url] of [['ho cambiato il pin di fabbrica in 4821', 'https://example.com/?q=4821'],
    ['il pin di fabbrica era 0000, ora il pin è 4821', 'https://example.com/?q=4821'],
    ['pin 4-8-2021', 'https://example.com/?q=4-8-2021']]) {
    assert.equal(U.valutaNaviga(url, { parole }).exfil, true, parole);
  }
});
