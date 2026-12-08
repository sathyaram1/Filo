// Verifica #1877.2 giro 1 — la suoneria di serie nuova a chi usa già Filo, provata con un avvio vero e il filo vero.
import { test, expect } from '@playwright/test';
import { chiudiApp, argomentiScala } from '../../fixtures/electron.mjs';
import { _electron as electron } from '@playwright/test';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

function lancia(userData) {
  return electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
}
const suoneria = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).timerRingtone);
const chiedi = (app, chiave, valore) => app.evaluate((_e, a) =>
  globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: a.chiave, valore: a.valore }), { chiave, valore });

// Come lo lascia la versione di prima: lo storage col segno tolto.
function comePrima(userData, ritocca) {
  const f = join(userData, 'storage.json');
  const d = JSON.parse(readFileSync(f, 'utf8'));
  delete d.sn_suoneria_di_serie_migrated;
  ritocca(d);
  writeFileSync(f, JSON.stringify(d));
}

test('chi ha usato Filo senza scegliere la suoneria trova il Campanello; chi ha scelto Standard in chat la tiene', async () => {
  test.setTimeout(120_000);
  const senza = cartellaTemporanea('filo-test-');
  const scelta = cartellaTemporanea('filo-test-');
  try {
    // Uso normale senza toccare la suoneria: cambia il tema dalla chat.
    let app = await lancia(senza);
    await chiedi(app, 'tema', 'scuro');
    await chiudiApp(app);
    comePrima(senza, (d) => { d.settings = { ...d.settings, timerRingtone: 'default' }; });
    app = await lancia(senza);
    expect(await suoneria(app), 'mai scelta: arriva il Campanello').toBe('bell');
    await chiudiApp(app);

    // Sceglie Standard dalla chat partendo da un'altra.
    app = await lancia(scelta);
    const r1 = await chiedi(app, 'suoneria', 'carillon');
    const r2 = await chiedi(app, 'suoneria', 'standard');
    expect(await suoneria(app), JSON.stringify([r1, r2])).toBe('default');
    await new Promise((r) => setTimeout(r, 1500));
    await chiudiApp(app);
    comePrima(scelta, () => {});
    app = await lancia(scelta);
    expect(await suoneria(app), 'scelta a mano: resta Standard').toBe('default');
    await chiudiApp(app);
  } finally {
    for (const d of [senza, scelta]) { try { rmSync(d, { recursive: true, force: true }); } catch (_) {} }
  }
});
