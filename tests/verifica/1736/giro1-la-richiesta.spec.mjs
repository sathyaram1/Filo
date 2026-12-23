// La richiesta di #1736 rifatta da riga di comando: barra dei crediti (#1595) e passi di git senza permessi in più (#1647).

import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { ROOT, cloneDelServer, committa, git, lancia, nasci } from './aiuti.mjs';

test('la barra accesa nelle impostazioni del repo scrive la quota e stampa i numeri', () => {
  const casa = cartellaTemporanea('filo-1736-casa-');
  const { statusLine } = JSON.parse(readFileSync(join(ROOT, '.claude', 'settings.json'), 'utf8'));
  const input = JSON.stringify({ session_id: 's1', rate_limits: { five_hour: { used_percentage: 12.4, resets_at: 1798040000 }, seven_day: { used_percentage: 40, resets_at: 1798400000 } } });
  const out = execSync(statusLine.command, { cwd: ROOT, input, encoding: 'utf8', env: { ...process.env, HOME: casa, USERPROFILE: casa, FILO_ROUTINE_API: 'http://127.0.0.1:9' } });
  expect(out).toBe('5h 12% · 7g 40%\n');
  expect(JSON.parse(readFileSync(join(casa, '.claude', 'filo-quota.json'), 'utf8')).ultima.pct7d).toBe(40);
});

test('nel clone del server due tentativi di prima arrivano come un commit l\'uno, e la punta nuova è vuota', () => {
  const { app, clone } = cloneDelServer();
  for (const ramo of ['worker/primo', 'worker/secondo']) expect(lancia(app, 'porta-ramo', clone, ramo).code).toBe(0);
  expect(git(clone, 'rev-list', '--count', 'main..HEAD')).toBe('2');
  expect(existsSync(join(clone, 'altro.txt'))).toBe(true);
  expect(lancia(app, 'punta-nuova', clone).code).toBe(0);
  expect(git(clone, 'diff', '--name-only', 'HEAD~1', 'HEAD')).toBe('');
  expect(git(clone, 'status', '--porcelain')).toBe('');
});

test('i commit fatti in un altro worktree arrivano sul ramo del lavoro col nome e il contenuto giusti', () => {
  const app = nasci(cartellaTemporanea('filo-1736-app-'), 'app');
  committa(app, 'x.txt', 'x\n');
  git(app, 'checkout', '-q', '-b', 'worker/N-1');
  git(app, 'worktree', 'add', '-q', '-b', 'claude/altro', join(app, '..', 'wt'));
  const sha = ['perché è.txt', 'due.txt'].map((f) => committa(join(app, '..', 'wt'), f, `${f}\n`));
  const r = lancia(app, 'porta-commit', ...sha);
  expect(r.code, r.testo).toBe(0);
  expect(readFileSync(join(app, 'perché è.txt'), 'utf8')).toBe('perché è.txt\n');
  expect(git(app, 'rev-list', '--count', 'main..HEAD')).toBe('2');
});
