// #4268 giro 2, r5: un installatore comparso fra la proposta e il sì, che nessuno ha giudicato, non si elimina per sempre.
import { test, expect } from '../../fixtures/electron.mjs';
import { utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio, SALUTE_DIR } from './computer.mjs';

test('r5 il sì due giorni dopo: l\'installatore nuovo resta o si può rimettere', async ({ app }) => {
  const pc = await computer(app, { cache: 0, avvii: [], installatori: [{ file: 'Blender-setup.exe', prodotto: 'Blender', versione: '4.1.0', peso: 2 }] });
  const casa = await home(app);
  expect(await controlla(app)).toBe('detto');
  const f = join(pc.dir, 'catasto-setup.exe');
  writeFileSync(f, 'x');
  utimesSync(f, new Date(Date.now() - 9e8), new Date(Date.now() - 9e8));
  await app.evaluate((_e, { dir, SALUTE_DIR, t }) => {
    const F = process.mainModule.require(`${SALUTE_DIR}/file.js`);
    const GB = 1024 ** 3;
    const programmi = [{ nome: 'Catasto', versione: '1.0' }, { nome: 'Blender', versione: '4.1.0' }];
    const letti = [{ file: 'catasto-setup.exe', prodotto: 'Catasto', versione: '1.0', descrizione: 'Setup' }, { file: 'Blender-setup.exe', prodotto: 'Blender', versione: '4.1.0', descrizione: 'Setup' }];
    globalThis.SN_SALUTE_MAIN.imposta({
      adesso: () => t, programmi: async () => programmi,
      leggi: async () => ({ quando: t, disco: { liberi: 3 * GB, totali: 476 * GB }, avvii: [], programmi, file: (await F.installatori(dir, letti, programmi)).map((v) => ({ ...v, vero: v.peso, peso: 3 * GB })) }),
    });
  }, { dir: pc.dir, SALUTE_DIR, t: Date.now() + 2 * 86400000 });
  const p = messaggio(casa, 'proposta').last();
  await p.getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(p).toContainText('Da allora qualcosa è cambiato');
  await p.getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(messaggio(casa, 'resoconto')).toBeVisible({ timeout: 20_000 });
  const tolti = await app.evaluate(async () => (await globalThis.SN_SALUTE_MAIN.tolti()).map((t) => t.nome));
  expect(pc.c('catasto-setup.exe') || tolti.includes('catasto-setup.exe')).toBe(true);
});
