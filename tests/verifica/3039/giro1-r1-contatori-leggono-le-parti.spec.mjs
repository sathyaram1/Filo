// Verifica di #3039, giro 1, rilievo 1: la sentinella che cerca dove si misura l'attesa delle azioni legge
// src/main/tabs.js per percorso; dopo la divisione le misure delle schede stanno nei moduli di src/main/tabs/.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { sorgenteSchede } from '../../helpers/sorgenteSchede.mjs';

const ROOT = resolve(process.cwd());
const MISURA = /(?:azione|gesto\(win,|contata|conta)\(\s*'([a-z0-9-]+)'/g;

test('r1 la sentinella delle attese misurate vede le misure scritte nelle parti di tabs.js', () => {
  const nelleSchede = new Set([...sorgenteSchede().matchAll(MISURA)].map((m) => m[1]));
  expect(nelleSchede.size).toBeGreaterThan(0);
  const sentinella = readFileSync(join(ROOT, 'tests', 'unit', 'contatoriAgganci.test.mjs'), 'utf8');
  const riga = sentinella.split('\n').find((r) => /const main = \[/.test(r)) || '';
  // Legge tabs.js da solo (per nome, fra i file di src/main) e non le sue parti: le misure spostate non le vede.
  const soloIlFile = /'tabs\.js'/.test(riga) && !/sorgenteSchede|fileDelleSchede|percorsiDelleSchede/.test(sentinella);
  expect(soloIlFile, `la sentinella non vede: ${[...nelleSchede].join(', ')}`).toBe(false);
});
