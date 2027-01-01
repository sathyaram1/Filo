import { createRequire } from 'node:module';
import { test, expect } from '../../fixtures/electron.mjs';
import { DISCO_JS } from './aiuto.mjs';

const { segreto } = createRequire(import.meta.url)(DISCO_JS);

test('r4: la chiave di BitLocker salvata da Windows in italiano, e i nomi abbreviati o con un errore', () => {
  const nomi = ['Chiave di ripristino di BitLocker 1A2B3C4D-1234-5678-9ABC-123456789ABC.TXT', 'pass.txt', 'accessi siti.xlsx', 'pasword.txt', 'pin.txt'];
  expect(nomi.filter((n) => !segreto(n))).toEqual([]);
});
