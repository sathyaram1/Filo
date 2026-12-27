import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

test('r8: la data dello scatto si legge come una data', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await A.modello(app, {});
  await openTab('filo://newtab/');
  const dir = A.cartella();
  writeFileSync(join(dir, 'gps.jpg'), Buffer.from(A.META.riscrivi(readFileSync(join(A.MARCHI, 'foto-gatto.jpg')), { gps: { lat: 45.4642, lon: 9.19 }, data: '2026:12:20 10:00:00' })));
  const p = await A.apriFoto(app, join(dir, 'gps.jpg'));
  await A.strumento(p, 'piu').click();
  await expect(p.getByText('Dati dello scatto')).toBeVisible();
  await expect(p.locator('body')).not.toContainText('2026:12:20');
});
