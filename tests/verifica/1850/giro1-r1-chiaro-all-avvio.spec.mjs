// #1850 giro 1 — un registro dei segreti letti in chiaro, lasciato da una versione di prima, non resta sul disco dopo
// l'avvio: senza portachiavi (il contenitore non ne ha) si carica in memoria e il file si cancella, anche se l'utente
// dopo l'avvio non scrive niente e non usa la chat.

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { existsSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CODICE = '482913';

test('r1 il registro in chiaro di prima sparisce dal disco poco dopo l’avvio, senza che l’utente faccia niente', async () => {
  test.setTimeout(60_000);
  const userData = cartellaTemporanea('filo-1850-');
  const file = join(userData, 'segreti-letti.bin');
  writeFileSync(file, JSON.stringify([{ valore: CODICE, regola: 'codice', fonte: "dall'output di un comando", lotto: 1, at: Date.now() - 60_000 }]));
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'),
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  try {
    await primaFinestra(app);
    const portachiavi = await app.evaluate(({ safeStorage }) => {
      try { return { c: safeStorage.isEncryptionAvailable(), b: safeStorage.getSelectedStorageBackend?.() }; } catch (e) { return String(e); }
    });
    console.log('PORTACHIAVI nel contenitore:', JSON.stringify(portachiavi));
    if (process.env.SONDA_1850) {
      const letti = await app.evaluate(() => globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore));
      console.log('SONDA dopo la prima domanda:', JSON.stringify(letti), 'file c’è:', existsSync(file));
    }
    await expect.poll(() => existsSync(file), { timeout: 15_000, message: 'il file in chiaro è ancora sul disco dopo l’avvio' }).toBe(false);
  } finally {
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
