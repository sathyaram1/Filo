// #1563.9: da dove si contano le pagine in testa a un messaggio lo dice un conto solo. Quello che la chat manda davvero
// al modello e le fonti delle righe del diario devono coincidere, anche dopo giorni di silenzio e a Filo riaperto.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
for (const f of ['capabilities', 'constants', 'contenutoEsterno', 'chatArchive', 'filoEventi', 'filoAccaduti', 'filoApp', 'filoContesto', 'filoTrattoVivo',
  'filoCompattazione', 'cambi', 'actionLevels', 'autonomia', 'quaderno', 'urlNav']) require(`../../src/shared/${f}.js`);
globalThis.SN_CONST = { ...globalThis.SN_CONST, STORAGE_KEYS: { ...globalThis.SN_CONST.STORAGE_KEYS, FILO_CHATS: 'filo_chats' } };
globalThis.chrome = { storage: { local: { async get(k) { return { [k]: undefined }; }, async set() {}, async remove() {} } } };
// Nessun sito delicato: senza la regola il titolo non entrerebbe mai.
globalThis.SN_DELICATE = { filtro: async () => () => false };

const { creaFilo } = require('../../src/main/services/ilFilo.js');
require('../../src/main/services/filoChats.js');
const Contesto = require('../../src/main/services/contestoFilo.js');
const Comp = require('../../src/main/services/compattazioneFilo.js');
const FC = globalThis.SN_FILO_CONTESTO;
const Chats = globalThis.SN_FILO_CHATS;

const MIN = 60000;
const ORA_MS = 60 * MIN;
const GIORNO = 24 * ORA_MS;
const TETTI = { giorni: 3, token: 100000, soglia: 70000, cache: '1h' };
const PASSO = FC.passoTaglio(TETTI.giorni);
const iso = (t) => new Date(t).toISOString();
const cartelle = [];
after(() => { for (const c of cartelle) togliCartella(c); });

// Chi compatta scrive una riga del diario per ogni messaggio dell'utente, col suo testo.
function azzera() {
  const cartella = cartellaTemporanea('in-testa-');
  cartelle.push(cartella);
  globalThis.SN_IL_FILO = creaFilo({ cartella });
  riapri();
  Comp.azzera();
  Comp.imposta({
    cartella: () => join(cartella, 'filo'),
    livello: async () => ({ livello: 'default' }),
    applicaMemoria: async () => true,
    chiama: async ({ messages }) => JSON.stringify({
      ore: [...messages[1].content.matchAll(/^\[(\d+)\] \[[^\]]*\] Utente: (.*)$/gm)].map((m) => ({ testo: `10:00 ${m[2]}`, righe: [Number(m[1])] })),
      memorie: [],
    }),
  });
}
// Filo chiuso e riaperto: quello che era già scritto in testa ai messaggi stava solo in memoria.
function riapri() { Contesto.dimentica(null); Contesto.azzeraAncore(); }

const visita = (nome, t) => globalThis.SN_IL_FILO.registraVisita({ url: `https://${nome}.example/`, titolo: `Pagina ${nome}`, ts: iso(t) }, { incognito: false });
const togli = (v) => globalThis.SN_IL_FILO.cancellaVisite([{ ts: v.ts, url: v.url }], { incognito: false });
const compatta = (ora) => Comp.compatta({ incognito: false, ora, tetti: TETTI, forza: true });
const componi = (ora, testo = null) => Contesto.componi({ chatId: 'ab12', userMessage: testo, storia: [], tetti: TETTI, osserva: () => '', incognito: false, ora });
const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join(''));
// Un turno intero: la domanda entra nel filo, parte, e la risposta la segue. Ritorna la domanda com'è partita.
async function turno(testo, t) {
  await Chats.append('ab12', { role: 'user', text: testo, ts: iso(t) });
  const domanda = testoDi((await componi(t + 200, testo)).domanda({}));
  await Chats.append('ab12', { role: 'filo', text: `Risposta a ${testo}.`, ts: iso(t + 1000) });
  return domanda;
}
const riga = async (testo) => (await Comp.righe(false)).ore.find((r) => r.testo.includes(testo));

async function dopoGiorniDiSilenzio({ riaperto }) {
  azzera();
  const m = Date.now() - 5 * ORA_MS;
  const taglio = FC.taglio(m, TETTI.giorni);
  await turno('parlato dei gatti', m - 9 * GIORNO - 5 * ORA_MS);
  await turno('parlato dei cani', m - 9 * GIORNO);
  await compatta(m - 9 * GIORNO + MIN);
  assert.ok(await riga('gatti'));
  assert.ok(!(await riga('cani')), 'il messaggio prima del silenzio deve restare grezzo, o la prova non prova niente');
  const pagine = {
    antica: await visita('antica', m - 7 * GIORNO),
    appenafuori: await visita('appenafuori', taglio - MIN),
    appenadentro: await visita('appenadentro', taglio + MIN),
    vicina: await visita('vicina', m - 10 * MIN),
  };
  const domanda = await turno('che si mangia stasera?', m);
  const lette = Object.keys(pagine).filter((n) => domanda.includes(`Pagina ${n}`));
  assert.deepEqual(lette, ['appenadentro', 'vicina']);
  if (riaperto) riapri();
  await compatta(m + 4 * ORA_MS);
  const cena = await riga('che si mangia');
  assert.deepEqual(Object.keys(pagine).filter((n) => cena.fonti.includes(pagine[n].id)), lette);
  assert.ok((await riga('cani')).fonti.every((f) => f.includes('|')), 'la riga di prima del silenzio non ha letto nessuna pagina');
  // Cancellare una pagina che nessuno ha letto non tocca il diario; una letta porta via la sua riga e basta.
  await togli(pagine.antica);
  await togli(pagine.appenafuori);
  assert.match(await Comp.sezione(false), /che si mangia/);
  await togli(pagine.appenadentro);
  const sezione = await Comp.sezione(false);
  assert.doesNotMatch(sezione, /che si mangia/);
  assert.match(sezione, /parlato dei cani/);
  assert.match(sezione, /parlato dei gatti/);
}
test('dopo giorni di silenzio la riga del diario porta le pagine che il messaggio aveva davanti, e solo quelle', () => dopoGiorniDiSilenzio({ riaperto: false }));
test('lo stesso con Filo riaperto prima di compattare: le pagine della riga sono quelle con cui il messaggio era partito', () => dopoGiorniDiSilenzio({ riaperto: true }));

test('una pagina letta tre giorni fa a Filo riaperto non torna alla chat, ma la riga del diario nata da lei la porta ancora', async () => {
  azzera();
  // Tre giorni dopo, il limite cade fra la pagina e il messaggio.
  const g = Math.floor((Date.now() - 4 * GIORNO) / PASSO) * PASSO;
  await turno('parlato dei gatti', g - 9 * GIORNO - 5 * ORA_MS);
  await turno('parlato dei cani', g - 9 * GIORNO);
  await compatta(g - 9 * GIORNO + MIN);
  const antica = await visita('antica', g - 5 * GIORNO);
  const vicina = await visita('vicina', g - 5 * MIN);
  const partita = await turno('che si mangia stasera?', g + 5 * MIN);
  assert.match(partita, /Pagina vicina/);
  const ora = g + 3 * GIORNO - ORA_MS;
  assert.equal(FC.taglio(ora, TETTI.giorni), g);
  riapri();
  const { messaggi } = await componi(ora);
  const tornata = testoDi(messaggi.find((x) => testoDi(x).includes('che si mangia')));
  assert.match(tornata, /Pagina vicina/, 'la pagina letta non è più davanti al suo messaggio');
  assert.doesNotMatch(tornata, /Pagina antica/);
  await compatta(ora);
  const { fonti } = await riga('che si mangia');
  assert.ok(fonti.includes(vicina.id) && !fonti.includes(antica.id));
});
