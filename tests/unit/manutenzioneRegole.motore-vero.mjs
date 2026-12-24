// La sola lettura (#2825) col MOTORE VERO: accesa nessuno scrive, l'owner la spegne, spenta tutto torna.
// Non è un unit test (vuole Java e l'emulatore ufficiale, fuori dal repo); la sentinella è firestoreRulesManutenzione.test.mjs.
//
//   npx firebase emulators:exec --only firestore --project filo-prova-2825 \
//     "node <repo>/tests/unit/manutenzioneRegole.motore-vero.mjs"
//
// (firebase.json con l'emulatore sulla 8089.)

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8089';
const PROGETTO = process.env.GCLOUD_PROJECT || 'filo-prova-2825';
const RULES = readFileSync(process.env.RULES_FILE || join(__dirname, '..', '..', 'firestore.rules'), 'utf8');
const RADICE = `projects/${PROGETTO}/databases/(default)/documents`;
const BASE = `http://${HOST}/v1/${RADICE}`;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = (uid, extra = {}) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({
  sub: uid, user_id: uid, aud: PROGETTO, iss: `https://securetoken.google.com/${PROGETTO}`,
  iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, auth_time: 1, firebase: { identities: {}, sign_in_provider: 'google.com' }, ...extra,
})}.`;
const OWNER = token('owner', { email: 'owner@example.com', email_verified: true });
const UTENTE = token('utente');
const SERVER = 'owner'; // l'emulatore lo tratta come Admin SDK

let rossi = 0;
function esito(ok, cosa, dettaglio) {
  if (!ok) rossi++;
  console.log(`${ok ? 'ok  ' : 'NO  '} ${cosa}${ok ? '' : ` → ${dettaglio}`}`);
}

async function chiama(metodo, percorso, corpo, chi) {
  const res = await fetch(`${BASE}${percorso}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(chi ? { Authorization: `Bearer ${chi}` } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  return { s: res.status, t: await res.text() };
}
const metti = (percorso, fields, chi) => chiama('PATCH', `/${percorso}`, { fields }, chi);
const S = (v) => ({ stringValue: v });
const B = (v) => ({ booleanValue: v });
const T = (ms) => ({ timestampValue: new Date(ms).toISOString() });

async function feedback(chi) {
  return chiama('POST', ':commit', {
    writes: [{
      update: { name: `${RADICE}/feedback/${randomUUID()}`, fields: { text: S('prova'), statusPublic: S('open'), seq: { integerValue: '7' } } },
      currentDocument: { exists: false },
      updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }, { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
    }],
  }, chi);
}
let numero = 1;
const contatore = async (chi) => {
  const r = await metti('counters/feedbackSeq', { value: { integerValue: String(numero + 1) } }, chi);
  if (r.s === 200) numero += 1;
  return r;
};
const SCRITTURE = {
  'un feedback anonimo': () => feedback(),
  'un feedback dell’owner': () => feedback(OWNER),
  'il triage dell’owner': () => chiama('PATCH', '/feedback/vecchio-feedback-0001?updateMask.fieldPaths=priority', { fields: { priority: { integerValue: '2' } } }, OWNER),
  'il numero progressivo': () => contatore(),
  'i crediti dell’utente': () => metti('credits/utente', { saldo: { integerValue: '3' } }, UTENTE),
  'i modelli dell’owner': () => metti('config/models', { x: S('y') }, OWNER),
  'un interruttore dell’owner': () => metti('config/redteam', { openToAll: B(true) }, OWNER),
  'la scheda pubblica': () => metti('feedback-public/scheda', { name: S('x'), statusPublic: S('closed') }, OWNER),
};

async function main() {
  const carica = await fetch(`http://${HOST}/emulator/v1/projects/${PROGETTO}:securityRules`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: RULES }] } }),
  });
  if (!carica.ok) throw new Error(`regole non caricate (${carica.status}): ${(await carica.text()).slice(0, 400)}`);
  await metti('admins/owner@example.com', {}, SERVER);
  await metti('counters/feedbackSeq', { value: { integerValue: '1' } }, SERVER);
  await metti('feedback/vecchio-feedback-0001', { text: S('x') }, SERVER);

  const giro = async (nome, atteso) => {
    for (const [cosa, fai] of Object.entries(SCRITTURE)) {
      const r = await fai();
      esito(r.s === atteso, `${nome}: ${cosa} → ${atteso}`, `${r.s} ${r.t.slice(0, 300)}`);
    }
  };
  await giro('documento assente', 200);
  let r = await metti('config/manutenzione', { attivo: B(true) }, UTENTE);
  esito(r.s === 403, 'un utente non accende', r.s);
  r = await metti('config/manutenzione', { attivo: B(true), altro: S('x') }, OWNER);
  esito(r.s === 403, 'un campo in più è rifiutato', r.s);
  r = await metti('config/manutenzione', { attivo: B(true), dal: T(Date.now()) }, OWNER);
  esito(r.s === 200, 'l’owner accende', `${r.s} ${r.t}`);
  await giro('acceso', 403);
  r = await chiama('GET', '/config/manutenzione');
  esito(r.s === 200 && r.t.includes('attivo'), 'chiunque legge lo stato', r.s);
  r = await chiama('GET', '/feedback/vecchio-feedback-0001', null, OWNER);
  esito(r.s === 200, 'acceso si legge ancora', r.s);
  r = await metti('prove-servizio/prova-1', { creato: T(Date.now()) }, OWNER);
  esito(r.s === 200, 'acceso il documento di prova si crea', `${r.s} ${r.t}`);
  r = await metti('prove-servizio/prova-2', { creato: T(Date.now()) }, UTENTE);
  esito(r.s === 403, 'il documento di prova è dell’owner', r.s);
  r = await chiama('DELETE', '/prove-servizio/prova-1', null, OWNER);
  esito(r.s === 200, 'e si toglie', r.s);
  r = await metti('config/manutenzione', { attivo: B(false) }, OWNER);
  esito(r.s === 200, 'l’owner spegne', `${r.s} ${r.t}`);
  await giro('spento', 200);
  console.log(rossi ? `\n${rossi} rossi` : '\ntutto verde');
  process.exitCode = rossi ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
