// Sentinella di src/shared/suoneriaTempi.js (#1267): la suoneria suona i suoi minuti, poi un bip al minuto per
// l'ora dei bip, poi tace; le durate vengono dalle Preferenze; «Ferma» in ogni fase zittisce tutto. Orologio finto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
require(join(ROOT, 'src', 'shared', 'politicaModelli.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'storage.js'));
require(join(ROOT, 'src', 'shared', 'suoneriaTempi.js'));
const T = globalThis.SN_SUONERIA_TEMPI;
const MIN = 60000;

// Un orologio finto con la sua coda di timer, e un registro di quello che la regia fa suonare.
function banco() {
  let ora = 1_000_000;
  let seq = 0;
  const coda = new Map();
  const suoni = [];
  let suonaAdesso = false;
  const r = T.regia({
    ring: (tono, vol) => { suonaAdesso = true; suoni.push({ t: ora, cosa: 'ring', tono, vol }); },
    bip: (tono, vol) => { suoni.push({ t: ora, cosa: 'bip', tono, vol }); },
    silenzio: () => { suonaAdesso = false; suoni.push({ t: ora, cosa: 'silenzio' }); },
    setTimeout: (fn, ms) => { const id = ++seq; coda.set(id, { fn, at: ora + ms }); return id; },
    clearTimeout: (id) => { coda.delete(id); },
    now: () => ora,
  });
  function avanza(ms) {
    const fine = ora + ms;
    for (;;) {
      let primo = null;
      for (const [id, c] of coda) if (c.at <= fine && (!primo || c.at < primo[1].at)) primo = [id, c];
      if (!primo) break;
      coda.delete(primo[0]);
      ora = primo[1].at;
      primo[1].fn();
    }
    ora = fine;
  }
  return { r, suoni, avanza, ora: () => ora, suona: () => suonaAdesso, timer: () => coda.size };
}

const DI_SERIE = T.durate(globalThis.SN_CONST.DEFAULT_SETTINGS);

test('di serie: 10 minuti di suoneria e un\'ora di bip', () => {
  assert.deepEqual(DI_SERIE, { minuti: 10, bipMinuti: 60 });
});

test('10 minuti pieni di suoneria, poi un bip al minuto per 60 minuti, poi silenzio', () => {
  const b = banco();
  const scaduto = b.ora();
  b.r.applica(scaduto, DI_SERIE, 'bell', 80);
  assert.equal(b.suona(), true);
  assert.deepEqual(b.suoni[0], { t: scaduto, cosa: 'ring', tono: 'bell', vol: 80 });
  b.avanza(10 * MIN - 1);
  assert.equal(b.suona(), true, 'a 9:59 suona ancora');
  assert.equal(b.suoni.filter((s) => s.cosa === 'silenzio').length, 0);
  b.avanza(1);
  assert.equal(b.suona(), false, 'a 10:00 la suoneria tace');
  b.avanza(70 * MIN);
  const bip = b.suoni.filter((s) => s.cosa === 'bip');
  assert.equal(bip.length, 60, 'un bip al minuto per un\'ora');
  assert.equal(bip[0].t, scaduto + 10 * MIN);
  assert.equal(bip[59].t, scaduto + 69 * MIN);
  for (let i = 1; i < bip.length; i++) assert.equal(bip[i].t - bip[i - 1].t, MIN);
  assert.ok(bip.every((s) => s.tono === 'bell' && s.vol === 80), 'il bip è il motivo e il volume scelti');
  assert.equal(b.suoni.filter((s) => s.cosa === 'ring').length, 1);
  assert.equal(b.timer(), 0, 'dopo l\'ora dei bip non resta niente in programma');
  assert.equal(b.r.fase(), 'quieta');
});

test('le durate delle Preferenze cambiano i tempi', () => {
  const d = T.durate({ suoneriaDurata: { minuti: 2, bipMinuti: 3 } });
  const b = banco();
  const scaduto = b.ora();
  b.r.applica(scaduto, d, 'gentle', 100);
  b.avanza(2 * MIN - 1);
  assert.equal(b.suona(), true);
  b.avanza(1);
  assert.equal(b.suona(), false);
  b.avanza(60 * MIN);
  const bip = b.suoni.filter((s) => s.cosa === 'bip').map((s) => (s.t - scaduto) / MIN);
  assert.deepEqual(bip, [2, 3, 4]);
});

test('senza bip la suoneria tace e basta', () => {
  const b = banco();
  b.r.applica(b.ora(), T.durate({ suoneriaDurata: { minuti: 1, bipMinuti: 0 } }), 'bell', 100);
  b.avanza(120 * MIN);
  assert.equal(b.suoni.filter((s) => s.cosa === 'bip').length, 0);
  assert.equal(b.suona(), false);
  assert.equal(b.r.fase(), 'quieta');
});

test('«Ferma» in ogni fase azzera tutto: niente suoneria, niente bip dopo', () => {
  for (const quando of [3 * MIN, 25 * MIN, 90 * MIN]) {
    const b = banco();
    b.r.applica(b.ora(), DI_SERIE, 'bell', 100);
    b.avanza(quando);
    const prima = b.suoni.length;
    b.r.applica(null);
    assert.equal(b.suona(), false, `fermata a ${quando / MIN} minuti`);
    assert.equal(b.timer(), 0, `a ${quando / MIN} minuti non resta niente in programma`);
    b.avanza(120 * MIN);
    assert.ok(b.suoni.slice(prima).every((s) => s.cosa === 'silenzio'), 'dopo Ferma non suona più niente');
    assert.equal(b.r.fase(), null);
  }
});

test('gli aggiornamenti ripetuti non fanno ripartire la suoneria né raddoppiare i bip', () => {
  const b = banco();
  const scaduto = b.ora();
  for (let i = 0; i < 5; i++) b.r.applica(scaduto, DI_SERIE, 'bell', 100);
  assert.equal(b.suoni.length, 1);
  b.avanza(15 * MIN + 5000);
  const n = b.suoni.filter((s) => s.cosa === 'bip').length;
  for (let i = 0; i < 5; i++) b.r.applica(scaduto, DI_SERIE, 'bell', 100);
  assert.equal(b.suoni.filter((s) => s.cosa === 'bip').length, n);
  b.r.applica(scaduto, DI_SERIE, 'chime', 100);
  assert.equal(b.suoni.filter((s) => s.cosa === 'bip').length, n, 'cambiare tono non ripete il bip appena suonato');
});

test('una pagina che si accende a metà parte dalla fase giusta', () => {
  const b = banco();
  b.r.applica(b.ora() - 30 * MIN - 1000, DI_SERIE, 'bell', 100);
  assert.equal(b.suoni.some((s) => s.cosa === 'ring'), false, 'mezz\'ora dopo non riparte la suoneria');
  assert.equal(b.suoni.filter((s) => s.cosa === 'bip').length, 1, 'il bip di questo minuto');
  const b2 = banco();
  b2.r.applica(b2.ora() - 3 * 3600000, DI_SERIE, 'bell', 100);
  assert.equal(b2.suoni.length, 0, 'tre ore dopo resta in silenzio');
  assert.equal(b2.r.fase(), 'quieta');
});

test('un timer nuovo che scade fa ripartire la suoneria intera', () => {
  const vecchio = { ringing: true, endsAt: new Date(0).toISOString() };
  const nuovo = { ringing: true, endsAt: new Date(50 * MIN).toISOString() };
  const f = T.faseDi([vecchio, nuovo], 52 * MIN, DI_SERIE);
  assert.equal(f.fase, 'suona');
  assert.equal(f.scaduto, 50 * MIN);
  assert.equal(T.faseDi([{ ringing: false, endsAt: new Date(0).toISOString() }], MIN, DI_SERIE), null);
});

test('una sveglia che si ripete conta da quando ha cominciato a suonare, non dalla volta dopo', () => {
  const sveglia = { ringing: true, suonaDa: new Date(0).toISOString(), endsAt: new Date(24 * 3600000).toISOString() };
  assert.equal(T.faseDi([sveglia], 20 * MIN, DI_SERIE).fase, 'bip');
});

test('durate fuori scala o rotte: al limite, o quella di serie', () => {
  assert.deepEqual(T.durate({ suoneriaDurata: { minuti: 0, bipMinuti: -4 } }), { minuti: 1, bipMinuti: 0 });
  assert.deepEqual(T.durate({ suoneriaDurata: { minuti: 9999, bipMinuti: 9999 } }), { minuti: 120, bipMinuti: 600 });
  assert.deepEqual(T.durate({ suoneriaDurata: { minuti: 'boh', bipMinuti: '' } }), DI_SERIE);
  assert.deepEqual(T.durate(null), DI_SERIE);
});

test('la nuova suoneria di serie è calda, e chi ne ha salvata una la ritrova', () => {
  const S = globalThis.SN_STORAGE;
  assert.equal(S.normalizza({}).timerRingtone, 'bell', 'a chi non ha mai scelto, il campanello');
  for (const scelta of ['default', 'gentle', 'urgent', 'chime']) {
    assert.equal(S.normalizza({ timerRingtone: scelta }).timerRingtone, scelta, `chi aveva «${scelta}» lo tiene`);
  }
});
