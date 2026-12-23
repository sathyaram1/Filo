// Sonda di esplorazione (#3421 giro 1): si cancella prima del verdetto.
import { writeFileSync } from 'node:fs';
import { test, expect } from '../../helpers/reteFinta.mjs';
import { fotoDelTurno } from '../../helpers/turniDellAiuto.mjs';
import { paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, aspettaConfermaPronta } from '../../helpers/confirm.mjs';

const FUORI = process.env.SONDA_FUORI;

test('chiave wifi in coreano: la foto', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const et = ['네트워크 보안 키', '비밀번호', '이름', 'SSID'];
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><title>Router</title></head><body><h1>Router</h1><form>${
    et.map((e, i) => `<div style="margin:30px 0"><label for="w${i}">${e}</label> <input id="w${i}" type="text" style="width:260px;font-size:18px"></div>`).join('')}</form></body></html>`);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { [C.ACTIONS.HELP]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry });
    const P = globalThis.SN_PROVIDERS;
    globalThis.__visti = [];
    const finto = async ({ attempts, messages }) => { globalThis.__visti.push(JSON.parse(JSON.stringify(messages))); return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: '{"text":"Ok.","status":"done"}' }; };
    P.completeWithFallback = finto; P.streamCompleteWithFallback = finto;
  });
  for (const i of et.keys()) await page.fill(`#w${i}`, `Gatto.Rosso.${i}`);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((t) => window.filoShell.tabs.help(t), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'aiutami col router');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  const foto = await fotoDelTurno(app, 'aiutami col router', 0);
  writeFileSync(`${FUORI}/wifi.jpg`, Buffer.from(foto.slice(foto.indexOf(',') + 1), 'base64'));
  const testo = await app.evaluate(() => JSON.stringify(globalThis.__visti).replace(/base64,[A-Za-z0-9+/=]+/g, ''));
  console.log('Gatto nel testo:', (testo.match(/Gatto\.Rosso\.\d/g) || []).join());
});

test('salvate senza dichiarazione: «aprila» chiede e poi apre', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  const LAGO = rete.pagina('sito.test', '/lago', '<title>Bolsena</title><p>ok</p>');
  await app.evaluate(async (_e, p) => { await globalThis.chrome.storage.local.set({ [globalThis.SN_CONST.STORAGE_KEYS.SAVED_PAGES]: p }); },
    [{ id: 'p2', url: LAGO, title: 'Campeggio sul lago di Bolsena', favicon: '', thumbnail: '', savedAt: '2026-10-02T10:00:00.000Z', category: null, categoryConfidence: null }]);
  try {
    await modelloFinto(app, [
      { toolCalls: [{ id: 's1', name: 'CERCA_SALVATE', arguments: JSON.stringify({ cerca: 'campeggio' }) }] },
      { text: 'Hai salvato «Campeggio sul lago di Bolsena».' },
      { toolCalls: [{ id: 'a1', name: 'APRI_SALVATA', arguments: JSON.stringify({ id: 'p2' }) }] },
      { text: 'Fatto.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'dov\'era quel campeggio che avevo salvato?');
    await expect(page.locator('.dash-salvata-btn')).toHaveCount(1, { timeout: 20_000 });
    await chiedi(page, 'aprila');
    await page.waitForTimeout(5000);
    await page.screenshot({ path: `${FUORI}/aprila.png` });
    console.log('conferma:', await page.locator(CONFIRM_HOST).count(), JSON.stringify(await confirmState(page)));
    if (await page.locator(CONFIRM_HOST).count()) { await aspettaConfermaPronta(page); await clickConfirm(page, 'ok'); }
    await page.waitForTimeout(4000);
    console.log('aperta:', await shell.evaluate(async (u) => (await window.filoShell.tabs.snapshot()).tabs.some((t) => t.url === u), LAGO));
    await page.screenshot({ path: `${FUORI}/aprila-dopo.png` });
  } finally { await ripristina(app); }
});
