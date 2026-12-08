// Verifica #600.4, giro 1, rilievo 1: i punti che applicano il verdetto della porta delle uscite attraverso le funzioni
// che la porta esporta (collegamenti della risposta in chat, icona di un suggerimento) toccati da soli non lanciano
// le prove dei verdetti dei collegamenti.
import { test, expect } from './../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { specsForChangedFiles } from '../../../scripts/finish-local.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../..');
const tracciati = () => execFileSync('git', ['ls-files', 'tests'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter((f) => f.endsWith('.spec.mjs'));

test('r1 il punto che fa chiedere l\'OK ai collegamenti della risposta in chat, toccato da solo, lancia le prove dei verdetti', () => {
  const out = specsForChangedFiles(['src/main/services/turnoChat.js'], tracciati());
  expect(out).toContain('tests/uscite-verdetti');
});

test('r1 il punto che decide se l\'icona di un suggerimento contatta il sito, toccato da solo, lancia le prove dei verdetti', () => {
  const out = specsForChangedFiles(['src/main/services/handlers/tabs.js'], tracciati());
  expect(out).toContain('tests/uscite-verdetti');
});
