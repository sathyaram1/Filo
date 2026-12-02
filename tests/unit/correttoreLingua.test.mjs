// #2756 — il correttore riconosce la lingua del testo: su un sistema italiano un testo inglese si controlla col dizionario
// inglese, le proposte sono inglesi e il modello sa che deve correggere in inglese, non tradurre («seeng» → «seeing»,
// mai «vedendo»). Senza una lingua riconosciuta valgono le lingue di serie, come prima.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/i18n.js');
require('../../src/shared/contenutoEsterno.js');
require('../../src/shared/constants.js');
require('../../src/content/correttoreRegole.js');
const R = globalThis.SN_CORRETTORE;
const PROMPTS = globalThis.SN_CONST.PROMPTS;
const MODULO = require.resolve('../../src/main/services/dizionarioDiFilo.js');

const INGLESE = 'seeng the current rate of improvements i honestly think the best comparison is agriculture.';
const ITALIANO = 'sono andatto al mare con mia sorella e non abbiamo trovato posto';

test('la lingua di un testo dalle sue parole grammaticali; troppo poco o metà e metà non decide', () => {
  assert.equal(R.linguaDi(INGLESE), 'en');
  assert.equal(R.linguaDi(ITALIANO), 'it');
  assert.equal(R.linguaDi("I don't think it's here"), 'en');
  assert.equal(R.linguaDi("l'albero dell'anno c'è"), 'it');
  assert.equal(R.linguaDi('Ciao Marco!'), null);
  assert.equal(R.linguaDi('ok'), null);
  assert.equal(R.linguaDi(''), null);
  assert.equal(R.linguaDi('the cat and il cane e'), null, 'metà e metà');
  // Le parole che le due lingue hanno in comune non contano: «a», «in», «come», «no», «so».
  assert.equal(R.linguaDi('a in come no so a in'), null);
});

test('una lingua per riga: la riga che non decide prende quella del testo intero', () => {
  const testo = `${ITALIANO}\nok\n${INGLESE}`;
  const tratti = R.lingueDelTesto(testo);
  assert.deepEqual(tratti.map((t) => t.lingua), ['it', null, 'en'], 'il testo intero, metà e metà, non decide per «ok»');
  assert.equal(R.linguaIn(tratti, 0), 'it');
  assert.equal(R.linguaIn(tratti, testo.indexOf('seeng')), 'en');
  assert.equal(R.linguaIn(tratti, testo.length), 'en');
  const soloInglese = R.lingueDelTesto(`Hi,\n${INGLESE}`);
  assert.equal(R.linguaIn(soloInglese, 0), 'en', 'la riga corta prende la lingua del testo');
  assert.equal(R.linguaIn([], 3), null);
});

// #2756.2 — la riga intera era inglese, e «andatto» riceveva «mandatory».
test('in una riga con frasi di lingue diverse ogni frase ha la sua; quella senza parole grammaticali prende la riga', () => {
  const riga = 'ieri sono andatto al cinema. The ending was great but the middle was really slow and I think they could have cut it';
  const tratti = R.lingueDelTesto(riga);
  assert.equal(R.linguaIn(tratti, riga.indexOf('andatto')), 'it');
  assert.equal(R.linguaIn(tratti, riga.indexOf('ending')), 'en');
  assert.equal(R.linguaIn(tratti, riga.indexOf('The')), 'en', 'la prima parola della frase dopo il punto');
  assert.equal(R.linguaFra(tratti, riga.indexOf('andatto'), riga.indexOf('andatto') + 7), 'it');
  assert.equal(R.linguaFra(tratti, 0, riga.length), null, 'un pezzo con le due frasi non ha una lingua sola');
  // Le frasi della stessa lingua restano un tratto solo; «Bello.» non ha parole grammaticali e prende la riga.
  assert.deepEqual(R.lingueDelTesto('The end was great. Bello. I think it was the best part of it.').map((t) => t.lingua), ['en']);
  // Un punto senza spazio dopo (un numero, un indirizzo) non chiude la frase.
  assert.deepEqual(R.lingueDelTesto('ho pagato 3.50 al bar con il resto. the cost of it was fine and the coffee was great').map((t) => t.lingua), ['it', 'en']);
  assert.equal(R.linguaIn(R.lingueDelTesto(`${ITALIANO}\nok. The cat is on the table and it is fine`), ITALIANO.length + 1), 'en', 'la frase corta prende la riga');
});

// Un dizionario finto: le parole che ciascuna lingua conosce.
const NOTE = {
  it: new Set(['video', 'ciao', 'mare', 'sono', 'andato', 'file', 'pizza']),
  en: new Set(['great', 'video', 'loved', 'the', 'ending', 'exactly', 'my', 'thoughts', 'agreed', 'you', 'tomorrow', 'file', 'pizza']),
};
const finto = (chieste) => (lista, lingua) => { chieste.push(lingua); return lista.map((p) => !NOTE[lingua].has(p.toLowerCase())); };

test('una riga corta senza parole grammaticali la decide il dizionario, poi la lingua della pagina', () => {
  const chieste = [];
  const lingue = (t, o = {}) => R.lingueDelTesto(t, { sbagliate: finto(chieste), ...o }).map((x) => x.lingua);
  assert.deepEqual(lingue('great video! loved the ending'), ['en']);
  assert.deepEqual(lingue('exactly my thoughts'), ['en']);
  assert.deepEqual(lingue('agreed. seeng you tomorrow'), ['en']);
  assert.deepEqual(lingue('ciao mare'), ['it']);
  // Una domanda per lingua per tutto il testo, non una per riga.
  chieste.length = 0;
  assert.deepEqual(lingue(`${ITALIANO}\nexactly my thoughts\nciao mare`), ['it', 'en', 'it']);
  assert.deepEqual(chieste, R.LINGUE);
  // Parole che nessuna o tutte e due conoscono non decidono: vale la pagina, e senza pagina le lingue di serie.
  assert.deepEqual(lingue('seeng'), [null]);
  assert.deepEqual(lingue('seeng', { pagina: 'en-US' }), ['en']);
  assert.deepEqual(lingue('file pizza', { pagina: 'it' }), ['it']);
  assert.deepEqual(lingue('seeng', { pagina: 'de' }), [null], 'una lingua che il correttore non ha non vale');
  // Le parole grammaticali vengono prima della pagina.
  assert.deepEqual(lingue(ITALIANO, { pagina: 'en' }), ['it']);
});

test('la lingua di un pezzo è quella comune alle sue righe', () => {
  const testo = `${ITALIANO}\n${INGLESE}`;
  const tratti = R.lingueDelTesto(testo);
  assert.equal(R.linguaFra(tratti, 0, 10), 'it');
  assert.equal(R.linguaFra(tratti, testo.indexOf('seeng'), testo.length), 'en');
  assert.equal(R.linguaFra(tratti, 5, testo.length), null, 'una riga italiana e una inglese');
  assert.equal(R.linguaFra(tratti, 0, ITALIANO.length + 1), 'it', 'il ritorno a capo non porta dentro la riga dopo');
});

test('ogni lingua che il correttore riconosce ha il suo nome nel messaggio al modello', () => {
  assert.deepEqual([...R.LINGUE].sort(), ['en', 'it']);
  for (const l of R.LINGUE) assert.match(PROMPTS.spellcheckErrori({ nuovo: 'x', lingua: l }), /Il testo è scritto in \S+:/, l);
});

test('i candidati del dizionario chiedono la parola con la sua posizione', () => {
  const chieste = [];
  R.candidatiDizionario('ciao quseta', { sbagliata: (p, start) => { chieste.push([p, start]); return false; } });
  assert.deepEqual(chieste, [['ciao', 0], ['quseta', 5]]);
});

test('su un sistema italiano si carica anche l\'inglese, ma le lingue di serie restano quelle di prima', async () => {
  delete require.cache[MODULO];
  const D = require(MODULO);
  assert.deepEqual(D.daCaricare('it-IT'), ['it-IT', 'en-US']);
  assert.deepEqual(D.daCaricare('en-GB'), ['it-IT', 'en-GB']);
  assert.deepEqual(D.daCaricare('en-AU'), ['it-IT', 'en-GB']);
  assert.deepEqual(D.daCaricare('de-DE'), ['it-IT', 'en-US']);
  assert.equal(await D.prepara({ locale: 'it-IT' }), true, JSON.stringify(D.stato()));
  assert.deepEqual(D.stato().lingue, ['it-IT', 'en-US']);
  assert.deepEqual(D.stato().predefinite, ['it-IT']);

  const parole = ['seeng', 'the', 'honestly', 'improvements', 'andatto', 'andato'];
  assert.deepEqual(await D.sbagliate(parole, 'en'), [true, false, false, false, true, true], 'in inglese');
  assert.deepEqual(await D.sbagliate(parole, 'it'), [true, true, true, true, true, false], 'in italiano');
  // Senza lingua è sbagliata solo la parola che nessuna lingua caricata conosce: «feature» in una frase italiana no.
  assert.deepEqual(await D.sbagliate(parole), [true, false, false, false, true, false], 'senza lingua: tutte le lingue caricate');
  assert.deepEqual(await D.sbagliate(['feature', 'selfie', 'screenshot', 'laptop', 'fetaure']), [false, false, false, false, true]);
  assert.deepEqual(await D.sbagliate(parole, 'xx'), await D.sbagliate(parole), 'una lingua che non c\'è vale come nessuna');

  // Le proposte sono parole inglesi; le italiane le avrebbe date il dizionario di serie.
  const p = await D.proposte('seeng', 'en');
  assert.ok(p.length, JSON.stringify(p));
  assert.ok((await D.sbagliate(p, 'en')).every((x) => x === false), `solo parole inglesi: ${JSON.stringify(p)}`);
  assert.notDeepEqual(await D.proposte('seeng'), p, 'senza lingua proponeva in italiano');
  assert.ok((await D.proposte('andatto', 'it')).includes('andato'));
  assert.deepEqual(await D.proposte('the', 'en'), [], 'una parola giusta nella sua lingua non ha proposte');
});

test('la pagina passa la lingua al dizionario, e senza lingua chiede come prima', () => {
  const fai = require('../../src/preload/dizionario.js');
  const viaggi = [];
  const ipc = { sendSync: (...a) => { viaggi.push(a); return a[0] === 'filo:dizionario-sbagliate' ? a[1].map(() => false) : ['seeing']; } };
  const D = fai(ipc, null);
  D.sbagliate(['the'], 'en');
  D.sbagliata('the');
  D.proposte('seeng', 'en');
  assert.deepEqual(viaggi, [
    ['filo:dizionario-sbagliate', ['the'], 'en'],
    ['filo:dizionario-sbagliate', ['the']],
    ['filo:dizionario-proposte', 'seeng', 'en'],
  ]);
});

// Finché il dizionario di Filo non è pronto risponde il browser, che non sa la lingua chiesta: la pagina non ricorda
// quelle risposte, e lo sa da `diFilo()`.
test('la pagina sa se l\'ultima risposta era del dizionario di Filo o del browser', () => {
  const fai = require('../../src/preload/dizionario.js');
  let pronto = false;
  const ipc = { sendSync: (canale, dato) => (pronto ? dato.map(() => false) : null) };
  const D = fai(ipc, { isWordMisspelled: () => true, getWordSuggestions: () => [] });
  assert.deepEqual(D.sbagliate(['the'], 'en'), [true]);
  assert.equal(D.diFilo(), false);
  pronto = true;
  assert.deepEqual(D.sbagliate(['the'], 'en'), [false]);
  assert.equal(D.diFilo(), true);
});

test('il modello riceve la lingua nel messaggio, mai nel system che va in cache; un valore strano non entra', () => {
  const en = PROMPTS.spellcheckErrori({ nuovo: INGLESE, candidati: [{ pezzo: 'seeng', perche: 'x' }], lingua: 'en' });
  assert.match(en, /Il testo è scritto in inglese: le correzioni restano in inglese, mai una parola tradotta/);
  assert.match(PROMPTS.spellcheckErrori({ nuovo: ITALIANO, lingua: 'it' }), /scritto in italiano/);
  // Senza lingua (il primo «seeng» battuto da solo) il modello non deve tradurre il refuso.
  for (const strano of [undefined, null, '', 'xx', '<b>', '__proto__', 'toString']) {
    const t = PROMPTS.spellcheckErrori({ nuovo: 'seeng', lingua: strano });
    assert.doesNotMatch(t, /Il testo è scritto in/, String(strano));
    assert.match(t, /La lingua del testo non si capisce ancora: un refuso si corregge nella lingua della parola, mai tradotto/, String(strano));
    if (strano) assert.ok(!t.includes(strano), 'il valore della pagina non entra');
  }
  assert.doesNotMatch(PROMPTS.spellcheckErroriSistema(), /scritto in inglese|non si capisce ancora/);
  const oggi = new Date(2026, 10, 28);
  assert.match(PROMPTS.spellcheckSuggerimenti({ nuovo: INGLESE, lingua: 'en', oggi }), /Il testo è scritto in inglese/);
  assert.match(PROMPTS.spellcheckSuggerimenti({ nuovo: INGLESE, oggi }), /non si capisce ancora/);
});

test('la lingua parte con il controllo rapido, quello ragionato e quello chiesto col tasto destro', async () => {
  const { readFileSync } = await import('node:fs');
  const sorgente = readFileSync(new URL('../../src/content/spellcheck.js', import.meta.url), 'utf8');
  assert.equal((sorgente.match(/lingua: linguaDelPezzo\(/g) || []).length, 3);
});
