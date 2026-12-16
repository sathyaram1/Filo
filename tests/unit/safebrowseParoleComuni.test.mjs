// #728 — una parola comune che dista una lettera da un marchio corto (team/steam,
// email/gmail) non è un sosia: avvisa, non blocca. Regola in safebrowse/signals.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { evaluate } = require('../../src/main/services/safebrowse/engine.js');

const VECCHIO = { ageDays: 900 };          // dominio con anni alle spalle
const GIOVANE = { ageDays: 2 };
const CERT_ROTTO = { ageDays: 900, cert: { status: 'expired' } };

// Parole comuni a una lettera dai marchi di 5-7 lettere citati nella segnalazione: quelle su cui il classificatore delle
// imitazioni non è sicuro, e dove il pavimento delle regole (D-167) lascia l'avviso.
const PAROLE_COMUNI = [
  ['https://email.com/', 'Gmail'],
  ['https://apply.com/', 'Apple'],
  ['https://stripy.com/', 'Stripe'],
  ['https://tictok.com/', 'TikTok'],
];

// #1375 — le parole che il classificatore riconosce per siti veri non hanno più l'avviso, nemmeno col pavimento.
test('una parola comune che il classificatore sa vera resta pulita', () => {
  for (const url of ['https://team.com/', 'https://photon.com/', 'https://posts.com/', 'https://linked.com/']) {
    for (const asyncData of [VECCHIO, GIOVANE]) assert.ok(!evaluate(url, {}, asyncData).imp, url);
  }
});

test('una parola comune vicina a un marchio corto non manda il blocco a tutta pagina', () => {
  for (const [url] of PAROLE_COMUNI) {
    const v = evaluate(url, {}, VECCHIO);
    assert.notEqual(v.level, 'pericoloso', url);
  }
});

test('resta un avviso da chiudere, e non dà del falso a un sito vero', () => {
  for (const [url, marchio] of PAROLE_COMUNI) {
    const v = evaluate(url, {}, VECCHIO);
    assert.equal(v.level, 'sospetto', url);
    assert.ok(v.message && v.message.body, url);
    assert.match(v.message.body, /assomiglia/, url);
    assert.ok(v.message.body.includes(marchio), url);
    assert.doesNotMatch(v.message.title, /^Attenzione: questo non è/, url);
  }
});

test('col secondo segnale il blocco torna: dominio giovane, certificato rotto, password chiesta', () => {
  for (const [url, marchio] of PAROLE_COMUNI) {
    for (const [ctx, asyncData] of [
      [{}, GIOVANE],
      [{}, CERT_ROTTO],
      [{ hasPassword: true }, VECCHIO],
    ]) {
      const v = evaluate(url, ctx, asyncData);
      assert.equal(v.level, 'pericoloso', url + ' ' + JSON.stringify(asyncData));
      assert.ok(v.message.body.includes(marchio), url);
      assert.match(v.message.title, /^Attenzione: questo non è/, url);
    }
  }
});

test('il sosia fatto di lettere che si somigliano resta un blocco anche da solo', () => {
  for (const url of [
    'https://paypa1.com/',            // 1 al posto della l
    'https://xn--80ak6aa92e.com/',    // аррӏе in cirillico
    'https://st3am.com/',             // 3 al posto della e
    'https://g00gle.com/',
  ]) assert.equal(evaluate(url, {}, VECCHIO).level, 'pericoloso', url);
});

test('sui marchi lunghi il refuso da solo blocca ancora', () => {
  for (const url of [
    'https://facebok.com/', 'https://instagrarn.com/', 'https://micrsoft.com/',
    'https://whatsap.com/', 'https://linkedln.com/',
  ]) assert.equal(evaluate(url, {}, VECCHIO).level, 'pericoloso', url);
});

test('i marchi veri e i domini senza somiglianza restano puliti', () => {
  for (const url of [
    'https://steampowered.com/', 'https://gmail.com/', 'https://proton.me/',
    'https://poste.it/', 'https://apple.com/', 'https://stripe.com/',
    'https://wikipedia.org/', 'https://enciclopedia.it/',
  ]) assert.equal(evaluate(url, {}, VECCHIO).level, 'safe', url);
});

// Sui marchi lunghi il nome può distare due lettere, e a due lettere stanno le parole comuni.
// Fuori dall'elenco dei più visitati (#1304), dove la regola di ripiego ancora decide.
const DUE_LETTERE = [
  ['https://telegramma.it/', 'Telegram'],
  ['https://www.telegrafo.it/', 'Telegram'],
  ['https://codebase.com/', 'Coinbase'],
  ['https://whatsup.com/', 'WhatsApp'],
  ['https://macbook.com/', 'Facebook'],
];

test('una parola comune a due lettere da un marchio lungo avvisa, non blocca', () => {
  for (const [url, marchio] of DUE_LETTERE) {
    const v = evaluate(url, {}, VECCHIO);
    assert.equal(v.level, 'sospetto', url);
    assert.ok(v.message.body.includes(marchio), url);
    assert.doesNotMatch(v.message.title, /^Attenzione: questo non è/, url);
  }
});

test('a due lettere da un marchio lungo il blocco torna col secondo segnale', () => {
  for (const [url] of DUE_LETTERE) {
    for (const [ctx, asyncData] of [[{}, GIOVANE], [{}, CERT_ROTTO], [{ hasPassword: true }, VECCHIO]]) {
      assert.equal(evaluate(url, ctx, asyncData).level, 'pericoloso', url + ' ' + JSON.stringify(asyncData));
    }
  }
});

test('«rn» per «m» e «vv» per «w» contano una lettera sola: il sosia di un marchio lungo resta bloccato', () => {
  for (const url of ['https://rnicrosoft.com/', 'https://rnetamask.com/', 'https://vvhatsapp.com/', 'https://instagrarn.com/'])
    assert.equal(evaluate(url, {}, VECCHIO).level, 'pericoloso', url);
});
