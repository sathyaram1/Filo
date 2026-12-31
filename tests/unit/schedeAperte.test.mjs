// Le pagine che la chat non tocca e quale scheda è la posta (#534): mai le pagine dell'account Google; Gmail è mail.google.com/mail, e una
// pagina che si chiama «mail» altrove non lo diventa. Il copione della pagina è codice che si può eseguire da solo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Schede = require('../../src/main/services/schedeAperte.js');
const Posta = require('../../src/main/services/postaGmail.js');
const { CODICE, MONDO } = require('../../src/main/services/paginaGuidata.js');

test('le pagine dell\'account Google non si leggono e non si toccano, Gmail sì', () => {
  for (const u of ['https://myaccount.google.com/security', 'https://accounts.google.com/v3/signin?service=mail',
    'https://passwords.google.com/', 'https://pay.google.com/gp/w/home']) assert.equal(Schede.vietata(u), true, u);
  for (const u of ['https://mail.google.com/mail/u/0/#inbox', 'https://www.google.com/search?q=x', 'https://accounts.google.com.evil.example/']) {
    assert.equal(Schede.vietata(u), false, u);
  }
});

test('Gmail è la posta su mail.google.com, non una pagina qualunque che lo imita', () => {
  const prima = process.env.FILO_GMAIL_ORIGIN;
  delete process.env.FILO_GMAIL_ORIGIN;
  try {
    assert.equal(Posta.eGmail('https://mail.google.com/mail/u/0/#inbox'), true);
    assert.equal(Posta.eGmail('https://mail.google.com/mail/u/1/#search/from%3Amarco'), true);
    assert.equal(Posta.eGmail('https://mail.google.com/chat/u/0/'), false);
    assert.equal(Posta.eGmail('http://mail.google.com.evil.example/mail/'), false);
    assert.equal(Posta.eGmail('https://evil.example/mail/u/0/'), false);
    assert.equal(Posta.accessoGmail('https://accounts.google.com/ServiceLogin?service=mail&continue=https://mail.google.com/mail/'), true);
    assert.equal(Posta.accessoGmail('https://accounts.google.com/signin'), false);
  } finally {
    if (prima !== undefined) process.env.FILO_GMAIL_ORIGIN = prima;
  }
});

test('il copione della pagina è codice valido, in un mondo suo', () => {
  assert.doesNotThrow(() => new Function(CODICE));
  assert.equal(MONDO, 1534);
  // Un carattere invisibile scritto per davvero nel sorgente spezzerebbe una regex senza dirlo.
  assert.equal(/[\u2028\u2029\u200b-\u200f\ufeff]/.test(CODICE), false);
});
