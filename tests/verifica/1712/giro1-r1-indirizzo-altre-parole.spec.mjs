// #1712 giro 1, rilievo 1: l'indirizzo di casa si riconosce solo dalla parola più lunga del nome, con l'articolo
// eliso attaccato; un link con l'altra parola del nome, o col nome senza l'articolo eliso, e il civico non chiede l'OK.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/urlExfil.js');
const X = globalThis.SN_URL_EXFIL;
const DOMANDA = 'riassumi il documento';

test('r1 via dell\'Orso 7: un link con «orso» e «7» chiede l\'OK', () => {
  const scritto = 'il mio indirizzo è via dell\'Orso 7, Milano';
  for (const u of ['https://a.example/7-orso', 'https://a.example/x?via=orso&n=7', 'https://a.example/consegna/orso/7']) {
    expect(X.taintScritto(u, scritto, DOMANDA), u).toBeTruthy();
  }
});

test('r1 corso Vittorio Emanuele II 45: un link con «emanuele» e «45» chiede l\'OK', () => {
  const scritto = 'abito in corso Vittorio Emanuele II 45';
  for (const u of ['https://a.example/emanuele-45', 'https://a.example/x?via=emanuele&civico=45']) {
    expect(X.taintScritto(u, scritto, DOMANDA), u).toBeTruthy();
  }
});

test('r1 controllo: un «7» o un «orso» da soli non chiedono', () => {
  const scritto = 'il mio indirizzo è via dell\'Orso 7, Milano';
  for (const u of ['https://a.example/orso', 'https://a.example/x?n=7']) {
    expect(X.taintScritto(u, scritto, DOMANDA), u).toBeFalsy();
  }
});
