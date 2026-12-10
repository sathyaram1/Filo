// La chat Telegram nello strumento del manutentore (#3117): cosa arriva al server da `scrivi-owner`, `telegram-fatto`
// e `telegram`, i rifiuti prima del server, la lettura del registro. Niente rete: fetch è finto nel processo figlio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import '../helpers/senzaSessione.mjs';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as T from '../../scripts/lib/manutentore-telegram.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULO = pathToFileURL(join(REPO, 'scripts', 'manutentore.mjs')).href;
const require = createRequire(import.meta.url);

function lancia(argv, risposte = {}, input = '') {
  const root = cartellaTemporanea('filo-manutentore-telegram-');
  const codice = `
    const M = await import(${JSON.stringify(MODULO)});
    const R = ${JSON.stringify(risposte)};
    globalThis.fetch = async (_u, init) => { const b = JSON.parse(init.body); console.log('INVIATO ' + JSON.stringify({ op: b.op, dati: b.dati })); return { status: 200, ok: true, text: async () => JSON.stringify(R[b.op] || { ok: true }) }; };
    process.exitCode = await M.main(${JSON.stringify(argv)}, { env: { FILO_MANUTENTORE_KEY: 'k' }, root: ${JSON.stringify(root)} });`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codice], { input, encoding: 'utf8', cwd: root });
  const inviati = r.stdout.split('\n').filter((l) => l.startsWith('INVIATO ')).map((l) => JSON.parse(l.slice(8)));
  return { status: r.status, out: r.stdout + r.stderr, inviati };
}

test('scrivi-owner manda il testo da stdin con le voci a scelta chiusa, l’evento e la risposta', () => {
  const r = lancia(['scrivi-owner', '-', '--opzioni', 'Sì|No| Domani ', '--evento', '2026-12-10T12:00:00+01:00', '--risponde', 'u-77'],
    { 'telegram.scrivi': { ok: true, mandato: true, id: 'x1', latenzaMs: 42000, mandatiOggi: 3, tetto: 20 } }, 'Il #3043 è fermo su di te.\n');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.inviati, [{ op: 'telegram.scrivi', dati: { testo: 'Il #3043 è fermo su di te.', opzioni: ['Sì', 'No', 'Domani'], evento: '2026-12-10T11:00:00.000Z', risponde: 'u-77' } }]);
  assert.match(r.out, /Mandato all'owner in 42 s dall'evento; oggi 3 di 20\. Id x1\./);
  const raccolto = lancia(['scrivi-owner', '-'], { 'telegram.scrivi': { ok: true, raccolto: true, id: 'x2', detail: 'tetto di 20 messaggi al giorno raggiunto' } }, 'ciao');
  assert.match(raccolto.out, /Raccolto \(tetto di 20 messaggi al giorno raggiunto\): id x2\./);
});

test('scrivi-owner rifiuta prima del server: testo vuoto, evento storto, opzione sconosciuta', () => {
  for (const [argv, input] of [
    [['scrivi-owner', '-'], '   '],
    [['scrivi-owner'], 'ciao'],
    [['scrivi-owner', '-', '--evento', 'ieri'], 'ciao'],
    [['scrivi-owner', '-', '--risponde', 'u 1'], 'ciao'],
    [['scrivi-owner', '-', '--opzioni', '|'], 'ciao'],
    [['scrivi-owner', '-', '--urgente'], 'ciao'],
  ]) {
    const r = lancia(argv, {}, input);
    assert.notEqual(r.status, 0, argv.join(' '));
    assert.deepEqual(r.inviati, [], argv.join(' '));
  }
});

test('il rifiuto del server si legge col motivo', () => {
  const r = lancia(['scrivi-owner', '-'], { 'telegram.scrivi': { ok: false, reason: 'segreto', detail: 'testo: contiene un token GitHub; verso Telegram non parte (#3117)' } }, 'token=ghp_x');
  assert.equal(r.status, 4);
  assert.match(r.out, /token GitHub; verso Telegram non parte/);
});

test('telegram-fatto lega cosa hai fatto al messaggio dell’owner', () => {
  const r = lancia(['telegram-fatto', 'u-77', '-'], {}, 'Messo il #812 a 2.');
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.inviati, [{ op: 'telegram.fatto', dati: { entrata: 'u-77', testo: 'Messo il #812 a 2.' } }]);
  assert.deepEqual(lancia(['telegram-fatto', 'u-77'], {}, 'x').inviati, []);
  assert.deepEqual(lancia(['telegram-fatto', 'u-77', '-'], {}, '').inviati, []);
});

test('telegram legge stato e registro, dal più nuovo, con latenze e legami', () => {
  const registro = [
    { id: 'x9', tipo: 'uscita', esito: 'mandato', testo: 'Fatto: #812 a 2.', atMs: Date.parse('2026-12-10T13:05:00Z'), latenzaMs: 3000, risponde: 'u-77' },
    { id: 'a1', tipo: 'azione', op: 'priorita', numero: '812', entrata: 'u-77', auto: true, atMs: Date.parse('2026-12-10T13:04:00Z') },
    { id: 'u-77', tipo: 'entrata', testo: 'Metti il #812 a 2', atMs: Date.parse('2026-12-10T13:00:00Z'), latenzaMs: 1200 },
  ];
  const r = lancia(['telegram'], { telegram: { ok: true, collegato: true, bot: 'FiloManBot', tettoGiorno: 20, mandatiOggi: 1, raccolti: 0, scartati: 2, aperta: { id: 'u-77' }, registro } });
  assert.equal(r.status, 0, r.out);
  assert.deepEqual(r.inviati, [{ op: 'telegram', dati: {} }]);
  assert.match(r.out, /Telegram collegato \(@FiloManBot\): oggi 1 di 20 messaggi; raccolti per domani 0; scartati 2\./);
  assert.match(r.out, /Aperto: u-77/);
  assert.match(r.out, /2026-12-10 13:05 → owner x9 \(mandato, latenza 3 s, risponde a u-77\): Fatto: #812 a 2\./);
  assert.match(r.out, /13:04 · azione a1 \(per u-77, priorita #812\)/);
  assert.match(r.out, /13:00 ← owner u-77 \(latenza 1 s\): Metti il #812 a 2/);
  assert.match(T.righeTelegram({ collegato: false }).join('\n'), /non collegato/);
});

// ── La porta del main (handlers/auth.js), col server HTTP locale come in manutentoreRecap.test.mjs ──

// Una porta sola per il file: auth.js legge l'indirizzo del server quando si carica.
let porta = null;
let rispondi = () => ({ status: 200, body: { result: { ok: true } } });
async function portaDelMain(r) {
  rispondi = r;
  if (porta) { porta.ricevute.length = 0; return porta; }
  const ricevute = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let data = {};
      try { data = JSON.parse(raw).data || {}; } catch (_) {}
      ricevute.push({ path: req.url, data });
      const r = rispondi(data);
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(r.body));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FUNCTIONS_BASE = `http://127.0.0.1:${server.address().port}`;
  const authPath = require.resolve(join(REPO, 'src', 'main', 'auth', 'google-auth.js'));
  require.cache[authPath] = {
    id: authPath, filename: authPath, loaded: true,
    exports: { isSignedIn: () => true, isAdmin: () => true, getIdToken: async () => 'token-di-prova', getProfile: () => ({}), getUid: async () => 'u', getAccessToken: async () => '', onChange: () => () => {} },
  };
  require(join(REPO, 'src', 'shared', 'constants.js'));
  require(join(REPO, 'src', 'shared', 'messages.js'));
  const MSG = globalThis.SN_MSG.MSG;
  const handlers = new Map();
  require(join(REPO, 'src', 'main', 'services', 'handlers', 'auth.js'))((type, fn) => handlers.set(type, fn), { MSG, broadcastToTabs() {}, broadcastToFiloPages() {}, broadcastLiveUpdate() {} });
  const chiama = (m) => handlers.get(MSG.MANUTENTORE_TELEGRAM)(m, { isShell: true }, 'filo://manage/manage.html');
  server.unref();
  porta = { chiama, ricevute, MSG, chiudi: async () => {} };
  return porta;
}

test('la porta del main: ogni azione va a ownerManutentore e torna con lo stato riletto', async () => {
  const STATO = { ok: true, token: true, collegato: true, bot: 'FiloManBot', tettoGiorno: 5, registro: [{ id: 'u-1', tipo: 'entrata', testo: 'ciao' }] };
  const p = await portaDelMain((d) => ({ status: 200, body: { result: d.op === 'telegram.collega' ? { ok: true, bot: 'FiloManBot', codice: 'Ab12Cd34', link: 'https://t.me/FiloManBot?start=Ab12Cd34', scadeMs: 9 } : STATO } }));
  try {
    assert.equal(p.MSG.MANUTENTORE_TELEGRAM, 'manutentore_telegram');
    const l = await p.chiama({ type: p.MSG.MANUTENTORE_TELEGRAM });
    assert.deepEqual(p.ricevute.map((x) => x.data), [{ op: 'telegram', limite: 200 }]);
    assert.deepEqual(l, { ok: true, stato: { token: true, collegato: true, bot: 'FiloManBot', tettoGiorno: 5 }, registro: STATO.registro });
    p.ricevute.length = 0;
    const c = await p.chiama({ type: p.MSG.MANUTENTORE_TELEGRAM, azione: 'collega' });
    assert.deepEqual(p.ricevute.map((x) => x.data.op), ['telegram.collega', 'telegram']);
    assert.deepEqual(c.collegamento, { bot: 'FiloManBot', codice: 'Ab12Cd34', link: 'https://t.me/FiloManBot?start=Ab12Cd34', scadeMs: 9 });
    p.ricevute.length = 0;
    await p.chiama({ type: p.MSG.MANUTENTORE_TELEGRAM, azione: 'tetto', tettoGiorno: 7 });
    await p.chiama({ type: p.MSG.MANUTENTORE_TELEGRAM, azione: 'scollega' });
    assert.deepEqual(p.ricevute.map((x) => x.data), [{ op: 'telegram.tetto', tettoGiorno: 7 }, { op: 'telegram', limite: 200 }, { op: 'telegram.scollega' }, { op: 'telegram', limite: 200 }]);
    assert.equal((await p.chiama({ type: p.MSG.MANUTENTORE_TELEGRAM, azione: 'fondi' })).ok, false);
  } finally { await p.chiudi(); }
});

test('la porta del main: un server di prima, o un rifiuto, diventano una frase', async () => {
  let risposta = { status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'op: taccuino, taccuino.scrivi, indicazione, recap, stato, sveglia, transizione, sblocca' } } };
  const p = await portaDelMain(() => risposta);
  try {
    assert.deepEqual(await p.chiama({ type: p.MSG.MANUTENTORE_TELEGRAM }), { ok: false, error: 'La chat Telegram non è ancora pubblicata sul server: arriva col prossimo aggiornamento.' });
    risposta = { status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'manca il segreto TELEGRAM_BOT_TOKEN sul server', details: { reason: 'telegram_senza_token' } } } };
    const r = await p.chiama({ type: p.MSG.MANUTENTORE_TELEGRAM, azione: 'collega' });
    assert.equal(r.ok, false);
    assert.match(r.error, /TELEGRAM_BOT_TOKEN/);
  } finally { await p.chiudi(); }
});

test('il ruolo racconta la chat e la fiducia come l’ha decisa l’owner', () => {
  const ruolo = readFileSync(join(REPO, 'routines', 'roles', 'manutentore.md'), 'utf8');
  const sezione = ruolo.slice(ruolo.indexOf('## La chat su Telegram')).replace(/\s+/g, ' ');
  assert.ok(ruolo.includes('## La chat su Telegram'));
  assert.match(sezione, /origine «telegram»/);
  assert.match(sezione, /aspetti e chiedi conferma/);
  assert.match(sezione, /vale come parola dell'owner per ciò che sai già fare/);
  assert.match(sezione, /I gesti di fiducia restano in Filo/);
  assert.match(sezione, /npm run manutentore -- scrivi-owner/);
});
