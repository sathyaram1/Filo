// #2556 — ogni azione del tasto destro si spiega: una nata senza la sua frase lascerebbe muto il suo menu.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['disposizioneIcone.js', 'spiegazioniAzioni.js']) require(join(ROOT, 'src', 'shared', f));
const D = globalThis.SN_DISPOSIZIONE_ICONE;
const S = globalThis.SN_SPIEGAZIONI_AZIONI;

test('ogni verbo e ogni icona hanno la loro frase, e nessuna frase è di un\'azione che non c\'è', () => {
  assert.deepEqual(Object.keys(S.VERBI).sort(), Object.keys(D.VERBI).sort());
  assert.deepEqual(Object.keys(S.ICONE).sort(), Object.keys(D.ICONE).sort());
});

test('le frasi sono frasi: una maiuscola, un punto, e non troppo lunghe per un menu', () => {
  for (const [k, t] of [...Object.entries(S.VERBI), ...Object.entries(S.ICONE), ...S.PER_VOCE]) {
    assert.match(t, /^[A-ZÈ].*\.$/, k);
    assert.ok(t.length <= 110, `${k}: ${t.length}`);
  }
});

test('l\'icona della barra vince sul verbo omonimo; un\'azione sconosciuta tace', () => {
  assert.notEqual(S.di({ id: 'translate' }), S.di({ id: 'testo:translate', verbo: 'translate' }));
  assert.equal(S.di({ id: 'testo:translate', verbo: 'translate' }), S.VERBI.translate);
  assert.equal(S.di({ verbo: 'constructor' }), '');
});

// Lo stesso verbo vuol dire cose diverse in menu diversi: dove la frase del verbo mentirebbe, vince quella della voce.
test('una voce che fa altro dal suo verbo ha la frase sua, e la più precisa vince', () => {
  const di = (label, verbo) => S.di({ id: `x:${verbo}`, verbo, label });
  assert.doesNotMatch(di('Rimanda', 'reply'), /altro momento|più tardi/);
  assert.match(di('Rimanda', 'reply'), /di nuovo/);
  assert.notEqual(di('Rimanda in correzione', 'reply'), di('Rimanda', 'reply'));
  assert.match(di('Rigenera titolo', 'redo'), /titolo/);
  assert.match(di('Rigenera riassunto', 'redo'), /riassunto/);
  assert.match(di('Vai al messaggio', 'openTab'), /porta/);
  assert.match(di('Aggiungi al dizionario', 'add'), /parola/);
  assert.match(di('Non scaricare', 'close'), /non arriva/);
  assert.match(di('Copia l’indirizzo', 'copy'), /indirizzo/);
  assert.equal(di('Copia', 'copy'), S.VERBI.copy);
  assert.equal(di('Scrivimi', 'copy'), S.VERBI.copy, 'una parola più lunga non è la voce');
});
