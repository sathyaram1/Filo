// Le regole del giro in dispatch, dalla riga di comando: le stesse di verify-local (tests/unit/verifyLocal.test.mjs).
// La fase 2 si rimanda su qualunque commit, una consegna senza commit nuovo si rifiuta, un report lungo pure, col numero.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { cartellaConsegna } from '../../scripts/lib/consegna-file.mjs';
import { MARCATORE_WORKER } from '../../scripts/lib/dati-worker.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ID = 'fid-1733';
const RAMO = 'worker/1733';
const CRITICA = `Provato il salvataggio col titolo vuoto, dal menu e dalla scorciatoia: ${'x'.repeat(40)}\n[2i] il pulsante non salva`;
const REPORT = `Il pulsante adesso salva anche col titolo vuoto, dal menu e dalla scorciatoia. ${'y'.repeat(40)}`;
const FASE2 = { outcome: 'fix', phase2: { findings: [{ level: 2, sede: 'i', text: 'il pulsante non salva', decision: false }], derived: [], budgets: {}, instructions: 'FASE 2 del server' } };

async function banco(prova) {
  const casa = cartellaTemporanea('filo-giro-uguale-');
  const git = (...args) => execFileSync('git', args, { cwd: casa, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  writeFileSync(resolve(casa, '.gitignore'), 'stato/\n.claude/\n', 'utf8');
  git('add', '-A');
  git('commit', '-qm', 'init');
  git('checkout', '-q', '-b', RAMO);
  mkdirSync(resolve(casa, 'stato'));
  const fileStato = resolve(casa, 'stato', `${ID}.json`);
  writeFileSync(fileStato, JSON.stringify({ id: ID, branch: RAMO, verifierVerdict: null }), 'utf8');
  const arrivate = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const deliver = req.url.includes('routineDeliver');
      const j = body ? JSON.parse(body) : {};
      if (deliver) arrivate.push(j);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, ...(deliver && j.intent === 'verdict' ? { reply: FASE2 } : {}) }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const env = {
    ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, FILO_REPO_ROOT: casa,
    FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'), FILO_ROUTINES_ENABLED: '1', FILO_ROUTINE_TICKET: 'BigliettoDiProva_0123456789',
    FILO_ROUTINE_ROLE: 'verifier', FILO_NO_BEAT: '1', FILO_SERVER_CLONE: resolve(casa, 'nessun-clone'),
  };
  const lancia = (...argv) => new Promise((r) => execFile(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), ...argv], { env, cwd: casa },
    (err, so, se) => r({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') })));
  const committa = (nome) => { writeFileSync(resolve(casa, nome), 'x', 'utf8'); git('add', '-A'); git('commit', '-qm', nome); };
  try {
    await prova({ casa, git, lancia, committa, arrivate, stato: () => JSON.parse(readFileSync(fileStato, 'utf8')) });
  } finally { srv.close(); togliCartella(cartellaConsegna(casa)); togliCartella(casa); }
}

test('la risposta persa si richiede anche da un commit nuovo e con file non salvati, e parte col commit della critica', () => banco(async ({ casa, git, lancia, committa, arrivate, stato }) => {
  const sha = git('rev-parse', 'HEAD');
  const prima = await lancia('--record-verifier', ID, CRITICA);
  assert.equal(prima.code, 0, prima.se);
  committa('correzione.txt');
  writeFileSync(resolve(casa, 'a-meta.txt'), 'x', 'utf8');

  const dopo = await lancia('--record-verifier', ID, CRITICA);
  assert.equal(dopo.code, 0, dopo.se);
  assert.match(dopo.so, /FASE 2 del server/);
  assert.match(dopo.so, /il pulsante non salva/);
  assert.equal(arrivate.length, 2);
  assert.equal(arrivate[1].data.sha, sha, 'il verdetto vale per il commit provato, non per quello della correzione');
  assert.equal(arrivate[1].data.critique, arrivate[0].data.critique);
  assert.equal(stato().verifierSha, sha, 'la base della consegna non si sposta');

  // Un'altra critica non è un rinvio: torna sotto i controlli di sempre.
  const altra = await lancia('--record-verifier', ID, `${CRITICA}\n[1i] un altro rilievo`);
  assert.notEqual(altra.code, 0);
  assert.equal(arrivate.length, 2);
}));

test('una correzione senza un commit nuovo non parte, come in verify-local; con un commit, anche vuoto, sì', () => banco(async ({ git, lancia, arrivate }) => {
  assert.equal((await lancia('--record-verifier', ID, CRITICA)).code, 0);
  const niente = await lancia('--record-fixed', ID, REPORT);
  assert.notEqual(niente.code, 0);
  assert.match(niente.se, /nessun commit nuovo dopo la critica/);
  assert.equal(arrivate.length, 1, 'al server non arriva la consegna');

  git('commit', '-q', '--allow-empty', '-m', 'il rilievo resta com\'è, e perché');
  const spiegata = await lancia('--record-fixed', ID, REPORT);
  assert.equal(spiegata.code, 0, spiegata.se);
  assert.equal(arrivate.at(-1).intent, 'fixed');
}));

/** Il clone del server come lo prepara dispatch: `worker/1733` con un commit suo, e la casa marcata da worker. */
function cloneDelServer(casa) {
  const dir = resolve(casa, 'nessun-clone');
  mkdirSync(resolve(dir, 'functions', 'tools'), { recursive: true });
  mkdirSync(resolve(casa, dirname(MARCATORE_WORKER)), { recursive: true });
  writeFileSync(resolve(casa, MARCATORE_WORKER), '{}', 'utf8');
  writeFileSync(resolve(casa, '.git', 'info', 'exclude'), 'nessun-clone/\n', 'utf8');
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, encoding: 'utf8' }).trim();
  const scrivi = (nome) => writeFileSync(resolve(dir, 'functions', nome), nome, 'utf8');
  const committa = (nome) => { scrivi(nome); git('add', '-A'); git('commit', '-qm', nome); return git('rev-parse', 'HEAD'); };
  git('init', '-q', '-b', 'main');
  committa('tools/server-pubblica.js');
  git('checkout', '-q', '-b', RAMO);
  committa('lavoro.js');
  return { scrivi, committa };
}

test('una correzione solo nel server vale come un commit nuovo; una senza niente da nessuna parte no', () => banco(async ({ casa, lancia, arrivate }) => {
  const server = cloneDelServer(casa);
  assert.equal((await lancia('--record-verifier', ID, CRITICA)).code, 0);
  const niente = await lancia('--record-fixed', ID, REPORT);
  assert.notEqual(niente.code, 0);
  assert.match(niente.se, /nessun commit nuovo dopo la critica/);

  server.committa('correzione.js');
  const corretta = await lancia('--record-fixed', ID, REPORT);
  assert.equal(corretta.code, 0, corretta.se);
  assert.equal(arrivate.at(-1).intent, 'fixed');
}));

test('file non salvati nel clone del server: la critica e la consegna si respingono, come in verify-local', () => banco(async ({ casa, lancia, committa, arrivate }) => {
  const server = cloneDelServer(casa);
  server.scrivi('a-meta.js');
  const critica = await lancia('--record-verifier', ID, CRITICA);
  assert.notEqual(critica.code, 0);
  assert.match(critica.se, /critica non registrata: nel checkout del server[\s\S]*a-meta\.js/);
  assert.equal(arrivate.length, 0);

  server.committa('a-meta.js');
  assert.equal((await lancia('--record-verifier', ID, CRITICA)).code, 0);
  committa('correzione.txt');
  server.scrivi('altro-a-meta.js');
  const consegna = await lancia('--record-fixed', ID, REPORT);
  assert.notEqual(consegna.code, 0);
  assert.match(consegna.se, /consegna non registrata: nel checkout del server[\s\S]*altro-a-meta\.js/);
  assert.equal(arrivate.length, 1);
}));

test('un report della correzione oltre il tetto si rifiuta col numero; una critica in due pezzi pure', () => banco(async ({ lancia, committa, arrivate }) => {
  assert.equal((await lancia('--record-verifier', ID, CRITICA)).code, 0);
  committa('correzione.txt');
  const lungo = await lancia('--record-fixed', ID, 'z'.repeat(12001));
  assert.notEqual(lungo.code, 0);
  assert.match(lungo.se, /troppo lungo: 12001 byte, il massimo è 12000/);

  const [riassunto, rilievo] = CRITICA.split('\n');
  const spezzata = await lancia('--record-verifier', ID, riassunto, rilievo);
  assert.notEqual(spezzata.code, 0);
  assert.match(spezzata.se, /Ho ricevuto 2 pezzi invece di uno/);
  assert.equal(arrivate.length, 1);
}));
