// Verifica #3166, giro 2: la veglia che rilascia un worker fermo e si sente dire no dal tetto del biglietto riporta
// motivo, numero e attesa del server, non «uscita 0». Server finto in locale, clone e transcript finti come in vegliaWorker.
import { test, expect } from '@playwright/test';
import { execFile, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, utimesSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { senzaSessione } from '../../helpers/sessione.mjs';

const REPO = resolve(process.cwd());
const B = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';
const SID = 'sessione-del-giro-3166';
const MIN = 60 * 1000;
const DETTAGLIO = 'oltre 30 chiamate al minuto con questo biglietto: riprova fra 42 s';

function clone() {
  const base = cartellaTemporanea('filo-veglia-3166-');
  const origin = resolve(base, 'origin.git');
  const work = resolve(base, 'work');
  mkdirSync(origin); mkdirSync(resolve(work, '.claude'), { recursive: true });
  const g = (cwd, args, env = {}) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } }).trim();
  g(origin, ['init', '--bare', '-q', '--initial-branch=main']);
  g(work, ['init', '-q', '--initial-branch=main']);
  g(work, ['remote', 'add', 'origin', origin]);
  writeFileSync(resolve(work, '.gitignore'), '.claude/\n');
  writeFileSync(resolve(work, 'a.txt'), 'a\n');
  g(work, ['add', '-A']);
  const allora = new Date(Date.now() - 40 * MIN).toISOString();
  g(work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'a'], { GIT_COMMITTER_DATE: allora, GIT_AUTHOR_DATE: allora });
  g(work, ['push', '-q', 'origin', 'main']);
  g(work, ['checkout', '-q', '-b', 'worker/x-3166']);
  writeFileSync(resolve(work, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket: B, since: allora }));
  return work;
}

function claude() {
  const dir = cartellaTemporanea('filo-veglia-3166-claude-');
  const sub = join(dir, 'projects', '-home-user-Filo', SID, 'subagents');
  mkdirSync(sub, { recursive: true });
  const ora = Date.now() - 30 * MIN;
  const f = join(sub, 'agent-w1.jsonl');
  const riga = (o) => JSON.stringify(o);
  writeFileSync(f, [
    riga({ type: 'assistant', timestamp: new Date(ora).toISOString(), message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm run test:unit' } }] } }),
  ].join('\n') + '\n');
  utimesSync(f, new Date(ora), new Date(ora));
  return dir;
}

test('r1 la veglia, rilasciando oltre il tetto del biglietto, dice il motivo col numero e fra quanto riprovare', async () => {
  test.setTimeout(120_000);
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.includes('routineRelease')) {
        res.statusCode = 429;
        res.end(JSON.stringify({ ok: false, reason: 'rate_limited', detail: DETTAGLIO, riprovaFraMs: 42000 }));
      } else res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    const env = {
      ...senzaSessione(process.env), FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, FILO_REPO_ROOT: clone(),
      FILO_NO_BEAT: '1', CLAUDE_CONFIG_DIR: claude(), CLAUDE_CODE_SESSION_ID: SID,
    };
    const r = await new Promise((done) => {
      execFile(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), 'veglia', B], { env, timeout: 100_000 },
        (err, so, se) => done({ testo: `${so}\n${se}` }));
    });
    expect(r.testo).toMatch(/rilascio non riuscito \(rate_limited/);
    expect(r.testo).toContain('riprova fra 42 s');
  } finally { srv.close(); }
});
