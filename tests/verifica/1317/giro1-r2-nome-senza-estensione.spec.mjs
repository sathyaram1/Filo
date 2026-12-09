// #1317 giro 1: un documento chiesto col nome che l'utente vede (estensione nascosta), quando il nome ha già un punto.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const D = require('../../../src/main/services/documentRead.js');

function cartellaCon(nome) {
  const dir = mkdtempSync(join(tmpdir(), 'filo-1317-r2-'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, nome), `contenuto di ${nome}`);
  return dir;
}

for (const [vero, chiesto] of [
  ['Verbale 12.03.2025.txt', 'Verbale 12.03.2025'],
  ['Preventivo v1.2.docx', 'Preventivo v1.2'],
  ['Fattura n.45.txt', 'Fattura n.45'],
  ['Preventivo.txt.txt', 'Preventivo.txt'],
]) {
  test(`r2 «${chiesto}» apre «${vero}», l'unico file della cartella con quel nome`, async () => {
    const dir = cartellaCon(vero);
    try {
      const r = await D.readDocument(join(dir, chiesto));
      expect(r.detail || '').toBe('');
      expect(r.name).toBe(vero);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}
