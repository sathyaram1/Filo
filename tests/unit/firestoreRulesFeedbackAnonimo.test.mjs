// Sentinella: un feedback lo crea il server o l'owner, mai un client anonimo (#1400, #1440). Con la porta aperta chi
// manda sceglieva da sé mittente e numero. Prova col motore vero, a mano: feedbackCreateAnonima.motore-vero.mjs.
// Perché una sentinella sul testo: vedi firestoreRulesPaths.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RULES = readFileSync(join(ROOT, 'firestore.rules'), 'utf8').replace(/\/\/[^\n]*/g, '');
const SUBMIT = readFileSync(join(ROOT, 'src', 'shared', 'feedback.js'), 'utf8');

/** I permessi di /feedback: [{ verbi, cond }]. */
function permessi() {
  const inizio = RULES.indexOf('match /feedback/{doc}');
  assert.ok(inizio >= 0, 'manca il match di /feedback');
  const blocco = RULES.slice(inizio, RULES.indexOf('match /', inizio + 1));
  return [...blocco.matchAll(/allow ([a-z, ]+):\s*if\s+([^;]+);/g)]
    .map((m) => ({ verbi: m[1].split(',').map((v) => v.trim()), cond: m[2].trim() }));
}

/** C'è un «oppure» fuori da ogni parentesi? Basterebbe quello a scavalcare isAdmin(). */
function oppureAlLivelloZero(cond) {
  let livello = 0;
  for (let i = 0; i < cond.length; i++) {
    if ('([{'.includes(cond[i])) livello++;
    else if (')]}'.includes(cond[i])) livello--;
    else if (livello === 0 && cond.startsWith('||', i)) return true;
  }
  return false;
}

const crea = (p) => p.verbi.some((v) => v === 'create' || v === 'write');

test('un feedback da client lo crea solo l’owner', () => {
  const create = permessi().filter(crea);
  assert.equal(create.length, 1, 'attesa una sola create');
  assert.match(create[0].cond, /^isAdmin\(\)\s*&&/);
  assert.equal(oppureAlLivelloZero(create[0].cond), false, 'un «oppure» accanto a isAdmin() riapre la porta');
});

test('i campi che attesta il server non li scrive nessun client, owner compreso', () => {
  const DEL_SERVER = ['authUid', 'provenienza', 'seqDalServer', 'ritiratoAt'];
  for (const p of permessi()) {
    if (crea(p)) {
      const vietati = [...p.cond.matchAll(/hasAny\(\s*\[([^\]]*)\]/g)].map((m) => m[1]).join();
      for (const c of DEL_SERVER) assert.ok(vietati.includes(`'${c}'`), `la create dell’owner ammette ${c}`);
    } else if (p.verbi.includes('update')) {
      for (const c of DEL_SERVER) assert.ok(!p.cond.includes(`'${c}'`), `un update nomina ${c}: ${p.cond.slice(0, 120)}`);
    }
  }
});

test('la create dell’owner: commit con exists false e le date di Firestore', () => {
  const i = SUBMIT.indexOf('async function submit(');
  const corpo = SUBMIT.slice(i, SUBMIT.indexOf('\n  }\n', i));
  assert.match(corpo, /:commit\?key=/, 'la create passa da :commit');
  assert.match(corpo, /currentDocument:\s*\{\s*exists:\s*false\s*\}/, 'una create, non una sovrascrittura');
  assert.match(corpo, /setToServerValue:\s*'REQUEST_TIME'/);
  assert.match(corpo, /\['createdAt',\s*'updatedAt'\]/, 'tutte e due le date');
  assert.doesNotMatch(corpo, /(createdAt|updatedAt):\s*\{\s*timestampValue/, 'nessuna data scritta dal client');
});
