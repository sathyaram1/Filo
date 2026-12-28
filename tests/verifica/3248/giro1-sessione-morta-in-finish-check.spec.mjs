// #3248 giro 1: la sessione muore mentre finish:check è negli spec. Una corsa vera (segno nella cartella git, reporter
// degli spec) e il battito vero davanti a un server finto: al server arrivano la fase, lo spec e l'ordine delle uscite.
import { test, expect } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const FASE = 'Spec delle aree toccate (14) — lotto 2/7, 2 spec';
const CON_SEGNALI = process.platform === 'win32';

const CORSA = (repo, casa) => `
import { apriCorsa } from ${JSON.stringify(pathToFileURL(join(repo, 'scripts/lib/corsa-controlli.mjs')).href)};
import { accanto, FILE_IN_CORSO } from ${JSON.stringify(pathToFileURL(join(repo, 'scripts/lib/campione-memoria.mjs')).href)};
import SpecVerdi from ${JSON.stringify(pathToFileURL(join(repo, 'scripts/lib/reporter-spec-verdi.mjs')).href)};
const corsa = apriCorsa(${JSON.stringify(casa)}, { memoria: () => ({}) });
corsa.fase(${JSON.stringify(FASE)});
process.env.FILO_SPEC_IN_CORSO_FILE = accanto(corsa.file, FILE_IN_CORSO);
process.env.FILO_SPEC_VERDI_RADICE = ${JSON.stringify(casa)};
const t = { id: 'a', location: { file: ${JSON.stringify(join(casa, 'tests', 'manage-automazioni.spec.mjs'))} } };
const r = new SpecVerdi();
r.onBegin({}, { allTests: () => [t] });
r.onTestBegin(t);
console.log('pronta');
setInterval(() => {}, 1000);
`;

async function serverCheRegistra() {
  const corpi = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.url.endsWith('/routineHeartbeat')) corpi.push(JSON.parse(body || '{}'));
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ ok: true, expiresAt: Date.now() + 60 * 60 * 1000 }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { srv, corpi, port: srv.address().port };
}

const uscito = (p) => new Promise((r) => { if (p.exitCode !== null || p.signalCode !== null) r(p.exitCode); else p.on('exit', (c) => r(c)); });

test('la sessione muore durante gli spec di finish:check: il server sa la fase, lo spec e chi è uscito per primo', async () => {
  test.skip(CON_SEGNALI, 'su Windows SIGTERM ferma il processo senza consegnarglielo');
  test.setTimeout(90000);
  const casa = cartellaTemporanea('filo-ver-3248-');
  const attrezzi = cartellaTemporanea('filo-ver-3248-attrezzi-');
  const git = (...a) => execFileSync('git', ['-C', casa, '-c', 'user.email=v@x', '-c', 'user.name=v', ...a], { stdio: 'pipe' });
  git('init', '-q', '-b', 'worker/x');
  git('commit', '-q', '--allow-empty', '-m', 'base');
  mkdirSync(join(casa, '.claude'), { recursive: true });
  const script = join(attrezzi, 'finish-local.mjs');
  writeFileSync(script, CORSA(REPO, casa));
  const { srv, corpi, port } = await serverCheRegistra();
  const finish = spawn(process.execPath, [script], { cwd: casa, stdio: ['ignore', 'pipe', 'inherit'] });
  const claude = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  let battito = null;
  try {
    await new Promise((r) => finish.stdout.on('data', (d) => { if (String(d).includes('pronta')) r(); }));
    battito = spawn(process.execPath, [join(REPO, 'scripts', 'routine-channel.mjs'), 'heartbeat', '--loop'], {
      cwd: casa, stdio: 'ignore',
      env: {
        ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_ROUTINE_TICKET: 'b-ver-3248',
        CLAUDE_PID: String(claude.pid), CLAUDE_CODE_SESSION_ID: '', FILO_USCITA_OGNI_MS: '100',
      },
    });

    await expect.poll(() => corpi.find((c) => c.finishCheck), { timeout: 30000 }).toBeTruthy();
    const conFase = corpi.find((c) => c.finishCheck).finishCheck;
    expect(conFase.fase).toBe(FASE);
    expect(conFase.spec).toBe('tests/manage-automazioni');
    expect(conFase.viva).toBe(true);
    expect(typeof conFase.specDaMs).toBe('number');

    claude.kill('SIGKILL');
    await expect.poll(() => corpi.some((c) => c.uscita && c.uscita.eventi.some((e) => e.chi === 'claude')), { timeout: 30000 }).toBe(true);
    finish.kill('SIGKILL');
    await expect.poll(() => corpi.some((c) => c.uscita && c.uscita.eventi.some((e) => e.chi === 'finish-check')), { timeout: 30000 }).toBe(true);

    battito.kill('SIGTERM');
    expect(await uscito(battito)).toBe(143);
    const commiato = corpi[corpi.length - 1];
    expect(commiato.soloUscita).toBe(true);
    expect(commiato.uscita.eventi.map((e) => [e.chi, e.segnale])).toEqual([['claude', undefined], ['finish-check', undefined], ['battito', 'SIGTERM']]);
    // L'ultimo battito vero prima del commiato dice ancora la fase, col processo della corsa ormai fermo.
    const ultimoVero = [...corpi].reverse().find((c) => !c.soloUscita && c.finishCheck);
    expect(ultimoVero.finishCheck.fase).toBe(FASE);
  } finally {
    for (const p of [battito, finish, claude]) { try { p && p.kill('SIGKILL'); } catch (_) { /* già fermo */ } }
    srv.close();
    togliCartella(casa);
    togliCartella(attrezzi);
  }
});
