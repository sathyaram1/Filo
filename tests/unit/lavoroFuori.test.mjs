// #782 — il compito che agisce fuori da Filo: la striscia lo mostra mentre agisce, lo stop ferma i suoi turni e nessun
// gesto dopo parte, al passo 40 il 41° non parte finché l'utente non dice Continua, «Cosa ho fatto» elenca i passi e
// niente va su disco. La striscia sta su un bordo che non copre la finestra toccata.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const F = require(join(ROOT, 'src', 'main', 'services', 'altreApp', 'lavoroFuori.js'));
const { bordoLibero, LARGHEZZA, ALTEZZA } = require(join(ROOT, 'src', 'main', 'strisciaLavoro.js'));

let viste = [];
beforeEach(() => {
  F._azzera();
  viste = [];
  F._usaVista({ mostra: (s) => viste.push({ ...s }), nascondi: () => viste.push('nascosta') });
});

const passo = (chiave, testo, app = 'Blocco note') => F.inizia(chiave, { testo: `in corso: ${testo}`, applicazione: app })({ testo, applicazione: app });

test('mentre un gesto è in volo la striscia dice cosa sta facendo e il numero del passo, poi l\'ultimo fatto', () => {
  const h = F.turno('chat:a', { nuovo: true });
  const fine = F.inizia('chat:a', { testo: 'Cliccare «Grassetto»', applicazione: 'Blocco note', posizione: { x: 0, y: 0, w: 800, h: 600 } });
  assert.deepEqual(viste.at(-1), { passo: 1, testo: 'Cliccare «Grassetto»', applicazione: 'Blocco note', fermato: false, posizione: { x: 0, y: 0, w: 800, h: 600 } });
  fine({ testo: 'Cliccato «Grassetto»', applicazione: 'Blocco note' });
  assert.equal(viste.at(-1).passo, 1);
  assert.equal(viste.at(-1).testo, 'Cliccato «Grassetto»');
  passo('chat:a', 'Scorso «Appunti»');
  assert.equal(viste.at(-1).passo, 2);
  const e = h.esito();
  assert.equal(e.passi, 2);
  assert.deepEqual(e.registro.map((p) => [p.numero, p.testo, p.applicazione]), [[1, 'Cliccato «Grassetto»', 'Blocco note'], [2, 'Scorso «Appunti»', 'Blocco note']]);
  assert.ok(e.registro.every((p) => Number.isFinite(p.ora)));
  h.fine();
});

test('lo stop della striscia ferma i turni del compito e nessun gesto dopo parte; un turno nuovo lo riprende', () => {
  let fermati = 0;
  const h = F.turno('chat:a', { nuovo: true, ferma: () => { fermati += 1; } });
  passo('chat:a', 'Cliccato «A»');
  assert.deepEqual(F.ferma(), { ok: true, passo: 1 });
  assert.equal(fermati, 1, 'lo stop arriva al turno, come il quadrato della chat');
  assert.deepEqual(F.puoPartire('chat:a'), { fermato: true, passo: 1 });
  assert.equal(viste.at(-1).fermato, true);
  assert.equal(h.esito().fermato, true);
  h.fine();
  // Riprendere (un seguito) toglie lo stop; un messaggio nuovo apre un compito nuovo.
  const h2 = F.turno('chat:a', { nuovo: false });
  assert.deepEqual(F.puoPartire('chat:a'), { ok: true });
  h2.fine();
});

test('al passo 40 il 41° non parte; Continua ne concede altri 40, Basta così chiude il compito', () => {
  const h = F.turno('chat:a', { nuovo: true });
  for (let i = 1; i <= F.TETTO_PASSI; i += 1) passo('chat:a', `Scorso ${i}`);
  assert.equal(h.alTetto(), true);
  assert.deepEqual(F.puoPartire('chat:a'), { tetto: 40 });
  assert.equal(h.esito().alTetto, true);
  assert.match(F.fraseTetto(h.passiFatti()), /40 passi/);
  h.fine();
  assert.deepEqual(F.continua('chat:a'), { ok: true, tetto: 80 });
  assert.deepEqual(F.puoPartire('chat:a'), { ok: true });
  assert.deepEqual(F.basta('chat:a'), { ok: true });
  assert.deepEqual(F.puoPartire('chat:a'), { ok: true }, 'un compito chiuso non ferma il prossimo');
  const h2 = F.turno('chat:a', { nuovo: false });
  assert.equal(h2.passiFatti(), 0);
  h2.fine();
});

test('un messaggio nuovo dell\'utente apre un compito nuovo, e una chat non tocca l\'altra', () => {
  const h = F.turno('chat:a', { nuovo: true });
  passo('chat:a', 'Cliccato «A»');
  h.fine();
  const altra = F.turno('chat:b', { nuovo: true });
  assert.equal(altra.esito(), null);
  altra.fine();
  const h2 = F.turno('chat:a', { nuovo: true });
  assert.equal(h2.passiFatti(), 0);
  passo('chat:a', 'Cliccato «B»');
  assert.equal(h2.esito().passi, 1);
  h2.fine();
});

test('un gesto non riuscito non è un passo; la chiave è la chat, o la scheda senza chat', () => {
  F.turno('chat:a', { nuovo: true });
  F.inizia('chat:a', { testo: 'Cliccare «A»' })(null);
  assert.equal(F.puoPartire('chat:a').ok, true);
  assert.equal(F.chiaveDi({ chatId: 'c1' }), 'chat:c1');
  assert.equal(F.chiaveDi({ chatNelFilo: 'c1' }), 'chat:c1');
  assert.equal(F.chiaveDi({ sender: { wc: { id: 7 } } }), 'wc:7');
});

test('la posizione che torna da una pagina vale solo se sono quattro numeri', () => {
  F.turno('chat:a', { nuovo: true });
  F.inizia('chat:a', { testo: 'x', posizione: { x: 'a', y: 0, w: 1, h: 1 } });
  assert.equal(viste.at(-1).posizione, null);
});

test('la striscia sta in alto al centro; se lì c\'è la finestra toccata va in basso, poi negli angoli', () => {
  const area = { x: 0, y: 0, w: 1920, h: 1040 };
  const alto = bordoLibero(area, null);
  assert.deepEqual(alto, { x: Math.round((1920 - LARGHEZZA) / 2), y: 12, w: LARGHEZZA, h: ALTEZZA });
  // Una finestra nella metà alta dello schermo: la striscia scende.
  const basso = bordoLibero(area, { x: 200, y: 0, w: 1500, h: 600 });
  assert.equal(basso.y, 1040 - ALTEZZA - 12);
  // Massimizzata: copre tutto, la striscia sta dove ne copre meno (sempre dentro lo schermo).
  const tutta = bordoLibero(area, { x: 0, y: 0, w: 1920, h: 1040 });
  assert.ok(tutta.x >= 0 && tutta.y >= 0 && tutta.x + tutta.w <= 1920 && tutta.y + tutta.h <= 1040);
  // Un secondo schermo a destra: le coordinate restano le sue.
  const destra = bordoLibero({ x: 1920, y: 0, w: 1280, h: 1024 }, { x: 1920, y: 100, w: 1280, h: 900 });
  assert.ok(destra.x >= 1920 && destra.y < 100);
});

test('niente su disco: il modulo non scrive file e non tocca lo storage', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'altreApp', 'lavoroFuori.js'), 'utf8');
  assert.doesNotMatch(src, /require\(['"](node:)?fs['"]\)|SN_STORAGE|FiloMem|setRaw/);
});

test('lo stop è un tasto globale, preso solo mentre la striscia è a schermo, e non è un tasto che Filo usa già', () => {
  const S = require(join(ROOT, 'src', 'main', 'strisciaLavoro.js'));
  require(join(ROOT, 'src', 'shared', 'tasti.js'));
  const T = globalThis.SN_TASTI;
  assert.equal(S.ACCEL_STOP, 'CommandOrControl+Shift+Space');
  for (const p of ['win32', 'darwin', 'linux']) assert.equal(T.riservato('Ctrl+Shift+Spazio', p), false, p);
  assert.match(S.etichettaStop('darwin'), /^Cmd\+Shift\+Spazio$/);
  assert.match(S.etichettaStop('win32'), /^Ctrl\+Shift\+Spazio$/);
  const src = readFileSync(join(ROOT, 'src', 'main', 'strisciaLavoro.js'), 'utf8');
  assert.match(src, /function nascondi\(\) \{\s*lasciaTasto\(\);/);
  // Il tasto preso e quello restituito sono lo stesso.
  assert.match(src, new RegExp(`globalShortcut\\.register\\('${S.ACCEL_STOP.replace(/\+/g, '\\+')}'`));
  assert.match(src, /globalShortcut\.unregister\(ACCEL_STOP\)/);
});
