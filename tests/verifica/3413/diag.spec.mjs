import { test } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp, aspettaFinestraDelleSchede, ROOT, argomentiScala } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

test('diag performance nel main', async () => {
  test.setTimeout(260_000);
  for (let i = 0; i < 25; i += 1) {
    const userData = cartellaTemporanea('filo-diag-');
    const app = await electron.launch({
      args: [...(argomentiScala || []), '.'], cwd: ROOT || join(import.meta.dirname, '../../..'),
      env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
    });
    await aspettaFinestraDelleSchede(app);
    const r = await app.evaluate(async () => {
      const visti = [];
      const t0 = Date.now();
      const g = Object.getOwnPropertyDescriptor(globalThis, 'performance');
      while (Date.now() - t0 < 1500) {
        const v = typeof performance;
        if (visti.at(-1)?.v !== v) visti.push({ v, a: Date.now() - t0 });
        // eslint-disable-next-line no-await-in-loop
        await new Promise((x) => setTimeout(x, 5));
      }
      return { visti, desc: g ? Object.keys(g).map((k) => `${k}:${typeof g[k]}`).join() : 'assente' };
    }).catch((e) => String(e.message).slice(0, 200));
    console.log(i, JSON.stringify(r));
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
