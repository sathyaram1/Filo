// #1762, giro 2, rilievo 1: un dato messo da Filo in un campo non arriva al modello, nemmeno dopo che il sito cambia il
// campo o l'utente continua a scrivere lì.
import { test, expect } from '../../fixtures/electron.mjs';
import { riempi, righe, tasto } from '../../helpers/cassaforte.mjs';
import { nelMondoDiFilo } from '../../helpers/riquadri.mjs';

const INDIRIZZO = { nome: 'Anna', cognome: 'Rossi', via: 'Via Segretta 7', citta: 'Forlì', cap: '47121' };
const MODULO = `<!doctype html><html lang="it"><title>Consegna</title><body style="padding:20px"><form onsubmit="return false">
  <p><input id="n" autocomplete="name"></p><p><textarea id="v" autocomplete="street-address" rows="4" cols="50"></textarea></p></form>`;

async function scegli(app, page, id) {
  await page.click('body', { position: { x: 5, y: 5 } });
  await page.click(id);
  await expect.poll(async () => (await righe(app))?.testi?.length || 0, { timeout: 8000, message: id }).toBeGreaterThan(0);
  await tasto(app, 'Down');
  await expect.poll(async () => (await righe(app))?.evidenziata).toBe(0);
  await tasto(app, 'Return');
  await expect(page.locator(id)).not.toHaveValue('');
}

test('r1 il sito scambia il campo coperto con uno in chiaro: la lettura della scheda non porta la password riempita', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: 'gattone' }] });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Accedi</title><body style="padding:20px"><form onsubmit="return false">
   <p><input id="u" name="username"></p><p><input id="p" type="password" placeholder="Segreto"></p>
   <button type="button" id="o" onclick="const n=document.createElement('input');n.id='p2';n.placeholder='Segreto';n.value=p.value;p.replaceWith(n)">Mostra</button></form>`);
  await scegli(app, page, '#p');
  await page.click('#o');
  await expect(page.locator('#p2')).toHaveValue('gattone');
  const letta = JSON.stringify(await app.evaluate(async ({ webContents }) => {
    const M = process.getBuiltinModule('module');
    const m = M._cache[Object.keys(M._cache).find((x) => /services[\\/]motorePagina\.js$/.test(x))]?.exports || process.mainModule.require('./services/motorePagina');
    return m.leggi(webContents.getAllWebContents().find((w) => /^http:/.test(w.getURL())));
  }));
  expect(letta, 'la scheda è stata letta davvero').toContain('Mostra');
  expect(letta).not.toContain('gattone');
});

test('r1 si continua a scrivere sotto l’indirizzo riempito: il correttore non lo manda al modello', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await riempi(app, { indirizzi: [INDIRIZZO] });
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.SPELLCHECK_SEMANTIC]: 'deepseek-flash', [C.ACTIONS.SPELLCHECK_CONTEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
      featureFlags: { spellcheck: true, spellcheckContext: true }, correttore: { modelloErrori: true, automatica: true },
    });
    globalThis.__visti = [];
    const finto = async (a) => { globalThis.__visti.push(JSON.stringify(a.messages)); return { text: 'NIENTE', model: 'finto', provider: 'openrouter', costEur: 0, usage: {} }; };
    globalThis.SN_PROVIDERS.completeWithFallback = finto;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finto;
  });
  const page = await testServer.openReady(openTab, MODULO, { pubblico: true });
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await scegli(app, page, '#v');
  await page.click('#v');
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(' suonare al citofono prego. ', { delay: 40 });
  await page.waitForTimeout(6000);
  const visti = await app.evaluate(() => globalThis.__visti);
  expect(visti.filter((x) => x.includes('Segretta'))).toEqual([]);
});

test('r1 si detta sotto l’indirizzo riempito: il testo già nel campo non parte con la frase', async ({ app, openTab, testServer }) => {
  await riempi(app, { indirizzi: [INDIRIZZO] });
  const page = await testServer.openReady(openTab, MODULO);
  await scegli(app, page, '#v');
  await page.click('#v');
  await page.keyboard.press('ControlOrMeta+End');
  await page.click('#v', { button: 'right' });
  await page.keyboard.press('Escape');
  const dato = await nelMondoDiFilo(app, page, () => globalThis.SN_ACTIONS.campoDellaDettatura());
  expect(JSON.stringify(dato || '')).not.toContain('Segretta');
});
