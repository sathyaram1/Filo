// Verifica #1816 giro 4, rilievo 3: un link d'azione con un numero corto, un indirizzo email o un codice con punti o «=»
// passa pulito, e col menu aperto Filo lo visita da solo per l'anteprima; su main avvisava e non lo visitava.
import { test, expect } from '../../fixtures/electron.mjs';

const AZIONI = [
  'https://forum.example.com/posts/42/delete',
  'https://shop.example.com/cart/remove?id=12',
  'https://app.example.com/newsletter/confirm?id=55&email=mario%40example.com',
  'https://app.example.com/email/verify?t=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.SflKxwRJSMeKKF2QT4fw',
  'https://app.example.com/confirm?code=QWxhZGRpbjpvcGVuIHNlc2FtZQ%3D%3D',
];

test('r3 un link d’azione col suo codice avvisa e il menu non lo visita', async ({ app }) => {
  const esiti = await app.evaluate((_electron, urls) => {
    const LS = globalThis.SN_LINK_SOSPETTO;
    return Object.fromEntries(urls.map((u) => [u, LS.analizza(u)]));
  }, AZIONI);
  const muti = AZIONI.filter((u) => !esiti[u].includes('side_effect'));
  expect(muti, `link d'azione senza avviso: ${JSON.stringify(esiti)}`).toEqual([]);
});
