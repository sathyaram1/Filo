// La logica del lettore audio (#3492): musica o parlato (da lì dipende se il suono parte da solo), il punto da cui suona
// ogni frase, e il brano che parte dopo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { musica, parlato } from '../helpers/audioDiProva.mjs';

createRequire(import.meta.url)('../../src/shared/lettoreAudio.js');
const L = globalThis.SN_LETTORE_AUDIO;

const RATE = 16000;
const campioni = (wav) => {
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  return Float32Array.from({ length: (wav.byteLength - 44) / 2 }, (_, i) => v.getInt16(44 + i * 2, true) / 32768);
};

test('una canzone è musica e una voce è parlato: solo la prima parte da sola', () => {
  assert.equal(L.musicaOParlato([campioni(musica(20))], RATE), 'musica');
  assert.equal(L.musicaOParlato([campioni(parlato(20))], RATE), 'parlato');
  assert.notEqual(L.musicaOParlato([new Float32Array(RATE * 5)], RATE), 'musica', 'il silenzio non è musica');
  assert.notEqual(L.musicaOParlato([], RATE), 'musica', 'senza il suono, nel dubbio resta fermo');
});

// Un rumore basso e continuo sotto la voce, `db` più piano di lei.
function conRumore(voce, db, fai) {
  let s = 11;
  const caso = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 1073741824 - 1; };
  const media = (x) => Math.sqrt(x.reduce((t, v) => t + v * v, 0) / x.length);
  const rumore = fai(voce.length, caso);
  const k = (media(voce) * 10 ** (-db / 20)) / media(rumore);
  return voce.map((v, i) => v + rumore[i] * k);
}

test('un vocale col vento o un brusio sotto non passa per musica: resta fermo, e si può trascrivere', () => {
  const vento = (n, caso) => { let y = 0; return Float32Array.from({ length: n }, () => (y = y * 0.98 + caso() * 0.2)); };
  const stanza = (n, caso) => Float32Array.from({ length: n }, caso);
  const ronzio = (n) => Float32Array.from({ length: n }, (_, i) => [50, 100, 150].reduce((t, f) => t + Math.sin((2 * Math.PI * f * i) / RATE) / f, 0));
  for (const [nome, fai] of Object.entries({ vento, stanza, ronzio })) {
    for (const db of [18, 12, 8]) {
      assert.equal(L.musicaOParlato([conRumore(campioni(parlato(30)), db, fai)], RATE), 'parlato', `${nome}, ${db} dB sotto la voce`);
    }
  }
  assert.equal(L.musicaOParlato([conRumore(campioni(musica(30)), 20, stanza)], RATE), 'musica', 'una canzone con un fruscio resta musica');
});

test('le frasi di un tratto cominciano alla pausa vicina, in ordine, e coprono il tratto', () => {
  // Venti secondi, dieci punti al secondo, con un silenzio fra 7 e 8.
  const punti = Uint8Array.from({ length: 200 }, (_, i) => (i >= 70 && i < 80 ? 0 : 200));
  const f = L.frasiConTempo('Il muro è 3.40 metri. Poi chiama il Ferrari, e chiedi il prezzo delle piastrelle nuove.', 0, 20, { alSecondo: 10, punti });
  assert.deepEqual(f.map((x) => x.testo), ['Il muro è 3.40 metri.', 'Poi chiama il Ferrari, e chiedi il prezzo delle piastrelle nuove.']);
  assert.ok(f[1].da >= 6.5 && f[1].da <= 8.5, `la seconda frase comincia a ${f[1].da}`);
  assert.equal(f[0].a, f[1].da);
  assert.equal(f[1].a, 20);
  assert.equal(L.fraseA(f, 3), 0);
  assert.equal(L.fraseA(f, 15), 1);
  assert.deepEqual(L.frasiConTempo('   ', 0, 20), []);
});

test('dopo un brano viene il prossimo che è musica: salta il parlato, le registrazioni e i file saltati dall\'utente', () => {
  const coda = ['01.mp3', 'Nuova registrazione 14.m4a', '02.mp3', '03.mp3'];
  assert.equal(L.prossimo(coda, '01.mp3'), '02.mp3');
  assert.equal(L.prossimo(coda, '01.mp3', { registrazioni: true }), 'Nuova registrazione 14.m4a');
  assert.equal(L.prossimo(coda, '01.mp3', { salta: ['02.mp3'] }), '03.mp3');
  assert.equal(L.prossimo(coda, '01.mp3', { tipi: { '02.mp3': 'parlato' } }), '03.mp3');
  assert.equal(L.prossimo(coda, '03.mp3'), null);
});
