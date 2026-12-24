// Esplorazione, da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';

const S = 'tests/.shots/e3450';
mkdirSync(S, { recursive: true });

test('a parole in chat: spegnere un argomento, cambiare ora', async ({ app }) => {
  test.setTimeout(120000);
  await homeIntera(app);
  await app.evaluate(async () => { const T = globalThis.SN_TEST_MODELS; await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry }); });
  const casa = await home(app);
  await modelloFinto(app, [{ toolCalls: [
    { id: 'a', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'argomento_riflessione', valore: 'non guardare più le ricerche della home' }) },
    { id: 'b', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'ora_riflessione', valore: 'alle 9 e mezza di sera' }) },
    { id: 'c', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'parole_barra', valore: 'bollette = enel energia' }) },
  ] }, { text: 'Fatto tutto.' }]);
  await casa.locator('#input').fill('da stasera non guardare più le ricerche della home');
  await casa.locator('#input').press('Enter');
  await casa.waitForTimeout(6000);
  await casa.screenshot({ path: `${S}/chat.png` });
  console.log(JSON.stringify(await app.evaluate(async () => { const s = await globalThis.SN_STORAGE.getSettings(); return [s.riflessione, s.paroleBarra, (globalThis.__chatFinta_calls || []).length]; })));
  console.log(await casa.locator('.dash-bubble').allTextContents());
});

test('ora svuotata dopo averla scelta', async ({ app, openTab }) => {
  await homeIntera(app);
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  const cfg = () => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riflessione.ora);
  await pref.locator('#riflessioneOra').fill('20:30'); await pref.locator('#riflessioneOra').press('Tab');
  await expect.poll(cfg).toBe('20:30');
  await pref.locator('#riflessioneOra').fill(''); await pref.locator('#riflessioneOra').press('Tab');
  await pref.waitForTimeout(1500);
  console.log('dopo svuotata', await cfg(), JSON.stringify(await pref.locator('#riflessioneOra').inputValue()));
  // scritta coi tasti
  await pref.locator('#riflessioneOra').focus();
  for (const k of ['0', '9', '3', '0', 'P']) await pref.keyboard.press(k);
  await pref.waitForTimeout(800);
  console.log('a tasti', await cfg(), await pref.locator('#riflessioneOra').inputValue());
});

test('stima in crediti e in dollari', async ({ app, openTab }) => {
  await homeIntera(app);
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  await expect(pref.locator('#riflessioneStima')).toContainText('al mese');
  console.log(await pref.locator('#riflessioneStima').textContent());
  await pref.locator('#riflessioneSpesa').fill('0.01'); await pref.locator('#riflessioneSpesa').press('Tab');
  await pref.waitForTimeout(500);
  console.log(await pref.locator('#riflessioneStima').textContent());
  console.log(JSON.stringify(await app.evaluate(async () => ({ m: await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.STIMA_COSTO_FUNZIONE, action: 'riflessione' }, { url: 'filo://preferences/preferences.html', tab: { id: 1, url: 'filo://preferences/preferences.html' } }), pagaCrediti: globalThis.SN_CONST.CREDIT }))));
});

test('tempi: ricerca con parole imparate su un filo grande', async ({ app }) => {
  test.setTimeout(120000);
  await homeIntera(app);
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ora = Date.now();
    const ev = Array.from({ length: 20000 }, (_, i) => E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito${i % 500}.example/${i}`, titolo: `Pagina numero ${i} energia ${i % 7 ? 'bollette' : 'enel'} con un titolo lungo` }, { ts: new Date(ora - (20000 - i) * 60000).toISOString(), dispositivo: qui }));
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  });
  const casa = await home(app);
  await campoRicerca(casa);
  const misura = () => app.evaluate(async () => { const t = Date.now(); for (let i = 0; i < 5; i++) await globalThis.SN_CODA_FILO.cerca('bollette', { incognito: false }); return (Date.now() - t) / 5; });
  await misura();
  console.log('senza parole', await misura());
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ paroleBarra: Object.fromEntries(['enel energia', 'numero 70', 'pagina enel', 'titolo enel', 'numero 14', 'numero 21'].map((a) => [`bollette = ${a}`, 2])) }));
  console.log('con sei parole', await misura());
});
