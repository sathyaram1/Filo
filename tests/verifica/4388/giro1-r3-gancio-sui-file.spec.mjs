// #4388 giro 1, r3: un file del PC non conta più, quindi leggerne uno fuori dal progetto non avvia il controllo.

import { test, expect } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const GANCIO = path.resolve('.claude/hooks/letture-esterne.sh');

for (const [nome, tool_name, tool_input] of [
  ['Read', 'Read', { file_path: '/etc/hosts' }],
  ['Grep', 'Grep', { path: '/etc', output_mode: 'content', pattern: 'x' }],
]) {
  test(`r3: ${nome} di un file fuori dal progetto non avvia un processo per decidere niente`, () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'filo-4388-'));
    try {
      const segno = path.join(dir, 'partito');
      mkdirSync(path.join(dir, 'scripts'));
      writeFileSync(path.join(dir, 'scripts', 'biglietto.mjs'), `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(segno)}, 'x');`);
      const env = { ...process.env, CLAUDE_PROJECT_DIR: dir };
      delete env.FILO_ROUTINE;
      spawnSync('bash', [GANCIO], { input: JSON.stringify({ tool_name, tool_input }), env });
      expect(existsSync(segno)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
