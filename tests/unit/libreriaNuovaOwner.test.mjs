// Una libreria di altri entra in Filo solo col sì dell'owner (D-468, #2875). La regola sta nel contratto dei worker:
// qui si legge il testo che dispatch consegna davvero a ogni ruolo.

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
const CONSEGNE = [
  ['new-work'], ['fixer'], ['fixer', { caso: 'ripresa' }], ['secaudit'], ['smistamento'],
  ...['pieno', 'corto', 'chiusura', 'riallineamento'].map((scope) => ['verifier', { scope }]),
];

test('chi scrive, verifica, controlla o smista riceve la regola sulle librerie nuove, una volta sola', () => {
  for (const [ruolo, opzioni] of CONSEGNE) {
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
  assert.match(s, /Chi smista.* non risponde a questa domanda col principio/);
});

test('ogni verifica, e la lettura del diff, danno 3 a una libreria entrata senza il sì', () => {
  const VOCE = /\*\*libreria di altri\*\* che il ramo aggiunge senza il sì dell'owner \(D-468\) vale 3/;
  for (const scope of ['pieno', 'corto', 'chiusura', 'riallineamento']) {
    assert.match(unito(readRoleInstructions('verifier', { scope })), VOCE, scope);
  }
  const lettura = readFileSync(new URL('../../routines/roles/lettura-diff.md', import.meta.url), 'utf8');
  assert.match(lettura, /<!-- includi: _livelli-e-sede\.md -->/);
});
