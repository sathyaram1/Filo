// constants.js diviso (#631): i prompt stanno in prompts.js (SN_CONST.PROMPTS è pigro), i modelli in modelli.js.
// Qui: le due parti non tornano in constants.js, ogni pagina carica quello che le serve, il getter si carica da solo
// in Node e in una pagina senza prompts.js si ferma con un errore che lo nomina.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import vm from 'node:vm';
import { fileDeiPrompt } from '../helpers/sorgentePrompt.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHARED = join(ROOT, 'src', 'shared');
const leggi = (...p) => readFileSync(join(ROOT, ...p), 'utf8');
const senzaCommenti = (testo) => testo.split('\n').filter((r) => !/^\s*(\/\/|\*|\/\*)/.test(r)).join('\n');

function pagine(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    if (e === 'node_modules' || e.startsWith('.')) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) pagine(p, acc);
    else if (e.endsWith('.html')) acc.push(p);
  }
  return acc;
}
const conConstants = () => [...pagine(join(ROOT, 'src')), ...pagine(join(ROOT, 'giochi'))]
  .filter((p) => readFileSync(p, 'utf8').includes('shared/constants.js'));

// Gli script di una pagina, come file su disco: filo://shared/…, filo://content/… e i percorsi accanto alla pagina.
function scriptDi(pagina) {
  const html = readFileSync(pagina, 'utf8');
  return [...html.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]).map((src) => {
    const filo = /^filo:\/\/(shared|content)\/(.+)$/.exec(src);
    if (filo) return join(ROOT, 'src', filo[1], filo[2]);
    return /^[a-z]+:/i.test(src) ? null : resolve(dirname(pagina), src);
  }).filter((f) => f && existsSync(f));
}

test('constants.js non definisce più i prompt né le tabelle dei modelli', () => {
  const testo = leggi('src', 'shared', 'constants.js');
  for (const definizione of ['const PROMPTS =', 'const DEFAULT_MODELS =', 'const NOTIONAL_PRICING =', 'const DEPRECATED_MODELS =',
    'function buildModelAttempts(', 'const STILE_RISPOSTE =']) {
    assert.ok(!testo.includes(definizione), `«${definizione}» è tornato in constants.js: sta in prompts.js o modelli.js`);
  }
  assert.match(leggi('src', 'shared', 'prompts.js'), /const PROMPTS = \{\};[\s\S]*Object\.assign\(PROMPTS, parteDi\(nome\)/);
  assert.match(leggi('src', 'shared', 'promptsSelezione.js'), /^ {4}explain: /m);
  assert.match(leggi('src', 'shared', 'modelli.js'), /const DEFAULT_MODELS = \{/);
});

test('in Node SN_CONST.PROMPTS si carica da solo, una volta, e i modelli stanno su SN_CONST', () => {
  require(join(SHARED, 'constants.js'));
  const C = globalThis.SN_CONST;
  assert.equal(globalThis.SN_PROMPTS, undefined, 'chi legge una chiave non deve caricare i prompt');
  assert.equal(typeof C.PROMPTS.explain, 'function');
  assert.equal(typeof globalThis.SN_PROMPTS.crea, 'function');
  assert.equal(C.PROMPTS, C.PROMPTS, 'ogni lettura ricostruirebbe i prompt');
  assert.ok(Object.keys(C).includes('PROMPTS'), 'PROMPTS deve restare fra le chiavi di SN_CONST');
  assert.match(C.PROMPTS.helpSistema({}), /# Sicurezza/);
  assert.equal(C.DEFAULT_PROVIDER, 'openrouter');
  assert.equal(typeof C.DEFAULT_MODELS[C.ACTIONS.EXPLAIN], 'string');
  assert.equal(C.DEFAULT_SETTINGS.models[C.ACTIONS.EXPLAIN], C.DEFAULT_MODELS[C.ACTIONS.EXPLAIN]);
  assert.equal(C.actionLabel(C.ACTIONS.EXPLAIN), C.ACTION_LABELS[C.ACTIONS.EXPLAIN]);
});

test('ogni pagina che carica constants.js carica prima modelli.js', () => {
  const con = conConstants();
  assert.ok(con.length > 10, `trovate solo ${con.length} pagine: la ricerca non legge più le sue fonti`);
  for (const p of con) {
    const html = readFileSync(p, 'utf8');
    const modelli = html.indexOf('shared/modelli.js');
    assert.ok(modelli >= 0 && modelli < html.indexOf('shared/constants.js'),
      `${relative(ROOT, p)}: senza modelli.js prima di constants.js la pagina non ha SN_CONST`);
  }
});

test('una pagina che usa i prompt carica prompts.js', () => {
  let viste = 0;
  for (const p of conConstants()) {
    const usano = scriptDi(p).filter((f) => !f.endsWith(join('shared', 'constants.js')) && !fileDeiPrompt().some((x) => f.endsWith(join('shared', x)))
      &&/\bPROMPTS\b/.test(senzaCommenti(readFileSync(f, 'utf8'))));
    if (!usano.length) continue;
    viste++;
    assert.ok(readFileSync(p, 'utf8').includes('shared/prompts.js'),
      `${relative(ROOT, p)} usa i prompt (${usano.map((f) => relative(ROOT, f)).join(', ')}) ma non carica shared/prompts.js`);
  }
  assert.ok(viste >= 2, `trovate solo ${viste} pagine che usano i prompt: la ricerca non legge più le sue fonti`);
});

// Sulle pagine filo:// SN_CONST può venire dallo <script> della pagina, che non ha require: i content script che leggono
// i prompt (popup.js li prende al caricamento) li trovano solo se il preload carica prompts.js prima di loro.
test('ogni preload che carica content script coi prompt carica prima prompts.js', () => {
  let visti = 0;
  for (const preload of ['internal-preload.js', 'page-preload.js', 'riquadri-preload.js']) {
    const testo = leggi('src', 'preload', preload);
    const caricati = [...testo.matchAll(/path\.join\((SHARED|CONTENT|SHARED_DIR|CONTENT_DIR), '([^']+\.js)'\)/g)]
      .map((m) => ({ file: join(ROOT, 'src', m[1].startsWith('SHARED') ? 'shared' : 'content', m[2]), at: m.index }));
    const prompts = caricati.find((c) => c.file.endsWith(join('shared', 'prompts.js')));
    for (const c of caricati) {
      if (!c.file.includes(join('src', 'content')) || !existsSync(c.file)) continue;
      if (!/\bPROMPTS\b/.test(senzaCommenti(readFileSync(c.file, 'utf8')))) continue;
      visti++;
      assert.ok(prompts && prompts.at < c.at, `${preload} carica ${relative(ROOT, c.file)}, che legge i prompt, senza prompts.js prima`);
    }
  }
  assert.ok(visti >= 2, `trovati solo ${visti} content script coi prompt: la ricerca non legge più le sue fonti`);
});

// Una pagina filo:// non ha require: i file arrivano dagli <script>, nell'ordine dell'HTML.
function paginaCon(file) {
  const sb = { console };
  sb.window = sb; sb.globalThis = sb; sb.self = sb;
  vm.createContext(sb);
  for (const f of file) vm.runInContext(readFileSync(join(SHARED, f), 'utf8'), sb, { filename: f });
  return sb;
}

test('in una pagina senza prompts.js i prompt si fermano con un errore che lo nomina', () => {
  const sb = paginaCon(['politicaModelli.js', 'modelli.js', 'constants.js']);
  assert.equal(sb.SN_CONST.DEFAULT_PROVIDER, 'openrouter');
  assert.throws(() => sb.SN_CONST.PROMPTS, /prompts\.js/);
});

test('in una pagina con prompts.js dopo constants.js i prompt rispondono', () => {
  const sb = paginaCon(['politicaModelli.js', 'modelli.js', 'constants.js', ...fileDeiPrompt(), 'contenutoEsterno.js']);
  assert.match(sb.SN_CONST.PROMPTS.explain({ selection: 'gattopardo', sentence: 'il gattopardo dorme' }), /gattopardo/);
});
