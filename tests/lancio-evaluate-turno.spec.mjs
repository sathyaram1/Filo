// La regola di fixture-evaluate-contesto.spec.mjs per le prove che aprono Filo da sé (#3009): da electron.launch della
// porta comune e dall'ispettore di filoSenzaPlaywright una chiamata fatta mentre il main lavora aspetta il suo turno.
import { test, expect } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { apriFiloSenzaPlaywright } from './helpers/filoSenzaPlaywright.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { caricaModuloLento, exportsDelModulo } from './helpers/mainOccupato.mjs';

const APP_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

async function apriDaSe(t) {
  const userData = cartellaTemporanea('filo-turno-');
  const app = await electron.launch({
    args: [...argomentiScala, '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  t.chiudi = async () => { await chiudiApp(app); togliCartella(userData); };
  await expect.poll(() => app.evaluate(() => typeof globalThis.__filoStorage?.runIncognito)).toBe('function');
  return app;
}

test.describe('Filo aperto da electron.launch della porta comune', () => {
  const t = {};
  test.afterEach(async () => { await t.chiudi?.(); t.chiudi = null; });

  test('una chiamata fatta mentre il main carica un modulo trova il modulo intero', async () => {
    const app = await apriDaSe(t);
    const file = await caricaModuloLento(app, 1500);
    await new Promise((r) => setTimeout(r, 300));
    expect(await exportsDelModulo(app, file)).toBe('function');
  });

  test('una lettura fatta mentre il main lavora per la finestra incognito legge il lato normale', async () => {
    const app = await apriDaSe(t);
    await app.evaluate((_e, durata) => {
      setTimeout(() => globalThis.__filoStorage.runIncognito(() => {
        const fine = Date.now() + durata;
        while (Date.now() < fine) { /* occupato */ }
      }), 50);
    }, 1500);
    await new Promise((r) => setTimeout(r, 300));
    expect(await app.evaluate(() => globalThis.__filoStorage.inIncognito())).toBe(false);
  });
});

test('con Filo guidato dall\'ispettore senza Playwright una chiamata trova il modulo intero', async () => {
  const filo = await apriFiloSenzaPlaywright();
  try {
    const file = await caricaModuloLento(filo, 1500);
    await new Promise((r) => setTimeout(r, 300));
    expect(await exportsDelModulo(filo, file)).toBe('function');
  } finally {
    await filo.chiudi();
  }
});
