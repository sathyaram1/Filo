// #2556 — le combinazioni di tasti delle azioni del tasto destro: come si leggono, chi le rifiuta e con che parole, e
// cosa succede tasto dopo tasto quando si usano.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const f of ['constants.js', 'tasti.js', 'disposizioneIcone.js', 'combinazioni.js']) require(join(ROOT, 'src', 'shared', f));
const C = globalThis.SN_COMBINAZIONI;
const D = globalThis.SN_DISPOSIZIONE_ICONE;

const dom = (key, mods = {}) => ({
  key, code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : '',
  ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods,
});
// Come li passa `before-input-event` nel main.
const main = (key, mods = {}) => ({ type: 'keyDown', ...dom(key), control: false, alt: false, meta: false, shift: false, ...mods });

test('un valore si legge in passi: tasti insieme, sequenze, e niente lettera da sola', () => {
  assert.deepEqual(C.passi('Ctrl+Alt+J'), ['Ctrl+Alt+J']);
  assert.deepEqual(C.passi('G I'), ['G', 'I']);
  assert.deepEqual(C.passi('Ctrl+Alt+K C'), ['Ctrl+Alt+K', 'C']);
  for (const no of ['', 'G', 'A B C D', 'Shift+A', 'boh', null]) assert.equal(C.passi(no), null, String(no));
});

test('una combinazione già presa è rifiutata dicendo da chi', () => {
  const dice = (azione, v, mappa) => C.testoRifiuto(C.rifiuto(azione, v, mappa, false), false);
  assert.match(dice('copy', 'Alt+T'), /Alt\+T/);
  assert.match(dice('copy', 'Alt+T'), /[Tt]rad/, 'di Filo: nomina la funzione che la usa');
  assert.match(dice('copy', 'Ctrl+C'), /Ctrl\+C/);
  assert.match(dice('copy', 'Ctrl+Alt+J', { search: 'Ctrl+Alt+J' }), /«Cerca»/);
  assert.match(dice('copy', 'G', {}), /da sola partirebbe per sbaglio/);
  assert.match(dice('copy', 'G I', { search: 'G I C' }), /si confonde con G poi I poi C, la combinazione di «Cerca»/);
  assert.equal(C.rifiuto('search', 'Ctrl+Alt+J', { search: 'Ctrl+Alt+J' }, false), null, 'la sua non la urta');
  assert.equal(C.rifiuto('copy', 'Ctrl+Alt+J', {}, false), null);
  assert.equal(C.rifiuto('copy', 'G I', {}, false), null);
});

test('su Mac una combinazione della barra dei menu si rifiuta', () => {
  const r = C.rifiuto('copy', 'Ctrl+Q', {}, true);
  assert.ok(r, 'Cmd+Q chiude il programma prima che la pagina la veda');
  assert.match(C.testoRifiuto(r, true), /⌘/);
});

test('due azioni si scambiano le combinazioni in una richiesta sola, e una rifiutata tiene la sua', () => {
  const ora = { copy: 'Ctrl+Alt+J', search: 'Ctrl+Alt+K' };
  assert.deepEqual(C.daScrivere({ copy: 'Ctrl+Alt+K', search: 'Ctrl+Alt+J' }, ora, false),
    { valori: { copy: 'Ctrl+Alt+K', search: 'Ctrl+Alt+J' }, rifiutate: [] });
  const r = C.daScrivere({ copy: 'Ctrl+Alt+K' }, ora, false);
  assert.deepEqual(r.valori, {});
  assert.equal(r.rifiutate[0][1].azione, 'Cerca');
  assert.deepEqual(C.daScrivere({ copy: '' }, ora, false).valori, { copy: '' }, 'togliere passa sempre');
});

test('l\'azione detta a parole si risolve, e una che non c\'è torna vuota', () => {
  assert.equal(C.risolvi('Cerca'), 'search');
  assert.equal(C.risolvi('copy'), 'copy');
  assert.equal(C.risolvi('@screenshot'), '@screenshot');
  assert.equal(C.risolvi('fai il caffè'), '');
  for (const k of Object.keys(D.VERBI)) assert.equal(C.risolvi(C.nome(k)), k, `${k}: il suo nome in Preferenze la ritrova`);
  for (const k of Object.keys(D.ICONE)) assert.equal(C.risolvi(C.nome(`@${k}`)).replace('@', '') === k || !!D.VERBI[C.risolvi(C.nome(`@${k}`))], true, k);
});

test('i nomi nell\'elenco di Preferenze sono tutti diversi', () => {
  const nomi = Object.keys(D.VERBI).map(C.nome).concat(Object.keys(D.ICONE).map((id) => C.nome(`@${id}`)));
  assert.deepEqual(nomi.filter((n, i) => nomi.indexOf(n) !== i), []);
});

test('detta in parole: «Ctrl J», «G poi I», «ctrl alt k, c»', () => {
  assert.equal(C.daScritta('ctrl alt j', false).valore, 'Ctrl+Alt+J');
  assert.equal(C.daScritta('G poi I', false).valore, 'G I');
  assert.equal(C.daScritta('Ctrl+Alt+K, c', false).valore, 'Ctrl+Alt+K C');
  assert.ok(C.daScritta('pippo', false).rifiuto);
  assert.equal(C.daScritta('   ', false), null);
});

test('scegliere premendo: una coi modificatori si chiude da sola, una lettera aspetta la seconda', async () => {
  const esiti = [];
  const reg = () => C.registratore({ cambia: () => {}, fine: (v) => esiti.push(v), rifiuta: (r) => esiti.push(r.tipo), esplicita: false, attesaMs: 20 });
  const aspetta = () => new Promise((ok) => { setTimeout(ok, 60); });
  const a = reg();
  a.tasto(dom('Control', { ctrlKey: true }));
  a.tasto(dom('j', { ctrlKey: true, altKey: true }));
  await aspetta();
  assert.deepEqual(esiti, ['Ctrl+Alt+J']);
  esiti.length = 0;
  const b = reg();
  b.tasto(dom('g'));
  await aspetta();
  assert.deepEqual(esiti, [], 'una lettera da sola non è una scelta: si aspetta');
  b.tasto(dom('i'));
  await aspetta();
  assert.deepEqual(esiti, ['G I']);
  esiti.length = 0;
  const c = reg();
  c.tasto(dom('g'));
  c.ferma();
  await aspetta();
  assert.deepEqual(esiti, []);
});

const voci = (m) => C.lista(m, false);

test('usare: i tasti insieme partono subito, anche in un campo, e la pagina non li riceve', () => {
  const a = C.ascolto({ esplicita: false });
  const v = voci({ copy: 'Ctrl+Alt+J' });
  assert.deepEqual(a.tasto(main('j', { control: true, alt: true }), { voci: v, nelCampo: true }), { prendi: true, azione: 'copy' });
  assert.equal(a.tasto(main('j'), { voci: v, nelCampo: false }).prendi, false);
});

test('usare: una sequenza di lettere scatta fuori dai campi, e in un campo non tocca niente', () => {
  const v = voci({ search: 'G I' });
  const dentro = C.ascolto({ esplicita: false });
  assert.deepEqual(dentro.tasto(main('g'), { voci: v, nelCampo: true }), { prendi: false });
  assert.deepEqual(dentro.tasto(main('i'), { voci: v, nelCampo: true }), { prendi: false });
  const fuori = C.ascolto({ esplicita: false });
  assert.deepEqual(fuori.tasto(main('g'), { voci: v, nelCampo: false }), { prendi: true, attesa: true });
  assert.deepEqual(fuori.tasto(main('i'), { voci: v, nelCampo: false }), { prendi: true, azione: 'search' });
});

test('usare: una sequenza mai finita torna alla pagina, nell\'ordine premuto', () => {
  const v = voci({ search: 'G I' });
  const a = C.ascolto({ esplicita: false });
  a.tasto(main('g'), { voci: v, nelCampo: false });
  const r = a.tasto(main('x'), { voci: v, nelCampo: false });
  assert.deepEqual([r.prendi, r.rimetti.map((e) => e.key)], [true, ['g', 'x']]);
  a.tasto(main('g'), { voci: v, nelCampo: false });
  assert.deepEqual(a.scaduta().map((e) => e.key), ['g']);
  assert.equal(a.inAttesa(), false);
});

test('usare: un tasto tenuto premuto non riparte e non arriva alla pagina', () => {
  const a = C.ascolto({ esplicita: false });
  const v = voci({ copy: 'Ctrl+Alt+J' });
  assert.deepEqual(a.tasto({ ...main('j', { control: true, alt: true }), isAutoRepeat: true }, { voci: v, nelCampo: false }), { prendi: true });
});

test('una scorciatoia di Filo non si mette su una combinazione già data', () => {
  assert.deepEqual(C.presi({ copy: 'Ctrl+Alt+J', search: 'G I' }).map((x) => x[0]), ['Ctrl+Alt+J']);
  const T = globalThis.SN_TASTI;
  try {
    T.usaScorciatoieFilo({}, { copy: 'Ctrl+Alt+J' });
    const id = T.AZIONI_FILO[0].id;
    const r = T.rifiutoScorciatoiaFilo(id, 'Ctrl+Alt+J', false);
    assert.ok(r);
    assert.match(T.testoRifiutoFilo(r, false), /«Copia»/);
  } finally { T.usaScorciatoieFilo({}, {}); }
});
