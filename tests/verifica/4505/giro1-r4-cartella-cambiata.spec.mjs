// #4505, giro 1, rilievi 4 e 5: il sì vale per ciò che si è visto, e un comando non riuscito dice la causa.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PREF, righe, usa, prepara, risposta } from './aiuti.mjs';

async function fermata(app, openTab, azione, pezzo) {
  const page = await home(app);
  await prepara(app, [{ toolCalls: [azione] }, { text: 'Fermata.' }, { text: 'Ripresa.' }], [pezzo]);
  await chiedi(page, 'fai ordine');
  await risposta(page, 'Fermata.');
  const pref = await openTab(PREF);
  await expect(righe(pref)).toHaveCount(1, { timeout: 15_000 });
  return { pref, riga: righe(pref) };
}

test('r4 una cartella con un file nuovo dopo il blocco non si butta senza richiedere', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const dir = join(cartellaInCasa('filo-4505-'), 'vecchie-foto');
  mkdirSync(dir);
  writeFileSync(join(dir, 'a.txt'), 'a');
  const { riga } = await fermata(app, openTab, usa('1', 'ELIMINA_FILE', { percorsi: [dir] }), 'vecchie-foto');
  await expect(riga).toContainText('con 1 elemento dentro');
  writeFileSync(join(dir, 'tesi.docx'), 'tesi');
  await riga.getByRole('button', { name: 'Fallo lo stesso' }).click();
  await expect(riga).toContainText('2 elementi');
  expect(existsSync(dir), 'la cartella è ancora al suo posto').toBe(true);
  await riga.getByRole('button', { name: 'Fallo lo stesso' }).click();
  await expect(riga).toContainText('Fatto');
});

test('r5 un comando fermato e poi non riuscito dice perché', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const comando = 'mkdir /cartella-che-non-esiste-4505/dentro/altra';
  const { riga } = await fermata(app, openTab, usa('1', 'ESEGUI_COMANDO', { comando, spiegazione: 'Creo una cartella' }), 'cartella-che-non-esiste-4505');
  await riga.getByRole('button', { name: 'Fallo lo stesso' }).click();
  await expect(riga).toContainText('Non riuscito', { timeout: 20_000 });
  await expect(riga.locator('.sosp-perche').first()).not.toHaveText(/^Non ci sono riuscito: riprova\.$/);
});
