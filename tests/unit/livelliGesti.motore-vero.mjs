// #3093: i gesti dell'owner su un feedback bocciato dal controllo di sicurezza, contro il MOTORE VERO delle regole. Non
// è un unit test (nome senza `.test.mjs`): serve l'emulatore Firestore e Java. Si lancia come pathsRegole.motore-vero.mjs,
// con questo file al posto di quello. Con le regole di prima di #3093 i casi «passa» sono rossi.

import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, Timestamp } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

const env = await initializeTestEnvironment({
  projectId: 'filo-prova-3093',
  firestore: { host: '127.0.0.1', port: Number(process.env.EMU_PORT || 8089), rules: readFileSync(process.env.RULES_FILE || 'firestore.rules', 'utf8') },
});
await env.clearFirestore();

let ok = 0; let ko = 0;
async function prova(nome, fn) {
  try { await fn(); console.log(`  ok   ${nome}`); ok += 1; }
  catch (e) { console.log(`  FAIL ${nome}\n       ${e.message}`); ko += 1; }
}

const ADMIN = 'owner@esempio.it';
const SHA = 'a'.repeat(40);
const CIFRATO = (n) => `FENC1:${'x'.repeat(n)}`;
// Lo stato di #3033: design per un controllo di sicurezza bocciato, entrambi i livelli scritti dal server con la
// fiducia e la punta del salto, le parti del lavoro registrate, la conversazione lunga ma lontana dal tetto.
const BOCCIATO = {
  text: 'x', clientId: 'owner:abc', name: 'Bocciato', seq: 3033, subSeq: 0,
  status: 'design', statusPublic: 'open', statusReason: 'secaudit', branch: 'worker/KtfF5jVYR5u0CExhAyRzaAk7-20261209T101010Z',
  claimNum: '#3033', claimedBy: '', notes: CIFRATO(24000), fiducia: 'fidato',
  livelli: {
    l3: { esito: 'segnala', at: '2026-12-09T09:00:00.000Z', ruolo: 'new-work', by: 'routine', testo: CIFRATO(900), fiducia: 'non_fidato' },
    l4: { esito: 'fail', at: '2026-12-09T10:00:00.000Z', ruolo: 'secaudit', by: 'server', testo: CIFRATO(6000), sha: SHA, fiducia: 'fidato', valeSu: '' },
  },
  localMerges: { app: 1765270000000, ramo: 'worker/KtfF5jVYR5u0CExhAyRzaAk7-20261209T101010Z' },
  localOnly: { by: ADMIN, at: 1765270000000 },
  localApproval: { by: ADMIN, at: 1765270000000 },
  waitsFor: [{ id: 'altro', num: '#3000' }],
};
// Il server può scrivere domani una voce che le regole non conoscono: i gesti dell'owner non devono fermarsi.
const VOCE_NUOVA = { ...BOCCIATO, livelli: { l4: { ...BOCCIATO.livelli.l4, nuova: 'x' } } };

await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), `admins/${ADMIN}`), { ok: true });
  await setDoc(doc(ctx.firestore(), 'feedback/bocciato'), BOCCIATO);
  await setDoc(doc(ctx.firestore(), 'feedback/voce-nuova'), VOCE_NUOVA);
});
const admin = env.authenticatedContext('owner', { email: ADMIN, email_verified: true }).firestore();

// La scrittura di «Rimanda in correzione», campo per campo come la manda l'app (stato e revisione cifrati).
const RIMANDA = {
  status: CIFRATO(40), statusPublic: 'open',
  reviewDecision: CIFRATO(60), reviewComment: CIFRATO(400), reviewedAt: CIFRATO(80),
  updatedAt: Timestamp.now(),
};

await prova('«Rimanda in correzione» su un feedback nello stato di #3033: passa', () =>
  assertSucceeds(updateDoc(doc(admin, 'feedback/bocciato'), RIMANDA)));
await prova('gli altri gesti sullo stesso feedback (preferito, priorità): passano', () =>
  assertSucceeds(updateDoc(doc(admin, 'feedback/bocciato'), { starred: true, priority: CIFRATO(40), priorityManual: true })));
await prova('una voce che il server scriverà domani nei livelli non ferma i gesti dell\'owner', () =>
  assertSucceeds(updateDoc(doc(admin, 'feedback/voce-nuova'), RIMANDA)));
await prova('una scrittura che tocca i livelli con una voce sconosciuta: rifiutata', () =>
  assertFails(updateDoc(doc(admin, 'feedback/voce-nuova'), { livelli: { l4: { esito: 'fail', at: 'x', ignota: 1 } } })));
await prova('una scrittura che tocca i livelli con fiducia e punta del salto: passa', () =>
  assertSucceeds(updateDoc(doc(admin, 'feedback/bocciato'), { livelli: { l4: { esito: 'saltato', at: 'x', sha: SHA, fiducia: 'fidato', valeSu: 'b'.repeat(40) } } })));
await prova('fiducia fuori elenco nei livelli: rifiutata', () =>
  assertFails(updateDoc(doc(admin, 'feedback/bocciato'), { livelli: { l4: { esito: 'fail', at: 'x', fiducia: 'quasi' } } })));

await env.cleanup();
console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
