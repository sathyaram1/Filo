// Sentinella di tests/rossi-noti.json: ogni voce è un controllo spento, e deve dire quale, perché e con che numero si
// toglie. Le due metà accettano la stessa forma, e una voce scritta male lo dice invece di parlare di uno spec che non
// c'è (#1323). Regole della forma: scripts/lib/rossi-noti.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { erroriDelleVoci, nomeDellaVoce, readKnownRed, specDellElenco, splitKnownRed } from '../../scripts/lib/rossi-noti.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const leggi = () => JSON.parse(readFileSync(resolve(ROOT, 'tests', 'rossi-noti.json'), 'utf8'));
const esiste = (nome) => existsSync(resolve(ROOT, `${nome}.spec.mjs`));
const VOCE = { spec: 'tests/transparency-page', caso: 'un link a una fonte apre una scheda e non porta via la pagina interna', perche: 'un motivo scritto per intero, lungo quanto basta', feedback: '#1323' };
const vuoto = () => ({ specs: [], specsMotivi: [], contenitore: { specs: [] } });

test('il file vero non ha voci scritte male, fantasma o senza motivo', () => {
  const j = leggi();
  assert.match(j.nota, /#\d+/, 'la nota cita il feedback da cui l\'elenco dipende');
  assert.deepEqual(erroriDelleVoci(j, { esiste }), []);
});

// Un rosso può esserlo davvero in tutti e due gli ambienti (#581), ma la doppia presenza va DICHIARATA: così resta una
// scelta e non una svista che fa mentire il file a chi consulta l'altro elenco.
test('una voce in tutti e due gli elenchi è dichiarata', () => {
  const j = leggi();
  const macchina = new Set(specDellElenco(j.specs));
  for (const v of j.contenitore.specs) {
    assert.ok(!macchina.has(nomeDellaVoce(v)) || v.ancheSullaMacchinaDellOwner === true,
      `${nomeDellaVoce(v)} sta in tutti e due gli elenchi: se è voluto scrivilo (ancheSullaMacchinaDellOwner: true), altrimenti decidi quale`);
  }
});

test('la voce intera del contenitore vale anche nella metà della macchina di chi sviluppa, e finish la salta', () => {
  const j = { ...vuoto(), specs: [VOCE] };
  assert.deepEqual(erroriDelleVoci(j, { esiste }), []);
  assert.deepEqual(splitKnownRed(['tests/a', 'tests/transparency-page'], j.specs),
    { blocking: ['tests/a'], informative: ['tests/transparency-page'] });
  // Nella metà della macchina il caso si può omettere: finish lancia per file.
  const { caso, ...senzaCaso } = VOCE;
  assert.deepEqual(erroriDelleVoci({ ...vuoto(), specs: [senzaCaso] }, { esiste }), []);
});

test('il nome nudo col motivo a parte vale ancora nella metà della macchina', () => {
  const j = { ...vuoto(), specs: ['tests/transparency-page'], specsMotivi: [{ spec: 'tests/transparency-page', perche: VOCE.perche, feedback: '#1323' }] };
  assert.deepEqual(erroriDelleVoci(j, { esiste }), []);
  assert.deepEqual(splitKnownRed(['tests/transparency-page'], j.specs).informative, ['tests/transparency-page']);
});

test('una voce scritta male dice che è la forma, non che lo spec non esiste', () => {
  for (const brutta of [42, null, ['tests/x'], { nome: 'tests/transparency-page' }]) {
    const errori = erroriDelleVoci({ ...vuoto(), specs: [brutta] }, { esiste });
    assert.equal(errori.length, 1, JSON.stringify(brutta));
    assert.match(errori[0], /va scritta \{ "spec"/);
    assert.doesNotMatch(errori[0], /non esiste/);
  }
  // Il nome nudo nel contenitore: suite-verdict spegne un caso, quindi lì la voce va scritta intera.
  const [nudo] = erroriDelleVoci({ ...vuoto(), contenitore: { specs: ['tests/transparency-page'] } }, { esiste });
  assert.match(nudo, /contenitore\.specs\[0\].*va scritta intera/);
});

test('una voce intera senza motivo, feedback o (nel contenitore) caso lo dice campo per campo', () => {
  const [e] = erroriDelleVoci({ ...vuoto(), contenitore: { specs: [{ ...VOCE, caso: undefined }] } }, { esiste });
  assert.match(e, /manca il caso/);
  const errori = erroriDelleVoci({ ...vuoto(), specs: [{ spec: 'tests/transparency-page' }] }, { esiste });
  assert.equal(errori.length, 2);
  assert.match(errori.join('\n'), /manca il motivo/);
  assert.match(errori.join('\n'), /manca il feedback/);
});

test('una voce per uno spec che non c\'è più si toglie, e un motivo rimasto solo anche', () => {
  const [fantasma] = erroriDelleVoci({ ...vuoto(), specs: [{ ...VOCE, spec: 'tests/non-esiste-piu' }] }, { esiste });
  assert.match(fantasma, /tests\/non-esiste-piu\.spec\.mjs non esiste più/);
  const [solo] = erroriDelleVoci({ ...vuoto(), specsMotivi: [{ spec: 'tests/transparency-page', perche: VOCE.perche, feedback: '#1' }] }, { esiste });
  assert.match(solo, /motivo senza voce/);
});

test('finish legge dal file vero la sola metà della macchina, coi nomi senza estensione', () => {
  assert.deepEqual(readKnownRed(ROOT), specDellElenco(leggi().specs));
  assert.equal(nomeDellaVoce('tests\\x.spec.mjs'), 'tests/x');
  assert.deepEqual(readKnownRed(resolve(ROOT, 'cartella-che-non-esiste')), []);
});
