// Verifica #3012, giro 1: il nome composto del modulo al singolare non trova lo spec che lo nomina al plurale.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(process.cwd());
const tracked = execFileSync('git', ['ls-files', 'tests/*.spec.mjs'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter(Boolean);

test('r1 un modulo al singolare fa partire lo spec che porta il suo nome al plurale', async () => {
  const m = await import(pathToFileURL(join(ROOT, 'scripts', 'finish-local.mjs')).href);
  const attesi = {
    'src/main/services/chiamateModello.js': 'tests/chat-chiamate-modelli',
    'src/shared/tabColor.js': 'tests/tab-colors',
    'src/shared/deckImportExport.js': 'tests/audit-decks-import-header-count',
  };
  const mancanti = [];
  for (const [file, spec] of Object.entries(attesi)) {
    expect(tracked, `${spec} esiste`).toContain(`${spec}.spec.mjs`);
    if (!m.specsForChangedFiles([file], tracked).includes(spec)) mancanti.push(`${file} → ${spec}`);
  }
  expect(mancanti).toEqual([]);
});

test('il caso della segnalazione: il servizio dei riquadri rotti porta lo spec che lo prova', async () => {
  const m = await import(pathToFileURL(join(ROOT, 'scripts', 'finish-local.mjs')).href);
  for (const f of ['src/main/services/riquadriRotti.js', 'src/main/services/riquadriRottiRegole.js']) {
    expect(m.specsForChangedFiles([f], tracked)).toContain('tests/cookies-riquadro-rotto');
  }
});
