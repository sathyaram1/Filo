// #1700.1 — Il turno di chat visto dalla scheda (src/main/services/turniVivi.js): una pagina ricaricata a metà ritrova la
// diretta dall'inizio e la risposta, senza doppioni e senza prendere i turni di altre schede o conversazioni.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

const T = createRequire(import.meta.url)('../../src/main/services/turniVivi.js');

let n = 0;
function scheda() {
  const wc = new EventEmitter();
  n += 1;
  return Object.assign(wc, { id: n, visti: [], isDestroyed: () => false, send: (canale, dati) => wc.visti.push({ canale, ...dati }), ricarica() { wc.visti = []; wc.emit('did-navigate'); } });
}
function turno(wc, reqId, chatId = 'c1', altro = {}) {
  let finisci;
  const lavoro = new Promise((ok) => { finisci = ok; });
  const risposta = T.conduci({ reasoningReqId: reqId, chatId, userMessage: 'domanda', ...altro }, wc, () => lavoro);
  return { finisci, risposta };
}
const testo = (wc, canale, campo) => wc.visti.filter((e) => e.canale === canale).map((e) => e[campo] || '').join('');

test('senza ricariche la diretta e la risposta sono quelle di sempre, e non resta niente', async () => {
  const wc = scheda();
  const t = turno(wc, 'r1');
  T.manda('r1', wc, 'filo:answer', { delta: 'ciao' });
  t.finisci({ ok: true, text: 'ciao' });
  assert.deepEqual(await t.risposta, { ok: true, text: 'ciao', diretta: true });
  assert.deepEqual(wc.visti.map((e) => e.kind || e.delta), ['ciao', 'fine']);
  wc.ricarica();
  assert.deepEqual(await T.trova(wc, 'c1'), { turno: null, arrivata: false });
});

test('ricaricata a metà, la pagina nuova riceve tutto una volta sola e la stessa risposta', async () => {
  const wc = scheda();
  const t = turno(wc, 'r2', 'c1', { images: ['data:image/png;base64,AA'] });
  T.manda('r2', wc, 'filo:reasoning', { text: 'penso ' });
  T.manda('r2', wc, 'filo:reasoning', { text: 'ancora' });
  T.manda('r2', wc, 'filo:answer', { delta: 'Prima ' });
  wc.ricarica();
  T.manda('r2', wc, 'filo:answer', { delta: 'parte ' });
  assert.equal(wc.visti.length, 0, 'finché la pagina nuova non riprende il turno, niente in diretta: arriverebbe due volte');
  const { turno: trovato } = await T.trova(wc, 'c1');
  assert.equal(trovato.reqId, 'r2');
  assert.deepEqual(trovato.richiesta.images, ['data:image/png;base64,AA']);
  const ripresa = T.riprendi('r2', wc);
  T.manda('r2', wc, 'filo:answer', { delta: 'e fine.' });
  t.finisci({ ok: true, text: 'Prima parte e fine.' });
  assert.deepEqual(await ripresa, { ok: true, text: 'Prima parte e fine.', diretta: true });
  assert.equal(testo(wc, 'filo:reasoning', 'text'), 'penso ancora');
  assert.equal(testo(wc, 'filo:answer', 'delta'), 'Prima parte e fine.');
  assert.equal(wc.visti.at(-1).kind, 'fine');
  assert.equal(await T.riprendi('r2', wc), null, 'una volta finito non si riprende più');
});

test('un\'altra scheda e un\'altra conversazione non prendono il turno', async () => {
  const wc = scheda();
  const altra = scheda();
  const t = turno(wc, 'r3', 'c1');
  assert.equal((await T.trova(wc, 'c1')).turno, null, 'la sua pagina c\'è ancora');
  wc.ricarica();
  assert.equal((await T.trova(altra, 'c1')).turno, null);
  assert.equal((await T.trova(wc, 'c2')).turno, null);
  assert.equal(await T.riprendi('r3', altra), null);
  t.finisci({ ok: true });
  await t.risposta;
});

test('chiusa la home a metà, il turno lo prende quella davanti sulla stessa conversazione, una sola volta (#4313)', async () => {
  const wc = scheda();
  const dietro = scheda();
  const avanti = scheda();
  const lasciati = [];
  let finisci;
  const risposta = T.conduci({ reasoningReqId: 'r8', chatId: 'c1', userMessage: 'copia' }, wc, () => new Promise((ok) => { finisci = ok; }), { lasciato: (c) => lasciati.push(c) });
  T.manda('r8', wc, 'filo:action', { kind: 'start', type: 'ESEGUI_COMANDO' });
  wc.emit('destroyed');
  assert.deepEqual(lasciati, ['c1']);
  assert.deepEqual(await T.trova(dietro, 'c1'), { turno: null, arrivata: false, lasciato: true });
  assert.deepEqual(await T.trova(avanti, 'c2', { diNessuno: true }), { turno: null, arrivata: false });
  assert.equal((await T.trova(avanti, 'c1', { diNessuno: true })).turno.reqId, 'r8');
  assert.equal((await T.trova(dietro, 'c1', { diNessuno: true })).turno, null, 'è già di un\'altra');
  const ripresa = T.riprendi('r8', avanti);
  T.manda('r8', wc, 'filo:answer', { delta: 'Copiate.' });
  finisci({ ok: true, text: 'Copiate.' });
  await risposta;
  assert.equal((await ripresa).text, 'Copiate.');
  assert.deepEqual(avanti.visti.map((e) => e.kind || e.delta), ['start', 'Copiate.', 'fine']);
});

test('finita mentre la pagina si apriva: nella conversazione la mostra il filo, un guasto resta da dire', async () => {
  const wc = scheda();
  const buona = turno(wc, 'r4');
  wc.ricarica();
  T.segnaArchiviata('r4');
  buona.finisci({ ok: true, text: 'ecco' });
  await buona.risposta;
  assert.deepEqual(await T.trova(wc, 'c1'), { turno: null, arrivata: true });
  assert.deepEqual(await T.trova(wc, 'c1'), { turno: null, arrivata: false });

  const guasta = turno(wc, 'r5');
  wc.ricarica();
  T.manda('r5', wc, 'filo:answer', { delta: 'già scritto' });
  T.segnaArchiviata('r5');
  guasta.finisci({ ok: false, error: 'Non riesco.', actions: [{ type: 'TIMER' }] });
  await guasta.risposta;
  assert.equal((await T.trova(wc, 'c1')).turno.reqId, 'r5');
  assert.deepEqual(await T.riprendi('r5', wc), { ok: false, error: 'Non riesco.', actions: [], diretta: true });
  assert.deepEqual(wc.visti.map((e) => e.kind || e.delta), ['fine'], 'quello già nel filo non si ridisegna');
});

test('un turno fermato si riprende da fermato; un messaggio nuovo dimentica quelli finiti', async () => {
  const wc = scheda();
  const t = turno(wc, 'r6');
  T.manda('r6', wc, 'filo:action', { kind: 'start', type: 'CERCA_WEB' });
  T.segnaFermato('r6');
  T.segnaFermato('r6');
  wc.ricarica();
  const ripresa = T.riprendi('r6', wc);
  assert.deepEqual(wc.visti.map((e) => e.kind), ['start', 'fermato']);
  wc.ricarica();
  t.finisci({ ok: true, stopped: true });
  await ripresa;
  const dopo = turno(wc, 'r7');
  wc.ricarica();
  assert.equal((await T.trova(wc, 'c1')).turno.reqId, 'r7');
  assert.equal(await T.riprendi('r6', wc), null);
  wc.emit('destroyed');
  assert.equal((await T.trova(wc, 'c1')).turno, null);
  dopo.finisci({ ok: true });
  await dopo.risposta;
});
