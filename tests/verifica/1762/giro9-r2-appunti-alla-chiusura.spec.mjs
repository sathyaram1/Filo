// Giro 9, rilievo 2 (#1762): una password copiata non resta negli appunti quando Filo si chiude prima del minuto.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi } from '../../helpers/cassaforte.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const SEGRETO = 'Gatto-Blu-47!';

test('r2 chiudere Filo entro il minuto svuota gli appunti dalla password copiata', async ({ app, openTab }) => {
  await riempi(app, { accessi: [{ origine: 'https://banca.example', utente: 'anna', password: SEGRETO }] });
  const page = await openTab('filo://password/password.html');
  await page.waitForSelector('body[data-pronto="1"]');
  await page.locator('.pw-riga', { hasText: 'banca.example' }).click();
  await page.getByTitle('Copia').click();
  await expect(page.locator('#flash')).toContainText('per un minuto');
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe(SEGRETO);

  // Chiusa l'app gli appunti non si leggono più da qui: si annota su un file chi li svuota o li riscrive.
  const file = join(cartellaTemporanea('filo-appunti-'), 'traccia.txt');
  await app.evaluate(({ clipboard, app: a }, f) => {
    const fs = process.getBuiltinModule('fs');
    for (const k of ['clear', 'writeText', 'write']) {
      const vera = clipboard[k].bind(clipboard);
      clipboard[k] = (...r) => { fs.appendFileSync(f, `${k}\n`); return vera(...r); };
    }
    a.on('will-quit', () => fs.appendFileSync(f, 'chiuso\n'));
  }, file);
  await app.close();
  const traccia = existsSync(file) ? readFileSync(file, 'utf8') : '';
  expect(traccia, 'Filo non si è chiuso da sé').toContain('chiuso');
  expect(traccia, 'la password è rimasta negli appunti dopo la chiusura').toMatch(/clear|write/);
});
