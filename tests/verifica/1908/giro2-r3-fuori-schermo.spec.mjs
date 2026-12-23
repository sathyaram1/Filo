// Verifica #1908 giro 2: con la striscia delle letture e un elenco lungo il riquadro resta intero nella finestra: il titolo si
// legge e i due bottoni si raggiungono col mouse.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('r3 quaranta file da cancellare dopo una lettura: «Annulla» e «Cancella per sempre» stanno nella finestra', async ({ app }) => {
  const dir = cartellaInCasa('filo-ver1908-tanti-');
  const percorsi = Array.from({ length: 40 }, (_, i) => join(dir, `foto ${i}.jpg`));
  for (const p of percorsi) writeFileSync(p, 'x');
  const page = await home(app);
  const r = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ELIMINA_FILE', percorsi, per_sempre: true });
  expect(r.needsConfirm).toBe(3);
  r.riquadro.letture = ['la pagina mtggoldfish.com'];
  await page.evaluate((x) => { window.SN_CONFIRM_UI.confirmTyped({ riquadro: x }); }, r.riquadro);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible();
  const { annulla, alta } = await page.evaluate(() => ({
    annulla: window.SN_CONFIRM_UI._test.point('cancel'),
    alta: window.innerHeight,
  }));
  // Sotto il centro del bottone restano mezza altezza sua (circa 17) e il margine del riquadro (20): il fondo si deve vedere.
  expect(annulla.y + 36, `finestra alta ${alta}: il fondo del riquadro è tagliato`).toBeLessThanOrEqual(alta);
});
