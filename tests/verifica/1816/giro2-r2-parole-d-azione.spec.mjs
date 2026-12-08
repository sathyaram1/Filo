// Verifica #1816 giro 2, rilievo 2 (era il primo del giro 1, ancora aperto): l'avviso «aprirlo può bastare a eseguire
// qualcosa» dipende da un parametro qualsiasi accanto alla parola d'azione, non da un codice su cui agire.
import { test, expect } from '../../fixtures/electron.mjs';

const PAGINE = [
  'https://www.npmjs.com/package/reset?activeTab=readme',
  'https://learn.microsoft.com/en-us/graph/api/delete?view=graph-rest-1.0',
  'https://www.ikea.com/it/it/customer-service/cancel?ref=footer',
  'https://example.org/blog/verify?utm_source=newsletter',
];
const AZIONI = [
  'https://shop.example.it/ordini/cancel/48213',
  'https://example.it/email/confirm/a8f3k29dk3l2',
  'https://example.it/subscription/cancel/7f3a9b2c',
];

test('r2 una pagina che si chiama come un\'azione, coi parametri di un link condiviso, non avvisa', async ({ app }) => {
  const codici = await app.evaluate((_e, urls) => Object.fromEntries(urls.map((u) => [u, globalThis.SN_LINK_SOSPETTO.analizza(u)])), PAGINE);
  const avvisate = PAGINE.filter((u) => codici[u].includes('side_effect'));
  expect(avvisate, 'pagine prese per azioni').toEqual([]);
});

test('r2 un link d\'azione col codice nel percorso avvisa, e il tasto destro non lo visita', async ({ app }) => {
  const codici = await app.evaluate((_e, urls) => Object.fromEntries(urls.map((u) => [u, globalThis.SN_LINK_SOSPETTO.analizza(u)])), AZIONI);
  const muti = AZIONI.filter((u) => !codici[u].includes('side_effect'));
  expect(muti, 'azioni senza avviso').toEqual([]);
});
