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

// Le parole con cui un testo di benvenuto si rivolge all'utente dandogli un genere («il benvenuto» è il nome, non lui).
const GENERATE = /(?<!\b(?:il|di|del|al|un)\s)\b(benvenut|bentornat|bentrovat|entrat|arrivat|pront|sicur|stanc|conness|accolt)[oa]\b/i;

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
