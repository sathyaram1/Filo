// Verifica #2945, giro 1: le prove che aprono Filo da sé (come le prove importanti) non passano dalla fixture, e la loro
// app.evaluate entra ancora a metà di un modulo che il main sta caricando.
import { test, expect, _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';
import { caricaModuloLento, exportsDelModulo } from '../../helpers/mainOccupato.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

test('r1 con Filo aperto dalla prova stessa una chiamata fatta mentre il main carica un modulo trova il modulo intero', async () => {
  const userData = cartellaTemporanea('filo-test-');
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_DOWNLOAD_DIR: join(userData, 'downloads'), FILO_STRATO_MENU: '0', NODE_ENV: 'test' },
  });
  try {
    await primaFinestra(app);
    const file = await caricaModuloLento(app, 1500);
    await new Promise((r) => setTimeout(r, 300));
    expect(await exportsDelModulo(app, file)).toBe('function');
  } finally {
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});
