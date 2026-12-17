// #724.5 — la chat dell'editor e l'Aiuto della pagina rispondevano a «3000 rupie in euro» a memoria: nelle loro
// istruzioni non c'erano né i cambi del giorno né la regola dei marker. Le due chat usano lo stesso prompt (l'editor
// ci aggiunge il documento); i marker li risolve il main prima di rispondere (chiamateModello.js, conIContiFatti).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'main', 'services', 'fxRates.js'));
const { PROMPTS } = globalThis.SN_CONST;
const Fx = globalThis.SN_FX;

const cambi = Fx.formatForPrompt({ date: '2026-12-02', rates: { INR: 99.5, USD: 1.0832 } });
const contesto = { url: 'https://esempio.test/', title: 'Esempio', cambi };
const editor = { ...contesto, url: 'filo://editor', documento: { titolo: 'Nota', testo: 'Costa 3000 rupie.' } };

test('l\'Aiuto e la chat dell\'editor ricevono i cambi del giorno', () => {
  for (const [nome, p] of [['Aiuto', contesto], ['editor', editor]]) {
    const testo = PROMPTS.helpPasso(p);
    assert.ok(testo.includes(`CAMBI:\n${cambi}`), `${nome}: i cambi non arrivano al modello`);
    // I cambi cambiano ogni giorno: nel messaggio di sistema romperebbero il riuso del prefisso (#1098).
    assert.ok(!PROMPTS.helpSistema(p).includes('99.5 INR'), 'i cambi sono finiti nel messaggio di sistema');
  }
  assert.ok(!PROMPTS.helpPasso({ url: 'https://esempio.test/' }).includes('CAMBI:\n'), 'senza cambi niente blocco vuoto');
});

test('l\'Aiuto e la chat dell\'editor sanno ordinare il conto col marker, con le stesse regole della home', () => {
  const statico = PROMPTS.helpStatic();
  const home = PROMPTS.filoChatStatic({});
  for (const pezzo of ['[[calc: X/<tasso> | eur da <SIGLA>]]', '| valuta da EUR]]', 'senza separatore delle migliaia', '150*20%']) {
    assert.ok(statico.includes(pezzo), `Aiuto: manca «${pezzo}»`);
    assert.ok(home.includes(pezzo), `home: manca «${pezzo}»`);
  }
  for (const nome of ['explain', 'explainDeep']) {
    const testo = PROMPTS[nome]({ selection: 'x', sentence: 'x', fxLine: cambi });
    assert.ok(testo.includes('senza separatore delle migliaia'), nome);
    // Senza la valuta di partenza nel marker, coi cambi non aggiornati la conversione perde la nota (#1801.2).
    assert.ok(testo.includes('[[calc: X/<tasso> | eur da <SIGLA>]]'), `${nome}: manca la valuta di partenza`);
  }
});

test('le risposte dell\'Aiuto e dell\'editor escono dal main coi marker risolti', () => {
  // La sidebar non risolve niente da sé: se il main smettesse di farlo, la bolla mostrerebbe «[[calc:».
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'chiamateModello.js'), 'utf8');
  assert.match(src, /CONTI_RISOLTI_QUI = new Set\(\[ACTIONS\.HELP\b/);
  // Il payload porta le parole dell'utente, che decidono come leggere «1.879» (#1801.3): anche la risposta in cache.
  assert.match(src, /text: conIContiFatti\(action, messages, result\.text, payload\)/);
  assert.match(src, /text: conIContiFatti\(action, messages, cached\.text, payload\)/);
});
