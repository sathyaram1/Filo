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
for (const f of ['constants.js', 'i18n.js', 'tasti.js', 'disposizioneIcone.js', 'combinazioni.js']) require(join(ROOT, 'src', 'shared', f));
const C = globalThis.SN_COMBINAZIONI;
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const PC = 'win32';
const MAC = 'darwin';

const dom = (key, mods = {}) => ({
  key, code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : '',
  ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods,
});
// Come li passa `before-input-event` nel main.
const main = (key, mods = {}) => ({ type: 'keyDown', ...dom(key), control: false, alt: false, meta: false, shift: false, ...mods });

test('un valore si legge in passi: tasti insieme, sequenze, e niente lettera da sola', () => {
  assert.deepEqual(C.passi('Alt+J'), ['Alt+J']);
  assert.deepEqual(C.passi('G I'), ['G', 'I']);
  assert.deepEqual(C.passi('Alt+K C'), ['Alt+K', 'C']);
  for (const no of ['', 'G', 'A B C D', 'Shift+A', 'boh', null]) assert.equal(C.passi(no), null, String(no));
});

test('una combinazione già presa è rifiutata dicendo da chi', () => {
  const dice = (azione, v, mappa) => C.testoRifiuto(C.rifiuto(azione, v, mappa, PC), PC);
  assert.match(dice('copy', 'Alt+T'), /Alt\+T/);
  assert.match(dice('copy', 'Alt+T'), /[Tt]rad/, 'di Filo: nomina la funzione che la usa');
  assert.match(dice('copy', 'Ctrl+C'), /Ctrl\+C/);
  assert.match(dice('copy', 'Alt+J', { search: 'Alt+J' }), /«Cerca»/);
  assert.match(dice('copy', 'G', {}), /da sola partirebbe per sbaglio/);
  assert.match(dice('copy', 'G I', { search: 'G I C' }), /si confonde con G poi I poi C, la combinazione di «Cerca»/);
  assert.equal(C.rifiuto('search', 'Alt+J', { search: 'Alt+J' }, PC), null, 'la sua non la urta');
  assert.equal(C.rifiuto('copy', 'Alt+J', {}, PC), null);
  assert.equal(C.rifiuto('copy', 'G I', {}, PC), null);
});

test('su Mac una combinazione della barra dei menu si rifiuta', () => {
  const r = C.rifiuto('copy', 'Ctrl+Q', {}, MAC);
  assert.ok(r, 'Cmd+Q chiude il programma prima che la pagina la veda');
  assert.match(C.testoRifiuto(r, MAC), /Cmd\+Q è già in uso \(chiude Filo\)/);
});

test('su Windows Ctrl+Alt è AltGr e scrive caratteri: si rifiuta col motivo', () => {
  assert.match(C.testoRifiuto(C.rifiuto('copy', 'Ctrl+Alt+J', {}, PC), PC), /AltGr/);
});

test('due azioni si scambiano le combinazioni in una richiesta sola, e una rifiutata tiene la sua', () => {
  const ora = { copy: 'Alt+J', search: 'Alt+K' };
  assert.deepEqual(C.daScrivere({ copy: 'Alt+K', search: 'Alt+J' }, ora, PC),
    { valori: { copy: 'Alt+K', search: 'Alt+J' }, rifiutate: [] });
  const r = C.daScrivere({ copy: 'Alt+K' }, ora, PC);
  assert.deepEqual(r.valori, {});
  assert.equal(r.rifiutate[0][1].azione, 'Cerca');
  assert.deepEqual(C.daScrivere({ copy: '' }, ora, PC).valori, { copy: '' }, 'togliere passa sempre');
});

test('l\'azione detta a parole si risolve, e una che non c\'è torna vuota', () => {
  assert.equal(C.risolvi('Cerca'), 'search');
  assert.equal(C.risolvi('copy'), 'copy');
  assert.equal(C.risolvi('@screenshot'), '@screenshot');
  assert.equal(C.risolvi('fai il caffè'), '');
  for (const k of Object.keys(D.VERBI)) assert.equal(C.risolvi(C.nome(k)), k, `${k}: il suo nome in Preferenze la ritrova`);
  for (const k of Object.keys(D.ICONE)) assert.equal(C.risolvi(C.nome(`@${k}`)), `@${k}`);
});

test('i nomi nell\'elenco di Preferenze sono tutti diversi', () => {
  const nomi = Object.keys(D.VERBI).map(C.nome).concat(Object.keys(D.ICONE).map((id) => C.nome(`@${id}`)));
  assert.deepEqual(nomi.filter((n, i) => nomi.indexOf(n) !== i), []);
});

test('detta in parole: «alt j», «G poi I», «Alt+K, c»', () => {
  assert.equal(C.daScritta('alt j', PC).valore, 'Alt+J');
  assert.equal(C.daScritta('G poi I', PC).valore, 'G I');
  assert.equal(C.daScritta('Alt+K, c', PC).valore, 'Alt+K C');
  assert.ok(C.daScritta('pippo', PC).rifiuto);
  assert.equal(C.daScritta('   ', PC), null);
});

test('scegliere premendo: una coi modificatori si chiude da sola, una lettera aspetta la seconda', async () => {
  const esiti = [];
  const reg = () => C.registratore({ id: 'copy', mappa: () => ({}), cambia: () => {}, fine: (v) => esiti.push(v), rifiuta: (r) => esiti.push(r.tipo), esplicita: PC, attesaMs: 20 });
  const aspetta = () => new Promise((ok) => { setTimeout(ok, 60); });
  const a = reg();
  a.tasto(dom('Alt', { altKey: true }));
  a.tasto(dom('j', { altKey: true }));
  await aspetta();
  assert.deepEqual(esiti, ['Alt+J']);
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

// #2556.1 — chi preme una combinazione presa non deve crederla sua nemmeno per un attimo.
test('scegliere premendo: una già presa si rifiuta al tasto, l\'inizio di una sequenza altrui aspetta', () => {
  const visti = [];
  const reg = C.registratore({ id: 'copy', mappa: () => ({ search: 'Alt+K', share: 'G I C' }), esplicita: PC,
    cambia: (t) => visti.push(t), fine: (v) => visti.push(`fine ${v}`), rifiuta: (r) => visti.push(`no ${r.tipo}`) });
  for (const [k, m] of [['t', { ctrlKey: true }], ['F5', {}], ['F4', { altKey: true }], ['k', { altKey: true }]]) reg.tasto(dom(k, m));
  assert.equal(visti.length, 4);
  assert.ok(visti.every((v) => v.startsWith('no ')), visti.join(', '));
  visti.length = 0;
  reg.tasto(dom('g'));
  reg.tasto(dom('i'));
  assert.deepEqual(visti, ['G …', 'G poi I …'], 'un tasto dopo può ancora distinguerla');
  reg.tasto(dom('c'));
  assert.equal(visti[2], 'no combinazione');
  reg.ferma();
});

const voci = (m) => C.lista(m, PC);

test('usare: i tasti insieme partono subito, anche in un campo, e la pagina non li riceve', () => {
  const a = C.ascolto({ esplicita: PC });
  const v = voci({ copy: 'Alt+J' });
  assert.deepEqual(a.tasto(main('j', { alt: true }), { voci: v, nelCampo: true }), { prendi: true, azione: 'copy' });
  assert.equal(a.tasto(main('j'), { voci: v, nelCampo: false }).prendi, false);
});

test('usare: una sequenza di lettere scatta fuori dai campi, e in un campo non tocca niente', () => {
  const v = voci({ search: 'G I' });
  const dentro = C.ascolto({ esplicita: PC });
  assert.deepEqual(dentro.tasto(main('g'), { voci: v, nelCampo: true }), { prendi: false });
  assert.deepEqual(dentro.tasto(main('i'), { voci: v, nelCampo: true }), { prendi: false });
  const fuori = C.ascolto({ esplicita: PC });
  assert.deepEqual(fuori.tasto(main('g'), { voci: v, nelCampo: false }), { prendi: true, attesa: true });
  assert.deepEqual(fuori.tasto(main('i'), { voci: v, nelCampo: false }), { prendi: true, azione: 'search' });
});

test('usare: una sequenza mai finita torna alla pagina, nell\'ordine premuto', () => {
  const v = voci({ search: 'G I' });
  const a = C.ascolto({ esplicita: PC });
  a.tasto(main('g'), { voci: v, nelCampo: false });
  const r = a.tasto(main('x'), { voci: v, nelCampo: false });
  assert.deepEqual([r.prendi, r.rimetti.map((e) => e.key)], [true, ['g', 'x']]);
  a.tasto(main('g'), { voci: v, nelCampo: false });
  assert.deepEqual(a.scaduta().map((e) => e.key), ['g']);
  assert.equal(a.inAttesa(), false);
});

test('usare: un tasto tenuto premuto non riparte e non arriva alla pagina', () => {
  const a = C.ascolto({ esplicita: PC });
  const v = voci({ copy: 'Alt+J' });
  assert.deepEqual(a.tasto({ ...main('j', { alt: true }), isAutoRepeat: true }, { voci: v, nelCampo: false }), { prendi: true });
});

test('una scorciatoia di Filo non si mette su una combinazione già data', () => {
  assert.deepEqual(C.presi({ copy: 'Alt+J', search: 'G I' }).map((x) => x[0]), ['Alt+J']);
  const T = globalThis.SN_TASTI;
  try {
    T.usaScorciatoieFilo({}, { copy: 'Alt+J' });
    const id = T.AZIONI_FILO[0].id;
    const r = T.rifiutoScorciatoiaFilo(id, 'Alt+J', PC);
    assert.ok(r);
    assert.match(T.testoRifiutoFilo(r, PC), /«Copia»/);
  } finally { T.usaScorciatoieFilo({}, {}); }
});
