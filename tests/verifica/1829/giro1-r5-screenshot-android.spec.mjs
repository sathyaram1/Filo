// Verifica #1829 giro 1: gli screenshot dei telefoni Samsung (nome dell'app con gli spazi) e Xiaomi (data coi
// trattini e nome del pacchetto) sono nomi che non dicono niente, come quelli di Chrome.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

test('r5 gli screenshot di Samsung e Xiaomi col nome dell\'app in coda sono riconosciuti come nomi di serie', () => {
  require(join(process.cwd(), 'src', 'shared', 'nomiFile.js'));
  const N = globalThis.SN_NOMI_FILE;
  for (const nome of [
    'Screenshot_20260301-101233_Samsung Internet.jpg',
    'Screenshot_20260301-101233_Google Play Store.jpg',
    'Screenshot_2026-03-01-10-12-33-123_com.android.chrome.jpg',
  ]) expect(N.nomeSenzaSenso(nome), nome).toBe(true);
  expect(N.nomeSenzaSenso('Contratto affitto 2026.pdf')).toBe(false);
});
