// Verifica #1829 giro 5: i nomi di serie in più parole restano nomi di serie anche coi trattini bassi o coi trattini al
// posto degli spazi, come li riscrivono molti siti e programmi che ricevono il file; «CamScanner_…» lo è già.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/nomiFile.js');

test('r1 «Adobe_Scan_1_mar_2026.pdf», «Genius_Scan_20260301.pdf», «New_Text_Document.txt» e simili non dicono niente', () => {
  const N = globalThis.SN_NOMI_FILE;
  expect(N.nomeSenzaSenso('CamScanner_03-01-2026_10.12.pdf')).toBe(true);
  for (const nome of ['Adobe_Scan_1_mar_2026.pdf', 'Adobe-Scan-1-mar-2026.pdf', 'Microsoft_Lens_20260301-101233.pdf',
    'Genius_Scan_20260301.pdf', 'Nuovo_documento_di_testo.txt', 'New_Text_Document.txt', 'Senza_nome.png']) {
    expect(N.nomeSenzaSenso(nome), nome).toBe(true);
  }
  expect(N.nomeSenzaSenso('Adobe_Scan_Bolletta_luce.pdf')).toBe(false);
  expect(N.nomeSenzaSenso('Contratto_affitto_2026.pdf')).toBe(false);
});
