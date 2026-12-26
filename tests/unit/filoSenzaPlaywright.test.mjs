// #1611 — il client dell'ispettore che guida Filo senza Playwright regge sul Node dei lavori di GitHub, dove il
// WebSocket globale non c'è: senza, le prove a pagina nascosta erano rosse solo nella suite su main.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collegaIspettore } from '../helpers/filoSenzaPlaywright.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';

// L'ispettore annuncia l'indirizzo prima che `-e` giri: a macchina carica si valutava in un processo ancora vuoto
// (#3185). «pronto» lo scrive lo script stesso.
async function processoConIspettore(t) {
  const figlio = figlioDiProva(['--inspect=127.0.0.1:0', '-e', 'globalThis.quanto = 6 * 7; setInterval(() => {}, 1e6); console.error("pronto")'],
    { stdio: ['ignore', 'ignore', 'pipe'] });
  t.after(() => { try { figlio.kill('SIGKILL'); } catch (_) {} });
  let letto = '';
  return new Promise((ok, ko) => {
    figlio.stderr.setEncoding('utf8');
    figlio.stderr.on('data', (pezzo) => {
      letto += pezzo;
      const m = /Debugger listening on (ws:\/\/\S+)[\s\S]*^pronto$/m.exec(letto);
      if (m) ok(m[1]);
    });
    figlio.once('exit', () => ko(new Error(`il processo è uscito prima di essere pronto\n${letto}`)));
  });
}

test('senza il WebSocket globale il client dell\'ispettore valuta nel processo e riporta le sue eccezioni', async (t) => {
  const prima = Object.getOwnPropertyDescriptor(globalThis, 'WebSocket');
  Object.defineProperty(globalThis, 'WebSocket', { value: undefined, configurable: true, writable: true });
  t.after(() => {
    if (prima) Object.defineProperty(globalThis, 'WebSocket', prima);
    else delete globalThis.WebSocket;
  });

  const ispettore = await collegaIspettore(await processoConIspettore(t));
  t.after(() => ispettore.chiudi());
  assert.equal(await ispettore.valuta('globalThis.quanto'), 42);
  assert.deepEqual(await ispettore.valuta('Promise.resolve({ a: [1, "è"] })'), { a: [1, 'è'] });
  await assert.rejects(ispettore.valuta('throw new Error("rotto qui")'), /nel main: Error: rotto qui/);
});
