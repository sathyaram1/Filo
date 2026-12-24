// #2378.4 — il testo che l'utente scrive in un campo: i caratteri che non si vedono, il testo che una richiesta porta al
// sito, e qual è l'editor intero. Ognuna di queste regole sta in un posto solo, e qui si controlla che resti così.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const S = require('../../src/shared/testoScritto.js');
const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('i caratteri che gli editor lasciano senza che si vedano non contano, quelli dentro le parole restano', () => {
  for (const c of ['\u200b', '\u200c', '\u200d', '\u2060', '\ufeff']) {
    assert.equal(S.senzaInvisibili(c), '', `un editor vuoto con ${c.codePointAt(0).toString(16)}`);
    assert.equal(S.senzaInvisibili(`${c}ciao ${c}\n`), 'ciao \n');
    assert.equal(S.compatto(` ${c} a ${c}b `), 'ab');
  }
  // Una famiglia di faccine e una parola persiana sono tenute insieme proprio da due di quelli.
  for (const t of ['👨\u200d👩\u200d👧 ciao', 'می\u200cخواهم']) assert.equal(S.senzaInvisibili(t), t);
  assert.equal(S.senzaInvisibili(null), '');
});

test('un punto del testo pulito si ritrova in quello della pagina, coi caratteri invisibili in mezzo', () => {
  const grezzo = '\u200b\ufeffbozza\u2060 del \u200bsito\u200b';
  const pulito = S.senzaInvisibili(grezzo);
  assert.equal(pulito, 'bozza del sito');
  for (let da = 0; da < pulito.length; da++) {
    for (let a = da + 1; a <= pulito.length; a++) {
      const tratto = grezzo.slice(S.postoGrezzo(grezzo, da), S.postoGrezzo(grezzo, a));
      assert.equal(S.senzaInvisibili(tratto), pulito.slice(da, a));
    }
  }
});

test('una richiesta porta il testo se c\'è intero o riga per riga, comunque il sito l\'abbia scritto', () => {
  const inviato = S.essenziale('{"corpo":"<p>**Prima** riga</p><p>seconda RIGA!</p>"}').replaceAll('p', 'p');
  assert.equal(S.porta(inviato, 'prima riga\nseconda riga'), true);
  assert.equal(S.porta(S.essenziale('testo=Ciao+Anna'), 'ciao, Anna!'), true);
  assert.equal(S.porta(inviato, 'prima riga\nun\'altra cosa'), false);
  // Niente lettere, niente prova.
  assert.equal(S.porta(inviato, ' ... '), false);
  assert.equal(S.porta('', 'ciao'), false);
});

const sorgenti = (cartella) => readdirSync(cartella, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name.endsWith('.js')).map((f) => join(f.parentPath || f.path, f.name));

test('la risalita all\'editor intero si scrive solo in campoTesto.js', () => {
  const altrove = sorgenti(join(RADICE, 'src'))
    .filter((f) => /while\s*\([^\n]*parentElement[^\n]*isContentEditable/.test(readFileSync(f, 'utf8')))
    .map((f) => relative(RADICE, f).replaceAll('\\', '/'));
  assert.deepEqual(altrove, ['src/shared/campoTesto.js'], 'chi vuole l\'editor intero chiama SN_CAMPO_TESTO.radiceModificabile');
});

test('chi legge o segue il testo di un campo non tiene un elenco suo dei caratteri invisibili', () => {
  const chi = ['src/content/content.js', 'src/content/editorDelSito.js', 'src/content/testoDeiCampi.js', 'src/content/firmaDeiCampi.js',
    'src/shared/testoDeiCampi.js', 'src/preload/immessi-utente.js', 'src/shared/schedaTrascinata.js', 'src/main/services/testoInviato.js'];
  for (const f of chi) assert.doesNotMatch(readFileSync(join(RADICE, f), 'utf8'), /\\u(200[b-d]|2060|feff)/i, `${f}: l'elenco sta in src/shared/testoScritto.js`);
});

test('l\'editor intero è il modificabile più esterno; col documento tutto modificabile è il corpo', () => {
  require('../../src/shared/campoTesto.js');
  const { radiceModificabile } = globalThis.SN_CAMPO_TESTO;
  const doc = {};
  const nodo = (sopra, scrivibile) => ({ nodeType: 1, parentElement: sopra, isContentEditable: scrivibile, ownerDocument: doc });
  const html = doc.documentElement = nodo(null, false);
  const corpo = doc.body = nodo(html, false);
  const editor = nodo(nodo(corpo, false), true);
  const paragrafo = nodo(editor, true);
  assert.equal(radiceModificabile({ nodeType: 3, parentElement: paragrafo }), editor);
  assert.equal(radiceModificabile(editor), editor);
  assert.equal(radiceModificabile(corpo), null);
  assert.equal(radiceModificabile(null), null);
  html.isContentEditable = corpo.isContentEditable = true;
  assert.equal(radiceModificabile(paragrafo.parentElement), editor, 'il riquadro fermo in mezzo resta un confine');
  const dentro = nodo(corpo, true);
  assert.equal(radiceModificabile(dentro), corpo);
  assert.equal(radiceModificabile(html), corpo);
});
