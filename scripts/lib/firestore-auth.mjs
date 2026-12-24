// Autenticazione Firestore per gli script Node del repo (owner-feedback,
// backfill e migrazioni). Due modalità, scelte in automatico da
// acquireBearer():
//
//   A) SERVICE ACCOUNT (GitHub Action): chiave JSON inline in `FILO_SA_KEY`
//      oppure percorso file in `GOOGLE_APPLICATION_CREDENTIALS`. Firma un JWT
//      con la chiave privata e lo scambia con un access token OAuth2 (scope
//      datastore): le scritture passano per l'IAM e bypassano le rules.
//
//   B) REFRESH TOKEN ADMIN (fallback locale dell'owner): refresh token
//      Firebase in `FILO_ADMIN_REFRESH_TOKEN` (env o tests/agent/.env della
//      root del repo principale, gitignorato). Si ottiene una tantum con
//      `node scripts/admin-login.mjs`. Le scritture passano per le rules col
//      ruolo admin.
//
// In entrambi i casi il risultato è un bearer da mettere in Authorization.

import { createRequire } from 'node:module';
import { createSign } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
import { pinnedRepoRoot } from './tools-pin.mjs';
import { fetchRitentato, descriviErroreDiRete } from './rete.mjs';
// Chi prende le credenziali di Firestore prende anche il freno sulle scansioni.
import './freno-letture.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
// DUE radici, come in dispatch (lib/tools-pin.mjs): la configurazione si legge
// accanto a QUESTO file — così una copia degli strumenti fuori dal progetto sa
// girare da sola — mentre git deve parlare col PROGETTO, che è altrove.
const ROOT = resolve(__dirname, '..', '..');
const REPO_ROOT = pinnedRepoRoot(ROOT) || ROOT;
const cfg = require(resolve(ROOT, 'src', 'main', 'auth', 'config.js'));

export const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${cfg.firebaseProjectId}/databases/(default)/documents`;
export const FIREBASE_API_KEY = cfg.firebaseApiKey;

function git(args) {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', windowsHide: true }).trim();
}

// Trova FILO_ADMIN_REFRESH_TOKEN: prima da env, poi dal tests/agent/.env della
// root del repo principale (i worktree ne hanno uno proprio, vuoto).
export function findAdminRefreshToken() {
  if (process.env.FILO_ADMIN_REFRESH_TOKEN) return process.env.FILO_ADMIN_REFRESH_TOKEN;
  try {
    let commonDir = git(['rev-parse', '--git-common-dir']);
    if (!isAbsolute(commonDir)) commonDir = resolve(REPO_ROOT, commonDir);
    const mainRoot = dirname(commonDir); // .../Filo/.git → .../Filo
    const envPath = resolve(mainRoot, 'tests', 'agent', '.env');
    if (existsSync(envPath)) {
      const line = readFileSync(envPath, 'utf8')
        .split(/\r?\n/)
        .find((l) => l.startsWith('FILO_ADMIN_REFRESH_TOKEN='));
      if (line) return line.slice('FILO_ADMIN_REFRESH_TOKEN='.length).trim();
    }
  } catch (_) { /* git non disponibile o env assente: gestito dal chiamante */ }
  return null;
}

/**
 * Il token dell'owner dal suo refresh token. L'errore dice se è la rete (`rete: true`, la credenziale non c'entra)
 * o un rifiuto della credenziale (`credenziale: true`, `status`): sono due rimedi diversi (#933).
 */
export async function mintIdToken(refreshToken, { fetchImpl = fetch, attese } = {}) {
  const dove = new URL(cfg.secureTokenEndpoint).host;
  const nonRaggiunto = (motivo, extra) => Object.assign(
    new Error(`${motivo}. La credenziale non c'entra: riprova quando la rete risponde.`), { rete: true, motivo }, extra);
  let res;
  try {
    res = await fetchRitentato(`${cfg.secureTokenEndpoint}?key=${cfg.firebaseApiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }),
    }, { fetchImpl, ...(attese ? { attese } : {}) });
  } catch (e) {
    const volte = e && e.tentativi > 1 ? `, ${e.tentativi} tentativi` : '';
    throw nonRaggiunto(`rete: token dell'owner non coniato, ${dove} non risponde (${descriviErroreDiRete(e)}${volte})`, { cause: e });
  }
  const testo = res.ok ? '' : String(await res.text().catch(() => '')).slice(0, 200);
  // 429 e 5xx sono il servizio dei token che non risponde, non un no alla credenziale.
  if (res.status === 429 || res.status >= 500) {
    throw nonRaggiunto(`token dell'owner non coniato, ${dove} risponde HTTP ${res.status}${testo ? `: ${testo}` : ''}`, { status: res.status });
  }
  if (!res.ok) {
    throw Object.assign(new Error(`refresh admin fallito (${res.status}): ${testo}. Rigenera il token con: node scripts/admin-login.mjs`), { credenziale: true, status: res.status, dettaglio: testo });
  }
  return (await res.json()).id_token;
}

const b64url = (buf) => Buffer.from(buf).toString('base64')
  .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

// Carica la chiave del service account: JSON inline in FILO_SA_KEY (GitHub
// Secret) oppure percorso a file in GOOGLE_APPLICATION_CREDENTIALS. Null se
// nessuna delle due è presente → si userà il fallback admin.
export function loadServiceAccount() {
  const inline = process.env.FILO_SA_KEY;
  if (inline && inline.trim()) {
    try { return JSON.parse(inline); }
    catch (e) { throw new Error(`FILO_SA_KEY non è JSON valido: ${e.message}`); }
  }
  const p = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (p && existsSync(p)) {
    try { return JSON.parse(readFileSync(p, 'utf8')); }
    catch (e) { throw new Error(`GOOGLE_APPLICATION_CREDENTIALS (${p}) non è JSON valido: ${e.message}`); }
  }
  return null;
}

// Firma un JWT con la chiave privata del service account e lo scambia con un
// access token OAuth2 (scope datastore).
export async function mintAccessTokenFromSA(sa) {
  if (!sa.client_email || !sa.private_key) {
    throw new Error('chiave service account incompleta (mancano client_email/private_key)');
  }
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: tokenUri,
    iat: now,
    exp: now + 3600,
  }));
  const signingInput = `${header}.${claims}`;
  const signature = b64url(createSign('RSA-SHA256').update(signingInput).sign(sa.private_key));
  const jwt = `${signingInput}.${signature}`;

  const res = await fetchRitentato(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!res.ok) {
    throw new Error(`token service account fallito (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }
  return (await res.json()).access_token;
}

// Ritorna il bearer token da usare nelle richieste, scegliendo la modalità:
// service account se disponibile, altrimenti refresh token admin. Esce dal
// processo con un messaggio chiaro se non c'è nessuna credenziale.
export async function acquireBearer() {
  const sa = loadServiceAccount();
  if (sa) {
    console.log(`Auth: service account (${sa.client_email}).`);
    return mintAccessTokenFromSA(sa);
  }
  const rt = findAdminRefreshToken();
  if (!rt) {
    console.error('Nessuna credenziale per scrivere su Firestore. Servono UNA delle due:');
    console.error('  • service account: FILO_SA_KEY (JSON) o GOOGLE_APPLICATION_CREDENTIALS (percorso file)');
    console.error('  • owner: FILO_ADMIN_REFRESH_TOKEN (env o tests/agent/.env della root) — node scripts/admin-login.mjs');
    process.exit(1);
  }
  console.log('Auth: refresh token admin (owner).');
  return mintIdToken(rt);
}
