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
  const casa = await H.provenienza(['http://192.168.1.5/foto/Mario_in_ospedale.pdf']);
  assert.equal(await raccontato({ testo: 'Mario_in_ospedale.pdf', da: casa }), 'un file', 'della rete di casa nemmeno il sito');
});

// Il nome lo sceglie il sito: cercato alla lettera, «2027.zip» toglieva l'anno da ogni frase.
test('un file fermo che si chiama come un anno o una parola qualunque non storpia i testi', async () => {
  livello('anticipo');
  const noti = [{ nomi: ['2027.zip', '2027-01-02.csv', 'esami', 'non', 'scan 3.pdf'], da: await H.provenienza([SANITA]) }];
  const { nascondi } = await H.riserbo(await D.filtroSicuro(), { noti });
  const frase = 'Gli esami di guida del 2027-01-02 non sono nel 2027, chiedi a scan 35';
  assert.equal(nascondi(frase), frase);
  const sito = 'un file da fascicolosanitario.gov.it';
  assert.equal(nascondi('Aperti 2027.zip e (scan 3)'), `Aperti ${sito} e (${sito})`);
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

// La home manda nello stesso giro schede aperte, avvisi e ciò che Filo aveva già detto: il nome fermo non parte da nessuno.
test('un file fermo non si nomina nelle schede né nei testi, e ciò che Filo ha scritto con altre scelte non torna al modello', async () => {
  livello('anticipo');
  const noti = [
    { nomi: ['Referto_Mario_Rossi.pdf', 'scan_001.pdf'], da: await H.provenienza([SANITA]) },
    { nomi: ['gatto.pdf'], da: await H.provenienza(['https://www.wikipedia.org/gatto.pdf']) },
  ];
  const prima = await H.riserbo(await D.filtroSicuro(), { noti });
  const sito = 'un file da fascicolosanitario.gov.it';
  const chiama = (r, url, title) => r.titolo({ url, title });
  assert.equal(chiama(prima, 'filo://foglio/foglio.html?f=1', 'scan_001.pdf'), sito);
  assert.equal(chiama(prima, 'file:///home/io/Referto_Mario_Rossi.pdf', 'Esito di Mario Rossi'), sito, 'il titolo di un PDF lo scrive chi l\'ha fatto');
  assert.equal(chiama(prima, 'file:///home/io/gatto.pdf', 'Il gatto'), 'Il gatto');
  assert.equal(chiama(prima, 'filo://options/options.html', 'Opzioni'), 'Opzioni');
  assert.equal(prima.nascondi('Aperti Referto_Mario_Rossi.pdf, Referto_Mario_Rossi e gatto.pdf'), `Aperti ${sito}, ${sito} e gatto.pdf`);

  const cache = { message: 'È arrivato il referto di Mario Rossi', suggestions: [], privacy: prima.privacy };
  const uguale = await H.riserbo(await D.filtroSicuro(), { noti, cache });
  assert.equal(uguale.cache, cache);
  assert.equal(uguale.vale(new Date().toISOString()), true);
  livello('sempre');
  const dopo = await H.riserbo(await D.filtroSicuro(), { noti, cache, ora: new Date(Date.now() + 1000) });
  assert.equal(dopo.cache, null);
  assert.equal(dopo.vale(new Date().toISOString()), false);
  assert.equal(dopo.nascondi('gatto.pdf'), 'un file da wikipedia.org');
  assert.equal(chiama(dopo, 'filo://foto/foto.html?f=2', 'IMG_mare.jpg'), 'un file', 'di un file di cui non si sa niente');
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
