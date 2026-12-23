// #1690.1 giro 1 — la richiesta coi passi dell'utente: una parola sbagliata col punto attaccato a una parola corta è
// segnata subito, con le impostazioni di serie e la sola parte del modello spenta; gli indirizzi no; una password non esce.

import { test, expect } from '../../fixtures/electron.mjs';
import { segniDi } from '../../helpers/segniDelCorrettore.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:16px sans-serif"><main>
<p>Anna: ciao! ci vediamo martedì?</p>
<textarea id="ta" style="display:block;width:760px;height:140px;font:20px monospace"></textarea>
<div id="ce" contenteditable="true" style="width:760px;min-height:90px;font:20px monospace;border:1px solid #999"></div>
</main></body>`;

async function apri(app, openTab, testServer, modello) {
  await app.evaluate(async (_e, modello) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      correttore: { modelloErrori: modello },
    });
    globalThis.__partiti = [];
    const finto = async (req) => {
      globalThis.__partiti.push(req.messages.map((m) => String(m.content)).join('\n'));
      return { text: 'NIENTE', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  }, modello);
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("quseta")'), { timeout: 20_000 }).toBe(true);
  return page;
}
const segnate = (page) => segniDi(page, '.sn-spell-overlay .sn-errore').allTextContents();
async function svuota(page) {
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Backspace');
}

test('le frasi della segnalazione e le altre parole corte hanno il segno, col modello spento', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, false);
  for (const campo of ['#ta', '#ce']) {
    await page.locator(campo).click();
    for (const [frase, parola] of [
      ['sono stnaco.no grazie', 'stnaco'], ['ho fnito.ma poi', 'fnito'], ['ho fnito.la prossima volta', 'fnito'],
      ['sono arivato.il resto dopo', 'arivato'], ['ho mangaito.se vuoi vieni', 'mangaito'], ['sono stnaco.me ne vado', 'stnaco'],
      ['che bel lavroo.io vado', 'lavroo'], ['that is my freind.it was fun', 'freind'],
    ]) {
      await batti(page, frase);
      await expect.poll(() => segnate(page), { timeout: 3000, message: `${campo}: ${frase}` }).toEqual([parola]);
      await svuota(page);
    }
    await batti(page, 'ho comprato su amazon.it e letto ansa.it, poi il file fnito.txt e scrivi a mario.rossi@gmial.it ');
    await batti(page, 'ma sono stnaco.no grazie ');
    await expect.poll(() => segnate(page), { timeout: 3000 }).toEqual(['stnaco']);
    await svuota(page);
  }
});

test('una password attaccata dal punto non parte fra i candidati verso il modello', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, true);
  await page.locator('#ta').click();
  await batti(page, 'la password del wifi è gattinno.ma non dirlo a nessuno ');
  await expect.poll(() => app.evaluate(() => globalThis.__partiti.length), { timeout: 8000 }).toBeGreaterThan(0);
  await batti(page, 'e poi sono stnaco.no grazie ');
  await expect.poll(() => app.evaluate(() => globalThis.__partiti.join('\n').includes('stnaco')), { timeout: 8000 }).toBe(true);
  expect(await app.evaluate(() => globalThis.__partiti.join('\n'))).not.toContain('gattinno');
});

test('esplora: la virgola attaccata', async ({ app, openTab, testServer }) => {
  const page = await apri(app, openTab, testServer, true);
  await page.locator('#ta').click();
  await batti(page, 'la password del wifi è gattinno,ma non dirlo a nessuno ');
  await batti(page, 'e poi sono stnaco grazie ');
  await expect.poll(() => app.evaluate(() => globalThis.__partiti.join('\n').includes('stnaco')), { timeout: 8000 }).toBe(true);
  const t = await app.evaluate(() => globalThis.__partiti.join('\n'));
  console.log('ESPLORA virgola', JSON.stringify(t.split('\n').filter((r) => /gattinno|riservato\]/.test(r) && r.length < 200)));
});
