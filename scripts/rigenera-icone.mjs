#!/usr/bin/env node
// Riscrive le icone in assets/icons/ (icon-*.png e icon.ico) e in android/ dai due SVG del logo: si rilancia se il disegno cambia.
// Il disegno e le misure stanno in scripts/lib/icone-logo.mjs; tests/unit/iconeLogo.test.mjs dice se i file sono indietro.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DISEGNI, fileDelleIcone } from './lib/icone-logo.mjs';

const CARTELLA = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'icons');

const file = fileDelleIcone((disegno) => readFileSync(join(CARTELLA, DISEGNI[disegno]), 'utf8'));
for (const { nome, dati, misure } of file) {
  mkdirSync(dirname(join(CARTELLA, nome)), { recursive: true });
  writeFileSync(join(CARTELLA, nome), dati);
  console.log(`${nome}: ${misure.map((m) => m.lato).join(', ')} px, ${dati.length} byte`);
}
