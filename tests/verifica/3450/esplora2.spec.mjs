// Esplorazione del giro 4, da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';

const S = 'tests/.shots/e3450';
mkdirSync(S, { recursive: true });

test('G ieri senza pausa, oggi alla prima pausa, poi stasera; poi il sito cancellato', async ({ app, openTab }) => {
  test.setTimeout(120000);
  await homeIntera(app);
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry });
    globalThis.__n = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const base = { provider: attempts[0].provider, model: attempts[0].model, servedBy: 'DeepInfra', usage: { promptTokens: 2000, completionTokens: 50, costUsd: 0.01 } };
      if (!String(messages[0].content).includes('rileggi la sua giornata')) return { ...base, text: JSON.stringify({ message: '', suggestions: [] }) };
      globalThis.__n.push(messages[1].content);
      const v = globalThis.__v;
      return { ...base, text: v ? '' : 'fatto', toolCalls: v && messages.length === 2 ? [{ id: 'x', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'parole_barra', valore: v, fonte: 'f', perche: 'Hai aperto la pagina di Enel subito dopo.' }) }] : [] };
    };
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ fermo: () => 1200, batteria: async () => null });
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ieri = Date.now() - 86400e3;
    const ev = [
      E.crea(E.TIPI.NAVIGAZIONE, { url: 'https://enel.example/f', titolo: 'Enel Energia, la tua fornitura' }, { ts: new Date(ieri).toISOString(), dispositivo: qui }),
      E.crea(E.TIPI.BARRA, { testo: 'bollette', dove: 'filo', risultati: 0 }, { ts: new Date(ieri + 1000).toISOString(), dispositivo: qui }),
    ];
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
    globalThis.__v = 'bollette = enel energia';
    globalThis.SN_RIFLESSIONE_MAIN._dimenticaUso();
  });
  const casa = await home(app);
  console.log('G1', JSON.stringify(await app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla())));
  await expect(casa.locator('.dash-riflessione')).toHaveCount(1);
  await casa.locator('.dash-riflessione .dash-pagine-testa').click();
  await casa.screenshot({ path: `${S}/G1.png` });
  console.log('G1 riga', await casa.locator('.dash-riflessione').innerText());
  console.log('G2 subito dopo', JSON.stringify(await app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla())));
  await app.evaluate(async () => {
    globalThis.__v = 'luce = enel energia';
    await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, testo: 'luce', dove: 'filo', risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } });
    const R = globalThis.SN_RIFLESSIONE;
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: () => R.apre(R.giornoDi(Date.now()), '22:00') + 60000 });
  });
  console.log('G3 stasera', JSON.stringify(await app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla())));
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: `${S}/G3.png` });
  console.log('G3 righe', await casa.locator('.dash-riflessione').allInnerTexts());
  console.log('G3 letto', (await app.evaluate(() => globalThis.__n.at(-2))).split('# le ricerche')[1]);
  await (await campoRicerca(casa)).fill('luce e bollette');
  await casa.waitForTimeout(1500);
  await casa.screenshot({ path: `${S}/G4.png` });
  await (await campoRicerca(casa)).press('Escape');
  // il sito cancellato
  const r = await app.evaluate(async () => {
    const f = globalThis.SN_IL_FILO;
    return Object.keys(f).filter((k) => /cancella|togli/i.test(k));
  });
  console.log('G5 porte', r);
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  await expect(pref.locator('#riflessioneStima')).toContainText('a riflessione');
  await pref.locator('#sec-riflessione').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: `${S}/G6-pref.png` });
  await pref.locator('#riflessioneStima').scrollIntoViewIfNeeded();
  await pref.waitForTimeout(300);
  await pref.screenshot({ path: `${S}/G6-avanzate.png` });
  console.log('G6', await pref.locator('#riflessioneStima').innerText());
});
