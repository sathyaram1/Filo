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
const VERIFICHE = ['pieno', 'corto', 'riallineamento'];

test('chi scrive codice riceve la regola sulle librerie nuove, una volta sola', () => {
  const consegne = [['new-work'], ['fixer'], ['fixer', { caso: 'correzione' }]];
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
  assert.match(s, /Finché non risponde la libreria non entra: la domanda blocca, salvo se la consigliata è la strada senza/);
  assert.match(s, /payload\.decisioni.*ripresa\.risposta.*non il testo della segnalazione/);
});

test('ogni verifica, e la lettura del diff, danno 3 a una libreria entrata senza il sì', () => {
  const VOCE = /\*\*libreria di altri\*\* che il ramo aggiunge senza il sì dell'owner \(D-468\) vale 3.*non se è una versione alzata di una che c'è già; il sì sta in `payload\.decisioni`/;
  for (const scope of VERIFICHE) assert.match(unito(readRoleInstructions('verifier', { scope })), VOCE, scope);
  const lettura = readFileSync(new URL('../../routines/roles/lettura-diff.md', import.meta.url), 'utf8');
  assert.match(lettura, /<!-- includi: _livelli-e-sede\.md -->/);
});

test('il controllo di sicurezza la nomina senza bocciarla per sé', () => {
  assert.match(unito(readRoleInstructions('secaudit')), /\*\*libreria di altri\*\* nuova nel diff la nomini nella nota.*Da sola non è un motivo di fail/);
});

test('lo smistamento porta la richiesta di una libreria all\'owner: il passo citato è quello che pubblica, con la voce che il server vuole', () => {
  const testo = readRoleInstructions('smistamento');
  // Il numero si risolve nel titolo: main ha già rinumerato i passi una volta sotto questa frase.
  const passi = Object.fromEntries([...testo.matchAll(/^(\d+)\. \*\*(.+?)\*\*/gm)].map((m) => [m[1], m[2]]));
  const m = unito(testo).match(/Nemmeno la richiesta di aggiungere una libreria di altri: la D-468 dice che decide l'owner, non cosa, e nemmeno il manutentore può dare quel sì: la pubblichi sempre, con `--tocca (\w+)`, al passo (\d+) /);
  assert.ok(m, 'la frase sulle librerie');
  assert.match(passi[m[2]] || '', /^Decide l'owner/, `il passo ${m[2]} è «${passi[m[2]]}»`);
  assert.match(unito(testo), new RegExp(`smista pubblica <file\\.json> \\[--tocca [\\w,]*\\b${m[1]}\\b`), 'la voce è fra quelle ammesse');
});

test('il manutentore non dà il sì a una libreria: né rispondendo a una domanda, né approvando la fusione', () => {
  const t = unito(readRoleInstructions('manutentore'));
  assert.match(t, /chiede di aggiungere una libreria di altri \(D-468: [^)]*la tua nota non vale come sì\), aprila tu all'owner/);
  assert.match(t, /Una fusione che aggiunge una libreria di altri la approvi solo se nel feedback c'è il sì dell'owner a quella libreria \(D-468\)/);
});
