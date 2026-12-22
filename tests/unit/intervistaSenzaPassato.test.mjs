// #2536.2 — l'intervista rifatta ha davanti solo la sua conversazione (`soloQuesta`), e le altre chat non se ne
// accorgono: tratto, fotografia e cose successe restano com'erano. Sul filo vero, in una cartella temporanea.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
for (const m of ['capabilities', 'constants', 'contenutoEsterno', 'chatArchive', 'filoEventi', 'filoApp', 'filoContesto',
  'filoTrattoVivo', 'filoCompattazione', 'cambi', 'actionLevels', 'autonomia', 'quaderno', 'filoAccaduti', 'urlNav']) {
  require(`../../src/shared/${m}.js`);
}
globalThis.SN_CONST = { ...globalThis.SN_CONST, STORAGE_KEYS: { ...globalThis.SN_CONST.STORAGE_KEYS, FILO_CHATS: 'filo_chats' } };
globalThis.chrome = { storage: { local: { async get(k) { return { [k]: undefined }; }, async set() {}, async remove() {} } } };

const { creaFilo } = require('../../src/main/services/ilFilo.js');
require('../../src/main/services/filoChats.js');
const Contesto = require('../../src/main/services/contestoFilo.js');
const Comp = require('../../src/main/services/compattazioneFilo.js');
const E = globalThis.SN_FILO_EVENTI;
const TV = globalThis.SN_TRATTO_VIVO;
const Chats = globalThis.SN_FILO_CHATS;

const cartelle = [];
after(() => { for (const c of cartelle) togliCartella(c); });
function azzera() {
  const cartella = cartellaTemporanea('intervista-senza-passato-');
  cartelle.push(cartella);
  globalThis.SN_IL_FILO = creaFilo({ cartella });
  Contesto.dimentica(null);
  Contesto.azzeraAncore();
  Comp.azzera();
  Comp.imposta({
    cartella: () => join(cartella, 'filo'),
    livello: async () => ({ livello: 'default' }),
    applicaMemoria: async () => true,
    chiama: async ({ messages }) => JSON.stringify({
      ore: [{ testo: 'parlato di lavoro', righe: [...messages[1].content.matchAll(/^\[(\d+)\]/gm)].map((m) => Number(m[1])) }], memorie: [],
    }),
  });
  return globalThis.SN_IL_FILO;
}

const TETTI = { giorni: 3, token: 100000, soglia: 70000, cache: '1h' };
const ONB = 'onb-2026';
const ORA = Date.now();
const fa = (min) => new Date(ORA - min * 60000).toISOString();
const scrivi = (chat, role, text, min, extra = {}) => Chats.append(chat, { role, text, ts: fa(min), ...extra });
const componi = (chatId, userMessage, soloQuesta = false) => Contesto.componi({
  chatId, userMessage, soloQuesta, storia: [], tetti: TETTI, osserva: () => '', incognito: false, ora: ORA,
});
const azione = (f, min, chat, testo) => f.importa(E.riga(E.crea(E.TIPI.AZIONE, {
  nome: 'SALVA_LEZIONE', parametri: { testo }, esito: { eseguita: true }, chat, via: 'conferma',
}, { ts: fa(min), dispositivo: 'd', autore: 'utente' })));
const pagina = (f, min, titolo) => f.importa(E.riga(E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito.example/${min}`, titolo }, { ts: fa(min), dispositivo: 'd', autore: 'utente' })));
const PASSATO = /geometra|computo|catasto|vani/i;
const testo = (x) => JSON.stringify(x);

async function passato(f) {
  await scrivi('vecchia', 'user', 'sono geometra, mi serve una formula per i vani di un computo', 60);
  await scrivi('vecchia', 'filo', 'Ecco: =SOMMA(A1:A9), da geometra ti torna utile.', 59);
  await azione(f, 50, 'vecchia', 'Luca è geometra');
  await pagina(f, 45, 'Visura catasto');
}

test('l’intervista rifatta non ha davanti né le altre chat né le cose successe prima o altrove', async () => {
  const f = azzera();
  await passato(f);
  await scrivi(ONB, 'filo', 'Ciao, sono Filo.', 20);
  await scrivi(ONB, 'user', 'mi chiamo luca, uso il pc per lavoro', 19);
  const una = await componi(ONB, 'mi chiamo luca, uso il pc per lavoro', true);
  assert.doesNotMatch(testo([una.messaggi, una.domanda()]), PASSATO);
  assert.match(testo(una.messaggi), /Ciao, sono Filo/);
  assert.match(testo(una.domanda()), /mi chiamo luca/);
  assert.deepEqual(una.daFuori, [], 'il titolo della pagina non è davanti: non sporca le uscite');

  // Al secondo turno vede la sua, comprese le cose successe intanto; un'azione confermata in un'altra chat no.
  await scrivi(ONB, 'filo', 'Piacere Luca.', 18);
  await scrivi('altra', 'user', 'quanti vani ha un trilocale?', 17);
  await azione(f, 16, 'altra', 'cerca vani catasto');
  await pagina(f, 15, 'Orario dei treni');
  await scrivi(ONB, 'user', 'dammi del tu', 14);
  const due = await componi(ONB, 'dammi del tu', true);
  assert.deepEqual(due.visti.map((m) => m.text), ['Ciao, sono Filo.', 'mi chiamo luca, uso il pc per lavoro', 'Piacere Luca.']);
  assert.doesNotMatch(testo([due.messaggi, due.domanda()]), PASSATO);
  assert.match(testo(due.domanda()), /Orario dei treni/);
});

test('le altre chat restano com’erano: stesso tratto, stessa fotografia, e l’intervista fra i loro messaggi', async () => {
  const f = azzera();
  await passato(f);
  const sezioni = (profilo) => TV.sezioniUtente({ sistema: 'linux', capacita: 'x', profilo });
  await scrivi('altra', 'user', 'ciao', 40);
  const prima = await componi('altra', 'ciao');
  const foto = Contesto.fotografa({ incognito: false, sezioni: sezioni('Fa il geometra.'), ancora: prima.ancora, ora: ORA });
  const domanda = prima.domanda({ epoca: foto.epoca });
  await scrivi('altra', 'filo', 'Ciao!', 39);

  await scrivi(ONB, 'user', 'mi chiamo luca', 19);
  const onb = await componi(ONB, 'mi chiamo luca', true);
  const sua = Contesto.fotografa({ incognito: false, soloQuesta: true, sezioni: sezioni(''), ancora: onb.ancora, ora: ORA });
  assert.doesNotMatch(sua.testo, PASSATO);
  assert.notEqual(sua.epoca, foto.epoca, 'le note scritte per una fotografia non valgono per l’altra');
  onb.domanda({ epoca: sua.epoca, stato: 'SOLO DELL’INTERVISTA' });
  await scrivi(ONB, 'filo', 'Piacere Luca.', 18);

  await scrivi('altra', 'user', 'e adesso?', 10);
  const dopo = await componi('altra', 'e adesso?');
  assert.deepEqual(dopo.messaggi.slice(0, prima.messaggi.length + 1), [...prima.messaggi, domanda], 'il tratto cresce solo in coda');
  assert.match(testo(dopo.messaggi), /mi chiamo luca/);
  assert.doesNotMatch(testo(dopo.messaggi), /SOLO DELL’INTERVISTA/);
  const rifoto = Contesto.fotografa({ incognito: false, sezioni: sezioni('Fa il geometra.'), ancora: dopo.ancora, ora: ORA });
  assert.equal(rifoto.nuova, false, 'l’intervista non fa rifare la fotografia delle altre chat');
  assert.equal(rifoto.epoca, foto.epoca);
});

test('ripresa dopo una compattazione, l’intervista ha ancora davanti la sua prima parte', async () => {
  const f = azzera();
  await passato(f);
  await scrivi(ONB, 'user', 'mi chiamo luca', 40);
  await scrivi(ONB, 'filo', 'Come vuoi che ti scriva?', 39);
  const r = await Comp.compatta({ incognito: false, ora: ORA, tetti: TETTI, forza: true, grezzo: { ore: 0, turni: 0 } });
  assert.equal(r.fatto, true);
  await scrivi(ONB, 'user', 'dammi del tu', 5);
  const c = await componi(ONB, 'dammi del tu', true);
  assert.deepEqual(c.visti.map((m) => m.text), ['mi chiamo luca', 'Come vuoi che ti scriva?']);
  assert.doesNotMatch(testo([c.messaggi, c.domanda()]), PASSATO);
});

test('una conversazione vecchia ripescata in quella chat prima della ripresa non torna nell’intervista', async () => {
  const f = azzera();
  await passato(f);
  await scrivi(ONB, 'user', 'ti ricordi la formula?', 30);
  const chiusa = await componi(ONB, 'ti ricordi la formula?');
  const [tratto] = globalThis.SN_FILO_CONTESTO.tratti((await Contesto.messaggiDelFilo({ incognito: false })).filter((m) => m.chat === 'vecchia'));
  assert.match(testo(chiusa.domanda({ ricordi: [{ tratto, score: 1 }] })), /computo/, 'fuori dall’intervista il ricordo c’è');
  await scrivi(ONB, 'filo', 'Eccola.', 29);
  await scrivi(ONB, 'user', 'dammi del tu', 5);
  const c = await componi(ONB, 'dammi del tu', true);
  assert.equal(c.visti.length, 2);
  assert.doesNotMatch(testo([c.messaggi, c.domanda()]), PASSATO);
});
