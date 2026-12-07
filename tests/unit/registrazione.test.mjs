// #2373 — la registrazione dello schermo (src/shared/registrazione.js): dalla scelta delle tracce ai file da salvare, i
// nomi, il tempo e il conto del disco che avvisa prima di fermarsi. La strada vera: tests/registra-schermo.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/registrazione.js');
const R = globalThis.SN_REGISTRAZIONE;
const TUTTE = { schermo: true, microfono: true, telecamera: true };

test('la scelta delle tracce: un file per lo schermo e uno per la telecamera, il microfono dentro quelli tenuti', () => {
  assert.deepEqual(R.piano(TUTTE, TUTTE).file, [
    { sorgente: 'schermo', video: true, audio: true },
    { sorgente: 'telecamera', video: true, audio: true },
  ]);
  assert.deepEqual(R.piano({ schermo: true }, TUTTE).file, [{ sorgente: 'schermo', video: true, audio: false }]);
  assert.deepEqual(R.piano({ telecamera: true, microfono: true }, TUTTE).file, [{ sorgente: 'telecamera', video: true, audio: true }]);
  assert.deepEqual(R.piano({ schermo: true, telecamera: true }, TUTTE).file, [
    { sorgente: 'schermo', video: true, audio: false },
    { sorgente: 'telecamera', video: true, audio: false },
  ]);
});

test('il solo microfono diventa un file audio; niente scelto è un rifiuto, non un file vuoto', () => {
  assert.deepEqual(R.piano({ microfono: true }, TUTTE).file, [{ sorgente: 'microfono', video: false, audio: true }]);
  assert.match(R.piano({}, TUTTE).rifiuto, /almeno una cosa/);
  assert.match(R.piano({ schermo: false, microfono: false, telecamera: false }, TUTTE).rifiuto, /almeno/);
});

test('una traccia che non c\'è non si salva anche se resta spuntata', () => {
  const senzaCamera = { schermo: true, microfono: true, telecamera: false };
  assert.deepEqual(R.piano(TUTTE, senzaCamera).file, [{ sorgente: 'schermo', video: true, audio: true }]);
  const senzaMic = { schermo: true, microfono: false, telecamera: true };
  assert.deepEqual(R.piano(TUTTE, senzaMic).file.map((f) => f.audio), [false, false]);
  assert.ok(R.piano({ microfono: true }, senzaMic).rifiuto, 'il microfono che non c\'era non diventa un file');
  // Valori che non sono un sì non contano come sì.
  assert.ok(R.piano({ schermo: 'true', microfono: 1 }, TUTTE).rifiuto);
});

test('i nomi dei file dicono cosa contengono e quando, senza i due punti che Windows non accetta', () => {
  const d = new Date(2026, 11, 4, 9, 5, 7);
  assert.equal(R.nomeFile('schermo', d), 'Registrazione schermo 2026-12-04 09.05.07.webm');
  assert.equal(R.nomeFile('telecamera', d), 'Registrazione telecamera 2026-12-04 09.05.07.webm');
  assert.equal(R.nomeFile('microfono', d), 'Registrazione audio 2026-12-04 09.05.07.webm');
  assert.doesNotMatch(R.nomeFile('schermo', new Date('x')), /[:\\/]/);
});

test('il tempo si legge come su un orologio, e un tempo che non si sa è un trattino', () => {
  assert.equal(R.durata(0), '0:00');
  assert.equal(R.durata(3_000), '0:03');
  assert.equal(R.durata(62_500), '1:02');
  assert.equal(R.durata(3_723_000), '1:02:03');
  assert.equal(R.durata(NaN), '–');
  assert.equal(R.durata(-1), '–');
});

test('il disco: avvisa prima, si ferma con la riserva per salvare la copia più grande', () => {
  const MB = 1024 * 1024;
  const vel = 1 * MB; // un mega al secondo
  assert.equal(R.disco({ liberi: 50_000 * MB, scritti: {}, byteAlSecondo: vel }).stato, 'ok');
  // Mancano meno di dieci minuti alla fermata: si dice adesso.
  const vicino = R.disco({ liberi: R.MARGINE_BYTE + 600 * MB, scritti: { schermo: 0 }, byteAlSecondo: vel });
  assert.equal(vicino.stato, 'avviso');
  assert.ok(vicino.secondi > 0 && vicino.secondi <= 600);
  assert.match(R.fraseDisco(vicino), /fra circa \d+ minut/);
  // La copia dello schermo da salvare conta: con 2 GB scritti e 2,2 GB liberi oltre il margine non si va avanti.
  const pieno = R.disco({ liberi: R.MARGINE_BYTE + 2000 * MB, scritti: { schermo: 2100 * MB, microfono: 10 * MB }, byteAlSecondo: vel });
  assert.equal(pieno.stato, 'ferma');
  assert.match(R.fraseDisco(pieno), /tengo quello che c'è/);
  assert.match(R.fraseDisco(pieno, { prima: true }), /libera/);
  // #2373.1: la riserva basta a salvare tutto quello che il riquadro tiene di serie, schermo e telecamera insieme.
  const mezzora = { schermo: 900 * MB, telecamera: 340 * MB, microfono: 30 * MB };
  assert.equal(R.byteDaSalvare(mezzora), 1240 * MB);
  assert.equal(R.disco({ liberi: R.MARGINE_BYTE + 1230 * MB, scritti: mezzora, byteAlSecondo: 0 }).stato, 'ferma');
  assert.notEqual(R.disco({ liberi: R.MARGINE_BYTE + 1300 * MB, scritti: mezzora, byteAlSecondo: 0 }).stato, 'ferma');
  // Il solo microfono si salva da sé: la sua copia conta.
  assert.equal(R.byteDaSalvare({ microfono: 30 * MB }), 30 * MB);
  // Senza un numero del disco non si inventa niente.
  assert.equal(R.disco({ liberi: NaN }).stato, 'ok');
  assert.equal(R.fraseDisco({ stato: 'ok' }), '');
});

test('una traccia che manca si dice in parole, con dove si concede su ogni sistema', () => {
  assert.match(R.fraseTraccia('telecamera', 'assente', 'win32'), /Non trovo la telecamera: registro senza/);
  assert.match(R.fraseTraccia('microfono', 'permesso', 'win32'), /Impostazioni → Privacy/);
  assert.match(R.fraseTraccia('microfono', 'permesso', 'darwin'), /Impostazioni di sistema/);
  assert.match(R.fraseTraccia('telecamera', 'permesso', 'linux'), /impostazioni del sistema/);
  assert.match(R.fraseTraccia('schermo', 'permesso', 'darwin'), /non lascia registrare lo schermo/);
  assert.equal(R.motivoErrore('NotAllowedError'), 'permesso');
  assert.equal(R.motivoErrore('NotFoundError'), 'assente');
  assert.equal(R.motivoErrore('NotReadableError'), 'errore');
});
