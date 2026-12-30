// #1982 — la tastiera su schermo (src/shared/tastieraSchermo.js): cosa manda ogni tasto, Maiusc e Bloc Maiusc, le
// disposizioni, le misure e le impostazioni. La strada vera: tests/tastiera-schermo.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/tastieraSchermo.js');
const K = globalThis.SN_TASTIERA_SCHERMO;

const trova = (disp, strato, pred) => {
  const righe = K.righe(disp, strato);
  for (let r = 0; r < righe.length; r++) for (let i = 0; i < righe[r].length; i++) if (pred(righe[r][i])) return righe[r][i];
  return null;
};
const lettera = (disp, c) => trova(disp, 'lettere', (k) => k.c === c);
const speciale = (t, disp = 'it') => trova(disp, 'lettere', (k) => k.t === t);
const caratteri = (eventi) => eventi.filter((e) => e.type === 'char').map((e) => e.keyCode).join('');

test('una lettera arriva come tasto giù, carattere e tasto su, come da una tastiera vera', () => {
  const { eventi, stato } = K.premi(lettera('it', 'a'), {});
  assert.deepEqual(eventi.map((e) => e.type), ['keyDown', 'char', 'keyUp']);
  assert.equal(caratteri(eventi), 'a');
  assert.equal(eventi[0].keyCode, 'A');
  assert.equal(stato.shift, false);
});

test('Maiusc vale per il tasto dopo e si spegne; Bloc Maiusc resta finché non lo si ripreme', () => {
  let s = K.premi(speciale('Shift'), {}).stato;
  assert.equal(s.shift, true);
  let r = K.premi(lettera('it', 'c'), s);
  assert.equal(caratteri(r.eventi), 'C');
  assert.deepEqual(r.eventi[0].modifiers, ['shift']);
  assert.equal(r.stato.shift, false);
  assert.equal(caratteri(K.premi(lettera('it', 'c'), r.stato).eventi), 'c');

  s = K.premi(speciale('CapsLock'), {}).stato;
  r = K.premi(lettera('it', 'è'), s);
  assert.equal(caratteri(r.eventi), 'È');
  assert.equal(caratteri(K.premi(lettera('it', 'b'), r.stato).eventi), 'B', 'Bloc Maiusc resta acceso');
  assert.equal(K.premi(speciale('CapsLock'), r.stato).stato.caps, false);
});

test('la disposizione italiana ha le accentate e l\'apostrofo; Maiusc sull\'apostrofo dà il punto di domanda', () => {
  for (const c of ['à', 'è', 'é', 'ì', 'ò', 'ù', '\'']) assert.ok(lettera('it', c) || trova('it', 'lettere', (k) => k.c === c), c);
  const apo = trova('it', 'lettere', (k) => k.c === '\'');
  assert.equal(K.carattere(apo, { shift: true }), '?');
  assert.equal(K.carattere(apo, { caps: true }), '\'', 'Bloc Maiusc non tocca i segni');
  // Le accentate non hanno un tasto fisico per Electron: arrivano come solo carattere.
  assert.deepEqual(K.premi(lettera('it', 'ò'), {}).eventi.map((e) => e.type), ['char']);
  assert.equal(lettera('en', 'à'), null);
});

test('lo strato dei simboli ha le cifre e si alterna con le lettere', () => {
  const s = K.premi(speciale('Strato'), {}).stato;
  assert.equal(s.strato, 'simboli');
  for (const c of '0123456789@€') assert.ok(trova('it', 'simboli', (k) => k.c === c), c);
  assert.equal(K.premi(speciale('Strato'), s).stato.strato, 'lettere');
});

test('Invio è tasto giù, il carattere di ritorno e tasto su: è il carattere che fa partire il modulo', () => {
  const { eventi } = K.premi(speciale('Enter'), {});
  assert.deepEqual(eventi.map((e) => [e.type, e.keyCode]), [['keyDown', 'Return'], ['char', '\r'], ['keyUp', 'Return']]);
});

test('Cancella, Tab, Esc e le frecce sono tasti senza carattere; Maiusc resta sulle frecce per selezionare', () => {
  for (const [t, codice] of [['Backspace', 'Backspace'], ['Tab', 'Tab'], ['Escape', 'Escape'], ['Left', 'Left'], ['Up', 'Up']]) {
    const { eventi } = K.premi(speciale(t), {});
    assert.deepEqual(eventi.map((e) => [e.type, e.keyCode]), [['keyDown', codice], ['keyUp', codice]], t);
  }
  const r = K.premi(speciale('Left'), { shift: true });
  assert.deepEqual(r.eventi[0].modifiers, ['shift']);
  assert.equal(r.stato.shift, true);
  assert.equal(K.premi(speciale('Tab'), { shift: true }).stato.shift, false);
});

test('lo spazio scrive uno spazio, e un tasto ignoto non manda niente', () => {
  assert.equal(caratteri(K.premi(speciale('Spazio'), {}).eventi), ' ');
  assert.deepEqual(K.premi(null, {}).eventi, []);
  assert.equal(K.tastoA('it', 'lettere', 99, 0), null);
  assert.equal(K.tastoA('it', 'lettere', 0, -1), null);
});

test('si ripetono i tasti che scrivono o muovono, non Maiusc, lo strato né Esc', () => {
  assert.ok(K.siRipete(lettera('it', 'a')));
  assert.ok(K.siRipete(speciale('Backspace')));
  assert.ok(K.siRipete(speciale('Left')));
  for (const t of ['Shift', 'CapsLock', 'Strato', 'Escape']) assert.equal(K.siRipete(speciale(t)), false, t);
});

test('le impostazioni fuori forma tornano a quelle di serie, nei limiti', () => {
  assert.deepEqual(K.opzioni(null), { disposizione: 'auto', tasto: 44, opacita: 100 });
  assert.deepEqual(K.opzioni({ disposizione: 'fr', tasto: 9999, opacita: 1 }), { disposizione: 'auto', tasto: K.TASTO.max, opacita: K.OPACITA.min });
  assert.equal(K.opzioni({ tasto: 'grande' }).tasto, K.DIMENSIONI.grande);
  assert.equal(K.dimensioneDi(K.DIMENSIONI.piccola), 'piccola');
  assert.equal(K.dimensioneDi(51), '');
});

test('«auto» segue la lingua di Filo, e una lingua che la tastiera non ha prende l\'italiana', () => {
  assert.equal(K.disposizioneEffettiva('auto', 'it'), 'it');
  assert.equal(K.disposizioneEffettiva('auto', 'en-US'), 'en');
  assert.equal(K.disposizioneEffettiva('auto', 'de'), 'it');
  assert.equal(K.disposizioneEffettiva('en', 'it'), 'en');
});

test('la misura cresce col tasto, e la maniglia ritrova il tasto dalla larghezza', () => {
  const p = K.misura('it', K.DIMENSIONI.piccola);
  const g = K.misura('it', K.DIMENSIONI.grande);
  assert.ok(g.width > p.width && g.height > p.height);
  for (const t of [30, 44, 58, 80]) assert.equal(K.tastoPerLarghezza('it', K.misura('it', t).width), t);
});

test('la posa resta dentro la finestra: senza posa in basso al centro, fuori si riporta dentro', () => {
  const area = { x: 100, y: 50, width: 1000, height: 700 };
  const dim = { width: 600, height: 200 };
  assert.deepEqual(K.dentro(null, area, dim), { x: 200, y: 484, width: 600, height: 200 });
  assert.deepEqual(K.dentro({ x: 5000, y: -40 }, area, dim), { x: 400, y: 0, width: 600, height: 200 });
  // Il campo in cui si scrive in basso (la chat della home): senza posa la tastiera gli sta sopra, non addosso.
  const campo = { x: 300, y: 600, width: 400, height: 60 };
  assert.deepEqual(K.dentro(null, area, dim, campo), { x: 200, y: 388, width: 600, height: 200 });
  // Un campo lontano dal basso non la sposta; uno alto quanto la finestra la manda in cima. Una posa scelta dall'utente
  // resta la sua.
  assert.equal(K.dentro(null, area, dim, { x: 300, y: 450, width: 400, height: 40 }).y, 238);
  assert.equal(K.dentro(null, area, dim, { x: 300, y: 100, width: 400, height: 40 }).y, 484);
  assert.equal(K.dentro(null, area, dim, { x: 300, y: 100, width: 400, height: 500 }).y, 0);
  assert.equal(K.dentro({ x: 10, y: 480 }, area, dim, campo).y, 480);
  // Una finestra più stretta della tastiera: la tastiera si stringe, non esce.
  assert.equal(K.dentro({ x: 0, y: 0 }, { x: 0, y: 0, width: 300, height: 100 }, dim).width, 300);
});
