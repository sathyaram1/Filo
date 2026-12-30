// Server finto di Gestione per gli spec (#2249): accesso dell'owner, Firestore con la maschera foglia per foglia, e le
// callable delle impostazioni. `patch` e `callable` tengono ciò che l'app ha scritto.
import { createServer } from 'node:http';

export const OWNER_EMAIL = 'owner@prova.test';
const OWNER_REFRESH = 'rt-owner';

const b64url = (s) => Buffer.from(s).toString('base64url');
const jwt = (uid, extra = {}) => `${b64url(JSON.stringify({ alg: 'none' }))}.${b64url(JSON.stringify({ user_id: uid, sub: uid, ...extra }))}.firma`;
const aFs = (v) => (v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { doubleValue: v }
  : Array.isArray(v) ? { arrayValue: { values: v.map(aFs) } }
    : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aFs(x)])) } } : { stringValue: String(v) });
function daFs(v) {
  if ('nullValue' in v) return null;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, daFs(x)]));
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(daFs);
  return Object.values(v)[0];
}
const segmenti = (p) => [...p.matchAll(/`([^`]*)`|([^.`]+)/g)].map((m) => m[1] ?? m[2]);

const VARIABILI = ['FILO_FIRESTORE_BASE', 'FILO_FUNCTIONS_BASE', 'FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_ADMIN_EMAILS'];

export async function serverDiGestione() {
  const s = { documenti: {}, patch: [], callable: [] };
  s.azzera = (docs = {}) => {
    s.documenti = JSON.parse(JSON.stringify(docs));
    s.patch.length = 0;
    s.callable.length = 0;
    s.crediti = { riservaA: 20 };
    s.ordine = ['812'];
    s.limiti = { perUserDay: 5, globalDay: 200 };
    s.slots = { tutti: { text: 'Cosa ti ha rallentato?' } };
  };
  s.azzera();

  function scrivi(doc, query, raw) {
    const corpo = Object.fromEntries(Object.entries(JSON.parse(raw).fields || {}).map(([k, v]) => [k, daFs(v)]));
    const maschera = new URLSearchParams(query).getAll('updateMask.fieldPaths');
    const d = s.documenti[doc] || (s.documenti[doc] = {});
    for (const p of maschera.length ? maschera : Object.keys(corpo)) {
      const segs = segmenti(p);
      const v = segs.reduce((o, k) => (o == null ? undefined : o[k]), corpo);
      let qui = d;
      for (const k of segs.slice(0, -1)) qui = qui[k] || (qui[k] = {});
      if (v === undefined) delete qui[segs.at(-1)]; else qui[segs.at(-1)] = v;
    }
    // Il profilo dell'account l'app lo scrive da sé all'accesso: qui contano solo le impostazioni.
    if (doc.startsWith('config/')) s.patch.push({ doc, valori: corpo });
  }

  const config = () => s.documenti['config/credits'] || {};
  const CALLABLE = {
    walletState: () => ({ posto: 'si', hasWallet: false, configured: true }),
    walletOverview: () => ({
      config: config(), limiteProposto: 11, budgetSettimanaUsd: 92, posti: { attivi: 1, totali: 2, massimi: config().postiMassimi, inAttesa: 2 },
      giro: null, credito: null, freno: { acceso: false, fino: null }, guardrail: null, users: [], ownerInvites: [],
    }),
    walletApplicaManopole: () => ({ ok: true, at: new Date().toISOString(), somma: {}, errori: [] }),
    ownerCrediti({ op, ...x }) {
      if (op !== 'imposta') return { ok: true, numeri: { ...s.crediti }, accounts: {}, riserva: 'attivi' };
      for (const [k, v] of Object.entries(x)) if (v === null) delete s.crediti[k]; else s.crediti[k] = v;
      return { ok: true, numeri: { ...s.crediti } };
    },
    ownerManutentore({ op, ordine }) {
      if (op === 'recap') return { ok: true, recap: [] };
      if (op === 'ordine') s.ordine = ordine.map(String);
      return { ok: true, ordine: s.ordine, parallelismo: 2, freno: 4 };
    },
    redteamLimiti({ op, ...x }) {
      if (op === 'imposta') for (const k of ['perUserDay', 'globalDay']) if (x[k] != null) s.limiti[k] = x[k];
      return { ...s.limiti, regole: { perUserDay: { min: 1, max: 1000 }, globalDay: { min: 1, max: 100000 } } };
    },
    routineClosingAdmin({ op, slot, text }) {
      if (op === 'answers') return { ok: true, answers: [] };
      if (op === 'set') s.slots[slot] = { text };
      if (op === 'clear') delete s.slots[slot];
      return { ok: true, slots: s.slots };
    },
  };
  const DI_LETTURA = new Set([undefined, 'stato', 'leggi', 'recap', 'get', 'answers']);

  const server = createServer((req, res) => {
    let raw = '';
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const [url, query = ''] = req.url.split('?');
      if (url === '/accounts:signUp') return json(200, { idToken: jwt('anon-1'), refreshToken: 'rt-anon', expiresIn: '3600', localId: 'anon-1' });
      if (url === '/token') {
        const rt = new URLSearchParams(raw).get('refresh_token');
        const suo = rt === OWNER_REFRESH;
        return json(200, { id_token: suo ? jwt('owner-1', { email: OWNER_EMAIL }) : jwt('anon-1'), refresh_token: rt, expires_in: '3600', user_id: suo ? 'owner-1' : 'anon-1' });
      }
      if (url.includes('/documents/')) {
        const doc = decodeURIComponent(url.split('/documents/')[1]);
        if (req.method === 'PATCH') scrivi(doc, query, raw);
        else if (!s.documenti[doc]) return json(404, { error: { code: 404, status: 'NOT_FOUND' } });
        return json(200, { name: doc, fields: Object.fromEntries(Object.entries(s.documenti[doc]).map(([k, v]) => [k, aFs(v)])) });
      }
      const nome = url.slice(1);
      const dati = raw ? (JSON.parse(raw).data || {}) : {};
      if (!CALLABLE[nome]) return json(404, { error: { message: `not found ${url}` } });
      if (!DI_LETTURA.has(dati.op)) s.callable.push({ nome, dati });
      return json(200, { result: CALLABLE[nome](dati) });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  s.base = `http://127.0.0.1:${server.address().port}`;
  // Le versioni ritirate si leggono dalla rete dell'aggiornamento, che non passa da globalThis.fetch.
  Object.assign(process.env, { FILO_FIRESTORE_BASE: `${s.base}/v1/projects/filo-prova/databases/(default)/documents`, FILO_FUNCTIONS_BASE: s.base, FILO_IDENTITY_ENDPOINT: `${s.base}/accounts:signUp`, FILO_SECURE_TOKEN_ENDPOINT: `${s.base}/token`, FILO_ADMIN_EMAILS: OWNER_EMAIL });
  s.chiudi = async () => {
    for (const k of VARIABILI) delete process.env[k];
    await new Promise((r) => server.close(r));
  };
  return s;
}

/** L'accesso dell'owner, e Firestore (col suo indirizzo scritto nel codice) portato sul server finto. */
export async function entraOwner(app, base) {
  const admin = await app.evaluate(async (_e, o) => {
    const path = process.getBuiltinModule('path');
    const req = process.getBuiltinModule('module').createRequire(path.join(process.cwd(), 'src', 'main', 'main.js'));
    req('./auth/config').secureTokenEndpoint = `${o.base}/token`;
    req('./auth/token-store').save({ refreshToken: o.refresh, email: o.email, name: 'Owner di prova', picture: '' });
    const ga = req('./auth/google-auth');
    ga.restore();
    await ga.getIdToken();
    const vero = globalThis.fetch;
    globalThis.fetch = (url, init) => vero(String(url).replace(/^https:\/\/firestore\.googleapis\.com/, o.base), init);
    globalThis.__reqMain = req;
    return ga.isAdmin();
  }, { base, refresh: OWNER_REFRESH, email: OWNER_EMAIL });
  if (admin !== true) throw new Error('l\'accesso finto dell\'owner non è riuscito');
}
