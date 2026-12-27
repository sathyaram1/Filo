// #2272.2 — cosa il modello e il filo dicono delle immagini: la regola di stile non toglie la fila di foto, chi usa i
// crediti non viene mandato dove la scelta non c'è, e righe del filo e descrizione leggono il testo dalla stessa regola
// di chi cerca e di chi disegna.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const O = require(join(ROOT, 'src', 'main', 'services', 'osservazioniPerModello.js'));
const L = globalThis.SN_ACTION_LEVELS;
const R = globalThis.SN_RIGHE_ATTIVITA;

const senzaModello = (dove) => O.observationsForPrompt([{ type: 'GENERA_IMMAGINE', descrizione: 'un drago', _output: { descrizione: 'un drago', immagini: [], senzaModello: true, dove } }]);

test('coi modelli predefiniti senza un pittore il modello manda alla voce da aggiungere, senza chiedere una chiave', () => {
  const s = senzaModello('predefiniti');
  assert.match(s, /Immagine NON creata/);
  assert.match(s, /aggiungendo la voce «Immagini create in chat»/);
  assert.doesNotMatch(s, /chiave/);
});

test('un errore che può passare: al modello va il motivo, e il bottone lo mette la pagina; spenta, dove si riaccende (#3497)', () => {
  const con = (out) => O.observationsForPrompt([{ type: 'GENERA_IMMAGINE', _output: { descrizione: 'un drago', immagini: [], ...out } }]);
  const s = con({ riprova: true, reason: 'non sono riuscito a disegnarla: il modello non ha finito in tempo.' });
  assert.match(s, /il modello non ha finito in tempo/);
  assert.match(s, /«Riprova»/);
  assert.match(con({ spenta: true, reason: 'x' }), /Preferenze, «Crea immagini in chat»/);
});

test('chi voleva più disegni del massimo lo viene a sapere, e una ricerca caduta non passa per «non esiste» (#3498)', () => {
  const g = (n) => ({ id: `g${n}`, src: `filo://icone/${String(n).repeat(40)}.png`, titolo: 'un drago', generata: true });
  const disegni = O.observationsForPrompt([{ type: 'GENERA_IMMAGINE', _output: { descrizione: 'un drago', sfondo: 'alternative', immagini: [1, 2, 3, 4].map(g), chieste: 6, massimo: 4 } }]);
  assert.match(disegni, /ne voleva 6, ma il massimo è 4/);
  const web = O.observationsForPrompt([{ type: 'IMMAGINI_WEB', query: 'lago', _output: { cerca: 'lago', immagini: [], guasto: true, reason: 'non sono riuscito a cercare le immagini.' } }]);
  assert.match(web, /non sono riuscito a cercare/);
  assert.doesNotMatch(web, /altre parole/);
});

test('lo strumento chiede le parole dell\'utente e offre le proporzioni che Filo sa mandare (#3497)', () => {
  const testo = JSON.stringify(globalThis.SN_ACTION_TOOLS.TOOLS.GENERA_IMMAGINE);
  const esempi = testo.match(/\b\d+:\d+\b/g) || [];
  assert.ok(esempi.length >= 2);
  for (const p of esempi) assert.ok(globalThis.SN_IMMAGINI_MODELLI.PROPORZIONI.includes(p), p);
  assert.match(testo, /con le sue parole, nella sua lingua/);
});

test('con i modelli scelti da sé il modello manda alla voce, senza parlare dei predefiniti', () => {
  const s = senzaModello('opzioni');
  assert.match(s, /si sceglie in Impostazioni, Modelli, alla voce «Immagini create in chat»/);
  assert.doesNotMatch(s, /predefiniti/);
});

test('l\'esito delle foto trovate dice che il tetto dell\'immagine sola non vale per loro', () => {
  const s = O.observationsForPrompt([{ type: 'IMMAGINI_WEB', query: 'antilope', _output: { cerca: 'antilope', immagini: [
    { id: 'i1', src: `filo://icone/${'a'.repeat(40)}.png`, titolo: 'Impala', sito: 'commons.wikimedia.org' },
    { id: 'i2', src: `filo://icone/${'b'.repeat(40)}.png`, titolo: 'Gnu', sito: 'commons.wikimedia.org' },
  ] } }]);
  assert.match(s, /L'immagine sola delle regole di stile è quella disegnata da te: queste ne possono essere più d'una/);
  assert.match(globalThis.SN_CONST.PROMPTS.filoChatStatic(), /Al massimo un'immagine disegnata da te, quella che è la risposta/);
});

test('la riga «Cerco immagini» legge il testo dove lo legge chi cerca, anche fuori dal campo previsto', () => {
  const a = { type: 'IMMAGINI_WEB', cerca: 'antilope al tramonto' };
  assert.equal(L.ricercaImmaginiDi(a), 'antilope al tramonto');
  assert.equal(R.riga(a).text, 'Cerco immagini: antilope al tramonto');
  assert.equal(R.riga({ type: 'IMMAGINI_WEB', query: 'gnu' }).text, 'Cerco immagini: gnu');
});

test('la descrizione di «Disegnare un\'immagine» legge il testo da cui l\'immagine si crea', () => {
  for (const campo of ['descrizione', 'prompt', 'testo', 'query']) {
    const a = { type: 'GENERA_IMMAGINE', [campo]: 'un gatto astronauta' };
    assert.equal(L.descrizioneImmagineDi(a), 'un gatto astronauta', campo);
    assert.match(L.describe(a), /un gatto astronauta/, campo);
  }
  assert.equal(L.descrizioneImmagineDi({ descrizione: '  ', prompt: 'il secondo' }), 'il secondo');
});
