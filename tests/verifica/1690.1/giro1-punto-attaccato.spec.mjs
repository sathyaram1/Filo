// #1690.1 giro 1 — la richiesta coi passi dell'utente: una parola sbagliata col punto attaccato a una parola corta è
// segnata subito, con le impostazioni di serie e la sola parte del modello spenta; gli indirizzi no.

import { test, expect } from '../../fixtures/electron.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:16px sans-serif"><main>
<textarea id="ta" style="display:block;width:760px;height:140px;font:20px monospace"></textarea>
<div id="ce" contenteditable="true" style="width:760px;min-height:90px;font:20px monospace;border:1px solid #999"></div>
</main></body>`;

test('le frasi della segnalazione e le altre parole corte hanno il segno, col modello spento', async ({ app, openTab, testServer }) => {
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ correttore: { modelloErrori: false } }));
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  const segnate = () => segniDi(page, '.sn-spell-overlay .sn-errore').allTextContents();
  const svuota = async () => { await page.keyboard.press('ControlOrMeta+A'); await page.keyboard.press('Backspace'); };
  for (const campo of ['#ta', '#ce']) {
    await page.locator(campo).click();
    for (const [frase, parola] of [
      ['sono stnaco.no grazie', 'stnaco'], ['ho fnito.ma poi', 'fnito'], ['ho fnito.la prossima volta', 'fnito'],
      ['sono arivato.il resto dopo', 'arivato'], ['ho mangaito.se vuoi vieni', 'mangaito'], ['sono stnaco.me ne vado', 'stnaco'],
      ['che bel lavroo.io vado', 'lavroo'], ['that is my freind.it was fun', 'freind'],
    ]) {
      await batti(page, frase);
      await expect.poll(segnate, { timeout: 3000, message: `${campo}: ${frase}` }).toEqual([parola]);
      await svuota();
    }
    await batti(page, 'ho comprato su amazon.it e letto ansa.it, poi il file fnito.txt e scrivi a mario.rossi@gmial.it ');
    await batti(page, 'ma sono stnaco.no grazie ');
    await expect.poll(segnate, { timeout: 3000 }).toEqual(['stnaco']);
    await svuota();
  }
});
