// #2097 — Posponi e Ripeti dalla suoneria: il timer smette di suonare e riparte al suo posto; «Ripeti» usa la durata
// chiesta anche dopo una pausa (che sposta la fine e non la partenza); una sveglia che si ripete resta per la volta dopo.
// L'orologio è finto: il tempo passa solo quando lo dice la prova.

import { test, beforeEach, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const store = {};
globalThis.chrome = {
  storage: {
    local: {
      async get(key) { return typeof key === 'string' ? { [key]: store[key] } : { ...store }; },
      async set(obj) { Object.assign(store, obj); },
    },
  },
};
require(join(root, 'src', 'shared', 'constants.js'));
require(join(root, 'src', 'shared', 'filoMemory.js'));
require(join(root, 'src', 'shared', 'timeFormat.js'));
require(join(root, 'src', 'shared', 'cambi.js'));
const M = globalThis.SN_FILO_MEMORY;
const K = globalThis.SN_CAMBI;
const MIN = 60_000;
const avanti = (ms) => mock.timers.tick(ms);

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 10, 3, 10) });
});
afterEach(() => mock.timers.reset());

async function suona(id) {
  await M.gcTimers();
  const t = (await M.listTimers()).find((x) => x.id === id);
  assert.equal(t.ringing, true, 'scaduto, suona');
  return t;
}

test('Ripeti dopo una pausa riparte con la durata chiesta, non con quella fra partenza e fine', async () => {
  const t = await M.addTimer({ label: 'Pasta', seconds: 600 });
  avanti(2 * MIN);
  await M.pauseTimer(t.id);
  avanti(15 * MIN);
  await M.resumeTimer(t.id);
  avanti(8 * MIN + 1000);
  const s = await suona(t.id);
  assert.ok(new Date(s.endsAt) - new Date(s.startedAt) > 20 * MIN, 'la fine si è spostata con la pausa');

  const r = await M.ripartiTimer(t.id, { ripeti: true });
  assert.equal(r.timer.id, t.id, 'riparte al suo posto');
  const [dopo] = await M.listTimers();
  assert.equal(dopo.ringing, undefined);
  assert.equal(new Date(dopo.endsAt) - Date.now(), 10 * MIN);
  assert.equal(dopo.durataMs, 10 * MIN);
});

test('Posponi smette di suonare, risuona fra N minuti e non cambia la durata da ripetere', async () => {
  const t = await M.addTimer({ label: 'Tè', seconds: 180 });
  avanti(3 * MIN + 1000);
  await suona(t.id);
  await M.ripartiTimer(t.id, { ms: 5 * MIN });
  let [x] = await M.listTimers();
  assert.equal(x.ringing, undefined);
  assert.equal(new Date(x.endsAt) - Date.now(), 5 * MIN);
  avanti(5 * MIN + 1000);
  await suona(t.id);
  await M.ripartiTimer(t.id, { ripeti: true });
  [x] = await M.listTimers();
  assert.equal(new Date(x.endsAt) - Date.now(), 3 * MIN, 'ripete i 3 minuti chiesti, non i 5 posposti');
});

test('un timer nato prima della durata salvata la ricava da partenza e fine', async () => {
  const ora = Date.now();
  store[globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS] = [{ id: 'v', label: 'Vecchio', startedAt: new Date(ora - 4 * MIN).toISOString(),
    endsAt: new Date(ora - 1000).toISOString(), paused: false, ringing: true, suonaDa: new Date(ora - 1000).toISOString() }];
  await M.ripartiTimer('v', { ripeti: true });
  const [x] = await M.listTimers();
  assert.equal(new Date(x.endsAt) - Date.now(), 4 * MIN - 1000);
});

// `senza`: un timer salvato prima che la durata si scrivesse accanto alla scadenza.
for (const senza of [false, true]) {
  test(`annullato un cambio di durata, Ripeti usa la durata di prima${senza ? ' (timer senza durata salvata)' : ''}`, async () => {
    const CHIAVE = globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS;
    const t = await M.addTimer({ label: 'Pasta', seconds: 600 });
    if (senza) store[CHIAVE] = store[CHIAVE].map(({ durataMs, ...x }) => x);
    const prima = await M.listTimers();
    await M.updateTimersByRef({ label: 'Pasta' }, { seconds: 3600 });
    const dopo = await M.listTimers();
    assert.equal(M.durataTimer(dopo[0]), 60 * MIN, 'la durata è cambiata');
    store[CHIAVE] = K.annulloTimer({ cambi: K.cambiTimer(prima, dopo) }, dopo).lista;
    assert.equal(new Date((await M.listTimers())[0].endsAt) - Date.now(), 10 * MIN);
    avanti(10 * MIN + 1000);
    await suona(t.id);
    await M.ripartiTimer(t.id, { ripeti: true });
    assert.equal(new Date((await M.listTimers())[0].endsAt) - Date.now(), 10 * MIN);
  });
}

test('il racconto di un timer nuovo dice la durata chiesta anche quando la fine si è spostata', async () => {
  const t = await M.addTimer({ label: 'Pasta', seconds: 600 });
  await M.pauseTimer(t.id);
  avanti(15 * MIN);
  await M.resumeTimer(t.id);
  assert.equal(K.fraseCambio(K.cambiTimer([], await M.listTimers())[0]), 'nuovo timer «Pasta», 10 min');
});

test('una sveglia non si ripete con la durata; posposta, una che si ripete resta per la volta dopo', async () => {
  const s = await M.addAlarm({ label: 'Palestra', time: '10:05', repeat: 'ogni giorno' });
  assert.ok(s, 'sveglia creata');
  avanti(6 * MIN);
  await suona(s.id);
  assert.equal((await M.ripartiTimer(s.id, { ripeti: true })).timer, null);
  const r = await M.ripartiTimer(s.id, { ms: 10 * MIN });
  assert.notEqual(r.timer.id, s.id, 'la posposta è una sveglia a parte');
  const lista = await M.listTimers();
  assert.equal(lista.length, 2);
  const posposta = lista.find((x) => x.id === r.timer.id);
  const resta = lista.find((x) => x.id === s.id);
  assert.equal(new Date(posposta.endsAt) - Date.now(), 10 * MIN);
  assert.equal(posposta.repeat, undefined);
  assert.ok(resta.repeat && resta.repeat.length, 'quella di ogni giorno resta');
  assert.ok(!resta.ringing);
  assert.ok(new Date(resta.endsAt) - Date.now() > 20 * 60 * MIN, 'suonerà domani');
});

test('posporre un timer che conta ancora lo sposta più avanti, mai più vicino; in pausa allunga quello che resta', async () => {
  const t = await M.addTimer({ label: 'Forno', seconds: 40 * 60 });
  await M.ripartiTimer(t.id, { ms: 5 * MIN });
  let [x] = await M.listTimers();
  assert.equal(new Date(x.endsAt) - Date.now(), 45 * MIN, 'da 40 a 45 minuti, non 5');
  assert.equal(x.durataMs, 40 * MIN);
  await M.pauseTimer(t.id);
  await M.ripartiTimer(t.id, { ms: 10 * MIN });
  [x] = await M.listTimers();
  assert.equal(x.paused, true, 'resta in pausa');
  assert.equal(x.remainingMs, 55 * MIN);
});

test('una sveglia di ogni giorno posposta prima di suonare: oggi suona più tardi una volta, e quella di sempre passa a domani', async () => {
  const s = await M.addAlarm({ label: 'Palestra', time: '10:30', repeat: 'ogni giorno' });
  const r = await M.ripartiTimer(s.id, { ms: 10 * MIN });
  const lista = await M.listTimers();
  const posposta = lista.find((x) => x.id === r.timer.id);
  const resta = lista.find((x) => x.id === s.id);
  assert.equal(new Date(posposta.endsAt) - new Date(s.endsAt), 10 * MIN);
  assert.ok(new Date(resta.endsAt) - new Date(s.endsAt) >= 23 * 60 * MIN, 'non suona anche all\'orario di oggi');
});

test('un id che non c\'è, o una durata non positiva, non toccano niente', async () => {
  const t = await M.addTimer({ label: 'X', seconds: 60 });
  assert.equal((await M.ripartiTimer('nessuno', { ms: MIN })).timer, null);
  assert.equal((await M.ripartiTimer(t.id, { ms: 0 })).timer, null);
  assert.equal((await M.ripartiTimer(t.id, { ms: -5 })).timer, null);
  assert.equal((await M.ripartiTimer(t.id, { ms: 8 * 24 * 60 * MIN })).timer, null, 'oltre una settimana non è un posponi');
  assert.equal((await M.listTimers())[0].endsAt, t.endsAt);
});
