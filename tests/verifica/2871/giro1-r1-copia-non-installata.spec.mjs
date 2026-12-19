// #2871 giro 1, r1 — una copia di Filo non installata (sviluppo, cattura visiva da una cartella di lavoro) non deve
// scriversi all'avvio fra i programmi di Windows che aprono le pagine: prenderebbe il posto del Filo installato.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('r1 all\'avvio una copia non installata non si registra fra i programmi di Windows per le pagine', async () => {
  const env = process.env.NODE_ENV;
  const piattaforma = Object.getOwnPropertyDescriptor(process, 'platform');
  // NODE_ENV=test: il modulo mette in un elenco quello che avrebbe importato nel registro, senza toccare il sistema.
  process.env.NODE_ENV = 'test';
  Object.defineProperty(process, 'platform', { value: 'win32' });
  try {
    const A = require('../../../src/main/aperturaDalSistema.js');
    A.avvia();
    await new Promise((r) => setTimeout(r, 6500));
    expect(A.registro.map((r) => r.contenuto.split('\r\n').find((l) => l.includes('shell\\open\\command')))).toEqual([]);
  } finally {
    Object.defineProperty(process, 'platform', piattaforma);
    if (env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = env;
  }
});
