// #890 — Jev sul nome dei link che il classificatore delle imitazioni lascia in dubbio (safebrowse/jev.js), con un Jev
// finto al posto del cancello dei modelli: cosa esce, quando, e cosa resta quando Jev non c'è.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..');
const Jev = require(join(ROOT, 'src/main/services/safebrowse/jev.js'));
require(join(ROOT, 'src/shared/constants.js'));

// Il primo nome dubbio fra le imitazioni di prova d'Amazon: quale lo è dipende dal modello rigenerato, non dal test.
const PROVE = readFileSync(join(ROOT, 'tests/unit/dati/imitazioni-prova.tsv'), 'utf8').split('\n')
  .filter((r) => r && !r.startsWith('#')).map((r) => r.split('\t'));
const HOST = (PROVE.find(([h, m]) => m === 'amazon' && Jev.dubbio('https://' + h + '/')) || [])[0];
const DUBBIO = `https://${HOST}/pz7q/kw3r?u=mrx81&t=qq9#ff2z`;
const ACTION = globalThis.SN_CONST.ACTIONS.SAFEBROWSE_LINK_BRAND;
const IMPOSTAZIONI = { models: { [ACTION]: '~typesafe/jev-latest' }, excludedProviders: ['OpenAI'] };

let chiamate;
let violazioni;
function finto({ risposta = 'amazon', servedBy = 'TypeSafe', impostazioni = IMPOSTAZIONI, errore = null, attesa = 0 } = {}) {
  Jev.configure({
    impostazioni: async () => impostazioni,
    violazione: (v) => violazioni.push(v),
    decide: async (opts) => {
      chiamate.push(opts);
      if (attesa) await new Promise((r, no) => { opts.signal.addEventListener('abort', () => no(new Error('scaduto'))); });
      if (errore) throw errore;
      opts.onAnswer(0, { marchio: { choice: risposta, confidence: 0.9 } });
      return { servedBy, model: 'typesafe/jev-1.13', violation: false, costEur: 0.0001 };
    },
  });
}

beforeEach(() => { chiamate = []; violazioni = []; Jev.dimentica(); });

test('un nome nella fascia di dubbio chiede a Jev il marchio, mandando solo il nome host', async () => {
  finto();
  const r = await Jev.chiedi(DUBBIO);
  assert.equal(r && r.brand.token, 'amazon');
  assert.equal(r.codice, 'typosquatting:amazon.com');
  assert.equal(chiamate.length, 1);
  const { action, requests } = chiamate[0];
  assert.equal(action, ACTION);
  assert.ok(HOST, 'nessuna imitazione di prova nella fascia di dubbio');
  assert.deepEqual(requests[0].state, { host: HOST });
  const uscito = JSON.stringify(requests);
  for (const pezzo of ['pz7q', 'kw3r', 'mrx81', 'qq9', 'ff2z', 'https:']) assert.ok(!uscito.includes(pezzo), `esce ${pezzo}`);
  const opzioni = requests[0].questions.marchio.criteria;
  assert.equal(requests[0].questions.marchio.type, 'choice');
  assert.match(opzioni.amazon, /amazon\.com/);
  assert.ok(opzioni.nessuno);
});

test('i nomi sicuri, i siti ufficiali e quelli fidati non escono dal computer', async () => {
  finto();
  for (const u of ['https://www.amazon.it/', 'https://www.wikipedia.org/', 'https://www.arubanetworks.com/', 'https://esempio.it/',
    'https://paypa1.com/', 'https://team.com/', 'http://192.168.1.1/', 'file:///etc/passwd', 'non è un indirizzo']) {
    assert.equal(await Jev.chiedi(u), null, u);
  }
  assert.equal(chiamate.length, 0);
});

test('lo stesso dominio si chiede una volta sola finché Filo è aperto', async () => {
  finto();
  await Promise.all([Jev.chiedi(DUBBIO), Jev.chiedi('https://amaznlockedupdate.com/altro')]);
  await Jev.chiedi('http://amaznlockedupdate.com/');
  assert.equal(chiamate.length, 1);
  finto({ risposta: 'nessuno' });
  Jev.dimentica();
  assert.equal(await Jev.chiedi(DUBBIO), null);
  assert.equal(await Jev.chiedi(DUBBIO), null);
  assert.equal(chiamate.length, 2, 'anche «nessuno» si ricorda');
});

test('con «solo pesi aperti», col posto vuoto o con un modello di chat la domanda non parte', async () => {
  const esclusi = globalThis.SN_CONST.effectiveExcludedProviders([], true);
  for (const impostazioni of [
    { ...IMPOSTAZIONI, excludedProviders: esclusi },
    { models: { [ACTION]: '' }, excludedProviders: [] },
    { models: {}, excludedProviders: [] },
    { models: { [ACTION]: 'deepseek/deepseek-chat' }, excludedProviders: [] },
  ]) {
    finto({ impostazioni });
    Jev.dimentica();
    assert.equal(await Jev.chiedi(DUBBIO), null, JSON.stringify(impostazioni));
  }
  assert.equal(chiamate.length, 0);
});

test('un errore o il tempo scaduto lasciano il verdetto del computer, e si potrà chiedere ancora', async () => {
  finto({ errore: Object.assign(new Error('402'), { status: 402 }) });
  assert.equal(await Jev.chiedi(DUBBIO), null);
  finto();
  assert.equal((await Jev.chiedi(DUBBIO)).brand.token, 'amazon', 'dopo un guasto si richiede');
  assert.equal(chiamate.length, 2);
});

test('la domanda ha un tempo massimo: un Jev che non risponde non tiene niente in sospeso', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  finto({ attesa: 1 });
  const p = Jev.chiedi(DUBBIO);
  await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(20000);
  assert.equal(await p, null);
});

test('una risposta servita da un fornitore diverso da TypeSafe si registra come violazione e si scarta', async () => {
  finto({ servedBy: 'OpenAI' });
  assert.equal(await Jev.chiedi(DUBBIO), null);
  assert.deepEqual(violazioni.map((v) => v.servedBy), ['OpenAI']);
});

test('Jev passa dal cancello unico delle chiamate ai modelli, col suo posto fra i modelli predefiniti', () => {
  const handlers = readFileSync(join(ROOT, 'src/main/services/handlers.js'), 'utf8');
  assert.match(handlers, /decide: sb\.enabled === false \? null : \(opts\) => Gate\.decideAll\(opts\)/);
  const jev = readFileSync(join(ROOT, 'src/main/services/safebrowse/jev.js'), 'utf8');
  assert.doesNotMatch(jev, /openrouter|fetch\(/);
  const M = globalThis.SN_CONST;
  assert.equal(M.DEFAULT_MODELS[ACTION], '');
  assert.ok(M.ACTION_LABELS[ACTION]);
});
