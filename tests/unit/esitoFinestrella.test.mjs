// #1725.1: l'accesso nella finestrella si giudica da come si chiude, non dai cookie che il sito mette anche a chi non entra.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { accessoRiuscito, stessoContenitore } = require('../../src/main/services/esitoFinestrella.js');
const { looksLikeLoginCookie } = require('../../src/main/services/geoBlockRules.js');
const { nomeDiAccesso } = require('../../src/main/services/cookieIncorporatiRegole.js');

test('chiusa dall\'utente sulla pagina d\'accesso: non riuscito, anche se prima è passata dal sito che ha aperto la sua sessione', () => {
  const pagine = ['https://negozio.example/api/auth/signin/google', 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x'];
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine, daSola: false }), false);
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine: ['https://negozio.example/accedi'], daSola: false }), false);
});

test('chiusa da sola a flusso finito: riuscito, sul sito o sulla pagina del fornitore che passa l\'esito alla scheda', () => {
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine: ['https://accounts.google.com/o/oauth2/v2/auth', 'https://negozio.example/auth/callback?code=abc'], daSola: true }), true);
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine: ['https://accounts.google.com/gsi/select'], daSola: true }), true);
});

test('chiusa dall\'utente dopo il ritorno sul sito: riuscito', () => {
  const pagine = ['https://login.microsoftonline.com/common/oauth2/authorize', 'https://negozio.example/benvenuto'];
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine, daSola: false }), true);
});

test('YouTube con l\'accesso Google: la pagina d\'accesso è di Google, il ritorno su YouTube vale come ritorno al sito', () => {
  const login = 'https://accounts.google.com/v3/signin/identifier?continue=https%3A%2F%2Fwww.youtube.com%2Fsignin';
  const ritorno = 'https://www.youtube.com/signin?action_handle_signin=true&next=%2F';
  assert.equal(accessoRiuscito({ sito: 'youtube.com', pagine: [login, ritorno, 'https://www.youtube.com/'], daSola: false }), true);
  assert.equal(accessoRiuscito({ sito: 'youtube.com', pagine: [login], daSola: false }), false);
  assert.equal(accessoRiuscito({ sito: 'youtube.com', pagine: [login, ritorno], daSola: true }), true);
  // Un altro dominio di Google è lo stesso accesso: il ritorno su google.it da una scheda di YouTube conta.
  assert.equal(accessoRiuscito({ sito: 'youtube.com', pagine: [login, 'https://www.google.it/'], daSola: false }), true);
  assert.equal(stessoContenitore('youtube.com', 'google.com'), true);
  assert.equal(stessoContenitore('youtube.com', 'google.blogspot.com'), false);
});

test('un ritorno col rifiuto del consenso non è un accesso, comunque si chiuda', () => {
  const pagine = ['https://accounts.google.com/o/oauth2/v2/auth', 'https://negozio.example/auth/callback?error=access_denied'];
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine, daSola: true }), false);
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine, daSola: false }), false);
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine: ['https://negozio.example/cb#error=access_denied'], daSola: true }), false);
});

test('niente pagine mostrate o niente sito: non riuscito', () => {
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine: [], daSola: true }), false);
  assert.equal(accessoRiuscito({ sito: 'negozio.example', pagine: ['about:blank'], daSola: true }), false);
  assert.equal(accessoRiuscito({ sito: null, pagine: ['https://negozio.example/'], daSola: true }), false);
});

test('i cookie che non dicono un accesso sono gli stessi per la proposta e per i contenuti incorporati', () => {
  for (const nome of ['csrftoken', 'XSRF-TOKEN', 'next-auth.csrf-token', '__cf_bm', '__cfruid', '__utma', 'cookieconsent_status', '_ga']) {
    assert.equal(looksLikeLoginCookie({ name: nome, httpOnly: true }), false, nome);
    assert.equal(nomeDiAccesso(nome), false, nome);
  }
  assert.equal(looksLikeLoginCookie({ name: 'sessionid' }), true);
  assert.equal(nomeDiAccesso('sessionid'), true);
});
