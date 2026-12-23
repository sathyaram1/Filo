// #2097 — «posponi» vale solo con minuti maggiori di zero, e lo sanno allo stesso modo chi esegue, la domanda di conferma,
// la riga in chat e l'esito per il modello; un rifiuto porta il suo motivo vero, all'utente e al modello.

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const store = {};
globalThis.chrome = { storage: { local: {
  async get(key) { return typeof key === 'string' ? { [key]: store[key] } : { ...store }; },
  async set(obj) { Object.assign(store, obj); },
} } };
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const O = require(join(ROOT, 'src', 'main', 'services', 'osservazioniPerModello.js'));
const Sveglie = require(join(ROOT, 'src', 'main', 'services', 'azioni', 'sveglie.js'));
const M = globalThis.SN_FILO_MEMORY;
const AL = globalThis.SN_ACTION_LEVELS;
const E = globalThis.SN_ESITO;
const RA = globalThis.SN_RIGHE_ATTIVITA;
const MIN = 60_000;

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  mock.timers.enable({ apis: ['Date'], now: new Date(2026, 10, 3, 10, 0).getTime() });
});
afterEach(() => mock.timers.reset());

// L'azione come la fa Filo: la domanda, l'esecuzione, la riga in chat e quello che rilegge il modello.
async function chiedi(campi) {
  const a = { type: 'MODIFICA_SVEGLIA', ...campi };
  await Sveglie.prepara.MODIFICA_SVEGLIA(a, { sender: null, confirmed: false });
  const domanda = AL.describe(a);
  const res = await Sveglie.MODIFICA_SVEGLIA(a);
  const fatta = { ...a, _executed: res.executed, _output: res.output };
  return { res, domanda, riga: RA.riga(fatta).text, esito: E.esitoAzione(fatta), modello: alModello(a, res) };
}
const alModello = (action, res) => O.toolResultText({ action, res, rendered: { ...action, _executed: res.executed, _output: res.output } });
async function suona(t) {
  mock.timers.tick(new Date(t.endsAt) - Date.now() + 1000);
  await M.gcTimers();
}

test('spostare una sveglia coi minuti di «posponi» a zero la sposta, e tutti dicono «sposta»', async () => {
  for (const posponi of [0, -5, 0.4, '']) {
    delete store[globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS];
    await M.addAlarm({ label: 'Palestra', time: '12:00' });
    const r = await chiedi({ etichetta: 'Palestra', orario: '13:30', posponi, riparti: false });
    assert.equal(r.res.executed, true, `posponi: ${JSON.stringify(posponi)}`);
    const [s] = await M.listTimers();
    assert.equal(new Date(s.endsAt).getHours() * 60 + new Date(s.endsAt).getMinutes(), 13 * 60 + 30);
    assert.match(r.domanda, /^Spostare .*13:30/s);
    assert.match(r.riga, /^Spostata · /);
    assert.match(r.modello, /Spostate:/);
  }
});

test('«posponi» a zero da solo non tocca niente e dice perché, anche su una sveglia che si ripete', async () => {
  const s = await M.addAlarm({ label: 'Palestra', time: '12:00', repeat: 'ogni giorno' });
  await suona(s);
  const r = await chiedi({ etichetta: 'Palestra', posponi: 0 });
  assert.equal(r.res.executed, false);
  assert.equal((await M.listTimers())[0].ringing, true, 'suona ancora: non è stata spostata');
  assert.equal(r.esito, 'fallito');
  assert.match(r.riga, /minuti maggiori di zero/);
  assert.match(r.modello, /minuti maggiori di zero/);
  assert.doesNotMatch(r.modello, /corrispondeva/);
});

test('posposto e ripetuto: domanda, riga e modello dicono la stessa cosa, col quando vero', async () => {
  const t = await M.addTimer({ label: 'Pasta', seconds: 600 });
  await suona(t);
  let r = await chiedi({ posponi: '10' });
  assert.match(r.domanda, /^Posporre .*di 10 minuti$/s);
  assert.match(r.riga, /^Posposta · /);
  assert.match(r.modello, /Posposte di 10 min/);
  assert.match(r.modello, /Pasta.*: suona alle 10:20/);
  await suona((await M.listTimers())[0]);
  r = await chiedi({ riparti: true });
  assert.match(r.domanda, /^Far ripartire .*con la stessa durata$/s);
  assert.match(r.riga, /^Ripartita · /);
  assert.match(r.modello, /Ripartite da capo/);
  assert.match(r.modello, /Pasta.*: suona alle 10:30/);
});

test('posporre una sveglia che si ripete dice al modello che quella di sempre resta', async () => {
  const s = await M.addAlarm({ label: 'Palestra', time: '10:05', repeat: 'ogni giorno' });
  await suona(s);
  const r = await chiedi({ posponi: 5 });
  assert.match(r.modello, /suona alle 10:10; quella che si ripete resta, la prossima volta il 4\/11 alle 10:05/);
});

test('un timer in pausa posposto: il modello sa che è in pausa e quanto resta', async () => {
  const t = await M.addTimer({ label: 'Forno', seconds: 600 });
  await M.pauseTimer(t.id);
  assert.match((await chiedi({ etichetta: 'Forno', posponi: 5 })).modello, /è in pausa, restano 15 min/);
});

test('un rifiuto porta il motivo vero, non «nessuna corrispondeva»', async () => {
  const s = await M.addAlarm({ label: 'Palestra', time: '12:00' });
  let r = await chiedi({ etichetta: 'Palestra', riparti: true });
  assert.equal(r.res.executed, false);
  for (const x of [r.riga, r.modello]) assert.match(x, /non ha una durata da ripetere/);
  assert.match(r.modello, /Palestra/);
  r = await chiedi({ etichetta: 'Palestra', posponi: 20_000 });
  for (const x of [r.riga, r.modello]) assert.match(x, /al massimo di una settimana/);
  r = await chiedi({ posponi: 5 });
  for (const x of [r.riga, r.modello]) assert.match(x, /adesso non suona niente/);
  r = await chiedi({ etichetta: 'Yoga', posponi: 5 });
  assert.match(r.modello, /Nessuna sveglia o timer corrispondeva/);
  assert.equal((await M.listTimers())[0].endsAt, s.endsAt, 'nessun rifiuto ha toccato la sveglia');
});

test('fatta a metà, il turno non si chiude da sé: il modello deve dire cosa è rimasto', async () => {
  const t = await M.addTimer({ label: 'Pasta', seconds: 600 });
  await M.addAlarm({ label: 'Pasta scolata', time: '10:10' });
  await suona(t);
  const a = { type: 'MODIFICA_SVEGLIA', etichetta: 'Pasta', riparti: true };
  const res = await Sveglie.MODIFICA_SVEGLIA({ ...a, _targetIds: (await M.listTimers()).map((x) => x.id) });
  assert.equal(res.executed, true);
  assert.equal(res.output.updated.length, 1);
  assert.equal(AL.TERMINALI.MODIFICA_SVEGLIA(res), false);
  assert.match(O.observationsForPrompt([{ ...a, _executed: true, _output: res.output }]), /Ripartite da capo[\s\S]*NON toccate \(una sveglia/);
  assert.equal(AL.TERMINALI.MODIFICA_SVEGLIA({ executed: true, output: { updated: ['x'] } }), true);
});

test('Ripeti dopo un cambio di durata riparte con la durata nuova', async () => {
  const t = await M.addTimer({ label: 'Riso', seconds: 600 });
  mock.timers.tick(4 * MIN);
  await chiedi({ etichetta: 'Riso', secondi: 900 });
  await suona((await M.listTimers())[0]);
  await chiedi({ riparti: true });
  const [x] = await M.listTimers();
  assert.equal(x.id, t.id);
  assert.equal(new Date(x.endsAt) - Date.now(), 15 * MIN, 'i 15 minuti scelti dopo, non i 10 di prima né i 19 dall\'inizio');
});

test('Ferma e Posponi lasciano la sveglia che si ripete alla stessa volta dopo', async () => {
  const dopo = [];
  for (const come of ['ferma', 'posponi']) {
    delete store[globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS];
    mock.timers.setTime(new Date(2026, 10, 3, 10, 0).getTime());
    const s = await M.addAlarm({ label: 'Palestra', time: '10:05', repeat: 'lun mer ven mar' });
    await suona(s);
    if (come === 'ferma') await M.stopTimerAlarm(s.id); else await M.ripartiTimer(s.id, { ms: 5 * MIN });
    const resta = (await M.listTimers()).find((x) => x.id === s.id);
    assert.ok(!resta.ringing && !resta.suonaDa, come);
    dopo.push(resta.endsAt);
  }
  assert.equal(dopo[0], dopo[1]);
});
