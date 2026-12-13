// #1715.2: fuori dallo schermo intero il main prende l'Esc di un documento riscritto solo se lì c'è un menu o un riquadro
// di Filo aperto. Qui chi lo dice (src/preload/pezziAperti.js) e chi lo usa (src/main/escAiPezziDiFilo.js); il giro vero
// sta in tests/esc-sito-che-si-tiene-il-tasto.spec.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const crea = require('../../src/preload/pezziAperti.js');
const Esc = require('../../src/main/escAiPezziDiFilo.js');

function uiFinta() {
  const vivi = [];
  const osservatori = [];
  return {
    vivi,
    aperti: () => vivi.slice(),
    onMark: (fn) => { osservatori.push(fn); },
    marca: (el) => { for (const fn of osservatori) fn(el); },
  };
}

test('prima della riscrittura non dice niente, nemmeno con un menu aperto', () => {
  const ui = uiFinta();
  const detti = [];
  const p = crea((si) => detti.push(si), () => ui);
  p.segui();
  ui.vivi.push({ tagName: 'DIV' });
  ui.marca({ tagName: 'DIV' });
  p.ricontrolla();
  assert.deepEqual(detti, []);
});

test('riscritto: dice aperto alla nascita del menu e chiuso al primo controllo dopo che se n\'è andato', () => {
  const ui = uiFinta();
  const detti = [];
  const p = crea((si) => detti.push(si), () => ui);
  p.riscritto();
  assert.deepEqual(detti, [], 'niente di aperto: niente da dire');
  const menu = { tagName: 'DIV' };
  ui.marca(menu);
  assert.deepEqual(detti, [true], 'appena marcato, prima ancora di stare nel documento');
  ui.vivi.push(menu);
  p.ricontrolla();
  assert.deepEqual(detti, [true], 'non si ripete');
  ui.vivi.length = 0;
  p.ricontrolla();
  assert.deepEqual(detti, [true, false]);
});

test('fogli di stile marcati non contano come pezzi aperti', () => {
  const ui = uiFinta();
  const detti = [];
  const p = crea((si) => detti.push(si), () => ui);
  p.riscritto();
  const foglio = { tagName: 'STYLE' };
  ui.marca(foglio);
  ui.vivi.push(foglio, { tagName: 'link' });
  p.ricontrolla();
  assert.deepEqual(detti, []);
});

test('la chiusura che nessuno annuncia si vede da sola', async () => {
  const ui = uiFinta();
  const detti = [];
  const p = crea((si) => detti.push(si), () => ui);
  p.riscritto();
  const riquadro = { tagName: 'DIV' };
  ui.vivi.push(riquadro);
  ui.marca(riquadro);
  ui.vivi.length = 0;
  await new Promise((r) => setTimeout(r, 400));
  assert.deepEqual(detti, [true, false]);
});

function schedaFinta() {
  const mandati = [];
  const frame = { processId: 1, routingId: 7, detached: false, send: (...a) => mandati.push(a) };
  const wc = { _filoActiveFrame: frame, focusedFrame: frame, mainFrame: frame, isDestroyed: () => false, sendInputEvent() {} };
  return { wc, frame, mandati };
}
const ESC = { type: 'keyDown', key: 'Escape', code: 'Escape' };

test('il main: a finestra normale prende l\'Esc del documento riscritto solo mentre lì c\'è un pezzo aperto', () => {
  const { wc, frame, mandati } = schedaFinta();
  Esc.segna(wc, frame);
  const nonUsato = () => {};
  assert.equal(Esc.tasto(wc, ESC, nonUsato, { soloConPezzi: true }), false, 'niente aperto: l\'Esc resta della pagina');
  Esc.pezzi(wc, frame, true);
  assert.equal(Esc.tasto(wc, ESC, nonUsato, { soloConPezzi: true }), true, 'menu aperto: passa da Filo');
  Esc.risposta(wc, mandati[0][1], true);
  Esc.pezzi(wc, frame, false);
  assert.equal(Esc.tasto(wc, ESC, nonUsato, { soloConPezzi: true }), false, 'chiuso il menu, torna della pagina');
  assert.equal(Esc.tasto(wc, ESC, nonUsato), true, 'a schermo intero passa sempre da Filo');
  Esc.risposta(wc, mandati[1][1], true);
});

test('il main: un documento nuovo nello stesso riquadro non eredita i pezzi del vecchio', () => {
  const { wc, frame } = schedaFinta();
  Esc.segna(wc, frame);
  Esc.pezzi(wc, frame, true);
  Esc.dimentica(wc, frame.processId, frame.routingId);
  Esc.segna(wc, frame);
  assert.equal(Esc.tasto(wc, ESC, () => {}, { soloConPezzi: true }), false);
});
