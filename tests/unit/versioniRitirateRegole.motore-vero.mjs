// La regola di config/versioniRitirate provata col MOTORE VERO (#2120): chi la scrive è il modulo che usa l'app.
// Non è un unit test: vuole l'emulatore Firestore e Java. Cartella usa-e-getta e lancio come in
// pathsRegole.motore-vero.mjs, con REPO=<checkout di Filo> al posto di RULES_FILE.

import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const REPO = process.env.REPO;
const PROGETTO = 'filo-prova-2120';
process.env.FILO_FIRESTORE_BASE = `http://127.0.0.1:8089/v1/projects/${PROGETTO}/databases/(default)/documents`;
const env = await initializeTestEnvironment({
  projectId: PROGETTO,
  firestore: { host: '127.0.0.1', port: 8089, rules: readFileSync(join(REPO, 'firestore.rules'), 'utf8') },
});
await env.clearFirestore();
await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'admins/owner@prova.test'), { ok: true }));

const require = createRequire(join(REPO, 'src', 'main', 'services', 'x.js'));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
let email = 'owner@prova.test';
const finto = {
  isAdmin: () => true,
  getIdToken: async () => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: 'u', user_id: 'u', email, email_verified: true, aud: PROGETTO, iss: `https://securetoken.google.com/${PROGETTO}`, iat: 1, exp: 9999999999, firebase: { sign_in_provider: 'google.com' } })}.`,
};
const id = require.resolve('../auth/google-auth');
require.cache[id] = { id, filename: id, loaded: true, exports: finto };
const Ritirate = require('./versioniRitirate');

let ko = 0;
async function prova(nome, fn) {
  try { await fn(); console.log(`  ok   ${nome}`); } catch (e) { console.log(`  FAIL ${nome}\n       ${e.message}`); ko += 1; }
}
const uguali = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} invece di ${JSON.stringify(b)}`); };

await prova('il documento che non c\'è: nessuna ritirata', async () => uguali((await Ritirate.leggi()).ritirate, []));
await prova('l\'owner ritira la prima, creando il documento', async () => uguali((await Ritirate.imposta('0.3.12', true)).ritirate, ['0.3.12']));
await prova('ne aggiunge una senza toccare l\'altra', async () => uguali((await Ritirate.imposta('0.3.9', true)).ritirate, ['0.3.12', '0.3.9']));
await prova('la rimette, fino all\'elenco vuoto', async () => {
  uguali((await Ritirate.imposta('0.3.12', false)).ritirate, ['0.3.9']);
  uguali((await Ritirate.imposta('0.3.9', false)).ritirate, []);
});
email = 'chiunque@prova.test';
await prova('chi non è owner è rifiutato anche col modulo dell\'app', async () => {
  const r = await Ritirate.imposta('0.3.12', true).then(() => null, (e) => e);
  if (!r) throw new Error('scritto');
  uguali((await Ritirate.leggi()).ritirate, []);
});

const D = 'config/versioniRitirate';
const anon = env.unauthenticatedContext().firestore();
const altro = env.authenticatedContext('a', { email: 'x@y.z', email_verified: true }).firestore();
const owner = env.authenticatedContext('o', { email: 'owner@prova.test', email_verified: true }).firestore();
const buono = (versioni) => ({ versioni, updatedAt: serverTimestamp() });
await prova('si legge senza accesso', () => assertSucceeds(getDoc(doc(anon, D))));
for (const [chi, db] of [['anonimo', anon], ['un account qualunque', altro]]) {
  await prova(`${chi} non scrive e non cancella`, async () => {
    await assertFails(setDoc(doc(db, D), buono(['0.3.12'])));
    await assertFails(deleteDoc(doc(db, D)));
  });
}
for (const v of [['v0.3.12'], ['0.3'], ['0.3.12', 'x'], ['0.3.12 0.3.9'], [3], '0.3.12', Array.from({ length: 501 }, (_, i) => `0.0.${i}`)]) {
  await prova(`rifiutata la forma ${JSON.stringify(v).slice(0, 30)}`, () => assertFails(setDoc(doc(owner, D), buono(v))));
}
await prova('rifiutato un campo in più', () => assertFails(setDoc(doc(owner, D), { ...buono(['0.3.12']), nota: 'x' })));
await prova('500 versioni entrano', () => assertSucceeds(setDoc(doc(owner, D), buono(Array.from({ length: 500 }, (_, i) => `0.3.${i}`)))));
await prova('l\'owner cancella', () => assertSucceeds(deleteDoc(doc(owner, D))));

await env.cleanup();
console.log(ko ? `\n${ko} rosse` : '\ntutte verdi');
process.exit(ko ? 1 : 0);
