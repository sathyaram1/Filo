// #1690.3 giro 1 — la password attaccata alla parola dopo non parte in nessuna richiesta del correttore: battuta o
// incollata, coi segni della segnalazione, nella casella a una riga chiesta col tasto destro. Le altre parole sì.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDelMenu } from '../../helpers/menuContestuale.mjs';
import { batti } from '../../helpers/tastiera.mjs';

const PAGINA = `<!doctype html><meta charset="utf-8"><body style="padding:20px;font:16px sans-serif"><main><p>Appunti di casa</p>
<textarea id="ta" lang="it" style="display:block;width:760px;height:140px;font:20px monospace"></textarea>
<div id="ce" contenteditable="true" lang="it" style="width:760px;min-height:90px;font:20px monospace;border:1px solid #999"></div>
<input id="riga" lang="it" style="width:700px;font:20px monospace">
</main></body>`;

async function apri(app, openTab, testServer) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true },
      correttore: { modelloErrori: true, ripetizioni: true, automatica: false },
    });
    globalThis.__partiti = [];
    const finto = async (req) => {
      globalThis.__partiti.push(JSON.stringify(req.messages));
      const rapido = String(req.messages[0].content).includes('Sei il controllo rapido');
      return { text: rapido ? 'NIENTE' : '[][][][nessuno]', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await testServer.openReady(openTab, PAGINA, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await expect.poll(() => nelMondoDelMenu(app, page, 'globalThis.SN_DIZIONARIO.sbagliata("gattinno")'), { timeout: 20_000 }).toBe(true);
  const partiti = async () => (await app.evaluate(() => globalThis.__partiti)).join('\n');
  return { page, partiti, azzera: () => app.evaluate(() => { globalThis.__partiti = []; }) };
}

for (const campo of ['#ta', '#ce']) {
  test(`la password battuta o incollata col segno attaccato non parte, le altre parole sbagliate sì (${campo})`, async ({ app, openTab, testServer }) => {
    const { page, partiti, azzera } = await apri(app, openTab, testServer);
    await page.locator(campo).click();
    let caso = 0;
    for (const segno of ['.', ',', ';', '!', '/']) for (const come of ['battuta', 'incollata']) {
      // Oscurate, due richieste uguali le serve la cache: ogni caso ha la sua parola.
      const luogo = ['casa', 'mare', 'monte', 'lago', 'porto', 'ponte', 'treno', 'scala', 'libro', 'campo'][caso++];
      const frase = `da ${luogo} sono stnaco. La password del wifi è gattinno${segno}ma non dirlo a nessuno. `;
      if (come === 'battuta') await batti(page, frase); else { await page.keyboard.insertText(frase); await batti(page, 'ok '); }
      await expect.poll(partiti, { timeout: 8000, message: `${segno} ${come}` }).toContain('wifi è [dato riservato]');
      // Giudicata una volta, la stessa parola non si richiede più.
      if (segno === '.' && come === 'battuta') await expect.poll(partiti, { timeout: 8000 }).toContain('[stnaco]');
      await page.waitForTimeout(700);
      expect(await partiti(), `${segno} ${come}`).not.toContain('gattinno');
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.press('Backspace');
      await page.waitForTimeout(300);
      await azzera();
    }
  });
}

test('nella casella a una riga il controllo chiesto col tasto destro sulla password non la porta', async ({ app, openTab, testServer }) => {
  const { page, partiti } = await apri(app, openTab, testServer);
  await page.locator('#riga').click();
  await batti(page, 'la password del wifi è gattinno.ma non dirlo a nessuno ');
  // 12 pixel a carattere: il clic cade su «gattinno», che comincia al carattere 23.
  await page.locator('#riga').click({ button: 'right', position: { x: 4 + 12 * 27, y: 12 } });
  await expect.poll(partiti, { timeout: 8000 }).toContain('[dato riservato]');
  await page.waitForTimeout(700);
  expect(await partiti()).not.toContain('gattinno');
});
