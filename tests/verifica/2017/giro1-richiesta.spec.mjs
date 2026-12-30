// Verifica #2017 giro 1: il comando release vero, contro un server finto, come lo lanciano il worker, chi guida il giro
// (nel clone del worker) e la veglia. Un rilascio non andato si riconosce dal solo codice d'uscita.
import { test, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { senzaSessione } from '../../helpers/sessione.mjs';
import { ambientePerITest } from '../../../scripts/run-unit-tests.mjs';
import { pinTools } from '../../../scripts/lib/tools-pin.mjs';
import { accendi } from '../../../scripts/lib/worker-nel-clone.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const B = 'Biglietto_di_prova_verifica_2017_xyzABCDEFG';
const SID = 'sessione-verifica-2017';
const MIN = 60000;
const ambiente = () => senzaSessione(ambientePerITest(process.env));
const git = (cwd, args, env = {}) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...ambiente(), ...env } }).trim();

async function server(rilascio) {
  const ricevute = [];
  const srv = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      ricevute.push(req.url);
      let r = { status: 200, testo: JSON.stringify({ ok: true }) };
      if (req.url.endsWith('/routineWork')) r.testo = JSON.stringify({ ok: true, role: 'fixer', id: 'fid', num: '#1182', branch: 'worker/x', payload: { role: 'fixer', feedback: { name: 'x', text: 'y', num: '#1182' }, loopCount: 1 } });
      else if (req.url.includes('config')) r.testo = JSON.stringify({ fields: { enabled: { booleanValue: true } } });
      else if (req.url.endsWith('/routineRelease')) r = rilascio;
      res.statusCode = r.status;
      res.end(r.testo);
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { srv, port: srv.address().port, rilasci: () => ricevute.filter((u) => u.endsWith('/routineRelease')).length };
}

function lancia(script, args, env, cwd = REPO) {
  return new Promise((ok) => {
    const p = spawn(process.execPath, [script, ...args], { cwd, env: { ...ambiente(), ...env } });
    let so = ''; let se = '';
    p.stdout.on('data', (c) => { so += c; });
    p.stderr.on('data', (c) => { se += c; });
    p.on('close', (code) => ok({ code, so, se }));
  });
}

function deposito() {
  const base = cartellaTemporanea('verifica-2017-');
  const origin = resolve(base, 'origin.git');
  const work = resolve(base, 'work');
  mkdirSync(origin); mkdirSync(resolve(work, '.claude'), { recursive: true });
  git(origin, ['init', '--bare', '-q', '--initial-branch=main']);
  git(work, ['init', '-q', '--initial-branch=main']);
  git(work, ['config', 'user.email', 't@t']); git(work, ['config', 'user.name', 't']);
  git(work, ['remote', 'add', 'origin', origin]);
  writeFileSync(resolve(work, '.gitignore'), '.claude/\nnode_modules/\n');
  writeFileSync(resolve(work, 'a.txt'), 'a\n');
  git(work, ['add', '-A']);
  const allora = new Date(Date.now() - 40 * MIN).toISOString();
  git(work, ['commit', '-q', '-m', 'a'], { GIT_COMMITTER_DATE: allora, GIT_AUTHOR_DATE: allora });
  git(work, ['push', '-q', 'origin', 'main', 'main:worker/x']);
  return { base, origin, work, allora };
}

const no = (status, corpo) => ({ status, testo: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) });
const CANALE = join(REPO, 'scripts', 'routine-channel.mjs');

test('worker, comando intero (spinta e rapporto): 0 solo se rilasciato, 4 sul no, 3 col canale giù', async () => {
  test.setTimeout(240000);
  const casi = [
    [no(200, { ok: true }), 0],
    [no(401, { ok: false, reason: 'dead_ticket' }), 4],
    [no(409, { ok: false, reason: 'wrong_state' }), 4],
    [no(400, { ok: false, reason: 'report_malformed', detail: 'campo x' }), 4],
    [no(200, { ok: false, reason: 'no_lock' }), 4],
    [no(500, { ok: false, reason: 'server_error' }), 3],
    [no(200, '<html>manutenzione</html>'), 3],
  ];
  for (const [risposta, atteso] of casi) {
    const { work } = deposito();
    git(work, ['checkout', '-q', '-b', 'worker/y']);
    writeFileSync(resolve(work, 'lavoro.txt'), 'x\n');
    const s = await server(risposta);
    const r = await lancia(CANALE, ['release', B, '--role', 'fixer'], { FILO_ROUTINE_API: `http://127.0.0.1:${s.port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1' });
    s.srv.close();
    const dove = `${risposta.status} ${risposta.testo}\n${r.so}\n${r.se}`;
    expect(s.rilasci(), dove).toBeGreaterThan(0);
    expect(r.code, dove).toBe(atteso);
    expect(/OK: biglietto rilasciato/.test(r.so), dove).toBe(atteso === 0);
    if (atteso) expect(r.se, dove).toMatch(atteso === 4 ? /RIFIUTATO dal server/ : /guasto: il canale non ha risposto/);
  }
});

test('nessuno in ascolto: 3, e il lavoro è comunque arrivato su origin', async () => {
  test.setTimeout(60000);
  const { work, origin } = deposito();
  git(work, ['checkout', '-q', '-b', 'worker/y']);
  writeFileSync(resolve(work, 'lavoro.txt'), 'x\n');
  const s = await server(no(200, { ok: true }));
  await new Promise((ok) => s.srv.close(ok));
  const r = await lancia(CANALE, ['release', B, '--role', 'fixer', '--guasto', 'guasto: rete x: y'], { FILO_ROUTINE_API: `http://127.0.0.1:${s.port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1' });
  expect(r.code, r.so + r.se).toBe(3);
  expect(git(origin, ['ls-tree', '--name-only', 'worker/y'])).toContain('lavoro.txt');
});

test('chi guida il giro, sul worker nel suo clone: il 4 del server arriva fino a lui', async () => {
  test.setTimeout(180000);
  const { base, work } = deposito();
  writeFileSync(resolve(work, 'package.json'), '{"name":"prova","version":"1.0.0","private":true}\n');
  writeFileSync(resolve(work, 'package-lock.json'), '{"name":"prova","version":"1.0.0","lockfileVersion":3,"requires":true,"packages":{"":{"name":"prova","version":"1.0.0"}}}\n');
  git(work, ['add', '-A']); git(work, ['commit', '-qm', 'npm']); git(work, ['push', '-q', 'origin', 'main', 'main:worker/x']);
  mkdirSync(resolve(work, 'node_modules'));
  writeFileSync(resolve(work, 'node_modules', '.package-lock.json'), '{}\n');
  const strumenti = resolve(base, 'strumenti');
  expect(pinTools(work, { dest: strumenti, da: REPO }).ok).toBe(true);
  expect(accendi(strumenti).ok).toBe(true);
  const s = await server(no(403, { ok: false, reason: 'not_yours' }));
  const url = `http://127.0.0.1:${s.port}`;
  const env = { FILO_ROUTINE: '1', FILO_ROUTINE_API: url, FILO_ROUTINE_CONFIG_URL: `${url}/config`, FILO_ROUTINES_ENABLED: '1', FILO_FEEDBACK_PRIVKEY: '', FILO_NO_BEAT: '1',
    FILO_TOOLS_DIR: strumenti, FILO_CLONI_DIR: resolve(base, 'lavori'), FILO_DISPATCH_STATE_DIR: resolve(base, 'stato'), FILO_REPO_ROOT: '', FILO_TOOLS_ROOT: '', FILO_ROUTINE_TICKET: '' };
  const d = await lancia(resolve(strumenti, 'scripts', 'dispatch.mjs'), ['--ticket', B], env, work);
  expect(d.code, d.se).toBe(0);
  const r = await lancia(resolve(strumenti, 'scripts', 'routine-channel.mjs'), ['release', B, '--role', 'orchestrator', '--forza', '--senza-rapporto'], env, work);
  s.srv.close();
  expect(r.code, r.so + r.se).toBe(4);
  expect(r.so).toContain('rilascio non riuscito (not_yours)');
});

test('la veglia, sul no del server, dice ancora il motivo vero e chiude il giro', async () => {
  const { base, work, allora } = deposito();
  git(work, ['checkout', '-q', '-b', 'worker/z']);
  writeFileSync(resolve(work, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket: B, since: allora }));
  const conf = resolve(base, 'claude');
  const sub = join(conf, 'projects', '-home-user-Filo', SID, 'subagents');
  mkdirSync(sub, { recursive: true });
  const ora = new Date(Date.now() - 30 * MIN);
  const f = join(sub, 'agent-w1.jsonl');
  writeFileSync(f, `${JSON.stringify({ type: 'assistant', timestamp: ora.toISOString(), message: { content: [{ type: 'tool_use', id: 't', name: 'Bash', input: { command: 'git push' } }] } })}\n`);
  utimesSync(f, ora, ora);
  const s = await server(no(401, { ok: false, reason: 'dead_ticket' }));
  const r = await lancia(CANALE, ['veglia', B], { FILO_ROUTINE_API: `http://127.0.0.1:${s.port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1', CLAUDE_CONFIG_DIR: conf, CLAUDE_CODE_SESSION_ID: SID });
  s.srv.close();
  expect(r.code, r.so + r.se).toBe(3);
  expect(r.so).toContain('rilascio non riuscito (dead_ticket)');
  expect(JSON.parse(readFileSync(resolve(work, '.claude', 'routine-ticket.json'), 'utf8')).morto).toBeTruthy();
});
