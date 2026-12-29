// #3493 — le password dentro un file: non arrivano a un modello, e una modifica chiesta a Filo non le cancella.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const S = createRequire(import.meta.url)('../../src/shared/segretiFile.js');

// Le chiavi finte si compongono qui: scritte intere, GitHub e il cancello le prendono per vere e rifiutano il ramo.
const STRIPE = ['sk', 'live', 'zqx12zqx12zqx12'].join('_');
const GITLAB = ['glpat', 'zqx12zqx12zqx12zqx12'].join('-');
const DJANGO = ['django', 'insecure', 'a(b'].join('-');
const PRIVATA =['PRIVATE', 'KEY'].join(' ');
const NOME_WIFI = ['sistema', 'wifi', 'password'].join('_');
const FRASE_RESET = ['Reimposta', 'la', 'password'].join(' ');

const PHP = [
  '<?php',
  "define('DB_NAME', 'ceramiche');",
  "define('DB_PASSWORD', 'vecchiaPass1!');",
  "define('AUTH_KEY', 'k9$Lm!');",
  "$conf['password'] = \"abc\";",
  "$limite = '32M';",
].join('\n');

const valori = (t) => S.trova(t).map((x) => t.slice(x.da, x.a));

test('trova password e chiavi nelle forme dei file di impostazioni, e lascia stare il resto', () => {
  assert.deepEqual(valori(PHP), ['vecchiaPass1!', 'k9$Lm!', 'abc']);
  assert.deepEqual(valori('DB_PASS=hunter2\nPORT=3306\nexport API_KEY="xy-9"'), ['hunter2', 'xy-9']);
  assert.deepEqual(valori('utente: marta\npassword: segreto99\nurl: mysql://root:p4ss@localhost/x'), ['segreto99', 'p4ss']);
  assert.deepEqual(valori('{ "user": "a", "password": "Zeta!44", "n": 1 }'), ['Zeta!44']);
  assert.deepEqual(valori('const token = process.env.TOKEN;\nlet password = null;\npassword = getPassword()'), []);
  const pem = `-----BEGIN ${PRIVATA}-----\nMIIabc\nDEF\n-----END ${PRIVATA}-----`;
  assert.deepEqual(valori(pem), ['MIIabc', 'DEF']);
});

test('le password scritte nei modi comuni si trovano intere', () => {
  for (const [testo, attesi] of [
    ['MAIL_PASSWORD=zqxa efgh ijkl mnop\nPORT=1', ['zqxa efgh ijkl mnop']],
    ['Password: zqxa efgh ijkl mnop', ['zqxa efgh ijkl mnop']],
    ['DB_PASSWORD_PROD=zqxb12', ['zqxb12']],
    ['DB_PASSWORD=Marta.Rossi77', ['Marta.Rossi77']],
    ['CONN="Server=a;User Id=b;Password=zqx c12;Database=d"', ['zqx c12']],
    ['URL=https://h.example/d?user=a&password=zqxd12&x=1', ['zqxd12']],
    ['redis://:zqxd12@h/0', ['zqxd12']],
    ['password: zqxe12 (nuova)', ['zqxe12']],
    ['- La password del router: gatto', ['gatto']],
    ['**Password:** `gatto`', ['gatto']],
    ['chiave_api = zqxf12', ['zqxf12']],
    ['Chiave API: zqxf12', ['zqxf12']],
    ['Authorization: Bearer zqx.DEF-123', ['zqx.DEF-123']],
    [`STRIPE_SECRET_KEY=${STRIPE}`, [STRIPE]],
    [`gitlab ${GITLAB} fine`, [GITLAB]],
    [`SECRET_KEY = '${DJANGO}'`, [DJANGO]],
    ['"secretKey": "zqxg"', ['zqxg']],
    ['mysql -u root -pzqxh9 && docker login -u marta -p zqxi99', ['zqxh9', 'zqxi99']],
    ['<add key="DbPassword" value="zqxl"/>', ['zqxl']],
    ['nome;password\nmarta;gatto\nluca;"ca;ne"\n', ['gatto', 'ca;ne']],
    ['| Sito | Password |\n|---|---|\n| posta | gatto |\n\naltro | testo', ['gatto']],
    ['a\r\nDB_PASS=gatto\r\nb', ['gatto']],
  ]) assert.deepEqual(valori(testo), attesi, testo);
});

test('ciò che non è una password resta leggibile', () => {
  for (const testo of [
    'max_tokens: 4096', 'password_min_length: 12', 'if (password === "abc") {', 'connect(password=pwd, x)', 'function f(token: string) {}',
    `${NOME_WIFI.toUpperCase()}: '${NOME_WIFI}',`, `resetPassword: '${FRASE_RESET}'`, 'password: form.password,', 'PWD=/home/marta',
    'compass: north', 'pass,fail\n12,3\n14,0\n', 'token;pos\ncasa;N\nx;N\n', 'La password va cambiata ogni mese: chiedi a Marco', 'sort_key: nome',
    'TOKEN=${T}', "['password', 'token']",
  ]) assert.deepEqual(valori(testo), [], testo);
});

test('una riga lunghissima non blocca la scheda', () => {
  const c = costoInUnita(() => {
    for (const s of ['|'.repeat(300000), 'key'.repeat(100000), 'a'.repeat(1e6), '{"key":"a"}'.repeat(30000)]) S.trova(s);
  }, { tetto: 40 });
  assert.ok(c.entro, c.come);
});

test('ciò che il cancello dei modelli toglie in più si riporta sul testo vero', () => {
  const P = createRequire(import.meta.url)('../../src/shared/pavimento.js');
  const vero = 'DB_PASS=zqxm12\nIl codice del cancello è 4829\nURL=https://h.example/?password=zqxd12\nfine';
  const miei = S.trova(vero);
  const oscuro = S.oscura(vero, miei);
  // Quello che legge il modello ha un segnaposto per segreto: uno spezzato non si ritroverebbe nel file.
  assert.equal(P.oscura(oscuro).split('[dato riservato]').join(''), 'DB_PASS=\nIl codice del cancello è \nURL=https://h.example/?password=\nfine');
  const tutti = S.unisci([...miei, ...S.sulVero(miei, P.tratti(oscuro).map(([da, a]) => ({ da, a })))]);
  const p = S.posto(vero, 'Il codice del cancello è [dato riservato]', tutti);
  assert.equal(vero.slice(p.da, p.a), 'Il codice del cancello è 4829');
  assert.deepEqual(p.segreti, ['4829']);
});

test('il testo per il modello non contiene nessun segreto', () => {
  const o = S.oscura(PHP);
  for (const v of ['vecchiaPass1!', 'k9$Lm!', '"abc"']) assert.ok(!o.includes(v), v);
  assert.ok(o.includes("define('DB_NAME', 'ceramiche');"));
});

test('la password nuova detta dall\'utente finisce nel file, quella non detta resta la sua', () => {
  const citato = "define('DB_PASSWORD', '[dato riservato]');";
  const p = S.posto(PHP, citato);
  assert.equal(PHP.slice(p.da, p.a), "define('DB_PASSWORD', 'vecchiaPass1!');");
  assert.equal(S.rimetti(citato, { detti: ['Nuova#7'], cerano: p.segreti }), "define('DB_PASSWORD', 'Nuova#7');");
  const largo = "define('DB_PASSWORD', '[dato riservato]');\ndefine('AUTH_KEY', '[dato riservato]');";
  const q = S.posto(PHP, largo);
  assert.equal(S.rimetti(`// chiavi\n${largo}`, { cerano: q.segreti }), `// chiavi\n${PHP.slice(q.da, q.a)}`);
  assert.equal(S.rimetti(`${citato}\n${citato}`, { cerano: ['una'] }), null, 'senza un valore certo non si scrive');
});

test('un pezzo citato che non c\'è, o c\'è due volte, non dice dove', () => {
  assert.equal(S.posto('a=1\na=1', 'a=1'), null);
  assert.equal(S.posto(PHP, 'niente'), null);
  assert.deepEqual(S.posto(PHP, "'32M'").segreti, []);
});
