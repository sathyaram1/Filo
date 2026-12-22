// #1725.1: l'accesso nella finestrella si giudica da come si chiude, non dai cookie che il sito mette anche a chi non entra.
// #1725.2: chiusa da sola fuori dal sito decide una sessione nuova; la pagina che ha reagito da sé non si ricarica.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { esito, nuovoAccesso, haReagito, stessoContenitore } = require('../../src/main/services/esitoFinestrella.js');
const { looksLikeLoginCookie } = require('../../src/main/services/geoBlockRules.js');
const { nomeDiAccesso } = require('../../src/main/services/cookieIncorporatiRegole.js');

test('chiusa dall\'utente sulla pagina d\'accesso: non riuscito, anche se prima è passata dal sito che ha aperto la sua sessione', () => {
  const pagine = ['https://negozio.example/api/auth/signin/google', 'https://accounts.google.com/o/oauth2/v2/auth?client_id=x'];
  assert.equal(esito({ sito: 'negozio.example', pagine, daSola: false }), 'no');
  assert.equal(esito({ sito: 'negozio.example', pagine: ['https://negozio.example/accedi'], daSola: false }), 'no');
});

test('chiusa da sola sul sito: riuscito; chiusa da sola sulla pagina del fornitore: dubbio, perché un «Annulla» si chiude uguale', () => {
  assert.equal(esito({ sito: 'negozio.example', pagine: ['https://accounts.google.com/o/oauth2/v2/auth', 'https://negozio.example/auth/callback?code=abc'], daSola: true }), 'si');
  assert.equal(esito({ sito: 'negozio.example', pagine: ['https://negozio.example/accedi'], daSola: true }), 'si');
  assert.equal(esito({ sito: 'negozio.example', pagine: ['https://accounts.google.com/gsi/select'], daSola: true }), 'dubbio');
  assert.equal(esito({ sito: 'negozio.example', pagine: ['https://negozio.example/auth/inizio', 'https://idp.example/authorize'], daSola: true }), 'dubbio');
});

test('chiusa dall\'utente dopo il ritorno sul sito: riuscito', () => {
  const pagine = ['https://login.microsoftonline.com/common/oauth2/authorize', 'https://negozio.example/benvenuto'];
  assert.equal(esito({ sito: 'negozio.example', pagine, daSola: false }), 'si');
});

test('YouTube con l\'accesso Google: la pagina d\'accesso è di Google, il ritorno su YouTube vale come ritorno al sito', () => {
  const login = 'https://accounts.google.com/v3/signin/identifier?continue=https%3A%2F%2Fwww.youtube.com%2Fsignin';
  const ritorno = 'https://www.youtube.com/signin?action_handle_signin=true&next=%2F';
  assert.equal(esito({ sito: 'youtube.com', pagine: [login, ritorno, 'https://www.youtube.com/'], daSola: false }), 'si');
  assert.equal(esito({ sito: 'youtube.com', pagine: [login], daSola: false }), 'no');
  assert.equal(esito({ sito: 'youtube.com', pagine: [login], daSola: true }), 'dubbio');
  assert.equal(esito({ sito: 'youtube.com', pagine: [login, ritorno], daSola: true }), 'si');
  // Un altro dominio di Google è lo stesso accesso: il ritorno su google.it da una scheda di YouTube conta.
  assert.equal(esito({ sito: 'youtube.com', pagine: [login, 'https://www.google.it/'], daSola: false }), 'si');
  assert.equal(stessoContenitore('youtube.com', 'google.com'), true);
  assert.equal(stessoContenitore('youtube.com', 'google.blogspot.com'), false);
});

test('un ritorno col rifiuto del consenso non è un accesso, comunque si chiuda', () => {
  const pagine = ['https://accounts.google.com/o/oauth2/v2/auth', 'https://negozio.example/auth/callback?error=access_denied'];
  assert.equal(esito({ sito: 'negozio.example', pagine, daSola: true }), 'no');
  assert.equal(esito({ sito: 'negozio.example', pagine, daSola: false }), 'no');
  assert.equal(esito({ sito: 'negozio.example', pagine: ['https://negozio.example/cb#error=access_denied'], daSola: true }), 'no');
});

test('niente pagine mostrate o niente sito: non riuscito', () => {
  assert.equal(esito({ sito: 'negozio.example', pagine: [], daSola: true }), 'no');
  assert.equal(esito({ sito: 'negozio.example', pagine: ['about:blank'], daSola: true }), 'no');
  assert.equal(esito({ sito: null, pagine: ['https://negozio.example/'], daSola: true }), 'no');
});

test('una sessione nuova è un segno d\'accesso comparso o cambiato; quello che c\'era già, o uno tolto, no', () => {
  assert.equal(nuovoAccesso(['c:sid=ospite'], ['c:sid=ospite']), false);
  assert.equal(nuovoAccesso(['c:sid=ospite'], ['c:sid=sara']), true);
  assert.equal(nuovoAccesso([], ['m:firebase:authUser:x=1a:40']), true);
  assert.equal(nuovoAccesso(['c:sid=ospite', 'c:remember=1'], ['c:sid=ospite']), false);
  assert.equal(nuovoAccesso(undefined, undefined), false);
});

test('la pagina ha reagito se cambia dopo la chiusura, o se era cambiata mentre la finestrella era aperta e poi è ferma', () => {
  // Ferma dall'apertura: nessuna reazione, si ricarica.
  assert.equal(haReagito({ apertura: 'a', chiusura: 'a', adesso: 'a' }), false);
  // Aggiornata da sé dopo la risposta del server.
  assert.equal(haReagito({ apertura: 'a', chiusura: 'a', adesso: 'b' }), true);
  // Aggiornata prima della chiusura (la memoria della pagina, come Firebase).
  assert.equal(haReagito({ apertura: 'a', chiusura: 'b', adesso: 'b' }), true);
  // Una pagina che cambia sempre da sola: reazione solo se ha mandato qualcosa al sito dopo la chiusura.
  assert.equal(haReagito({ apertura: 'a', chiusura: 'b', adesso: 'c' }), false);
  assert.equal(haReagito({ apertura: 'a', chiusura: 'b', adesso: 'c', scritto: true }), true);
  // Apertura non letta (un'altra pagina): vale la chiusura. Testo non letto: nel dubbio si ricarica.
  assert.equal(haReagito({ apertura: null, chiusura: 'a', adesso: 'a' }), false);
  assert.equal(haReagito({ apertura: null, chiusura: 'a', adesso: 'b' }), true);
  assert.equal(haReagito({ apertura: 'a', chiusura: null, adesso: 'b' }), false);
});

test('i cookie che non dicono un accesso sono gli stessi per la proposta e per i contenuti incorporati', () => {
  for (const nome of ['csrftoken', 'XSRF-TOKEN', 'next-auth.csrf-token', '__cf_bm', '__cfruid', '__utma', 'cookieconsent_status', '_ga']) {
    assert.equal(looksLikeLoginCookie({ name: nome, httpOnly: true }), false, nome);
    assert.equal(nomeDiAccesso(nome), false, nome);
  }
  assert.equal(looksLikeLoginCookie({ name: 'sessionid' }), true);
  assert.equal(nomeDiAccesso('sessionid'), true);
});
