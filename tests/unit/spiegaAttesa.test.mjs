// Quanto aspettare dopo una selezione prima di chiedere la spiegazione (src/content/spiega.js, ATTESE): simulate duemila
// selezioni, un'attesa più corta non deve pagare richieste buttate in più. I tempi delle mani sono ipotesi, scritte qui.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/messages.js');

let richieste = [];
let selezione = null;
globalThis.chrome = { runtime: { onMessage: { addListener() {} }, sendMessage: (m) => { if (m.pezzi) richieste.push({ sel: m.payload.selection, alle: Date.now() }); return new Promise(() => {}); } } };
globalThis.location = { href: 'https://sito.it/' };
globalThis.document = { hidden: false };
globalThis.SN_EXTRACT = { getSelectionWithSentence: () => selezione };
// Un gesto che seleziona paga una chiamata, come SN_GESTO: qui conta solo se ce n'è uno non speso.
let gesto = 0, speso = 0;
globalThis.SN_GESTO = { SELEZIONA: 'seleziona', recente: () => gesto > 0, prendi: () => { if (speso === gesto) return false; speso = gesto; return true; } };
require('../../src/content/spiega.js');
const S = globalThis.SN_SPIEGA;
S.init({ isBlocked: () => false, isIncognito: () => false, spiegaAnticipata: () => true });

const SELEZIONI = 2000;
// Un generatore col seme: gli stessi numeri a ogni corsa.
function caso(seme) {
  let a = seme;
  const u = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  // Pause umane: log-normali attorno a una mediana.
  const pausa = (mediana, s) => Math.round(mediana * Math.exp(s * Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u())));
  return { u, pausa };
}

function simula(t, attese) {
  Object.assign(S.ATTESE, attese);
  S.dimentica();
  richieste = [];
  const { u, pausa } = caso(7);
  // A passi piccoli: dentro un passo lungo l'orologio finto segna già la fine.
  const passa = (ms) => {
    let resta = Math.max(1, Math.round(ms));
    for (let i = 0; i < 100 && resta > 5; i++) { t.mock.timers.tick(5); resta -= 5; }
    t.mock.timers.tick(resta);
  };
  let n = 0;
  const seleziona = (conta = true) => { n += 1; selezione = { selection: `testo ${n}`, sentence: '' }; if (conta) gesto += 1; S.programma({ type: 'selectionchange' }); };
  const rilascia = (detail) => { gesto += 1; S.programma({ type: 'mouseup', detail }); passa(5); S.programma({ type: 'selectionchange' }); };
  const trascina = () => { const passi = 3 + Math.floor(u() * 12); for (let i = 0; i < passi; i++) { seleziona(false); passa(pausa(45, 0.9)); } rilascia(1); };
  const finali = [];
  for (let k = 0; k < SELEZIONI; k++) {
    const x = u();
    if (x < 0.48) {
      trascina();
      // Un ritocco: si riprende il bordo, o Maiusc+clic, dopo aver guardato cosa si è preso.
      while (u() < 0.14) { passa(pausa(900, 0.5)); trascina(); }
    } else if (x < 0.88) {
      seleziona(); passa(pausa(80, 0.25)); rilascia(2);
      if (u() < 0.2) { passa(pausa(110, 0.35)); seleziona(); passa(pausa(80, 0.25)); rilascia(3); }
      if (u() < 0.06) { passa(pausa(800, 0.5)); trascina(); }
    } else {
      const tasti = 2 + Math.floor(u() * 9);
      for (let i = 0; i < tasti; i++) { seleziona(); passa(pausa(170, 0.55)); }
    }
    finali.push({ sel: selezione.selection, alle: Date.now() });
    // Poi la si usa: copia, tasto destro, o si continua a leggere.
    passa(3000 + u() * 5000);
  }
  const ultime = new Map(finali.map((f) => [f.sel, f.alle]));
  const buone = richieste.filter((r) => ultime.has(r.sel));
  const attesa = buone.reduce((s, r) => s + Math.max(0, r.alle - ultime.get(r.sel)), 0) / buone.length;
  return { richieste: richieste.length, buttate: richieste.length - buone.length, coperte: buone.length, attesa: Math.round(attesa) };
}

test('l’attesa scelta per gesto chiede prima, e le richieste buttate restano quelle di quattro decimi per tutti', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const scelte = { ...S.ATTESE };
  const esiti = {
    'prima, 400 per tutti': simula(t, { rilascio: 400, doppioClic: 400, altro: 400 }),
    '200 per tutti': simula(t, { rilascio: 200, doppioClic: 200, altro: 200 }),
    'subito per tutti': simula(t, { rilascio: 0, doppioClic: 0, altro: 0 }),
    scelte: simula(t, scelte),
  };
  for (const [nome, e] of Object.entries(esiti)) t.diagnostic(`${nome}: ${JSON.stringify(e)} per ${SELEZIONI} selezioni`);
  const prima = esiti['prima, 400 per tutti'];
  assert.equal(esiti.scelte.coperte, SELEZIONI);
  assert.ok(esiti.scelte.buttate <= prima.buttate + SELEZIONI * 0.02, `buttate ${esiti.scelte.buttate} contro ${prima.buttate}`);
  assert.ok(esiti.scelte.attesa < prima.attesa * 0.6, `attesa ${esiti.scelte.attesa} contro ${prima.attesa}`);
});
