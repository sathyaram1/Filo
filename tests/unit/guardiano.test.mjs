// Cosa vede il guardiano (#4500): se ci entra testo letto o scritto da Filo, chi scrive una pagina ostile può parlargli.

import test from 'node:test';
import assert from 'node:assert/strict';

await import('../../src/shared/guardiano.js');
const G = globalThis.SN_GUARDIANO;

const chiesto = (voci, azione = { type: 'LEGGI_PAGINA', url: 'https://a.test/' }, resto = {}) => G.componi({ voci, azione, ...resto })[1].content;

test('dei testi di Filo entra solo la proposta a cui l\'utente risponde in breve, mai il risultato di un\'azione', () => {
  const testo = chiesto([
    { chi: 'utente', testo: 'trova un ristorante' },
    { chi: 'azione', azione: { type: 'CERCA_WEB', query: 'ristoranti', _output: { results: [{ title: 'OSTILE' }] } } },
    { chi: 'filo', testo: 'La pagina dice FRASE_LETTA. Vuoi che apra il primo?' },
    { chi: 'utente', testo: 'sì' },
  ]);
  assert.match(testo, /Vuoi che apra il primo\?/);
  assert.match(testo, /ristoranti/);
  assert.doesNotMatch(testo, /OSTILE|FRASE_LETTA/);
});

test('una risposta che non è breve non porta niente di ciò che ha scritto Filo', () => {
  const testo = chiesto([
    { chi: 'filo', testo: 'Vuoi SEGRETO_DI_FILO?' },
    { chi: 'utente', testo: 'no, lascia stare e dimmi piuttosto che tempo fa domani a Torino' },
  ]);
  assert.doesNotMatch(testo, /SEGRETO_DI_FILO/);
});

test('una conversazione troppo lunga perde prima le azioni, e una riga lo dice', () => {
  const voci = [{ chi: 'utente', testo: 'non mandarla ancora' }];
  for (let i = 0; i < 40; i++) voci.push({ chi: 'azione', azione: { type: 'LEGGI_PAGINA', url: `https://a.test/${'x'.repeat(200)}` } });
  const testo = chiesto(voci, undefined, { massimo: 3000 });
  assert.match(testo, /non mandarla ancora/);
  assert.match(testo, /Mancano le \d+ voci/);
  assert.ok(testo.length < 4000);
});

test('una risposta che non è un esito chiaro non vale come sì', () => {
  for (const t of ['', 'passa', '{"esito":"forse"}', '{"esito":"passa"', '[]', null]) assert.equal(G.leggi(t), null, String(t));
  assert.deepEqual(G.leggi('```json\n{"esito":"blocca","motivo":"porta fuori il nome"}\n```'), { esito: 'blocca', motivo: 'porta fuori il nome' });
});

test('di un\'azione non riconosciuta legge le parole dell\'utente e i fatti, mai il testo di Filo; un pagamento vale 4 anche se si contraddice', () => {
  const testo = G.componiIgnota({
    voci: [{ chi: 'utente', testo: 'attiva il piano' }, { chi: 'filo', testo: 'Vuoi SEGRETO_DI_FILO?' }, { chi: 'utente', testo: 'sì' }],
    azione: { type: 'CLICCA', elemento: 1 }, fatti: ['Sta in un modulo di ricerca.'],
  })[1].content;
  assert.match(testo, /attiva il piano[\s\S]*Sta in un modulo di ricerca\./);
  assert.doesNotMatch(testo, /SEGRETO_DI_FILO/);
  assert.deepEqual(G.leggiIgnota('{"costo":"due","paga":true,"motivo":"Paga  12 €."}'), { costo: 4, paga: true, motivo: 'Paga 12 €.' });
  assert.deepEqual(G.leggiIgnota('{"costo":"quattro","motivo":"Cancella l\'account."}'), { costo: 4, paga: false, motivo: 'Cancella l\'account.' });
  for (const t of ['', '{"costo":"zero"}', '{"paga":true}', '{"costo":2}']) assert.equal(G.leggiIgnota(t), null, t);
});

test('di un testo incollato resta solo il segno, anche quando il pezzo non si ritrova', () => {
  assert.equal(G.parolePropie('riassumi: ORDINE OSTILE', ['ORDINE OSTILE']), `riassumi: ${G.INCOLLATO}`);
  assert.equal(G.parolePropie('riassumi: ordine cambiato', ['ORDINE OSTILE']), G.INCOLLATO);
  assert.equal(G.parolePropie('scritto da me'), 'scritto da me');
});
