// Verifica #600.3, giro 1: il verdetto della porta delle uscite (chiusura a guasto, collegamento senza verdetto che
// chiede l'OK al clic) è una parte del freno sui collegamenti, ma toccato da solo non lancia le prove nell'app che lo
// esercitano (tests/uscite-verdetti): il nome del file è quello della prova al contrario.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(process.cwd());
const tracked = execFileSync('git', ['ls-files', 'tests/*.spec.mjs'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter(Boolean);

test('r1 un ramo che cambia solo il verdetto della porta delle uscite lancia le prove dei verdetti nell\'app', async () => {
  const { specsForChangedFiles } = await import(pathToFileURL(join(ROOT, 'scripts', 'finish-local.mjs')).href);
  const file = 'src/main/services/verdettiUscite.js';
  const sorgente = readFileSync(join(ROOT, file), 'utf8');
  expect(sorgente, 'il file decide se un collegamento chiede l\'OK').toMatch(/chiede l'OK al clic/);
  expect(readFileSync(join(ROOT, 'tests', 'uscite-verdetti.spec.mjs'), 'utf8')).toMatch(/porta guasta|senza verdetto/);
  expect(specsForChangedFiles([file], tracked)).toContain('tests/uscite-verdetti');
});
