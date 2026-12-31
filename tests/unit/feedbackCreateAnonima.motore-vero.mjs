// La create anonima di /feedback e il contatore dei numeri, chiusi (#1400, #1440), provati col MOTORE VERO: ogni forma
// con cui le versioni uscite scrivevano da sé, più quelle di chi ci prova a mano.
// Non è un unit test (vuole Java e l'emulatore ufficiale, fuori dal repo); la sentinella sempre accesa è
// firestoreRulesFeedbackAnonimo.test.mjs. Si lancia come pathsRegole.motore-vero.mjs, senza pacchetti:
//
//   npx firebase emulators:exec --only firestore --project filo-prova-1517 \
//     "node <repo>/tests/unit/feedbackCreateAnonima.motore-vero.mjs"
//
// (firebase.json con l'emulatore sulla 8089; RULES_FILE per provare un altro file di regole.)

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const __dirname = dirname(fileURLToPath(import.meta.url));
const HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8089';
const PROGETTO = process.env.GCLOUD_PROJECT || 'filo-prova-1517';
const RULES = readFileSync(process.env.RULES_FILE || join(__dirname, '..', '..', 'firestore.rules'), 'utf8');
const BASE = `http://${HOST}/v1/projects/${PROGETTO}/databases/(default)/documents`;
const NOME = (id) => `projects/${PROGETTO}/databases/(default)/documents/feedback/${id}`;
const JSON_H = { 'Content-Type': 'application/json' };

let rossi = 0;
function esito(ok, cosa, dettaglio) {
  if (!ok) rossi++;
  console.log(`${ok ? 'ok  ' : 'NO  '} ${cosa}${ok ? '' : ` → ${dettaglio}`}`);
}

function campi(extra = {}) {
  return { text: { stringValue: 'prova' }, statusPublic: { stringValue: 'open' }, seq: { integerValue: '7' }, subSeq: { integerValue: '0' }, ...extra };
}
const ORA = [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }, { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }];

async function commit(id, fields, headers = {}) {
  const res = await fetch(`${BASE}:commit`, {
    method: 'POST',
    headers: { ...JSON_H, ...headers },
    body: JSON.stringify({ writes: [{ update: { name: NOME(id), fields }, currentDocument: { exists: false }, updateTransforms: ORA }] }),
  });
  return res.status;
}

async function createDocument(id, fields) {
  const res = await fetch(`${BASE}/feedback?documentId=${encodeURIComponent(id)}`, {
    method: 'POST', headers: JSON_H, body: JSON.stringify({ fields }),
  });
  return res.status;
}

const contatore = (valore, headers = {}) => fetch(`${BASE}/counters/feedbackSeq?updateMask.fieldPaths=value`, {
  method: 'PATCH', headers: { ...JSON_H, ...headers }, body: JSON.stringify({ fields: { value: { integerValue: String(valore) } } }),
}).then((r) => r.status);

async function main() {
  const carica = await fetch(`http://${HOST}/emulator/v1/projects/${PROGETTO}:securityRules`, {
    method: 'PUT', headers: JSON_H, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: RULES }] } }),
  });
  if (!carica.ok) throw new Error(`regole non caricate (${carica.status}): ${(await carica.text()).slice(0, 400)}`);

  esito((await commit(randomUUID(), campi())) === 403, 'la forma delle versioni uscite (commit, numero, date di Firestore): rifiutata', 'accettata');
  const senzaNumeri = campi();
  delete senzaNumeri.seq;
  delete senzaNumeri.subSeq;
  esito((await commit(randomUUID(), senzaNumeri)) === 403, 'il loro secondo tentativo, senza numero: rifiutato', 'accettato');
  const ieri = { timestampValue: new Date(Date.now() - 86400000).toISOString() };
  esito((await createDocument(randomUUID(), campi({ createdAt: ieri, updatedAt: ieri }))) === 403, 'createDocument: rifiutata', 'accettata');
  // Il token «owner» dell'emulatore salta le regole: è il server.
  const server = { Authorization: 'Bearer owner' };
  esito((await commit(randomUUID(), campi(), server)) === 200, 'il server scrive', 'rifiutato');

  esito((await contatore(7, server)) === 200, 'il server scrive il contatore', 'rifiutato');
  esito((await contatore(8)) === 403, 'il contatore non avanza di uno da anonimo', 'avanzato');
  esito((await contatore(1000000)) === 403, 'né al tetto', 'avanzato');

  console.log(rossi ? `\n${rossi} rossi` : '\ntutto verde');
  process.exit(rossi ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
