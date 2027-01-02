// #1589.9 — la home si scrive da sola: delle pagine salvate e dei file scaricati dove il livello di privacy chiede prima
// al modello arriva al più il nome del sito. Filtro vero, livelli di adesso, provenienza riletta dal disco.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['urlNav', 'pagineDelicate', 'chatArchive']) require(`../../src/shared/${m}.js`);
let impostazioni = {};
globalThis.SN_STORAGE = { getRaw: async (_k, d) => d, setRaw: async () => {}, getSettings: async () => impostazioni };
const D = require('../../src/main/services/pagineDelicate.js');
const H = require('../../src/main/services/homeRiservata.js');

const SANITA = 'https://www.fascicolosanitario.gov.it/it/referti/rossi';
const livello = (l) => { impostazioni = { security: { privacy: { livello: l } } }; };
// Il ricordo di un file come torna dalla conversazione salvata, letto coi livelli di adesso.
async function raccontato(evento) {
  const letto = globalThis.SN_CHAT_ARCHIVE.toStoredMessage({ role: 'filo', text: 'x', spontaneo: true, motivi: [{ tipo: 'download', ...evento }] });
  return H.testoDelDownload(letto.motivi[0], await D.filtroSicuro());
}

test('un referto scaricato da una pagina di sanità si racconta col solo sito, anche se il file sta altrove', async () => {
  livello('anticipo');
  const da = await H.provenienza([SANITA, '', 'https://cdn.example.com/f/1', 'https://cdn.example.com/f/1']);
  assert.ok(!JSON.stringify(da).includes('rossi'), 'dell\'indirizzo resta il sito');
  assert.equal(await raccontato({ testo: 'Referto_Mario_Rossi.pdf', da }), 'un file da fascicolosanitario.gov.it');
  const altro = await H.provenienza(['https://www.wikipedia.org/wiki/Gatto', 'https://www.wikipedia.org/gatto.pdf']);
  assert.equal(await raccontato({ testo: 'gatto.pdf', da: altro }), 'gatto.pdf');
});

test('un livello cambiato dopo lo scaricamento vale dal messaggio seguente; senza provenienza «Chiedi sempre» tace il nome', async () => {
  livello('anticipo');
  const da = await H.provenienza(['https://www.wikipedia.org/gatto.pdf']);
  livello('sempre');
  assert.equal(await raccontato({ testo: 'gatto.pdf', da }), 'un file da wikipedia.org');
  assert.equal(await raccontato({ testo: 'gatto.pdf' }), 'un file');
  livello('anticipo');
  assert.equal(await raccontato({ testo: 'gatto.pdf', da }), 'gatto.pdf');
  assert.equal(await raccontato({ testo: 'gatto.pdf' }), 'gatto.pdf');
});

test('molti file insieme: si tace il nome solo di quelli che vengono da dove Filo chiede', async () => {
  livello('anticipo');
  const referto = { testo: 'Referto.pdf', da: await H.provenienza([SANITA]) };
  const gatto = { testo: 'gatto.pdf', da: await H.provenienza(['https://www.wikipedia.org/gatto.pdf']) };
  assert.equal(await raccontato({ testo: '', file: [referto, gatto], n: 9 }), 'un file da fascicolosanitario.gov.it, gatto.pdf e altri 7 file (9 in tutto)');
});

test('delle pagine salvate: titolo e indirizzo dove parte tutto, il sito dove chiede, niente della rete di casa', async () => {
  livello('anticipo');
  const salvate = [
    { title: 'Referto di Mario Rossi', url: SANITA },
    { title: 'Gatto', url: 'https://it.wikipedia.org/wiki/Gatto' },
    { title: 'Router', url: 'http://192.168.1.1/admin' },
  ];
  const gatto = { titolo: 'Gatto', url: 'https://it.wikipedia.org/wiki/Gatto' };
  assert.deepEqual(await H.pagineSalvate(salvate, await D.filtroSicuro()), [{ sito: 'fascicolosanitario.gov.it' }, gatto]);
  livello('sempre');
  assert.deepEqual(await H.pagineSalvate(salvate, await D.filtroSicuro()), [{ sito: 'fascicolosanitario.gov.it' }, { sito: 'it.wikipedia.org' }]);
});
