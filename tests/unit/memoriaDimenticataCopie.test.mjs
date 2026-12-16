// #1541 — una riga di memoria dimenticata per sempre se ne va anche dalle copie: Cronologia AI (campi di memoria e uscite
// di chi scrive la memoria) e cache delle risposte, dal disco. I messaggi delle chat restano. Le voci «di prima» si
// scrivono con `redigi`, perché da `append` la memoria entra già misurata. Electron è finto, il disco è vero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const userData = cartellaTemporanea('filo-memoria-dimenticata-');
process.env.FILO_USER_DATA = userData;
const electronFinto = { app: { getPath: () => userData }, safeStorage: { isEncryptionAvailable: () => false } };
const caricaOriginale = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return electronFinto;
  return caricaOriginale.call(this, request, parent, isMain);
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'contenutoEsterno.js'));
require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
require(join(ROOT, 'src', 'main', 'shim', 'chrome-api.js'));
require(join(ROOT, 'src', 'shared', 'chatArchive.js'));
require(join(ROOT, 'src', 'main', 'services', 'historyStore.js'));
require(join(ROOT, 'src', 'main', 'services', 'aiCache.js'));
require(join(ROOT, 'src', 'main', 'services', 'filoChats.js'));
const H = globalThis.SN_HISTORY;
const C = globalThis.SN_AI_CACHE;
const FiloChats = globalThis.SN_FILO_CHATS;
const { ACTIONS, STORAGE_KEYS } = globalThis.SN_CONST;

function suDisco(parola, dir = userData) {
  let n = 0;
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) n += suDisco(parola, p);
    else n += readFileSync(p, 'utf8').split(parola).length - 1;
  }
  return n;
}

// Una voce come l'avrebbe lasciata la versione di prima, con la memoria in chiaro.
async function vecchia(action, input, output) {
  const v = await H.append({ action, provider: 'openrouter', model: 'm', input: { segno: 'x' }, output: 'x', costEur: 0.01 });
  await H.redigi((it) => (it.id === v.id ? { ...it, input, output } : it));
  return v.id;
}

async function cacheDiPrima(voci) {
  const map = {};
  voci.forEach(([action, text], i) => { map[`k${i}`] = { text, usage: {}, provider: 'openrouter', model: 'm', action, ts: Date.now(), lastUsed: Date.now() }; });
  await chrome.storage.local.set({ [STORAGE_KEYS.AI_CACHE]: map });
  // La cache di prima stava in storage.json: entra nel suo file all'apertura dopo (#1258).
  await C.riapri();
}
const cache = () => C.esporta();
const voce = async (id) => (await H.list()).find((it) => it.id === id);

test('le funzioni che scrivono la memoria non entrano in cache, e quelle già dentro escono all’apertura', async () => {
  for (const a of ['filo_lesson', 'filo_compact', ACTIONS.FILO_COMPATTAZIONE]) assert.equal(C.esclusa(a), true, a);
  assert.equal(C.esclusa(ACTIONS.FILO_CHAT), false);
  await cacheDiPrima([['filo_compact', 'PROFILO:\n- Vive a Roma'], ['filo_lesson', 'LEZIONE: Vive a Roma'], [ACTIONS.FILO_CHAT, 'Ciao']]);
  await C.prepara();
  assert.deepEqual(Object.values(await cache()).map((e) => e.action), [ACTIONS.FILO_CHAT]);
  await C.clear();
});

test('una richiesta nuova tiene della memoria solo la misura; il messaggio dell’utente resta', async () => {
  const v = await H.append({
    action: ACTIONS.FILO_CHAT, input: { profilo: 'Si chiama Marta\nÈ vegetariano', preferenze: 'Risposte brevi', espansioni: '', userMessage: 'Sono vegetariano' }, output: 'Ok',
  });
  const dopo = await voce(v.id);
  assert.deepEqual(dopo.input.profilo, { caratteri: 29, righe: 2 });
  assert.deepEqual(dopo.input.preferenze, { caratteri: 14, righe: 1 });
  assert.equal(dopo.input.espansioni, '');
  assert.equal(dopo.input.userMessage, 'Sono vegetariano');
  assert.deepEqual(H.senzaMemoria(dopo.input), dopo.input, 'una misura misurata di nuovo resta com’è');
  assert.equal(suDisco('Si chiama Marta', H.cartella()), 0);
  await H.remove(v.id);
});

// La memoria arriva anche imbustata dentro un altro testo: il CONTESTO della chat, la Chat pura con la memoria.
const busta = (testo) => globalThis.SN_ESTERNO.imbusta({ tipo: 'MEMORIA_FILO', testo, conIntestazione: true });

test('la busta della memoria dentro il CONTESTO o i messaggi resta, con la misura al posto delle righe', async () => {
  const contesto = `STILE: breve\n\n${busta('PROFILO UTENTE:\nSi chiama Marta\nÈ vegetariano')}\n\nFILE: appunti.md`;
  const v = await H.append({
    action: ACTIONS.CHAT_PURA, input: { parteUtente: contesto, messages: [{ role: 'system', content: busta('PROFILO UTENTE:\nVive a Roma') }, { role: 'user', content: 'Vive a Roma' }] }, output: 'Ok',
  });
  const dopo = await voce(v.id);
  assert.match(dopo.input.parteUtente, /^STILE: breve\n\n[\s\S]*<<<MEMORIA_FILO>>>\n\[memoria: \d+ caratteri\]\n<<<FINE_MEMORIA_FILO>>>\n\nFILE: appunti\.md$/);
  assert.ok(!/Marta|vegetariano/.test(JSON.stringify(dopo.input)));
  assert.equal(dopo.input.messages[1].content, 'Vive a Roma', 'il messaggio dell’utente resta');
  assert.match(dopo.input.messages[0].content, /\[memoria: \d+ caratteri\]/);
  assert.equal(H.senzaMemoria(dopo.input), dopo.input, 'una busta già misurata resta com’è');
  assert.deepEqual(H.memoriaDi(dopo.input), []);
  await H.remove(v.id);
});

test('una voce di prima con la memoria imbustata perde la busta quando la riga si dimentica, le altre no', async () => {
  const con = await vecchia(ACTIONS.FILO_CHAT, { parteUtente: `STILE: breve\n${busta('PREFERENZE:\nÈ vegetariano')}`, userMessage: 'ciao' }, 'Ciao');
  const senza = await vecchia(ACTIONS.FILO_CHAT, { parteUtente: `STILE: breve\n${busta('PREFERENZE:\nRisposte brevi')}`, userMessage: 'È vegetariano' }, 'Ciao');
  await FiloChats.dimenticaMemoria(['È vegetariano']);
  assert.match((await voce(con)).input.parteUtente, /^STILE: breve\n[\s\S]*\[memoria: \d+ caratteri\]/);
  assert.ok(!(await voce(con)).input.parteUtente.includes('vegetariano'));
  assert.ok((await voce(senza)).input.parteUtente.includes('Risposte brevi'), 'una busta senza la riga resta in chiaro');
  assert.equal((await voce(senza)).input.userMessage, 'È vegetariano');
  for (const id of [con, senza]) await H.remove(id);
});

test('DIMENTICA per sempre «È vegetariano»: via da Cronologia AI e cache, anche dal disco; la chat la tiene', async () => {
  const chat = await vecchia(ACTIONS.FILO_CHAT, { profilo: 'Si chiama Marta\nÈ vegetariano', preferenze: 'Risposte brevi', userMessage: 'È vegetariano' }, 'Me lo ricordo.');
  const comp = await vecchia('filo_compact', { moduli: 'PROFILO:\n- È vegetariano\n- Vive a Roma', lezioni: '- È vegetariano', tolte: '' }, 'PROFILO:\n- Si chiama Marta\n- È vegetariano');
  const nuova = await vecchia(ACTIONS.FILO_COMPATTAZIONE, { daCompattare: { messaggi: 3, caratteri: 90 } }, '{"ore":[],"memorie":[{"testo":"È vegetariano","righe":[2]}]}');
  const altra = await vecchia('filo_compact', { moduli: 'PREFERENZE:\n- Risposte brevi' }, 'PREFERENZE:\n- Risposte brevi');
  await cacheDiPrima([['filo_compact', 'PROFILO:\n- È vegetariano'], ['filo_lesson', 'LEZIONE: È vegetariano'], ['filo_compact', 'PREFERENZE:\n- Risposte brevi'], [ACTIONS.FILO_CHAT, 'È vegetariano']]);

  await FiloChats.dimenticaMemoria(['È vegetariano']);

  const c = await voce(chat);
  assert.equal(c.input.userMessage, 'È vegetariano', 'il messaggio della chat resta');
  assert.deepEqual(c.input.profilo, { caratteri: 29, righe: 2 });
  assert.equal(c.costEur, 0.01);
  const k = await voce(comp);
  assert.equal(k.output, 'PROFILO:\n- Si chiama Marta\n- [ricordo cancellato]');
  assert.deepEqual(k.input.moduli, { caratteri: 38, righe: 3 });
  assert.equal((await voce(nuova)).output, '{"ore":[],"memorie":[{"testo":"[ricordo cancellato]","righe":[2]}]}');
  assert.equal((await voce(altra)).output, 'PREFERENZE:\n- Risposte brevi', 'una voce senza la riga non si tocca');
  assert.deepEqual(Object.values(await cache()).map((e) => e.text).sort(), ['PREFERENZE:\n- Risposte brevi', 'È vegetariano']);
  assert.equal(suDisco('vegetariano', H.cartella()), 1, 'nei file della Cronologia resta solo il messaggio della chat');
  for (const id of [chat, comp, nuova, altra]) await H.remove(id);
  await C.clear();
});

test('una riga di 11 caratteri vale intera: «Vive a Roma» se ne va, «Vive a Romagna» e una frase che la contiene restano', async () => {
  assert.equal('Vive a Roma'.length, 11);
  const id = await vecchia('filo_lesson', { profilo: 'Vive a Romagna', lezioni: '' },
    'LEZIONE: Vive a Roma\nLEZIONE: Vive a Romagna\nLEZIONE: Dice che Vive a Roma da poco');
  const chiara = await vecchia(ACTIONS.FILO_CHAT, { profilo: 'Si chiama Marta\nVive a Roma' }, 'Ok');
  await FiloChats.dimenticaMemoria(['Vive a Roma']);
  assert.equal((await voce(id)).output, 'LEZIONE: [ricordo cancellato]\nLEZIONE: Vive a Romagna\nLEZIONE: Dice che Vive a Roma da poco');
  assert.equal((await voce(id)).input.profilo, 'Vive a Romagna', 'un campo senza la riga intera resta');
  assert.deepEqual((await voce(chiara)).input.profilo, { caratteri: 27, righe: 2 });
  for (const x of [id, chiara]) await H.remove(x);
});

test('«dimentica tutto»: nessuna voce tiene memoria in chiaro, le uscite di chi la scrive si svuotano, la cache le perde', async () => {
  const chat = await vecchia(ACTIONS.FILO_CHAT, { profilo: 'Si chiama Marta', preferenze: 'Risposte brevi', userMessage: 'dimentica tutto' }, 'Fatto.');
  const comp = await vecchia('filo_compact', { moduli: 'PROFILO:\n- Si chiama Marta' }, 'PROFILO:\n- Si chiama Marta');
  await cacheDiPrima([['filo_compact', 'Si chiama Marta'], ['filo_lesson', 'LEZIONE: x'], [ACTIONS.FILO_CHAT, 'Ciao']]);
  await FiloChats.dimenticaMemoria(null);
  const c = await voce(chat);
  assert.deepEqual([c.input.profilo, c.input.preferenze, c.input.userMessage, c.output], [{ caratteri: 15, righe: 1 }, { caratteri: 14, righe: 1 }, 'dimentica tutto', 'Fatto.']);
  assert.equal((await voce(comp)).output, '');
  assert.deepEqual(Object.values(await cache()).map((e) => e.action), [ACTIONS.FILO_CHAT]);
  assert.equal(suDisco('Si chiama Marta', H.cartella()), 0);
  for (const id of [chat, comp]) await H.remove(id);
  await C.clear();
});

test('righe vuote o fatte di spazi non toccano niente', async () => {
  const id = await vecchia('filo_compact', { moduli: '- \n-' }, 'PROFILO:\n- \n');
  await FiloChats.dimenticaMemoria(['', '   ', null]);
  assert.equal((await voce(id)).output, 'PROFILO:\n- \n');
  await H.remove(id);
});
