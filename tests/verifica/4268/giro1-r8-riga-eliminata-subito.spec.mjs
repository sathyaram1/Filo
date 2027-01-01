// #4268 giro 1, r8: quando solo una parte degli installatori si elimina per sempre, il riquadro dice quali.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computer, controlla, messaggio } from './computer.mjs';

test('r8 le righe eliminate per sempre si distinguono da quelle che si rimettono', async ({ app }) => {
  const nomi = ['Blender', 'Gimp', 'Krita'];
  await computer(app, {
    liberi: 20, cache: 0, avvii: [], programmi: nomi.map((nome) => ({ nome, versione: '4.0' })),
    installatori: nomi.map((n, i) => ({ file: `${n}-setup.exe`, prodotto: n, versione: '4.0', peso: 12 - i })),
  });
  const casa = await home(app);
  await controlla(app);
  const p = messaggio(casa, 'proposta');
  await p.locator('.filo-spiega').click();
  const righe = casa.locator('.filo-spiega-riquadro .dash-salute-riga');
  await expect(righe).toHaveCount(3);
  const stato = await app.evaluate(async () => (await globalThis.SN_SALUTE_MAIN.inBreve()).piano.stato);
  expect(stato).toBe('proposta');
  const testi = (await righe.allInnerTexts()).map((t, i) => t.replace(nomi[i], '').replace(/[\d,]+ GB/, '').replace('-setup.exe', '').trim());
  expect(new Set(testi).size, 'una si elimina, due si rimettono').toBeGreaterThan(1);
});
