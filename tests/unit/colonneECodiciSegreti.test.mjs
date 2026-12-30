// #3336: le colonne segrete di una tabella o di un CSV (anche la prima, anche PIN e OTP) e i nomi composti del CVV e del
// PIN non arrivano ai modelli da nessuno dei due cancelli; gli interruttori e le impostazioni sotto un nome da password sì.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');
const alCorrettore = (campo) => R.richiestaSenzaRiservati({ prima: '', nuovo: campo, dopo: '', campo, campoDa: 0 }).nuovo;

function via(testo, segreti) {
  for (const [nome, fuori] of [['cancello dei modelli', P.oscura(testo)], ['correttore', alCorrettore(testo)]]) {
    for (const s of segreti) assert.ok(!fuori.includes(s), `${nome}: ${testo} -> ${fuori}`);
  }
}
function resta(testo, valore) {
  for (const [nome, fuori] of [['cancello dei modelli', P.oscura(testo)], ['correttore', alCorrettore(testo)]]) {
    assert.ok(fuori.includes(valore), `${nome}: ${testo} -> ${fuori}`);
  }
}

test('la colonna segreta in prima posizione, o da sola, toglie i suoi valori', () => {
  via('| Password | Sito |\n|---|---|\n| Gatto2024 | gmail.com |\n| Cane2023 | x.com |', ['Gatto2024', 'Cane2023']);
  via('| CVV | Nome |\n|---|---|\n| 847 | Mario |', ['847']);
  via('| login_password | Nome |\n|---|---|\n| gattonero | Mario |', ['gattonero']);
  via('| Password |\n|---|\n| gattonero |', ['gattonero']);
  via('| CVV |\n| :---: |\n| 847 |', ['847']);
  via('password,url\ngattonero,https://a.it\ncanebianco,https://b.it', ['gattonero', 'canebianco']);
  via('cvv,nome\n847,Mario\n123,Luca', ['847', '123']);
});

test('senza la riga di separazione due celle con la password in testa restano una coppia nome-valore', () => {
  resta('| Password | gattonero |\n| Server | imap.esempio.it |', 'imap.esempio.it');
  resta('Password, poi premi invio\nciao, come stai', 'ciao');
  resta('Password,Manager\nBitwarden,gratis', 'Bitwarden');
  via('password,url\nGatto2024!,https://a.it', ['Gatto2024!']);
});

test('le colonne PIN e OTP si tolgono come in riga, in tabella e in CSV', () => {
  via('| Carta | PIN |\n|---|---|\n| Visa | 4829 |\n| Master | 1234 |', ['4829', '1234']);
  via('| Carta | Numero | CVV | PIN |\n|---|---|---|---|\n| Visa | 4111 1111 1111 1111 | 847 | 4829 |', ['847', '4829']);
  via('| Utente | OTP |\n|---|---|\n| mario | 482913 |', ['482913']);
  via('| Utente | Codice OTP |\n|---|---|\n| mario | 482913 |', ['482913']);
  via('| Carta | Codice PIN |\n|---|---|\n| Visa | 4829 |', ['4829']);
  via('carta,codice pin\nVisa,4829\nMaster,1234', ['4829', '1234']);
});

test('sotto la colonna del PIN una parola o un numero di altra misura restano', () => {
  resta('| Luogo | PIN |\n|---|---|\n| Roma | rosso |', 'rosso');
  resta('| Carta | PIN |\n|---|---|\n| Visa | 12 |', '12');
});

test('i nomi composti del CVV e del PIN valgono in riga e in colonna', () => {
  via('cardCvv: 847', ['847']);
  via('CardCVV: 847', ['847']);
  via('| Nome | cardCvv |\n|---|---|\n| Mario | 847 |', ['847']);
  via('pin_code: 4829', ['4829']);
  via('| Carta | pin_code |\n|---|---|\n| Visa | 4829 |', ['4829']);
  resta('pin_count: 1234', '1234');
  resta('cvv_required: true', 'true');
});

test('un interruttore, una scelta del cifrario o una frase sotto un nome da password arrivano interi', () => {
  for (const [t, v] of [['password_kdf: pbkdf2', 'pbkdf2'], ['password_crypt: sha512', 'sha512'],
    ['password_cipher: aes-256-gcm', 'aes-256-gcm'], ['password_weak: Troppo debole', 'Troppo debole'],
    ['password: yes', 'yes'], ['password: off', 'off'], ['password: true', 'true'], ['password: false', 'false'],
    ['| Host | db_password |\n|---|---|\n| server | off |', 'off'], ['| Password: | off |', 'off'],
    ['| Nome | Password cambiata il |\n|---|---|\n| Mario | 12/03/2024 |', '12/03/2024']]) resta(t, v);
});

test('le password vere sotto gli stessi nomi si tolgono ancora', () => {
  via('password: Yes!', ['Yes!']);
  via('DB_PASSWORD=gattonero npm start', ['gattonero']);
  via('password_db: gattonero', ['gattonero']);
  via('| Nome | Password temporanea |\n|---|---|\n| Mario | gattonero |', ['gattonero']);
});
