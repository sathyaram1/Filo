// Il lettore della critica (src/shared/verifierRound.js), tabella di righe: ogni riga che comincia con un prefisso e
// una quadra è un rilievo o è respinta, mai riassunto in silenzio (#565, #1733).

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
require(resolve(ROOT, 'src', 'shared', 'feedbackTransitions.js'));
require(resolve(ROOT, 'src', 'shared', 'verifierRound.js'));
const R = globalThis.SN_VERIFIER_ROUND;

const BSN = String.fromCharCode(92) + 'n';
const PREFISSI = [
  '', '- ', '* ', '• ', '+ ', '– ', '— ', '1. ', '12) ', '１. ', 'a) ', 'B. ', '(1) ', '(a) ', '# ', '### ', '> ',
  '> - ', '> > ', '- [ ] ', '- [x] ', '> - [X] ', '1. **', '+ __',
];

test('ogni prefisso davanti a un livello buono è un rilievo, dopo un a capo vero e dopo una barra-n', () => {
  for (const prefisso of PREFISSI) {
    for (const a of ['\n', BSN]) {
      const testo = `Provato il salvataggio.${a}${prefisso}[2i] rotto`;
      const p = R.parseFindings(testo);
      assert.deepEqual(R.unparsedLevelLines(testo), [], testo);
      assert.deepEqual(p.findings.map((f) => [f.level, f.sede, f.text]), [[2, 'i', 'rotto']], testo);
      assert.equal(p.summary, 'Provato il salvataggio.', testo);
    }
  }
});

test('ogni prefisso davanti a un livello scritto male è respinto', () => {
  for (const prefisso of PREFISSI) {
    for (const livello of ['[4]', '[2]', '[4i]', '[2-3]']) {
      for (const a of ['\n', BSN]) {
        const testo = `Provato.${a}${prefisso}${livello} rotto`;
        assert.equal(R.unparsedLevelLines(testo).length, 1, testo);
      }
    }
  }
});

test('cifra e quadre a larghezza piena valgono come le loro ASCII', () => {
  for (const riga of ['[２i] rotto', '［2i］ rotto', '- ［２i］ rotto', '[２ｉ] rotto']) {
    assert.deepEqual(R.parseFindings(`Provato.\n${riga}`).findings.map((f) => [f.level, f.sede, f.text]), [[2, 'i', 'rotto']], riga);
  }
  assert.equal(R.unparsedLevelLines('Provato.\n[２] rotto').length, 1);
  assert.deepEqual(R.parseFindings('Provato.\n［e］ altrove').findings.map((f) => f.sede), ['e']);
  assert.equal(R.normalizeCritique('Provato «１０» e [ｘ].'), 'Provato «１０» e [ｘ].');
});

test('una barra-n citata nel riassunto non crea un rilievo fantasma: è respinta', () => {
  for (const testo of [
    `la regex usa ${BSN}[2i] letterale`,
    `il lettore vede \`${BSN}[2i]\` come testo`,
    `Provato il lettore.\nCon a${BSN}[2i] regge.`,
  ]) {
    assert.deepEqual(R.parseFindings(testo).findings, [], testo);
    assert.equal(R.unparsedLevelLines(testo).length, 1, testo);
    assert.equal(R.normalizeCritique(testo), testo);
  }
});

test('un esterno dopo una barra-n non si perde nel riassunto: si legge, o la critica è respinta', () => {
  for (const prima of ['a. ', 'il pulsante "Salva"', "l'incolla di 'testo'", 'la voce `Salva`', 'apri/chiudi/', 'tutto.', '«Salva»']) {
    for (const quadra of ['[e]', '[e?]', '[E]', '[[e]]', '- [e]']) {
      const testo = `Provato ${prima}${BSN}${quadra} altrove`;
      assert.ok(R.parseFindings(testo).findings.length === 1 || R.unparsedLevelLines(testo).length === 1, testo);
    }
  }
  assert.equal(R.unparsedLevelLines(`Provato.\nIl lettore${BSN}[e] regge`).length, 1, 'anche in un testo con gli a capo veri');
  assert.deepEqual(R.unparsedLevelLines('Provato.\nrighe[i] e run[e] reggono'), [], 'l\'indice di una citazione di codice resta testo');
});

test('normalizzare due volte dà lo stesso testo: client e server la rileggono tutti e due', () => {
  for (const testo of [`Provato.${BSN}- [２i] rotto${BSN}  passi`, `usa ${BSN}[2i] qui`, `Provato.${BSN}[1i] a${BSN}[2i] b`]) {
    const una = R.normalizeCritique(testo);
    assert.equal(R.normalizeCritique(una), una);
  }
});

test('nel riassunto un elenco senza livelli resta riassunto', () => {
  for (const riga of ['- [x] provato il salvataggio', '+ provato','> - tutto regge', '– regge', '(a) il menu']) {
    assert.deepEqual(R.unparsedLevelLines(`Provato.\n${riga}`), [], riga);
    assert.equal(R.parseFindings(`Provato.\n${riga}`).findings.length, 0, riga);
  }
});

test('una quadra col livello dentro è un rilievo dovunque stia: dopo un\'etichetta breve è respinta', () => {
  for (const riga of ['Il punto [2]: fatto', 'Rilievo [2i] - rotto', 'Difetto: [2] rotto']) {
    assert.equal(R.unparsedLevelLines(`Provato.\n${riga}`).length, 1, riga);
  }
  assert.deepEqual(R.unparsedLevelLines('Provato.\nRilievo 2: tutto a posto'), []);
});
