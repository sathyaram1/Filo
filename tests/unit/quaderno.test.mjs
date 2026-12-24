// #872 — il quaderno delle memorie: ogni riga sa da quali eventi del filo è nata, una riga tolta resta nascosta e non
// torna dallo stesso tratto, una corretta vale subito. Dalla fase 6 (#1565) una memoria scritta da Filo è subito una riga.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(root, 'src', 'shared', 'constants.js'));
require(join(root, 'src', 'shared', 'quaderno.js'));
require(join(root, 'src', 'shared', 'memorie.js'));
require(join(root, 'src', 'shared', 'filoMemory.js'));
require(join(root, 'src', 'shared', 'filoEventi.js'));

const Q = globalThis.SN_QUADERNO;
const M = globalThis.SN_FILO_MEMORY;
const E = globalThis.SN_FILO_EVENTI;

function disco() {
  const store = {};
  globalThis.chrome = {
    storage: {
      local: {
        async get(key) { return { [key]: store[key] === undefined ? undefined : JSON.parse(JSON.stringify(store[key])) }; },
        async set(obj) { for (const [k, v] of Object.entries(obj)) store[k] = JSON.parse(JSON.stringify(v)); },
      },
    },
  };
  return store;
}

const righe = async (modulo) => ((await M.quaderno()).moduli.find((m) => m.nome === modulo) || { righe: [] }).righe;

test('il filo dice dove sta un messaggio dal suo evento, anche dopo una fusione, e smette quando la chat se ne va', () => {
  const st = E.nuovoStato();
  const a = E.crea(E.TIPI.CHAT_APERTA, { chat: 'c1' }, { dispositivo: 'd', ts: '2026-10-01T10:00:00.000Z' });
  const u = E.crea(E.TIPI.MESSAGGIO, { chat: 'c1', msg: { role: 'user', text: 'Sono vegetariano' } }, { dispositivo: 'd', ts: '2026-10-01T10:00:01.000Z' });
  const f1 = E.crea(E.TIPI.MESSAGGIO, { chat: 'c1', msg: { role: 'filo', text: 'Ciao', spontaneo: true } }, { dispositivo: 'd', autore: 'filo', ts: '2026-10-01T10:00:02.000Z' });
  const f2 = E.crea(E.TIPI.MESSAGGIO, { chat: 'c1', msg: { role: 'filo', text: 'Ciao, e il timer è finito', spontaneo: true, fonde: true } }, { dispositivo: 'd', autore: 'filo', ts: '2026-10-01T10:05:00.000Z' });
  for (const ev of [a, u, f1, f2]) E.applica(st, ev);
  assert.deepEqual(E.dove(st, u.id), { tipo: 'messaggio', chat: 'c1', i: 0, ts: '2026-10-01T10:00:01.000Z', role: 'user', app: null });
  assert.equal(E.dove(st, f1.id).i, 1);
  assert.equal(E.dove(st, f2.id).i, 1, 'il messaggio fuso si ritrova da tutti e due gli eventi');
  const copia = E.copiaChat(st.chat.get('c1'), { ids: true });
  assert.deepEqual(copia.eids, [u.id, f2.id]);
  assert.equal(E.copiaChat(st.chat.get('c1'))._ids, undefined, 'senza chiederli gli id non escono');
  E.applica(st, E.crea(E.TIPI.CANCELLAZIONE, { chat: 'c1' }, { dispositivo: 'd' }));
  assert.equal(E.dove(st, u.id), null);
  assert.equal(E.dove(st, 'inesistente'), null);
});

test('una memoria scritta da Filo è subito una riga del suo modulo, con le fonti e la data in cui è nata', async () => {
  disco();
  await M.setMemory({ PROFILO: 'Si chiama Marta', PREFERENZE: '' });
  const w = await M.scriviLezione('L’utente è vegetariano.', { fonti: ['ev-u1', 'ev-f1'] });
  assert.equal(w.scritta, true);
  assert.equal(w.riga.modulo, 'PREFERENZE', 'senza argomento è una preferenza: come comportarsi con lui');
  assert.deepEqual(await M.getMemory(), { PROFILO: 'Si chiama Marta', PREFERENZE: 'L’utente è vegetariano.' });
  const [pref] = await righe('PREFERENZE');
  assert.deepEqual(pref.fonti, ['ev-u1', 'ev-f1']);
  assert.equal(pref.nata, w.riga.ts);
  assert.equal((await M.quaderno()).lezioni, undefined, 'non c’è più un gruppo di lezioni da riordinare');
  const [marta] = await righe('PROFILO');
  assert.deepEqual(marta.fonti, [], 'una riga di prima del quaderno si vede, senza fonti');
  const doppia = await M.scriviLezione('l’utente è vegetariano.', { fonti: ['ev-u9'] });
  assert.equal(doppia.scritta, false);
  assert.equal(doppia.gia, true, 'una cosa che la memoria dice già non si scrive due volte');
});

test('una riga corretta prende il posto della vecchia e tiene le fonti; una correzione con a capo non passa', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  await M.scriviLezione('È vegetariano', { fonti: ['ev-u1'] });
  assert.equal(await M.editLine({ modulo: 'PREFERENZE', riga: 'È vegetariano' }, 'È vegano'), true);
  assert.equal((await M.getMemory()).PREFERENZE, 'È vegano', 'il prompt del messaggio dopo la legge da qui');
  const [riga] = await righe('PREFERENZE');
  assert.deepEqual(riga.fonti, ['ev-u1']);
  assert.ok(riga.corretta);
  assert.equal(await M.editLine({ modulo: 'PREFERENZE', riga: 'È vegano' }, 'a\nb'), false);
});

test('una memoria della compattazione entra con le sue fonti e non rimette una riga tolta dallo stesso tratto (#1563.3)', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const w = await M.scriviLezione('Ha due gatti, Miso e Pepe.', { fonti: ['ev-u1', 'ev-f1'] });
  assert.ok(await M.hideLine({ lezione: { ts: w.riga.ts, text: w.riga.text } }));
  // Proposta da un tratto sospetto: le fonti portano anche la lettura, il controllo guarda i messaggi che la dicono.
  assert.deepEqual(await M.scriviLezione('Ha due gatti, Miso e Pepe.', { fonti: ['ev-letta', 'ev-u1'], origine: ['ev-u1'] }), { scritta: false, riga: null });
  // Senza messaggi citati decide il testo simile.
  assert.equal((await M.scriviLezione('Ha due gatti, Miso e Pepe.', { fonti: ['ev-u1', 'ev-f1', 'ev-u2'], origine: [] })).scritta, false);
  assert.equal((await M.getMemory()).PREFERENZE, '');
  const si = await M.scriviLezione('Le piace cucinare.', { fonti: ['ev-letta', 'ev-u3'], origine: ['ev-u3'] });
  assert.equal(si.scritta, true);
  assert.deepEqual(si.riga.fonti, ['ev-letta', 'ev-u3'], 'la riga tiene il punto del filo da cui viene');
  // Un messaggio nuovo che la ridice la riporta.
  assert.equal((await M.scriviLezione('Ha due gatti, Miso e Pepe.', { fonti: ['ev-u7'], origine: ['ev-u7'] })).scritta, true);
});

test('una riga tolta resta fra le nascoste, non torna dallo stesso tratto, torna se il filo la ridice', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  await M.scriviLezione('È vegetariano', { fonti: ['ev-u1', 'ev-f1'] });
  await M.scriviLezione('Ama il mare', { fonti: ['ev-u2'] });
  const id = await M.hideLine({ modulo: 'PREFERENZE', riga: 'È vegetariano' });
  assert.ok(id);
  assert.equal((await M.getMemory()).PREFERENZE, 'Ama il mare');
  const q = await M.quaderno();
  assert.equal(q.nascoste.length, 1);
  assert.deepEqual(q.nascoste[0].fonti, ['ev-u1', 'ev-f1']);
  // Lo stesso scambio, riscritto con parole sue, non entra.
  assert.equal((await M.scriviLezione('Vegetariano convinto', { fonti: ['ev-u1'] })).scritta, false);
  // Un messaggio nuovo che la ridice la riporta.
  assert.equal((await M.scriviLezione('L’utente è vegetariano.', { fonti: ['ev-u7'] })).scritta, true);
  // Rimessa: torna nel modulo con le sue fonti.
  assert.equal(await M.restoreHidden(id), true);
  assert.ok((await M.getMemory()).PREFERENZE.split('\n').includes('È vegetariano'));
  const tornata = (await righe('PREFERENZE')).find((r) => r.testo === 'È vegetariano');
  assert.deepEqual(tornata.fonti, ['ev-u1', 'ev-f1']);
});

test('cancellata per sempre: il testo se ne va dal disco, il tratto resta chiuso', async () => {
  const store = disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const w = await M.scriviLezione('Abita in via Roma 3.', { fonti: ['ev-x'] });
  const id = await M.hideLine({ lezione: { ts: w.riga.ts, text: w.riga.text } });
  assert.equal((await M.getMemory()).PREFERENZE, '');
  assert.equal(await M.forgetHiddenForever(id), true);
  assert.ok(!JSON.stringify(store).includes('via Roma'), 'il testo non resta da nessuna parte');
  assert.deepEqual((await M.quaderno()).nascoste, []);
  assert.equal(await M.restoreHidden(id), false);
  assert.ok(Q.tornaDaTolta('Abita in via Roma', ['ev-x'], (await M.getFonti()).nascoste));
  assert.equal(await M.lezioneGiaTolta({ ts: w.riga.ts, text: w.riga.text }), true, 'la × di «Ho imparato» sa che non c’è più');
});

test('dimenticare a parole nasconde (forgetLine), e un sito tenuto aperto si toglie e basta', async () => {
  disco();
  await M.setMemory({ PROFILO: 'Vive a Lisbona', PREFERENZE: '' });
  assert.equal(await M.forgetLine({ modulo: 'PROFILO', riga: 'Vive a Lisbona' }), true);
  assert.equal((await M.quaderno()).nascoste[0].testo, 'Vive a Lisbona');
  assert.equal(await M.forgetLine({ modulo: 'PROFILO', riga: 'Vive a Lisbona' }), false, 'una riga che non c\'è più non si nasconde due volte');
});

test('le fonti non hanno doppioni, e oltre il tetto tengono la nascita e le ultime', () => {
  const tante = Array.from({ length: Q.FONTI_MAX + 50 }, (_, i) => `e${i}`);
  const u = Q.unisci(tante, ['e0', 'e1']);
  assert.equal(u.length, Q.FONTI_MAX);
  assert.equal(u[0], 'e0');
  assert.equal(u[u.length - 1], `e${Q.FONTI_MAX + 49}`);
});

test('la × e la correzione di «Ho imparato» trovano la riga scritta da Filo, anche spostata in una memoria per argomento', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  const w = await M.scriviLezione('Ha due gatti, Miso e Pepe', { fonti: ['ev-u1'] });
  const lezione = { ts: w.riga.ts, text: w.riga.text };
  await M.applicaRiordino({ sposta: [{ modulo: 'PREFERENZE', riga: 'Ha due gatti, Miso e Pepe', argomento: 'Animali' }], unisci: [] });
  assert.deepEqual(await M.getMemory(), { PROFILO: '', PREFERENZE: '', Animali: 'Ha due gatti, Miso e Pepe' });
  assert.equal(await M.lezioneRicordata(lezione), true);
  assert.equal(await M.editLine({ lezione }, 'Ha tre gatti'), true);
  assert.equal((await M.getMemory()).Animali, 'Ha tre gatti');
  const w2 = await M.scriviLezione('Va in palestra il martedì', { fonti: ['ev-u2'], argomento: 'sport' });
  assert.equal(w2.riga.modulo, 'sport');
  const ids = await M.hideLesson({ ts: w2.riga.ts, text: w2.riga.text });
  assert.equal(ids.length, 1);
  assert.equal((await M.getMemory()).sport, '');
  assert.equal(await M.restoreHidden(ids[0]), true);
  assert.equal((await M.getMemory()).sport, 'Va in palestra il martedì', 'rimessa torna nella sua memoria per argomento');
});

test('due righe uguali in un modulo sono una sola, anche quando una correzione le fa coincidere', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: 'Ama il tè\nAma il caffè\nama il tè' });
  assert.equal((await M.getMemory()).PREFERENZE, 'Ama il tè\nAma il caffè');
  assert.equal(await M.editLine({ modulo: 'PREFERENZE', riga: 'Ama il caffè' }, 'Ama il tè'), true);
  assert.equal((await M.getMemory()).PREFERENZE, 'Ama il tè');
  assert.equal((await righe('PREFERENZE')).length, 1);
});

test('una riga corretta in niente si toglie anche se intanto è stata spostata: va fra le nascoste con le sue fonti', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: '' });
  await M.scriviLezione('È vegetariano', { fonti: ['ev-u1', 'ev-f1'] });
  // Una lezione che la riga non registra come sua origine (#592.5 la ritrova da quella) si cerca dalle fonti.
  const estranea = { ts: '2026-01-01T00:00:00.000Z', text: 'L’utente è vegetariano.' };
  assert.equal(await M.hideLine({ lezione: estranea }), null, 'senza fonti non si indovina');
  const id = await M.hideLine({ lezione: estranea }, { fonti: ['ev-u1'] });
  assert.ok(id);
  assert.equal((await M.getMemory()).PREFERENZE, '');
  const n = (await M.getFonti()).nascoste.find((x) => x.id === id);
  assert.equal(n.testo, 'È vegetariano');
  assert.deepEqual(n.fonti, ['ev-u1', 'ev-f1']);
  assert.equal(await M.hideLine({ modulo: 'PREFERENZE', riga: 'È vegetariano' }, { fonti: ['ev-u1'] }), null, 'tolta una volta, non ce n’è un’altra');
});

test('chi ha visto la riga prima del riordino la toglie, la corregge e la conta dov’è adesso, anche senza fonti (#3202)', async () => {
  disco();
  await M.setMemory({ PROFILO: '', PREFERENZE: 'È vegetariano\nAma il mare' });
  const cibo = { modulo: 'PREFERENZE', riga: 'È vegetariano' };
  await M.applicaRiordino({ sposta: [{ ...cibo, argomento: 'Cibo' }], unisci: [] });
  assert.equal((await M.descriviRiga(cibo)).modulo, 'Cibo');
  assert.equal(await M.editLine(cibo, 'È vegano'), true);
  assert.deepEqual(await M.getMemory(), { PROFILO: '', PREFERENZE: 'Ama il mare', Cibo: 'È vegano' });
  const id = await M.hideLine({ modulo: 'PREFERENZE', riga: 'È vegano' });
  assert.ok(id);
  assert.equal((await M.quaderno()).nascoste[0].modulo, 'Cibo');
  assert.deepEqual(await M.getMemory(), { PROFILO: '', PREFERENZE: 'Ama il mare', Cibo: '' });
  // Un argomento unito a un altro sparisce: la riga vista lì si ritrova in quello che l'ha presa.
  await M.setMemory({ PROFILO: '', PREFERENZE: '', Cucina: 'Ama le spezie', Cibo: 'Cena tardi' });
  await M.applicaRiordino({ sposta: [], unisci: [{ da: 'Cucina', in: 'Cibo' }] });
  assert.equal(await M.editLine({ modulo: 'Cucina', riga: 'Ama le spezie' }, 'Ama il piccante'), true);
  assert.equal((await M.getMemory()).Cibo, 'Cena tardi\nAma il piccante');
  // La stessa riga in due posti diversi da quello visto: quale sia non si indovina.
  await M.setMemory({ PROFILO: 'Ama il tè', PREFERENZE: '', Cibo: 'Ama il tè' });
  assert.equal(await M.hideLine({ modulo: 'Cucina', riga: 'Ama il tè' }), null);
  assert.ok(await M.hideLine({ modulo: 'Cibo', riga: 'Ama il tè' }), 'dove l’ha vista c’è: è quella');
  assert.equal((await M.getMemory()).PROFILO, 'Ama il tè');
});
