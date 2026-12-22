// Verifica #1829 giro 5: i nomi che i telefoni danno da soli ai video (registrazioni dello schermo, stabilizzati del
// Pixel) sono nomi di serie come VID_…; una registrazione con un nome scelto da qualcuno no.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/nomiFile.js');

for (const nome of [
  'Screen_Recording_20260301_101233_Chrome.mp4',
  'ScreenRecording_03-01-2026 10-12-33_1.MP4',
  'RPReplay_Final1772356353.MP4',
  'PXL_20260301_101233123.TS.mp4',
  'Screenrecorder-2026-03-01-10-12-33-123.mp4',
]) {
  test(`r3 «${nome}» è un nome che non dice niente`, () => {
    expect(globalThis.SN_NOMI_FILE.nomeSenzaSenso(nome)).toBe(true);
  });
}

test('una registrazione con un nome scelto da qualcuno resta', () => {
  const N = globalThis.SN_NOMI_FILE;
  expect(N.nomeSenzaSenso('Screen Recording lezione di fisica.mp4')).toBe(false);
  expect(N.nomeSenzaSenso('Video matrimonio Anna.mp4')).toBe(false);
});
