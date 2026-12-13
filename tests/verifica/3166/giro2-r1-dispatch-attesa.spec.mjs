// Verifica #3166, giro 2: il ritiro del lavoro con cui parte ogni worker (dispatch), fermato dal tetto di chiamate del
// biglietto, dice numero e attesa del server come il comando «work». Server finto, casa usa-e-getta come presaRifiutataDispatch.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const REPO = resolve(process.cwd());
const DETTAGLIO = 'oltre 30 chiamate al minuto con questo biglietto: riprova fra 42 s';

const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a],
  { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function casa(base) {
  const origin = resolve(base, 'origin.git');
  const c = resolve(base, 'casa');
  mkdirSync(c, { recursive: true });
  git(base, 'init', '-q', '--bare', '-b', 'main', origin);
  git(c, 'init', '-q', '-b', 'main');
  cpSync(resolve(REPO, 'routines', 'roles'), resolve(c, 'routines', 'roles'), { recursive: true });
  writeFileSync(resolve(c, '.gitignore'),
    '.claude/routine-ticket.json\n.claude/routine-beat.json\n.claude/routine-state/\n.claude/branch-expect.json\n.claude/routine-role.json\n', 'utf8');
  writeFileSync(resolve(c, 'segnaposto.txt'), 'x\n', 'utf8');
  git(c, 'add', '-A');
  git(c, 'commit', '-qm', 'segnaposto');
  git(c, 'remote', 'add', 'origin', origin);
  git(c, 'push', '-q', '-u', 'origin', 'main');
  return c;
}

test('r1 dispatch fermato dal tetto del biglietto dice il numero e fra quanto riprovare', async () => {
  test.setTimeout(120_000);
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('config')) return res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      if (req.url.endsWith('/routineWork')) {
        res.statusCode = 429;
        return res.end(JSON.stringify({ ok: false, reason: 'rate_limited', detail: DETTAGLIO, riprovaFraMs: 42000 }));
      }
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const base = cartellaTemporanea('filo-dispatch-3166-');
  try {
    const c = casa(base);
    const port = srv.address().port;
    const r = await new Promise((risolvi) => {
      const p = spawn(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--ticket', 'biglietto-di-prova'], {
        cwd: c,
        env: {
          ...process.env,
          FILO_ROUTINE_API: `http://127.0.0.1:${port}`,
          FILO_ROUTINE_CONFIG_URL: `http://127.0.0.1:${port}/config`,
          FILO_REPO_ROOT: c, FILO_TOOLS_ROOT: c,
          FILO_DISPATCH_STATE_DIR: resolve(base, 'stato'),
          FILO_ROUTINES_ENABLED: '1', FILO_FEEDBACK_PRIVKEY: '', FILO_NO_BEAT: '1',
        },
      });
      let testo = '';
      p.stdout.on('data', (x) => { testo += x; });
      p.stderr.on('data', (x) => { testo += x; });
      p.on('close', (code) => risolvi({ code, testo }));
    });
    expect(r.testo).toMatch(/il canale non consegna il lavoro \(rate_limited/);
    expect(r.testo).toContain('riprova fra 42 s');
  } finally {
    srv.close();
    togliCartella(base);
  }
});
