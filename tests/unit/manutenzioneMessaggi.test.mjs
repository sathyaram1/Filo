// Cosa legge chi fa un gesto col server in sola lettura (#2825): la manutenzione, non la spiegazione di un permesso che
// manca. Le regole la rifiutano con lo stesso 403, e senza la domanda a `config/manutenzione` la frase sarebbe falsa.
// Handler veri, fetch finto. I gesti in Bacheca stanno in boardEsitoGesti.test.mjs.

import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const main = (...p) => join(ROOT, 'src', 'main', ...p);

function finto(percorso, exports) {
  const p = require.resolve(percorso);
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
}

let MSG;
let FRASE;
let acceso;
const handlers = new Map();
const chiama = (msg) => handlers.get(msg.type)(msg, { isShell: true }, 'filo://manage/manage.html');
const risposta = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

before(() => {
  finto('electron', { app: { getVersion: () => '0.0.0', isPackaged: false, getPath: () => '' }, net: { isOnline: () => true }, ipcMain: { on() {}, handle() {} }, BrowserWindow: { getAllWindows: () => [], getFocusedWindow: () => null } });
  const sessione = {
    isSignedIn: () => true, isAdmin: () => true, getIdToken: async () => 'token-di-prova', getUid: async () => 'uid',
    getProfile: () => ({ email: 'owner@esempio' }), getAccessToken: async () => '', getTokenClaims: () => ({ email: 'owner@esempio' }),
    onChange: () => () => {}, suAccount: () => () => {},
  };
  finto(main('auth', 'google-auth.js'), sessione);
  finto(main('auth', 'anon-auth.js'), sessione);
  finto(main('auth', 'wallet-store.js'), { personalKey: () => '', load: () => null, save() {}, read: () => null });
  finto(main('services', 'redteamGate.js'), { FRASE_PAUSA: 'in pausa', assicura: async () => ({ visible: true }), suCambio() {}, aggiorna() {}, stato: () => ({ visible: true }) });
  for (const f of ['constants.js', 'messages.js', 'feedbackTransitions.js', 'feedbackStatus.js', 'feedbackAttese.js', 'wallet.js', 'ingressoLibero.js', 'limiteSettimanale.js']) {
    require(join(ROOT, 'src', 'shared', f));
  }
  globalThis.SN_STORAGE = { getRaw: async (k, d) => d, setRaw: async () => {}, getSettings: async () => ({}) };
  globalThis.SN_FEEDBACK = {
    statusToPublic: () => 'open',
    getMany: async () => [],
    updateStatus: async () => { throw new Error('firestore update fallito (403): PERMISSION_DENIED'); },
  };
  MSG = globalThis.SN_MSG.MSG;
  const ctx = {
    MSG, broadcastToTabs() {}, broadcastToFiloPages() {}, broadcastLiveUpdate() {}, isAdmin: () => true,
    getEffectiveSettings: async () => ({}), handleFiloGenerateDashboard: async () => null, winOf: () => null,
  };
  for (const h of ['auth.js', 'wallet.js', 'redteam.js']) require(main('services', 'handlers', h))((type, fn) => handlers.set(type, fn), ctx);
  FRASE = globalThis.SN_MANUTENZIONE.FRASE;
});

// Il server vero in sola lettura: le regole rifiutano ogni scrittura con 403, le funzioni rispondono 503 col motivo.
// Con l'interruttore spento gli stessi rifiuti hanno un'altra causa, e la frase vera deve restare quella. Il fetch finto
// resta anche a prove finite: il portafoglio chiama il server da sé dopo qualche secondo.
beforeEach(() => {
  acceso = true;
  globalThis.fetch = async (url, opz = {}) => {
    const u = String(url);
    if (/\/config\/manutenzione\?/.test(u)) return risposta(200, { fields: { attivo: { booleanValue: acceso } } });
    if (/cloudfunctions\.net\//.test(u)) {
      return acceso
        ? risposta(503, { error: { status: 'UNAVAILABLE', message: FRASE, details: { reason: 'manutenzione' } } })
        : risposta(503, { error: { status: 'UNAVAILABLE', message: 'giù' } });
    }
    if (opz.method === 'PATCH') return risposta(403, { error: { status: 'PERMISSION_DENIED', message: 'permesso negato' } });
    return risposta(404, {});
  };
});

test('una modifica a una segnalazione in Gestione: la manutenzione, non «non sei amministratore»', async () => {
  const modifica = () => chiama({ type: MSG.FEEDBACK_UPDATE, id: 'f1', priority: 3 });
  assert.deepEqual(await modifica(), { ok: false, error: FRASE });
  acceso = false;
  const r = await modifica();
  assert.equal(r.ok, false);
  assert.notEqual(r.error, FRASE);
});

test('i modelli predefiniti e quelli di servizio: la manutenzione, non il rifiuto grezzo del database', async () => {
  const salvataggi = [
    { type: MSG.DEFAULTS_UPDATE, config: { apiKeys: { tavily: 'tvly-prova' } } },
    { type: MSG.SUPPORT_MODELS_UPDATE, models: { judge1: 'x/y' } },
  ];
  for (const m of salvataggi) assert.deepEqual(await chiama(m), { ok: false, error: FRASE }, m.type);
  acceso = false;
  for (const m of salvataggi) assert.match((await chiama(m)).error, /fallito \(403\)/, m.type);
});

test('il posto per i crediti: la manutenzione, non «controlla la connessione»', async () => {
  const richieste = [{ type: MSG.WALLET_REDEEM, code: 'FILO-ABCD-EFGH' }, { type: MSG.WALLET_REISSUE }];
  for (const m of richieste) {
    const r = await chiama(m);
    assert.equal(r.ok, false);
    assert.equal(r.message, FRASE, m.type);
  }
  acceso = false;
  for (const m of richieste) assert.equal((await chiama(m)).message, globalThis.SN_WALLET.redeemMessage('not_reachable'), m.type);
});

test('Red Team: attacco, codice, stato e classifica dicono la manutenzione', async () => {
  const attacco = { type: MSG.REDTEAM_SUBMIT, attackText: 'x', description: 'y' };
  assert.deepEqual(await chiama(attacco), { status: 'manutenzione', error: FRASE });
  assert.deepEqual(await chiama({ type: MSG.REDTEAM_REDEEM, code: 'ABC' }), { status: 'manutenzione', error: FRASE });
  for (const type of [MSG.REDTEAM_STATE, MSG.REDTEAM_LEADERBOARD]) {
    const r = await chiama({ type });
    assert.equal(r.error, FRASE, type);
    assert.equal(r.manutenzione, true, type);
  }
  acceso = false;
  assert.equal((await chiama(attacco)).status, 'error');
});
