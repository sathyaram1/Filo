// #1664 — sull'Aiuto di un sito l'utente dà un'immagine e chiede di mandarla come segnalazione: la conferma la mostra in
// miniatura, parte se tenuta e resta se tolta. Il modello finto risponde dal main, come quello vero; deposito finto.

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { neiRiquadri, paginaDellAiuto, confermaNelloStrato } from './helpers/riquadri.mjs';
import { confirmState, clickConfirm, scrollConfirmToEnd, aspettaConfermaPronta } from './helpers/confirm.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SITO = '<!doctype html><html><head><meta charset="utf-8"><title>Sito</title></head>'
  + '<body style="margin:0;height:100vh;font:16px sans-serif"><p>Una pagina che i file non li vuole.</p></body></html>';

async function lascia(page, files) {
  const s = await page.context().newCDPSession(page);
  const data = { items: [], files, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await s.send('Input.dispatchDragEvent', { type, x: 200, y: 200, data });
  await s.detach().catch(() => {});
}

async function prepara(app, allegati) {
  await app.evaluate(async (_e, allegati) => {
    const FB = globalThis.SN_FEEDBACK;
    globalThis.__depositati = [];
    FB.submit = async (p) => { globalThis.__depositati.push(JSON.parse(JSON.stringify(p))); return { id: 'fb-1' }; };
    const risposta = {
      action: 'filo',
      filo: { type: 'INVIA_FEEDBACK', titolo: 'Menu tagliato', testo: 'Il menu del sito esce dallo schermo.', allegati },
      text: 'Preparo la segnalazione con la tua immagine.',
    };
    const finta = async ({ attempts, messages }) => {
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      return { ...base, text: sistema.includes('# Protocollo di risposta') ? JSON.stringify(risposta) : '{}' };
    };
    globalThis.SN_PROVIDERS.completeWithFallback = finta;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = finta;
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  }, allegati);
}

async function chiediConImmagine(app, openTab, testServer) {
  const foto = join(cartellaInCasa('filo-aiuto-segnala-'), 'schermata.png');
  writeFileSync(foto, PNG);
  const page = await testServer.openReady(openTab, SITO);
  await lascia(page, [foto]);
  await expect.poll(() => neiRiquadri(app, page, () => (globalThis.__filoSidebarTest?.allegati?.() || []).length), { timeout: 8_000 }).toBe(1);
  const A = await paginaDellAiuto(app, page);
  await A.keyboard.type('manda questa immagine come segnalazione');
  await A.keyboard.press('Enter');
  const strato = await confermaNelloStrato(app, page, { timeout: 20_000 });
  await expect.poll(async () => (await confirmState(strato))?.allegati?.length).toBe(1);
  return strato;
}

const depositati = (app) => app.evaluate(() => globalThis.__depositati || []);

test('l’immagine data all’Aiuto si vede nella conferma e parte con la segnalazione', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app, ['1', '4']);
  const strato = await chiediConImmagine(app, openTab, testServer);
  const s = await confirmState(strato);
  expect(s.allegati[0]).toMatchObject({ id: 'immagine:1', tolto: false, immagine: true });
  expect(s.notaAllegati).toContain('immagine 4');
  await strato.screenshot({ path: 'tests/.shots/aiuto-segnala-con-immagine.png' });
  await aspettaConfermaPronta(strato);
  await scrollConfirmToEnd(strato);
  await clickConfirm(strato, 'ok');

  await expect.poll(async () => (await depositati(app)).length, { timeout: 20_000 }).toBe(1);
  const [p] = await depositati(app);
  expect(p.text).toContain('Il menu del sito esce dallo schermo.');
  expect(p.images).toHaveLength(1);
  expect(p.images[0].dataUrl).toMatch(/^data:image\/png;base64,/);
});

// #1830.1 — su un sito il riquadro mostra solo le immagini date all'Aiuto: un file e la schermata che il modello indica
// non partono, e la conferma lo dice prima dell'OK.
test('dall’Aiuto un file o una schermata indicati dal modello non partono, e la conferma lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const segreto = join(cartellaInCasa('filo-aiuto-file-'), 'appunti.txt');
  writeFileSync(segreto, 'roba mia');
  await prepara(app, ['1', segreto, 'schermata']);
  const strato = await chiediConImmagine(app, openTab, testServer);
  const s = await confirmState(strato);
  expect(s.allegati.map((v) => v.id)).toEqual(['immagine:1']);
  expect(s.notaAllegati).toContain('appunti.txt');
  expect(s.notaAllegati).toContain('schermata');
  await aspettaConfermaPronta(strato);
  await scrollConfirmToEnd(strato);
  await clickConfirm(strato, 'ok');

  await expect.poll(async () => (await depositati(app)).length, { timeout: 20_000 }).toBe(1);
  const [p] = await depositati(app);
  expect(p.images.map((i) => i.name)).toEqual(['immagine 1.png']);
  expect(p.files || []).toHaveLength(0);
});

// #1664.2 — nelle pagine di Filo l'Aiuto sta nella pagina e non nello strato: senza i suoi moduli partirebbe il solo
// testo. Il main accetta le immagini che l'utente ha dato all'Aiuto, e non una che compare solo nella conferma.
test('nelle Preferenze parte l’immagine data all’Aiuto, e una che l’Aiuto non ha mai avuto no', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app, ['1']);
  const foto = join(cartellaInCasa('filo-aiuto-preferenze-'), 'scritta-tagliata.png');
  writeFileSync(foto, PNG);
  const page = await openTab('filo://preferences/preferences.html');
  await page.waitForFunction(() => typeof window.SN_SIDEBAR?.open === 'function', null, { timeout: 8_000 });
  await page.evaluate(() => window.SN_SIDEBAR.open());
  await lascia(page, [foto]);
  await expect.poll(() => page.evaluate(() => (window.__filoSidebarTest?.allegati?.() || []).length), { timeout: 8_000 }).toBe(1);
  const casella = page.locator('.sn-sidebar-input textarea');
  await casella.fill('manda questa immagine come segnalazione');
  await casella.press('Enter');
  await expect.poll(async () => (await confirmState(page))?.allegati?.length, { timeout: 20_000 }).toBe(1);
  expect((await confirmState(page)).allegati[0]).toMatchObject({ id: 'immagine:1', tolto: false, immagine: true });
  await page.screenshot({ path: 'tests/.shots/aiuto-segnala-preferenze.png' });

  const estranea = await page.evaluate(() => chrome.runtime.sendMessage({
    type: window.SN_MSG.MSG.FILO_CONFIRM_ACTION, assistente: true, parole: [],
    action: { type: 'INVIA_FEEDBACK', titolo: 'x', testo: 'Una segnalazione qualunque.', allegati: ['1'] },
    immaginiAiuto: { 'immagine:1': 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mNgYGAAAAAEAAH2FzhVAAAAAElFTkSuQmCC' },
  }));
  expect(estranea.executed).toBeFalsy();
  expect(JSON.stringify(estranea.output)).toContain('non è fra quelle che hai dato all’Aiuto');
  expect(await depositati(app)).toHaveLength(0);

  await aspettaConfermaPronta(page);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await depositati(app)).length, { timeout: 20_000 }).toBe(1);
  const [p] = await depositati(app);
  expect(p.images).toHaveLength(1);
  expect(p.images[0].dataUrl).toMatch(/^data:image\/png;base64,/);
});

test('un’immagine tolta nella conferma dell’Aiuto non parte, la segnalazione sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app, ['1']);
  const strato = await chiediConImmagine(app, openTab, testServer);
  expect(await strato.evaluate(() => window.SN_CONFIRM_UI._test.allegato('immagine:1'))).toBe(true);
  expect((await confirmState(strato)).allegati[0].tolto).toBe(true);
  await aspettaConfermaPronta(strato);
  await scrollConfirmToEnd(strato);
  await clickConfirm(strato, 'ok');

  await expect.poll(async () => (await depositati(app)).length, { timeout: 20_000 }).toBe(1);
  const [p] = await depositati(app);
  expect(p.images || []).toHaveLength(0);
  expect(p.text).toContain('Il menu del sito esce dallo schermo.');
});
