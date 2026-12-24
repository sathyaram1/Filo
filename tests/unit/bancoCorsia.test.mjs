// #3178 — il banco della corsia veloce (scripts/banco-corsia.mjs) con un classificatore finto: tutti gli 80 casi
// etichettati passano, un caso senza risposta è detto per nome, e le azioni a torto sono elencate.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bancoDi, resoconto, CASI } from '../../scripts/banco-corsia.mjs';

// Un classificatore che dice sì all'intenzione attesa (la prima di `ok`), e al resto no.
function finto({ cade = null, aTorto = null } = {}) {
  return async (_modello, req) => {
    const m = req.state.messaggio;
    if (m === cade) throw Object.assign(new Error('HTTP 502: host giù'), { status: 502 });
    const caso = CASI.find((c) => c.m === m);
    const voluta = m === aTorto ? 'tema_chiaro' : caso.ok[0].split('=')[0];
    const answers = {};
    for (const k of Object.keys(req.questions)) {
      let p = 0.02;
      if (k === 'i_nessuna') p = voluta === 'nessuna' ? 0.98 : 0.02;
      else if (k === `i_${voluta}`) p = 0.99;
      else if (k.startsWith(`p_${voluta}_`)) p = k.endsWith('_1') ? 0.99 : 0.02;
      answers[k] = { type: 'noul', noul: p };
    }
    return { answers, ms: 300, servitoDa: 'TypeSafe', costoUsd: 0.0001 };
  };
}

test('i casi etichettati: 80, coi gruppi della segnalazione', () => {
  assert.equal(CASI.length, 80);
  const per = (g) => CASI.filter((c) => c.gruppo === g).length;
  assert.equal(per('pulito') + per('sporco') + per('breve'), 45);
  assert.equal(per('trappola') + per('non_breve'), 32);
});

test('il banco gira su tutti i casi e li conta; un caso senza risposta è detto per nome', async () => {
  const b = await bancoDi('finto/modello', finto({ cade: 'muto', aTorto: 'non mettere il tema scuro' }));
  assert.equal(b.righe.length, 77, 'nessun caso saltato');
  assert.equal(b.soglia, 0.9);
  const testo = resoconto(b);
  assert.match(testo, /risposte: 76\/77/);
  assert.match(testo, /SENZA RISPOSTA \[pulito\] «muto»: HTTP 502/);
  assert.match(testo, /A TORTO \[trappola\] «non mettere il tema scuro» → tema_chiaro/);
  assert.match(testo, /azioni giuste \(pulito, sporco, breve\): \d+\/45/);
  assert.match(testo, /tempo: mediana 0,30 s, 90% 0,30 s/);
  assert.match(testo, /costo per mille messaggi: 0,100 \$/);
  assert.match(testo, /servito da: TypeSafe ×76$/m);
});

test('il banco usa la soglia di partenza del modello, o quella chiesta', async () => {
  assert.equal((await bancoDi('perplexity/pplx-decider-v1.2', finto(), { casi: CASI.slice(0, 1) })).soglia, 0.95);
  assert.equal((await bancoDi('perplexity/pplx-decider-v1.2', finto(), { casi: CASI.slice(0, 1), soglia: '0,9' })).soglia, 0.9);
});

test('il banco stampa e non scrive, e passa esclusioni e ritenzione zero', () => {
  const src = readFileSync(new URL('../../scripts/banco-corsia.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /writeFileSync|appendFileSync|mkdirSync/);
  assert.match(src, /ignore: IGNORA, zdr: true/);
  assert.match(src, /K\.DEFAULT_EXCLUDED_PROVIDERS/);
});
