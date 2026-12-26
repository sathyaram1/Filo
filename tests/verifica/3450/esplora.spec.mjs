// Esplorazione del giro 4, da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';

const S = 'tests/.shots/e3450';
mkdirSync(S, { recursive: true });
const impara = (valore, id = valore, extra = {}) => ({ name: 'impostazioni', id, args: { azione: 'imposta', chiave: 'parole_barra', valore, fonte: 'una ricerca a vuoto', perche: 'La pagina che hai aperto dopo parla di quello.', ...extra } });

async function prepara(app, copione, { settings = {} } = {}) {
  await homeIntera(app);
  await app.evaluate(async (_e, { copione, settings }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, ...settings });
    globalThis.__rifl = { copione, chiamate: [] };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages, tools }) => {
      const base = { provider: attempts[0].provider, model: attempts[0].model, servedBy: 'DeepInfra', usage: { promptTokens: 2000, completionTokens: 50, costUsd: 0.01 } };
      if (!String(messages[0].content).includes('rileggi la sua giornata')) return { ...base, text: JSON.stringify({ message: '', suggestions: [] }) };
      const r = globalThis.__rifl;
      r.chiamate.push(JSON.parse(JSON.stringify({ messages, tools })));
      const giro = r.copione.shift();
      return { ...base, text: giro ? '' : 'fatto', toolCalls: (giro || []).map((c) => ({ id: c.id, name: c.name, arguments: JSON.stringify(c.args) })) };
    };
    const R = globalThis.SN_RIFLESSIONE;
    const adesso = Date.now();
    const sera = R.apre(R.giornoDi(adesso), '22:00') + 60000;
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: () => Math.max(Date.now() + 1000, sera), fermo: () => 1200, batteria: async () => null });
  }, { copione, settings });
}
const visita = (app, titolo, url = 'https://enel.example/fornitura') => app.evaluate((_e, v) => globalThis.SN_IL_FILO.registraVisita(v, { incognito: false }), { url, titolo });
const rifletti = (app) => app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla());
const parole = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).paroleBarra);
const barra = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.accaduti({ tipi: ['barra'] }, { incognito: false })).map((e) => [e.dove, e.testo, e.risultati]));
const aVuoto = (app, testo, dove = 'filo') => app.evaluate((_e, m) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, ...m, risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } }), { testo, dove });
const riga = (page) => page.locator('.dash-riflessione');

test('A dimenticata altrove, poi la riga', async ({ app, openTab }) => {
  test.setTimeout(120000);
  await prepara(app, [[impara('bollette = enel energia'), impara('luce = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette'); await aVuoto(app, 'luce');
  const casa = await home(app);
  await rifletti(app);
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  await expect(pref.locator('#paroleBarra button')).toHaveCount(2);
  console.log('A pref', await pref.locator('#paroleBarra').innerText());
  await pref.locator('#paroleBarra button').first().click();
  await expect.poll(async () => Object.keys(await parole(app)).length).toBe(1);
  console.log('A restano', await parole(app));
  await riga(casa).locator('.dash-pagine-testa').click().catch((e) => console.log('clic', e.message));
  await casa.waitForTimeout(800);
  console.log('A riga', await riga(casa).innerText());
  await casa.screenshot({ path: `${S}/A-dimenticata.png` });
  const v = riga(casa).locator('.dash-riflessione-voce');
  for (let i = 0; i < 2; i++) { const b = v.nth(i).locator('button').first(); if (await b.count()) { await b.click({ timeout: 3000 }).catch((e) => console.log(e.message)); await casa.waitForTimeout(700); console.log('A dopo clic', i, await parole(app), await riga(casa).innerText()); } }
  await casa.screenshot({ path: `${S}/A-poi.png` });
});

test('B testi lunghi e HTML, finestra stretta, scuro', async ({ app }) => {
  test.setTimeout(120000);
  const lunga = 'parola lunghissima che nessuno scriverebbe mai ma che qualcuno prima o poi scri';
  await prepara(app, [[impara('<img src=x onerror=window.__x=1> = enel energia'), impara(`${lunga} = enel energia`, 'l', { perche: '<b>x</b>'.repeat(200) })]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, '<img src=x onerror=window.__x=1>'); await aVuoto(app, lunga); await aVuoto(app, '   '); await aVuoto(app, '😀');
  console.log('B barra', JSON.stringify(await barra(app)));
  const casa = await home(app);
  console.log('B', JSON.stringify(await rifletti(app)), JSON.stringify(await parole(app)));
  console.log('B esiti', JSON.stringify((await app.evaluate(() => globalThis.__rifl.chiamate[1]?.messages.filter((m) => m.role === 'tool').map((m) => m.content)))));
  console.log('B msg', (await app.evaluate(() => globalThis.__rifl.chiamate[0].messages[1].content)));
  await riga(casa).locator('.dash-pagine-testa').click();
  await casa.setViewportSize({ width: 560, height: 600 }).catch(() => {});
  await casa.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: `${S}/B-stretta-scuro.png` });
  console.log('B xss', await casa.evaluate(() => window.__x));
});

test('C parte da sola col suo giro', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const t = Date.now();
  await expect.poll(async () => Object.keys(await parole(app)).length, { timeout: 45000 }).toBe(1);
  console.log('C partita da sola dopo', Date.now() - t);
});

test('D scrivendo piano, e incognito', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, []);
  await visita(app, 'Enel Energia, la tua fornitura');
  const casa = await home(app);
  const campo = await campoRicerca(casa);
  await campo.pressSequentially('bol', { delay: 100 });
  await casa.waitForTimeout(1500);
  await campo.pressSequentially('lette', { delay: 100 });
  await casa.waitForTimeout(1500);
  await campo.fill(''); await campo.pressSequentially('energia', { delay: 60 });
  await casa.waitForTimeout(1500);
  console.log('D', JSON.stringify(await barra(app)));
  await campo.press('Escape');
  await casa.locator('#input').fill('/bolette'); await casa.locator('#input').press('Enter');
  await casa.waitForTimeout(1200);
  await casa.locator('#input').fill('/etc/hosts cosa contiene?'); await casa.locator('#input').press('Enter');
  await casa.waitForTimeout(1200);
  console.log('D comandi', JSON.stringify(await barra(app)));
  await casa.screenshot({ path: `${S}/D.png` });
});

test('E la chat sa cosa ha fatto la riflessione, e i Modelli hanno la voce', async ({ app, openTab }) => {
  test.setTimeout(120000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  await modelloFinto(app, [{ text: 'Ho imparato una parola.' }]);
  await casa.locator('#input').fill('cosa hai fatto stanotte?'); await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ho imparato una parola.' }).first()).toBeVisible();
  const m = await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls[0]));
  for (const x of m.matchAll(/.{120}(?:riflession|imparat|Stanotte).{160}/gi)) console.log('E >>', x[0]);
  await casa.screenshot({ path: `${S}/E-chat.png` });
  const mod = await openTab('filo://options/options.html');
  await mod.waitForTimeout(2500);
  const v = mod.locator('text=Riflessione').first();
  console.log('E modelli', await v.count());
  if (await v.count()) { await v.scrollIntoViewIfNeeded().catch(() => {}); }
  await mod.screenshot({ path: `${S}/E-modelli.png` });
});

test('F annulla e rifai in fretta, due case', async ({ app, openTab }) => {
  test.setTimeout(120000);
  await prepara(app, [[impara('bollette = enel energia'), impara('luce = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette'); await aVuoto(app, 'luce');
  const casa = await home(app);
  const altra = await openTab('filo://newtab/');
  await rifletti(app);
  await expect(riga(altra)).toHaveCount(1);
  await riga(altra).locator('.dash-pagine-testa').click();
  const b = riga(altra).locator('.dash-riflessione-voce').first().locator('button').first();
  await b.dblclick(); await altra.waitForTimeout(1200);
  console.log('F doppio clic', JSON.stringify(await parole(app)), await riga(altra).innerText());
  await expect(riga(casa)).toHaveCount(1);
  console.log('F altra casa', await casa.evaluate(() => document.querySelector('.dash-riflessione').textContent));
  await altra.reload(); await altra.waitForTimeout(1500);
  console.log('F ricaricata', await altra.evaluate(() => document.querySelector('.dash-riflessione').textContent));
});
