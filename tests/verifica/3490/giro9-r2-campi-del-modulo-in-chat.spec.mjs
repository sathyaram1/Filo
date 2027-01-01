import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { modulo } from '../../helpers/documentiFinti.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { lettoreDi } from './aiuti.mjs';

test('r2 — chi chiede del modulo che ha davanti riceve una risposta che conosce ciò che sta scritto nei campi', async ({ app }) => {
  test.setTimeout(60_000);
  await home(app);
  const file = join(cartellaTemporanea('verifica-3490-'), 'modulo.pdf');
  writeFileSync(file, modulo(6));
  await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url: u }, { confirmed: true, parole: `apri ${u}` }), file);
  const p = await lettoreDi(app, 'modulo.pdf');
  await p.locator('.annotationLayer input').nth(1).click();
  await p.keyboard.type('Mario Rossi');
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'web', arguments: JSON.stringify({ azione: 'leggi', url: p.url().split('#')[0] }) }] },
    { text: 'Letto.' },
  ]);
  await p.locator('#domanda').fill('manca qualche campo?');
  await p.keyboard.press('Enter');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(1);
  expect(JSON.stringify(await chiamateAlModello(app)).includes('Mario Rossi'), 'il modello vede il valore del campo').toBe(true);
});
