// #1540 — Le variabili che spostano indirizzi del server e cartelle valgono dai sorgenti e non nel pacchetto, e si
// leggono da una porta sola: chi lancia il pacchetto non manda i token di Filo all'indirizzo che sceglie lui.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..');
const MODULO = join(ROOT, 'src', 'main', 'variabiliDiProva.js');
const { NOMI, variabileDiProva } = require(MODULO);
const FILO = 'https://europe-west1-filo-8b9cb.cloudfunctions.net';

// Electron finto: in Node `require('electron')` dà il percorso del binario, senza `app`.
const ELECTRON = require.resolve('electron');
function conPacchetto(isPackaged, fn) {
  const prima = require.cache[ELECTRON];
  require.cache[ELECTRON] = { id: ELECTRON, filename: ELECTRON, loaded: true, exports: { app: { isPackaged } } };
  return Promise.resolve().then(fn).finally(() => {
    if (prima) require.cache[ELECTRON] = prima; else delete require.cache[ELECTRON];
  });
}

test('dai sorgenti valgono, nel pacchetto no', () => {
  const env = Object.fromEntries(NOMI.map((n) => [n, `/prova/${n}`]));
  for (const nome of NOMI) {
    assert.equal(variabileDiProva(nome, { env, pacchetto: false }), `/prova/${nome}`, nome);
    assert.equal(variabileDiProva(nome, { env, pacchetto: true }), '', nome);
    assert.equal(variabileDiProva(nome, { env: {}, pacchetto: false }), '', nome);
  }
  assert.throws(() => variabileDiProva('FILO_ALTRO', { env }), /sconosciuta/);
  for (const n of ['FILO_IDENTITY_ENDPOINT', 'FILO_SECURE_TOKEN_ENDPOINT', 'FILO_FUNCTIONS_BASE', 'FILO_USER_DATA',
    'FILO_DOWNLOAD_DIR', 'FILO_SCRYFALL_BASE', 'FILO_SMOKE']) assert.ok(NOMI.includes(n), n);
});

test('il pacchetto lo sa da Electron: isPackaged vero spegne l\'ambiente', async () => {
  process.env.FILO_FUNCTIONS_BASE = 'http://altrove.prova';
  try {
    await conPacchetto(true, () => assert.equal(variabileDiProva('FILO_FUNCTIONS_BASE'), ''));
    await conPacchetto(false, () => assert.equal(variabileDiProva('FILO_FUNCTIONS_BASE'), 'http://altrove.prova'));
  } finally { delete process.env.FILO_FUNCTIONS_BASE; }
});

test('con isPackaged vero e FILO_FUNCTIONS_BASE impostata, un invio va all\'indirizzo di Filo', async () => {
  const PERCORSO = {
    domain: 'esempio.it', initialUrl: '/account', intent: 'trovare la pagina delle fatture', success: true,
    steps: [{ selector: '#menu-account', action: 'click', retracted: false }, { selector: 'a[href="/billing"]', action: 'click', retracted: false }],
  };
  const vecchioFetch = globalThis.fetch;
  const indirizzo = async (isPackaged) => conPacchetto(isPackaged, async () => {
    for (const f of ['paths.js', 'pathsSafety.js']) delete require.cache[join(ROOT, 'src', 'shared', f)];
    require(join(ROOT, 'src', 'shared', 'pathsSafety.js'));
    require(join(ROOT, 'src', 'shared', 'paths.js'));
    let url = '';
    globalThis.fetch = async (u) => { url = String(u); return { ok: true, json: async () => ({ result: { saved: true, id: 'x' } }) }; };
    await globalThis.SN_PATHS.submit(PERCORSO);
    return url;
  });
  process.env.FILO_FUNCTIONS_BASE = 'http://altrove.prova';
  try {
    assert.equal(await indirizzo(true), `${FILO}/pathSubmit`, 'il pacchetto manda dove dice l\'ambiente');
    assert.equal(await indirizzo(false), 'http://altrove.prova/pathSubmit', 'dai sorgenti le prove non trovano più il loro server');
  } finally {
    delete process.env.FILO_FUNCTIONS_BASE;
    globalThis.fetch = vecchioFetch;
  }
});

// Il codice senza commenti: una riga che comincia con un commento, o la coda dopo « // ».
const senzaCommenti = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
  .filter((r) => !/^\s*\/\//.test(r)).map((r) => r.replace(/\s\/\/\s.*$/, '')).join('\n');
function fileJs(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) fileJs(p, out);
    else if (/\.(c|m)?js$/.test(n)) out.push(p);
  }
  return out;
}

test('nessuno in src legge quelle variabili dall\'ambiente se non da variabiliDiProva.js', () => {
  const nomi = NOMI.join('|');
  const lettura = [
    new RegExp(`process\\.env\\s*(?:\\.\\s*|\\[\\s*['"\`])(${nomi})\\b`),
    new RegExp(`\\benv\\s*(?:\\.\\s*|\\[\\s*['"\`])(${nomi})\\b`),
    new RegExp(`\\{[^}]*\\b(${nomi})\\b[^}]*\\}\\s*=\\s*process\\.env`),
  ];
  const fuori = [];
  for (const f of fileJs(join(ROOT, 'src'))) {
    if (f === MODULO) continue;
    const codice = senzaCommenti(readFileSync(f, 'utf8'));
    for (const re of lettura) {
      const m = codice.match(re);
      if (m) fuori.push(`${relative(ROOT, f)}: ${m[0]}`);
    }
    // Una lettura col nome in una variabile: il nome di una di queste e `process.env[...]` nello stesso file.
    if (/process\.env\[\s*[^'"`\s]/.test(codice) && new RegExp(`['"\`](${nomi})['"\`]`).test(codice)
      && !/variabileDiProva\(/.test(codice)) fuori.push(`${relative(ROOT, f)}: lettura con il nome in una variabile`);
  }
  assert.deepEqual(fuori, [], 'leggono l\'ambiente senza passare dalla porta che lo spegne nel pacchetto');
});

test('main.js mette la cartella dei dati delle prove solo da variabiliDiProva.js', () => {
  const main = senzaCommenti(readFileSync(join(ROOT, 'src', 'main', 'main.js'), 'utf8'));
  assert.match(main, /if \(variabileDiProva\('FILO_USER_DATA'\)\) \{\s*try \{ app\.setPath\('userData', variabileDiProva\('FILO_USER_DATA'\)\)/);
  const loader = readFileSync(join(ROOT, 'src', 'main', 'services', 'loader.js'), 'utf8');
  assert.ok(loader.indexOf("require('../variabiliDiProva')") < loader.indexOf("'paths.js'"), 'i moduli condivisi ricevono la lettura dal main prima di caricarsi');
});
