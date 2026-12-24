// La macchina a stati promossa a DATI (docs/SPEC-RIDISEGNO-MAX.md §7 e §13).
//
// PERCHÉ QUESTO TEST: le tabelle vivevano in due copie a mano (dashboard +
// server filo-security) e la cura era "ricordarsi di riallinearle". Ora la
// fonte è UNA (src/shared/feedbackTransitions.js): la dashboard la legge, il
// server la incorpora al deploy (functions/tools/bake-shared.js). Questo test
// inchioda (a) che i dati ci sono e hanno la forma attesa, (b) che
// feedbackStatus.js li CONSUMA davvero invece di tenersi una copia propria,
// (c) i default dei contatori del verificatore (N e M) che il server e la
// dashboard devono leggere dallo stesso posto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
// feedbackStatus.js si carica i dati da solo (require del fratello): basta lui.
require(join(__dirname, '..', '..', 'src', 'shared', 'feedbackStatus.js'));

const DATA = globalThis.SN_FB_TRANSITIONS;
const S = globalThis.SN_FB_STATUS;

test('i dati esistono e hanno la forma attesa', () => {
  assert.ok(DATA, 'SN_FB_TRANSITIONS deve registrarsi su globalThis');
  assert.equal(DATA.STATUSES.length, 14, 'la lista canonica è chiusa (spec §2)');
  assert.ok(DATA.TRANSITIONS && typeof DATA.TRANSITIONS === 'object');
  assert.deepEqual(DATA.ACTORS, ['owner', 'pipeline', 'routine', 'mittente']);
  assert.equal(DATA.CIPHER_PAD, 32);
});

test('chi ha mandato un feedback lo ritira da ogni stato non fuso, e non fa altro (#1742)', () => {
  const mosse = Object.entries(DATA.TRANSITIONS)
    .flatMap(([da, riga]) => Object.entries(riga).filter(([, attori]) => attori.includes('mittente')).map(([a]) => `${da}→${a}`));
  assert.deepEqual(mosse.sort(), ['unlabeled', 'design', 'aligned', 'todo', 'working', 'revision_capability', 'revision_security']
    .map((s) => `${s}→archived`).sort());
});

test('feedbackStatus consuma i DATI, non una copia propria', () => {
  // Stesso riferimento: se feedbackStatus tornasse a una tabella inline, questi
  // assert diventano rossi — ed è il punto: mai più due copie.
  assert.equal(S.TRANSITIONS, DATA.TRANSITIONS);
  assert.equal(S.PUBLIC_MAP, DATA.PUBLIC_MAP);
  assert.equal(S.CIPHER_PAD, DATA.CIPHER_PAD);
  assert.deepEqual(S.CANONICAL.slice().sort(), DATA.STATUSES.slice().sort(),
    'la presentazione della dashboard copre esattamente la lista canonica dei dati');
});

test("l'API sopra i dati funziona come prima (nessun cambiamento per i chiamanti)", () => {
  assert.equal(S.canTransition('todo', 'working', 'routine'), true);
  assert.equal(S.canTransition('todo', 'done', 'routine'), false, 'il salto diretto resta illegale');
  assert.equal(S.canReach('todo', 'done', 'routine'), true, 'ma la catena dell\'iter resta legale');
  assert.equal(S.canTransition('unlabeled', 'todo', 'owner'), true, '«→ In coda» dei Ricevuti vale anche per un non filtrato');
  assert.equal(S.canTransition('unlabeled', 'attack', 'owner'), false, 'il verdetto dei giudici resta della pipeline');
  assert.equal(S.padForCipher('todo').length, DATA.CIPHER_PAD);
});

test('riallineamento: dopo un conflitto di fusione la routine può riportare il lavoro in revisione', () => {
  // Caso #500 (27/08/2026): verifica e sicurezza passate, ma main è avanzato e
  // il merge non passa più. Il ramo va ribasato e ricontrollato — e senza
  // questa transizione il giro di riallineamento moriva alla consegna.
  assert.equal(S.canTransition('revision_security', 'revision_capability', 'routine'), true);
  assert.equal(S.canTransition('revision_security', 'revision_capability', 'owner'), false,
    'il rientro è un passo dell\'iter: appartiene alle routine, non alla dashboard');
});

test('i bilanci dei giri di correzione, uno per livello (feedback #561, §4): qui solo i NOMI, mai un numero', () => {
  // I numeri li scrive l'owner dalla dashboard (config/routines) e basta:
  // dal 2026-09-16 nel codice non c'è un default (la verifica locale
  // ragionava con 5/2/0 mentre la dashboard diceva 10/1/0). I vecchi
  // failCap/improvableCap e il verdetto a tre valori sono aboliti. Dal
  // 2026-09-23 il 3 ha un bilancio suo, separato da quello del 2; dal #2339
  // i livelli sono tre e il bilancio dello 0 non c'è più.
  assert.deepEqual(DATA.VERIFIER_CAP_KEYS, ['cap3', 'cap2', 'cap1']);
  assert.equal(DATA.VERIFIER_CAPS, undefined, 'un default numerico nel codice è un numero che nessuno applica');
});

test('PUBLIC_MAP: i confermati restano "open" (#476 — mai premiare un attacco)', () => {
  assert.equal(DATA.PUBLIC_MAP.attack_confirmed, 'open');
  assert.equal(DATA.PUBLIC_MAP.spam_confirmed, 'open');
  assert.equal(DATA.PUBLIC_MAP.done, 'closed');
  // Ogni stato canonico ha la sua voce: un buco nella mappa diventerebbe un
  // valore di ripiego deciso altrove.
  for (const st of DATA.STATUSES) {
    assert.ok(DATA.PUBLIC_MAP[st] === 'open' || DATA.PUBLIC_MAP[st] === 'closed',
      `manca statusPublic per "${st}"`);
  }
});
