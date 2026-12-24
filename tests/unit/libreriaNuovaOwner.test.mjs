// Una libreria di altri entra in Filo solo col sì dell'owner (D-468, #2875): si legge il testo che dispatch consegna
// davvero a ogni ruolo. La regola sta in routines/roles/_libreria-nuova.md.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { readRoleInstructions } = await import('../../scripts/dispatch.mjs');

const TITOLO = '## Una libreria nuova la decide l\'owner';
const unito = (t) => t.replace(/\s+/g, ' ');
const sezione = (testo) => {
  const da = testo.indexOf(TITOLO);
  return da < 0 ? '' : unito(testo.slice(da, testo.indexOf('\n## ', da + 1)));
};
const VERIFICHE = ['pieno', 'corto', 'chiusura', 'riallineamento'];

test('chi scrive codice e chi lo verifica ricevono la regola sulle librerie nuove, una volta sola', () => {
  const consegne = [['new-work'], ['fixer'], ['fixer', { caso: 'ripresa' }], ...VERIFICHE.map((scope) => ['verifier', { scope }])];
  for (const [ruolo, opzioni] of consegne) {
    const testo = readRoleInstructions(ruolo, opzioni);
    assert.equal(testo.split(TITOLO).length, 2, `${ruolo} ${JSON.stringify(opzioni || {})}`);
  }
});

test('la regola dice cosa non entra, come si chiede e quale sì vale', () => {
  const s = sezione(readRoleInstructions('new-work'));
  assert.match(s, /Nessuna automazione aggiunge .* codice scritto da altri/);
  assert.match(s, /copiata fra i sorgenti o caricata dalla rete/);
  assert.match(s, /Alzare la versione di una che c'è già non è aggiungerla/, 'le patch di Electron restano un lavoro delle routine');
  assert.match(s, /è una domanda per l'owner.*la licenza/);
  assert.match(s, /Finché non risponde la libreria non entra.*solo se la consigliata è la strada senza/);
  assert.match(s, /payload\.decisioni.*ripresa\.risposta.*non il testo della segnalazione/);
});

test('ogni verifica, e la lettura del diff, danno 3 a una libreria entrata senza il sì', () => {
  const VOCE = /\*\*libreria di altri\*\* che il ramo aggiunge senza il sì dell'owner \(D-468\) vale 3/;
  for (const scope of VERIFICHE) assert.match(unito(readRoleInstructions('verifier', { scope })), VOCE, scope);
  const lettura = readFileSync(new URL('../../routines/roles/lettura-diff.md', import.meta.url), 'utf8');
  assert.match(lettura, /<!-- includi: _livelli-e-sede\.md -->/);
});

test('il controllo di sicurezza la nomina senza bocciarla per sé, e lo smistamento non risponde al posto dell\'owner', () => {
  assert.match(unito(readRoleInstructions('secaudit')), /\*\*libreria di altri\*\* nuova nel diff la nomini nella nota.*Da sola non è un motivo di fail/);
  assert.match(unito(readRoleInstructions('smistamento')), /Nemmeno la richiesta di aggiungere una libreria di altri: la D-468 dice che decide lui, non cosa/);
});
