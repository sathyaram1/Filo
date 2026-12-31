// Giro 3, rilievo 1: in un lavoro server ciò che resta aperto nel clone del server non chiede un'altra verifica.
// Lancia il comando vero (dispatch --record-fixed) su due repo finti, app e server, con un server delle routine finto.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { withCheckpoint, writeBranchState, writeExpectation } from '../../../scripts/lib/branch-integrity.mjs';
import { writeTicket } from '../../../scripts/lib/routine-ticket.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const ID = 'fid-9001';
const RAMO = `worker/${ID}-20261107T120000Z`;
const PROVA = 'functions/test/verifica-9001-giro1-r1-saldo.test.js';
const REPORT = 'Corretto il saldo che non tornava dopo una ricarica: adesso si legge dal registro e resta uguale anche riaprendo la pagina.';

const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const scrivi = (cwd, f, t) => { mkdirSync(dirname(resolve(cwd, f)), { recursive: true }); writeFileSync(resolve(cwd, f), t); };
const commit = (cwd, m) => { git(cwd, 'add', '-A'); git(cwd, 'commit', '-q', '--allow-empty', '-m', m); return git(cwd, 'rev-parse', 'HEAD'); };

/** La consegna di una correzione che sta solo nel clone del server: cosa riceve il server delle routine. */
async function consegna(corregge, { stato = {}, args = [] } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'giro3-4245-'));
  const app = resolve(base, 'app');
  const server = resolve(base, 'filo-security');
  const consegne = [];
  const srv = createServer((req, res) => {
    let t = '';
    req.on('data', (c) => { t += c; });
    req.on('end', () => {
      if (req.url.endsWith('/routineDeliver')) consegne.push(JSON.parse(t || '{}'));
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, id: ID, reply: { outcome: 'fixed', status: 'revision_capability' } }));
    });
  });
  try {
    for (const [d, o] of [[app, 'app.git'], [server, 'server.git']]) {
      mkdirSync(d);
      git(base, 'init', '-q', '--bare', '-b', 'main', resolve(base, o));
      git(d, 'init', '-q', '-b', 'main');
      scrivi(d, '.gitignore', '.claude/\n');
      scrivi(d, 'functions/tools/server-pubblica.js', '//\n');
      commit(d, 'avvio');
      git(d, 'remote', 'add', 'origin', resolve(base, o));
      git(d, 'push', '-q', 'origin', 'main');
      git(d, 'checkout', '-q', '-b', RAMO);
    }
    scrivi(server, 'functions/saldo.js', 'module.exports = 1;\n');
    scrivi(server, PROVA, "const { test } = require('node:test');\nconst assert = require('node:assert/strict');\ntest('r1 il saldo torna', () => assert.equal(require('../saldo'), 2));\n");
    const critica = commit(app, 'critica');
    const criticaServer = commit(server, 'critica');
    writeTicket(app, 'f'.repeat(43));
    writeBranchState(app, withCheckpoint({
      id: ID, num: '#9001', branch: RAMO, verifierVerdict: 'fix-pending', verifierSha: critica, verifierShaServer: criticaServer, unaVerificaSola: true, criticaNelGiro: true, ...stato,
    }, critica, 'verifier:fix'));
    writeExpectation(app, { branch: RAMO, id: ID });
    corregge(server, app);
    for (const d of [app, server]) git(d, 'push', '-q', 'origin', RAMO);
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const env = { ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, FILO_REPO_ROOT: app, FILO_TOOLS_ROOT: app, FILO_ROUTINE_TICKET: '', FILO_NO_BEAT: '1' };
    delete env.FILO_DISPATCH_STATE_DIR;
    const p = spawn(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--record-fixed', ID, REPORT, ...args],{ cwd: app, env });
    let testo = '';
    p.stdout.on('data', (c) => { testo += c; });
    p.stderr.on('data', (c) => { testo += c; });
    const code = await new Promise((r) => p.on('close', r));
    return { code, testo, riverifica: consegne.map((c) => (c.data || c).riverifica === true) };
  } finally {
    srv.close();
    rmSync(base, { recursive: true, force: true });
  }
}

const casi = {
  'r1 una prova del giro ancora rossa nel clone del server': (s) => { scrivi(s, 'functions/altro.js', '1;\n'); commit(s, 'non lo corregge'); },
  'r1 un rilievo spiegato in un commit vuoto nel clone del server': (s) => { commit(s, 'r1: resta com\'è, è voluto'); },
  'r1 una prova del giro riparata nel clone del server': (s) => {
    scrivi(s, PROVA, "const { test } = require('node:test');\ntest('r1 il saldo torna', () => {});\n");
    commit(s, 'prova riparata');
  },
};
for (const [nome, corregge] of Object.entries(casi)) {
  test(`${nome} chiede un'altra verifica, o la consegna si ferma`, async () => {
    const r = await consegna(corregge);
    expect(r.code !== 0 || r.riverifica[0] === true, `uscita ${r.code}, riverifica ${JSON.stringify(r.riverifica)}\n${r.testo}`).toBe(true);
  });
}
// Chi riprende un lavoro fermato da una verifica parte da una cartella nuova: lo stato non porta il commit della critica.
const RIPRESA = { stato: { verifierVerdict: null, verifierSha: '', verifierShaServer: '', criticaNelGiro: false, unaVerificaSola: undefined }, args: ['--motivo', 'ripresa'] };
for (const [nome, corregge] of [['un rilievo spiegato in un commit vuoto', (s, a) => { commit(a, 'r1: resta com\'è'); }], ['nessuna modifica', () => {}]]) {
  test(`r1 in una ripresa, ${nome} chiede un'altra verifica, o la consegna si ferma`, async () => {
    const r = await consegna(corregge, RIPRESA);
    expect(r.code !== 0 || r.riverifica[0] === true, `uscita ${r.code}, riverifica ${JSON.stringify(r.riverifica)}\n${r.testo}`).toBe(true);
  });
}
test('r1 corretto davvero nel clone del server, la consegna non chiede un\'altra verifica', async () => {
  const r = await consegna((s) => { scrivi(s, 'functions/saldo.js', 'module.exports = 2;\n'); commit(s, 'corretto'); });
  expect(r.code, r.testo).toBe(0);
  expect(r.riverifica).toEqual([false]);
});
