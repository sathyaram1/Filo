import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOTORE, motorePerAndroid } from '../../scripts/android-motore.mjs';

const RADICE = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('il telefono agisce nelle pagine con le stesse regole del PC', () => {
  const li = readFileSync(join(RADICE, MOTORE), 'utf8');
  assert.ok(li === motorePerAndroid(), 'il motore del PC è cambiato: node scripts/android-motore.mjs, e consegna anche il file che ne esce');
});
