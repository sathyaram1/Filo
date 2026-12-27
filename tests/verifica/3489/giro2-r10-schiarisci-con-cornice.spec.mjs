import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import * as A from './aiuti.mjs';

test('r10: una foto scura con la cornice, tagliati i bordi, propone «Schiarisci» come la stessa foto senza cornice', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await A.modello(app, {});
  await openTab('filo://newtab/');
  const dir = A.cartella();
  const scura = ['-brightness-contrast', '-45x-20'];
  execFileSync('convert', [join(A.MARCHI, 'foto-caffe.jpg'), ...scura, join(dir, 'senza.jpg')]);
  execFileSync('convert', [join(A.MARCHI, 'foto-caffe.jpg'), ...scura, '-bordercolor', 'white', '-border', '80', join(dir, 'cornice.jpg')]);
  const a = await A.apriFoto(app, join(dir, 'senza.jpg'));
  await expect(A.proposta(a, 'Schiarisci')).toBeVisible({ timeout: 8_000 });
  const b = await A.apriFoto(app, join(dir, 'cornice.jpg'));
  await A.proposta(b, 'Taglia i bordi').click();
  await b.mouse.move(60, 300);
  await expect(A.proposta(b, 'Schiarisci')).toBeVisible({ timeout: 8_000 });
});
