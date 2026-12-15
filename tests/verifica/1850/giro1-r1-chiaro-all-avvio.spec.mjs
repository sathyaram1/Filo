// #1850 giro 1 — un registro dei segreti letti leggibile da chiunque, lasciato da una versione di prima, non resta sul
// disco: né il file in chiaro (che oggi si toglie solo al primo uso del registro), né quello cifrato con la chiave fissa
// di Chromium su Linux senza portachiavi (`basic_text`, che vale quanto il chiaro e oggi resta lì per sempre).

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { existsSync, writeFileSync, rmSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CODICE = '482913';
const REGISTRO = JSON.stringify([{ valore: CODICE, regola: 'codice', fonte: "dall'output di un comando", lotto: 1, at: Date.now() - 60_000 }]);

async function avvia(userData, extra = []) {
  return electron.launch({
    args: [...argomentiScala, ...extra, '.'],
    cwd: resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'),
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
}

test('r1 il registro in chiaro di prima sparisce dal disco poco dopo l’avvio, senza che l’utente faccia niente', async () => {
  test.setTimeout(60_000);
  const userData = cartellaTemporanea('filo-1850-');
  const file = join(userData, 'segreti-letti.bin');
  writeFileSync(file, REGISTRO);
  const app = await avvia(userData);
  try {
    await primaFinestra(app);
    await expect.poll(() => existsSync(file), { timeout: 15_000, message: 'il file in chiaro è ancora sul disco dopo l’avvio' }).toBe(false);
    // Il codice del file migrato resta fra quelli che fermano un'uscita.
    expect(await app.evaluate(() => globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore))).toContain(CODICE);
  } finally {
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('r1 su Linux senza portachiavi il registro cifrato con la chiave fissa da una versione di prima non resta sul disco', async () => {
  test.setTimeout(60_000);
  const userData = cartellaTemporanea('filo-1850-');
  const file = join(userData, 'segreti-letti.bin');
  const app = await avvia(userData, ['--password-store=basic']);
  try {
    await primaFinestra(app);
    // La versione di prima, con `basic_text`, cifrava con la chiave scritta nel codice di Chromium.
    const { backend, cifrato } = await app.evaluate(({ safeStorage }, testo) => ({
      backend: process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : null,
      cifrato: safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(testo).toString('base64') : null,
    }), REGISTRO);
    test.skip(backend !== 'basic_text' || !cifrato, `serve Linux con la sola chiave fissa (qui: ${backend})`);
    writeFileSync(file, Buffer.from(cifrato, 'base64'));
    // Come all'avvio dopo l'aggiornamento: il registro si rilegge dal disco.
    const valori = await app.evaluate(() => { globalThis.SN_SEGRETI_LETTI.svuota(); return globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore); });
    expect(valori, 'il codice letto prima dell’aggiornamento non ferma più un’uscita').toContain(CODICE);
    await expect.poll(() => existsSync(file), { timeout: 5_000, message: 'il registro con la chiave fissa è ancora sul disco' }).toBe(false);
  } finally {
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
