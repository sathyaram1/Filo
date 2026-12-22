// #3353 (#2695.27, #2716, #2678.20, #2695.6): i due cancelli (pavimento e correttore) tolgono la password e lasciano
// intera la frase che la spiega. Il correttore riceve il dizionario di Filo (lessicoPer): senza, vale la regola stretta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');
const Motore = require('../../src/main/services/dizionarioMotore.js');
const G = globalThis.SN_GUARDIANO_STATICO;

let motore = null;
const sbagliate = async (parole) => {
  motore = motore || await Motore.carica(['it-IT', 'en-US']);
  return motore.sbagliate(parole, motore.lingue);
};
async function alCorrettore(testo, { dizionario = true } = {}) {
  const payload = { prima: '', nuovo: testo, dopo: '', campo: testo, campoDa: 0 };
  const lessico = dizionario ? await R.lessicoPer(payload, { sbagliate, attesaMaxMs: 10000 }) : null;
  return R.richiestaSenzaRiservati(payload, { lessico }).nuovo;
}
const S = R.SEGNAPOSTO;

async function intera(testo, opzioni) {
  assert.equal(P.oscura(testo), testo, `pavimento: ${testo}`);
  assert.equal(await alCorrettore(testo, opzioni), testo, `correttore: ${testo}`);
}
async function senza(testo, valore, opzioni) {
  const atteso = testo.replace(valore, S);
  assert.equal(P.oscura(testo), atteso, `pavimento: ${testo}`);
  assert.equal(await alCorrettore(testo, opzioni), atteso, `correttore: ${testo}`);
}

test('la «e» senza accento è «è» solo in testa e mai dopo un\'email, un sito o un telefono', async () => {
  const t = "l'utente è mario88 e la password è Gatto2024";
  assert.equal(P.oscura(t), `l'utente è mario88 e la password è ${S}`);
  assert.equal(await alCorrettore(t), `l'utente è mario88 e la password è ${S}`);
  for (const f of [
    'accedi con mario@example.com e la password che ti ho dato', 'scrivi a mario@example.com e la password gliela dai tu',
    'vai su example.com e la password è nel foglio', 'apri www.banca.it e la password la trovi nel cassetto',
    'entra in https://example.com/login e la password è quella solita', 'username mario_88 e la password te la mando dopo',
    'il numero 3331234567 e la password',
  ]) await intera(f);
  await senza('Gatto2024 e la password', 'Gatto2024');
});

test('prima del nome: il nome della rete, «anche», «è diventata», «codice del wifi», «cme», i due punti e la lineetta', async () => {
  for (const f of [
    'Gatto2024 is my wifi password', 'Gatto2024 is the Netflix password', 'Gatto2024 is my email password',
    'use Gatto2024 as the wifi password', 'Gatto2024 è la wifi password', 'Gatto2024 ist das WLAN-Passwort',
    'Gatto2024 è anche la password della mail', 'Gatto2024 è pure la password del wifi',
    'Gatto2024 è sia la password del wifi sia quella della mail', 'Gatto2024 è diventata la password',
    'Gatto2024 è il codice del wifi', 'usa Gatto2024 cme password', 'Gatto2024 : è la password', 'Gatto2024 — è la password',
  ]) await senza(f, 'Gatto2024');
});

test('una parola comune davanti a «come password» o «è la password» resta', async () => {
  for (const f of ['usa qualcosa come password', 'scegli qualcosa come password', 'use anything as the password',
    'anything is the password', 'sbagliata è la password', 'lunga è la password', 'scaduta è la password']) await intera(f);
});

test('una parola col solo segno di frase in coda non è una password, nei due cancelli e in uscita', async () => {
  for (const f of ['la password è sbagliata! Riprova', 'la password è stata rubata!',
    'la mia password è stata violata!!', 'the password has been leaked!', 'ho cambiato la password in fretta!']) {
    await intera(f);
    assert.deepEqual(G.segretiInUscita(f), [], `in uscita: ${f}`);
  }
  await senza('la password è Gatto2024!', 'Gatto2024!');
  assert.ok(G.segretiInUscita('la password è Gatto2024!').some((x) => x.valore === 'Gatto2024!'));
});

test('dopo una parola con la maiuscola il punto esclamativo è della password (#3353.1)', async () => {
  for (const [f, v] of [['la password è Gattonero!', 'Gattonero!'], ['la mia password è Juventus!', 'Juventus!'],
    ['la password del wifi è Fragola!', 'Fragola!'], ['la nuova password è Topolino!', 'Topolino!'],
    ['la password è Ciao! Come stai?', 'Ciao!']]) {
    await senza(f, v);
    assert.ok(G.segretiInUscita(f).some((x) => x.valore === v), `in uscita: ${f}`);
  }
  assert.ok(G.segretiInUscita('Password: Estate!').some((x) => x.valore === 'Estate!'));
});

test('col dizionario la frase che spiega la password arriva intera al correttore', async () => {
  for (const f of [
    'la password è complessa', 'la password è cifrata', 'la password è robusta', 'la password è giusta',
    'la password è necessaria', 'la password è troppo semplice', 'la password è facile da indovinare',
    'la password è lunga dodici caratteri', 'la password della banca è complicata', 'la password è in cucina',
    'la password è nel foglio Excel', 'la password è memorizzata nel browser', 'the password is in the drawer',
    'la password del wifi la sa Marco', "la password del wifi ce l'ha Giulia", "la password la gestisce l'amministratore",
    'la password ti arriva per email', 'la password si resetta dal sito', 'cambiate la password entro lunedì',
    'password dimenticata? clicca qui',
    'my password was stolen', 'my password was hacked', 'the password got leaked!', 'the password is too simple',
    'the password is easy to guess', 'the password is written on the fridge', 'la password è lunghissima',
    'la password è condivisa con il team',
  ]) await intera(f);
  await senza('la password è Gattonero88 ma cambiala ogni 90 giorni', 'Gattonero88');
});

test('una password di sole lettere si toglie ancora, col dizionario e senza', async () => {
  for (const dizionario of [true, false]) {
    for (const [f, v] of [
      ['la password è tramonto', 'tramonto'], ['la password del wifi è girasole', 'girasole'],
      ['la password è sempre gattonero', 'gattonero'], ['la password sul retro è gattonero', 'gattonero'],
      ['ho cambiato la password in gattonero', 'gattonero'], ['la password è diventata gattonero', 'gattonero'],
      ['la password è stata cambiata in gattonero', 'gattonero'], ['the password has been changed to sunflower', 'sunflower'],
      ['la password è gattonero, segnatela', 'gattonero'], ['gattonero è la password', 'gattonero'],
      ['usa gattonero come password', 'gattonero'], ['la password del wifi è sul retro gattonero', 'gattonero'],
      ['la password scade tra 30 giorni gattonero', 'gattonero'], ['la password è in fondo gattonero', 'gattonero'],
    ])assert.equal(await alCorrettore(f, { dizionario }), f.replace(v, S), `${dizionario ? 'con' : 'senza'} dizionario: ${f}`);
    const alternativa = await alCorrettore('la password è gattonero oppure tramonto', { dizionario });
    assert.ok(!/gattonero|tramonto/.test(alternativa), alternativa);
  }
});

test('in tabella le parole che dicono com\'è la password sono le stesse della riga, e la password dopo una spiegazione esce', async () => {
  for (const c of ['Scaduta', 'Temporanea', 'Predefinita', 'Impostata', 'Generata automaticamente', 'N/A',
    'rinnovata ogni anno', 'temporanea', 'Obbligatoria', 'Nessuna', 'Attiva', 'Disattivata', 'Sospesa', 'Cifrata',
  ]) await intera(`| Password: | ${c} |`);
  await intera('Password: scaduta');
  await intera('Password: disattivata');
  await intera('la password è temporanea');
  for (const f of ['| Password | cambiata in Nyckel!2024 |', '| Password | vedi Nyckel!2024 |', '| Password | stessa Nyckel!2024 |',
    '| Password | cambiata 3 volte Nyckel!2024 |', '| Scadenza password: | Nyckel!2024 |', '| Requisiti password: | Nyckel!2024 |',
  ]) await senza(f, 'Nyckel!2024');
});

test('il dizionario si chiede solo se il testo nomina una password, e una risposta tarda o vuota vale la regola stretta', async () => {
  let chieste = 0;
  const conta = async (x) => { chieste++; return x.map(() => false); };
  assert.equal(await R.lessicoPer({ nuovo: 'oggi sono andato al mare complessa' }, { sbagliate: conta }), null);
  assert.equal(chieste, 0);
  assert.equal(await R.lessicoPer({ nuovo: 'la password è complessa' }, { sbagliate: async () => null }), null);
  const lenta = () => new Promise((ok) => setTimeout(() => ok([]), 200));
  assert.equal(await R.lessicoPer({ nuovo: 'la password è complessa' }, { sbagliate: lenta, attesaMaxMs: 20 }), null);
  const l = await R.lessicoPer({ nuovo: 'la password è complessa' }, { sbagliate });
  assert.ok(l.descrive('complessa'));
  // Una parola che solo il dizionario conosce: «complessa» sta nell'elenco del pavimento e arriva intera anche senza.
  assert.equal(await alCorrettore('la password è macchinosa'), 'la password è macchinosa');
  assert.equal(await alCorrettore('la password è macchinosa', { dizionario: false }), `la password è ${S}`);
});
