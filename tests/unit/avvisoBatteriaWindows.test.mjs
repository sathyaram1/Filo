// #4306 — l'avviso di Windows al 10% torna sempre com'era: chiudendo Filo, dopo un blocco, cambiando piano energetico.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const W = require('../../src/main/services/avvisoBatteriaWindows.js');
const A = '381b4222-f694-41f0-9685-ff5bb260df2e';
const B = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const dove = cartellaTemporanea('filo-avviso-windows-');
after(() => togliCartella(dove));

let pc;
// Un powercfg finto: i piani coi loro valori, in un Windows in italiano.
function powercfg(args) {
  const [cosa, g] = args;
  if (cosa === '/getactivescheme') return `GUID combinazione per il risparmio di energia: ${pc.attivo}  (Bilanciato)`;
  if (cosa === '/setactive') { pc.attivo = g; return ''; }
  assert.deepEqual(args.slice(2, 4), ['SUB_BATTERY', 'BATFLAGSLOW'], 'solo l\'avviso di batteria scarica');
  if (cosa === '/setacvalueindex') { if (!pc.rifiuta) pc.piani[g].ac = Number(args[4]); return ''; }
  if (cosa === '/setdcvalueindex') { if (!pc.rifiuta) pc.piani[g].dc = Number(args[4]); return ''; }
  const hex = (n) => `0x${n.toString(16).padStart(8, '0')}`;
  return `GUID: ${g}\n  Indice impostazione possibile: 000\n  Indice impostazione corrente CA: ${hex(pc.piani[g].ac)}\n  Indice impostazione corrente CC: ${hex(pc.piani[g].dc)}\n`;
}
const riapri = () => W._perProve.usa({ powercfg, dove });
beforeEach(() => {
  pc = { attivo: A, piani: { [A]: { ac: 0, dc: 1 }, [B]: { ac: 1, dc: 1 } }, rifiuta: false };
  riapri();
  W.rimettiSubito();
  riapri();
});

test('spento finché avvisa Filo, e chiudendo torna al valore di prima', async () => {
  assert.deepEqual(await W.allinea(true), { tace: true, spento: true });
  assert.deepEqual(pc.piani[A], { ac: 0, dc: 0 });
  W.rimettiSubito();
  assert.deepEqual(pc.piani[A], { ac: 0, dc: 1 });
  assert.deepEqual(W.leggiFile(), {});
});

test('dopo una chiusura forzata la riapertura ricorda il valore vero, non lo zero di Filo', async () => {
  await W.allinea(true);
  riapri();
  assert.deepEqual(await W.allinea(true), { tace: true });
  W.rimettiSubito();
  assert.deepEqual(pc.piani[A], { ac: 0, dc: 1 });
  // Riaperto con la funzione spenta: si rimette lo stesso.
  riapri();
  await W.allinea(true);
  riapri();
  await W.allinea(false);
  assert.deepEqual(pc.piani[A], { ac: 0, dc: 1 });
});

test('cambiato il piano energetico, quello lasciato riprende il suo valore e tace quello nuovo', async () => {
  await W.allinea(true);
  pc.attivo = B;
  await W.allinea(true);
  assert.deepEqual(pc.piani, { [A]: { ac: 0, dc: 1 }, [B]: { ac: 0, dc: 0 } });
  W.rimettiSubito();
  assert.deepEqual(pc.piani[B], { ac: 1, dc: 1 });
});

test('un valore cambiato dall\'utente, o già spento da lui, resta suo', async () => {
  await W.allinea(true);
  pc.piani[A].dc = 1;
  assert.deepEqual(await W.allinea(true), { tace: false, riacceso: true });
  assert.deepEqual(pc.piani[A], { ac: 0, dc: 1 });
  pc.piani[A] = { ac: 0, dc: 0 };
  assert.deepEqual(await W.allinea(true), { tace: true });
  W.rimettiSubito();
  assert.deepEqual(pc.piani[A], { ac: 0, dc: 0 });
});

test('se Windows rifiuta il cambio, Filo non dice di averlo spento', async () => {
  pc.rifiuta = true;
  assert.deepEqual(await W.allinea(true), { tace: false });
  assert.deepEqual(W.leggiFile(), {});
});
