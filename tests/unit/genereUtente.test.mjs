// #1593 (D-65) — il genere di chi usa Filo si capisce da come parla di sé e si ricorda in Memoria; finché non si sa, i
// testi di Filo non lo chiedono. Qui: la regola arriva a ogni modello che si rivolge all'utente, il creatore di lezioni
// sa impararlo, e i testi fissi di benvenuto non hanno «-o/-a» rivolti all'utente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'onboarding.js'));
require(join(ROOT, 'src', 'shared', 'wallet.js'));
require(join(ROOT, 'src', 'shared', 'filoTrattoVivo.js'));
const C = globalThis.SN_CONST;
const P = C.PROMPTS;
const O = globalThis.SN_ONBOARDING;
const W = globalThis.SN_WALLET;

// La regola sola per ogni testo fisso rivolto all'utente (#1593, #2817): il saluto («il benvenuto» è il nome, non lui),
// un aggettivo che apre la frase, il tu con un participio o un aggettivo («sei entrato», «eri arrivato», «sei libero»),
// «resta/restare/essere» coi participi dell'accesso (un soggetto davanti, «il sito resta connesso», non è l'utente),
// «da loggato».
const AGG = 'pront|sicur|stanc|liber|sol|conness|accolt|entrat|arrivat';
const GENERATE = new RegExp([
  String.raw`(?<!\b(?:il|di|del|al|un)\s)\b(?:[Bb]envenut|[Bb]entornat|[Bb]entrovat)[oa]\b`,
  String.raw`(?:^|[.!?]\s+)(?:Pront|Sicur|Stanc|Entrat|Arrivat|Accolt|Conness)[oa]\b`,
  String.raw`\b(?:[Ss]ei|[Ee]ri|[Ss]arai|[Rr]esti|[Rr]imani)\s+(?:già\s+)?(?:[a-zàèéìòù]+(?:at|it|ut)|${AGG})[oa]\b`,
  String.raw`(?<!\b(?:Google|sito|siti|servizio|account)\s)\b(?:[Rr]esta|[Rr]estare|[Ee]ssere)\s+(?:entrat|uscit|conness|loggat|sloggat|collegat|tornat|arrivat)[oa]\b`,
  String.raw`\bda\s+(?:loggat|sloggat)[oa]\b`,
].join('|'));

test('la regola sul genere arriva alla chat (in fondo al CONTESTO), alle chat delle pagine e al messaggio della home', () => {
  assert.match(C.GENERE_UTENTE, /sono stanca/);
  assert.match(C.GENERE_UTENTE, /ti do il benvenuto/);
  assert.match(C.GENERE_UTENTE, /memoria/);
  const regola = C.GENERE_UTENTE.trimEnd();
  assert.ok(globalThis.SN_TRATTO_VIVO.parteUtente([{ testo: 'MEMORIA:\n(vuota)' }]).includes(regola), 'la chat non riceve la regola');
  assert.ok(P.explain({ selection: 'x', sentence: 'x' }).includes(regola), '«Spiega» non riceve la regola');
  const home = P.filoDashboard({ profilo: '', preferenze: '', espansioni: '', lezioni: '', stato: '', notifiche: '', appunti: '', salvati: '', ultimoMessaggio: '', tabAperte: 0 });
  assert.ok(home.includes(C.GENERE_UTENTE), 'il messaggio della home non riceve la regola');
});

test('il creatore di lezioni sa imparare il genere da «sono stanca», e non riscrive la riga tolta', () => {
  const p = P.filoLesson({ profilo: '', preferenze: '', lezioni: '', interazione: 'UTENTE: sono stanca\nFILO: Riposati.', stato: '', tolte: '' });
  assert.match(p, /genere con cui l'utente parla di sé/);
  assert.match(p, /L'utente parla di sé al femminile: rivolgiti a lei al femminile\./);
  assert.match(p, /fra quelle che l'utente ha tolto, non riscriverla/);
});

test('i testi fissi di benvenuto non danno un genere all\'utente', () => {
  const testi = {
    WELCOME_MESSAGE: O.WELCOME_MESSAGE,
    RESUME_NOTE: O.RESUME_NOTE,
    RESUME_REPLY: O.RESUME_REPLY,
    CLOSING_MESSAGE: O.CLOSING_MESSAGE,
    'entrata con crediti': W.entryNoticeText({ credits: 5000 }),
    'entrata senza numero': W.entryNoticeText({}),
  };
  for (const [nome, t] of Object.entries(testi)) {
    assert.ok(t && t.length > 5, `${nome} vuoto`);
    assert.doesNotMatch(t, GENERATE, `${nome}: «${t}»`);
  }
  // Il titolo dell'avviso d'ingresso con un invito, nella home.
  const home = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard.js'), 'utf8');
  const titoli = [...home.matchAll(/title:\s*entrato\s*\?\s*'([^']+)'/g)].map((m) => m[1]);
  assert.equal(titoli.length, 1);
  assert.doesNotMatch(titoli[0], GENERATE);
});

test('la bacheca non dà un genere a chi ha fatto l\'accesso (#2778)', () => {
  const bacheca = ['board.js', 'board.html'].map((f) => readFileSync(join(ROOT, 'src', 'pages', 'board', f), 'utf8')).join('\n');
  const testi = [...bacheca.matchAll(/'((?:[^'\\\n]|\\.)*)'|"([^"\n]*)"|>([^<>\n]+)</g)].map((m) => m[1] ?? m[2] ?? m[3]);
  assert.ok(testi.some((t) => /vota i miglioramenti qui sotto/.test(t)), 'il messaggio dopo l\'accesso non c\'è più');
  for (const t of testi) assert.doesNotMatch(t, GENERATE, `«${t}»`);
});

// #2817 (#1593.1, #2802): il tu con un participio al maschile («sei entrato», «resti connesso», «sarai loggato»).
// Un soggetto davanti («Google resta collegato», «il sito resta connesso») non è l'utente; fra «» scrive l'utente.
const AL_TU = /(?<!\b(?:Google|sito|siti|servizio|account)\s)\b([Ss]ei|[Rr]esti|[Rr]esta|[Rr]estare|[Ss]arai|[Rr]imani|[Ee]ssere)\s+(entrat|uscit|conness|loggat|sloggat|collegat|tornat|arrivat)[oa]\b/;
const senzaCitate = (t) => String(t || '').replace(/«[^»]*»/g, '«»');
const letterali = (s) => [...s.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`|"([^"\n]*)"/g)].map((m) => m[1] ?? m[2] ?? m[3]);

test('i testi fissi dell\'accesso ai siti non danno un genere all\'utente (#2817)', () => {
  for (const f of ['i18n.js', 'preferences.js', 'cambi.js', 'menuLinguetta.js', 'disposizioneIcone.js', 'capabilities.js']) {
    require(join(ROOT, 'src', 'shared', f));
  }
  const testi = [];
  const metti = (dove, t) => { if (typeof t === 'string') testi.push([dove, senzaCitate(t)]); };
  for (const [k, t] of Object.entries(globalThis.SN_I18N.STRINGS)) metti(`i18n ${k}`, t);
  for (const [k, x] of Object.entries(globalThis.SN_CAMBI.VOCI)) metti(`cambi ${k}`, x && x.nome);
  for (const s of globalThis.SN_PREF.PREF_SETTERS) { metti(`preferenza ${s.keys[0]}`, s.aiuto); metti(`preferenza ${s.keys[0]}`, s.risk); }
  for (const [k, x] of Object.entries(globalThis.SN_DISPOSIZIONE_ICONE.VERBI)) { metti(`verbo ${k}`, x.nome); metti(`verbo ${k}`, x.verbo); }
  for (const c of globalThis.SN_CAPABILITIES.all()) for (const p of ['title', 'desc', 'invoke', 'doesNot']) metti(`capacità ${c.id}`, c[p]);
  for (const fidato of [true, false]) {
    for (const g of globalThis.SN_MENU_LINGUETTA.voci({ id: 1, connesso: { fidato } })) {
      for (const v of Array.isArray(g) ? g : [g]) metti('menu della scheda', v && v.label);
    }
  }
  for (const f of ['src/content/geoProposal.js', 'src/main/tabs/tabRestaConnesso.js', 'src/renderer/shell.js', 'src/pages/security/security.js']) {
    for (const t of letterali(readFileSync(join(ROOT, f), 'utf8'))) metti(f, t);
  }
  for (const f of ['privacy-completa.md']) {
    for (const t of readFileSync(join(ROOT, 'transparency', f), 'utf8').split('\n')) metti(f, t);
  }
  const P = globalThis.SN_PREF;
  for (const k of ['siti_fidati_cookie', 'siti_con_accesso']) {
    const b = P.buildPreferencePartial(k, 'aggiungi esempio.it');
    metti(`preferenza ${k}`, b.label);
  }
  assert.ok(testi.length > 500, `letti solo ${testi.length} testi`);
  const sbagliati = testi.filter(([, t]) => AL_TU.test(t)).map(([d, t]) => `${d}: «${t.match(AL_TU)[0]}»`);
  assert.deepEqual(sbagliati, []);
  // La regola prende davvero le frasi di prima.
  for (const t of ['Siti dove sei entrato', 'In questa tab non sarai loggato.', 'Resti connesso a x.', 'Vuoi restare connesso?']) {
    assert.match(t, AL_TU);
  }
});

test('la funzione ha un nome senza genere e la richiesta di prima vale ancora, anche al femminile (#2802)', () => {
  const P = globalThis.SN_PREF;
  const voci = (k) => (P.buildPreferencePartial(k, 'aggiungi esempio.it').elenco || {});
  for (const k of ['tieni l\'accesso su', 'resta connesso su', 'resta connessa su', 'siti connessi']) {
    assert.equal(voci(k).percorso, 'security.cookies.trustedSites', k);
    assert.deepEqual(voci(k).voci, ['esempio.it'], k);
  }
  for (const k of ['non tenere l\'accesso', 'non restare connesso', 'non restare connessa']) {
    assert.equal((P.buildPreferencePartial(k, 'togli esempio.it').elenco || {}).percorso, 'security.cookies.trustedSites', k);
  }
  assert.equal((P.buildPreferencePartial('siti dove sono entrata', 'togli esempio.it').elenco || {}).percorso, 'security.cookies.loggedSites');
  const etichette = [true, false].map((fidato) => globalThis.SN_MENU_LINGUETTA.voci({ id: 1, connesso: { fidato } })
    .flat().map((v) => v && v.label).filter((l) => /accesso/i.test(l || '')));
  assert.deepEqual(etichette, [['Non tenere l\'accesso'], ['Tieni l\'accesso qui']]);
  assert.ok(globalThis.SN_DISPOSIZIONE_ICONE.VERBI.stayLogged.parole.includes('resta connesso'));
});
