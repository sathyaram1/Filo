// La prova del mittente (#595), l'authUid (#1075), la fiducia (#1148) e gli interruttori (#896, #1592) contro il
// MOTORE VERO delle regole. Non è un unit test (nome senza `.test.mjs`): serve
// l'emulatore Firestore e Java. Si lancia come pathsRegole.motore-vero.mjs,
// accanto (stessa cartella usa-e-getta), con questo file al posto di quello:
//
//   RULES_FILE=<repo>/firestore.rules npx firebase emulators:exec \
//     --only firestore --project filo-prova-595 "node <cartella>/feedbackMittente.motore-vero.mjs"
//
// Le sentinelle sempre accese sono firestoreRulesSenderProof.test.mjs e firestoreRulesFiducia.test.mjs.

import {
  initializeTestEnvironment, assertFails, assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, getDoc, Timestamp, serverTimestamp } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

const env = await initializeTestEnvironment({
  projectId: 'filo-prova-595',
  firestore: { host: '127.0.0.1', port: Number(process.env.EMU_PORT || 8089), rules: readFileSync(process.env.RULES_FILE || 'firestore.rules', 'utf8') },
});
await env.clearFirestore();

let ok = 0; let ko = 0;
async function prova(nome, fn) {
  try { await fn(); console.log(`  ok   ${nome}`); ok += 1; }
  catch (e) { console.log(`  FAIL ${nome}\n       ${e.message}`); ko += 1; }
}

const ADMIN = 'owner@esempio.it';
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, `admins/${ADMIN}`), { ok: true });
  await setDoc(doc(db, 'feedback/vecchio'), { text: 'x', clientId: 'owner:abc', status: 'todo' });
});

const anon = env.unauthenticatedContext().firestore();
const loggato = env.authenticatedContext('chiunque', { email: 'x@y.z', email_verified: true }).firestore();
const admin = env.authenticatedContext('owner', { email: ADMIN, email_verified: true }).firestore();

const FEEDBACK = { text: 'ciao', clientId: 'owner:abc', statusPublic: 'open', createdAt: Timestamp.now() };

await prova('create anonima: rifiutata, si passa dalla funzione del server (#1400)', () =>
  assertFails(setDoc(doc(anon, 'feedback/a1'), FEEDBACK)));
await prova('create anonima con senderProof admin: rifiutata', () =>
  assertFails(setDoc(doc(anon, 'feedback/a2'), { ...FEEDBACK, senderProof: 'admin' })));
await prova('create di un loggato qualunque con senderProof: rifiutata', () =>
  assertFails(setDoc(doc(loggato, 'feedback/a3'), { ...FEEDBACK, senderProof: 'admin' })));
await prova('create admin con senderProof admin: accettata', () =>
  assertSucceeds(setDoc(doc(admin, 'feedback/a4'), { ...FEEDBACK, senderProof: 'admin' })));
// #1037: la prova nasce col documento; dopo, nemmeno l'admin la aggiunge o la cambia.
await prova('update admin che aggiunge senderProof a un documento vecchio: rifiutato', () =>
  assertFails(updateDoc(doc(admin, 'feedback/vecchio'), { senderProof: 'admin' })));
await prova('update admin che cambia senderProof: rifiutato', () =>
  assertFails(updateDoc(doc(admin, 'feedback/a4'), { senderProof: 'server' })));
await prova('update admin di un altro campo su un documento con la prova: accettato', () =>
  assertSucceeds(updateDoc(doc(admin, 'feedback/a4'), { status: 'todo' })));
await prova('un loggato qualunque non aggiunge senderProof a un documento', () =>
  assertFails(updateDoc(doc(loggato, 'feedback/vecchio'), { senderProof: 'admin' })));

// #1148: la fiducia la scrive solo l'Admin SDK, nemmeno l'admin (che è anche ogni sessione locale).
for (const campo of ['fiducia', 'fiduciaDa', 'genitori', 'mergePreapproved']) {
  const valore = campo === 'genitori' ? ['x'] : campo === 'fiducia' ? 'fidato' : { by: 'owner', at: 1 };
  await prova(`create admin con ${campo}: rifiutata`, () =>
    assertFails(setDoc(doc(admin, `feedback/fid-${campo}`), { ...FEEDBACK, senderProof: 'admin', [campo]: valore })));
  await prova(`create anonima con ${campo}: rifiutata`, () =>
    assertFails(setDoc(doc(anon, `feedback/fan-${campo}`), { ...FEEDBACK, [campo]: valore })));
  await prova(`update admin con ${campo}: rifiutato`, () =>
    assertFails(updateDoc(doc(admin, 'feedback/vecchio'), { [campo]: valore })));
}
await prova('create admin col biglietto locale: accettata', () =>
  assertSucceeds(setDoc(doc(admin, 'feedback/big1'), { ...FEEDBACK, senderProof: 'admin', bigliettoLocale: 'a'.repeat(64) })));
await prova('create admin con un biglietto locale troppo lungo: rifiutata', () =>
  assertFails(setDoc(doc(admin, 'feedback/big2'), { ...FEEDBACK, senderProof: 'admin', bigliettoLocale: 'a'.repeat(65) })));
await prova('create anonima col biglietto locale: rifiutata', () =>
  assertFails(setDoc(doc(anon, 'feedback/big3'), { ...FEEDBACK, bigliettoLocale: 'a'.repeat(64) })));
await prova('update admin del biglietto locale: rifiutato', () =>
  assertFails(updateDoc(doc(admin, 'feedback/big1'), { bigliettoLocale: 'b'.repeat(64) })));

// #1400: il mittente, da dove arriva, il numero dato dal server e il ritiro li scrive solo la funzione d'ingresso.
const anonFirebase = env.authenticatedContext('uid-anonimo', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const NUOVO = { text: 'ciao', clientId: 'tester', statusPublic: 'open', createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
await prova('create di un account anonimo nella forma delle versioni uscite: rifiutata', () =>
  assertFails(setDoc(doc(anonFirebase, 'feedback/authuid-prova-0000-1'), { ...NUOVO, authUid: 'uid-anonimo' })));
await prova('create di un loggato qualunque: rifiutata', () =>
  assertFails(setDoc(doc(loggato, 'feedback/authuid-prova-0000-2'), NUOVO)));
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), 'feedback/dal-server'), { ...NUOVO, authUid: 'uid-anonimo', seq: 7, seqDalServer: true });
});
const DEL_SERVER = { authUid: 'altro', provenienza: { ip: 'x' }, seqDalServer: true, ritiratoAt: Timestamp.now() };
for (const [campo, valore] of Object.entries(DEL_SERVER)) {
  await prova(`create admin con ${campo}: rifiutata`, () =>
    assertFails(setDoc(doc(admin, `feedback/srv-${campo}`), { ...FEEDBACK, senderProof: 'admin', [campo]: valore })));
  if (campo === 'seqDalServer') continue; // sul documento vale già `true`: riscriverlo uguale non è un cambio
  await prova(`l’admin non cambia ${campo} a un documento`, () =>
    assertFails(updateDoc(doc(admin, 'feedback/dal-server'), { [campo]: valore })));
}
await prova('chi l’ha mandato non tocca il suo documento', () =>
  assertFails(updateDoc(doc(anonFirebase, 'feedback/dal-server'), { authUid: 'altro' })));

await prova('config/redteam: lo legge chiunque', () =>
  assertSucceeds(getDoc(doc(anon, 'config/redteam'))));
await prova('config/redteam: un loggato qualunque non lo scrive', () =>
  assertFails(setDoc(doc(loggato, 'config/redteam'), { openToAll: true })));
await prova('config/redteam: un anonimo non lo scrive', () =>
  assertFails(setDoc(doc(anon, 'config/redteam'), { openToAll: true })));
await prova('config/redteam: l’admin lo scrive', () =>
  assertSucceeds(setDoc(doc(admin, 'config/redteam'), { openToAll: true, updatedAt: Timestamp.now() })));
await prova('config/redteam: niente campi fuori da openToAll e updatedAt', () =>
  assertFails(setDoc(doc(admin, 'config/redteam'), { openToAll: true, altro: 1 })));
await prova('config/redteam: openToAll è un booleano', () =>
  assertFails(setDoc(doc(admin, 'config/redteam'), { openToAll: 'sì' })));
await prova('config/redteam: l’admin lo cancella (= in pausa)', () =>
  assertSucceeds(deleteDoc(doc(admin, 'config/redteam'))));

// #1592 — Bacheca e Deck builder: lo stesso interruttore, un documento ciascuno.
for (const nome of ['config/bacheca', 'config/mazzi']) {
  await prova(`${nome}: lo legge chiunque`, () => assertSucceeds(getDoc(doc(anon, nome))));
  await prova(`${nome}: un loggato qualunque non lo scrive`, () => assertFails(setDoc(doc(loggato, nome), { openToAll: true })));
  await prova(`${nome}: l’admin lo scrive`, () => assertSucceeds(setDoc(doc(admin, nome), { openToAll: true, updatedAt: Timestamp.now() })));
  await prova(`${nome}: niente campi fuori da openToAll e updatedAt`, () => assertFails(setDoc(doc(admin, nome), { openToAll: true, altro: 1 })));
  await prova(`${nome}: openToAll è un booleano`, () => assertFails(setDoc(doc(admin, nome), { openToAll: 'sì' })));
  await prova(`${nome}: l’admin lo cancella (= in pausa)`, () => assertSucceeds(deleteDoc(doc(admin, nome))));
}
// Gli altri documenti di config non diventano leggibili con loro.
await prova('config/secrets: resta chiuso a chi non è admin', () => assertFails(getDoc(doc(anon, 'config/secrets'))));

console.log(`\n${ok} ok, ${ko} falliti`);
await env.cleanup();
process.exit(ko ? 1 : 0);
