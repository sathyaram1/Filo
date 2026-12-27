import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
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

test('r9: un peso massimo che non è un numero non resta scritto come se valesse', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await A.modello(app, {});
  await openTab('filo://newtab/');
  const dir = A.cartella();
  copyFileSync(join(A.MARCHI, 'foto-gatto.jpg'), join(dir, 'g.jpg'));
  const p = await A.apriFoto(app, join(dir, 'g.jpg'));
  await A.strumento(p, 'piu').click();
  const campo = p.locator('input[inputmode=decimal]').first();
  await campo.fill('due'); await p.keyboard.press('Enter'); await campo.blur(); await p.waitForTimeout(800);
  const detto = await p.locator('.sn-toast, .fc-avviso, [aria-invalid="true"]').count();
  expect((await campo.inputValue()) === '' || detto > 0).toBe(true);
});
