// Dettare a lungo (#4313): finché si parla l'ascolto non si chiude, nemmeno con pause per pensare; si chiude dopo tanto
// silenzio (o solo rumore) e lo dice. Il microfono è finto e i minuti passano di corsa; segmentatore e coda sono i veri.

import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['constants.js', 'messages.js', 'i18n.js', 'chatErrors.js', 'dictationSegmenter.js']) {
  require(`../../src/shared/${f}`);
}

const RATE = 16000;
const avvisi = [];
const mandati = [];
let trascrivi = () => 'frase';
globalThis.SN_POPUP = { showToast: (t) => avvisi.push(t) };
globalThis.chrome = { runtime: { sendMessage: async (m) => {
  mandati.push(m);
  return m.type === globalThis.SN_MSG.MSG.AI_REQUEST ? { ok: true, text: trascrivi() } : { ok: true };
} } };
let campioni = null;
globalThis.SN_MICROFONO_CORNICE = { apri: async ({ suDati }) => { campioni = suDati; return { rate: RATE, chiudi() {} }; } };
require('../../src/shared/ascolto.js');
const A = globalThis.SN_ASCOLTO;
const t = globalThis.SN_I18N.t;

const SECONDO = { voce: Float32Array.from({ length: RATE }, (_, i) => 0.3 * Math.sin(i / 6)), zitto: new Float32Array(RATE) };
async function passano(secondi, cosa) {
  for (let i = 0; i < secondi; i++) {
    campioni(SECONDO[cosa]);
    mock.timers.tick(1000);
    await new Promise((r) => setImmediate(r));
  }
}
async function detta(op) {
  avvisi.length = 0;
  mandati.length = 0;
  const visto = { frasi: [], fine: null };
  await A.avvia({ lang: 'it-IT', suFrase: (f) => visto.frasi.push(f), suFine: (e) => { visto.fine = e; }, ...op });
  return visto;
}
const suoni = () => mandati.filter((m) => m.type === globalThis.SN_MSG.MSG.DETTATURA_CHIUSA).length;

test.before(() => mock.timers.enable({ apis: ['setTimeout'] }));
test.after(() => mock.timers.reset());

test('dieci minuti con pause di venti secondi entrano tutti; un minuto di silenzio chiude e lo dice', async () => {
  let n = 0;
  trascrivi = () => `frase ${++n}`;
  const visto = await detta({ silenzioLungoMs: 60_000 });
  for (let giro = 0; giro < 20; giro++) {
    await passano(10, 'voce');
    await passano(20, 'zitto');
  }
  assert.equal(visto.fine, null, 'si è chiusa mentre si dettava');
  assert.equal(visto.frasi.length, 20);
  assert.equal(visto.frasi.at(-1), 'frase 20');
  await passano(45, 'zitto');
  assert.equal(visto.fine?.motivo, 'tempo');
  assert.deepEqual(avvisi, [t('voce_silenzio')]);
  assert.equal(suoni(), 1, 'chi non guarda lo schermo deve sentirlo');
});

test('microfono di una chat: sei minuti di parlato continuo non si chiudono a metà, la pausa breve sì', async () => {
  const visto = await detta({ fineDaSola: { silenceMs: 2000, waitMs: 8000 } });
  await passano(360, 'voce');
  assert.equal(visto.fine, null);
  await passano(3, 'zitto');
  assert.equal(visto.fine?.motivo, 'finito');
  assert.equal(suoni(), 0);
});

test('un rumore continuo senza parole non tiene acceso il microfono per sempre', async () => {
  trascrivi = () => '';
  const visto = await detta({ silenzioLungoMs: 60_000 });
  await passano(90, 'voce');
  assert.equal(visto.fine?.motivo, 'tempo');
  assert.deepEqual(avvisi, [t('voce_silenzio')]);
});
