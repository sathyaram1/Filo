import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });
const impara = (valore, perche = 'La pagina che hai aperto dopo parla di quello.') => ({ name: 'impostazioni', id: valore, args: { azione: 'imposta', chiave: 'parole_barra', valore, fonte: 'una ricerca a vuoto', perche } });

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
const righe = (app) => app.evaluate(async () => (await globalThis.SN_IL_FILO.accaduti({ tipi: ['riflessione'] }, { incognito: false })));
const aVuoto = (app, testo, dove = 'filo') => app.evaluate((_e, m) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, ...m, risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } }), { testo, dove });
const riga = (page) => page.locator('.dash-riflessione');

test('E1 il comando segreto nella riga dopo che la chat si cancella', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, [[impara('/referto-hiv = /sicurezza', 'Nel messaggio «il mio referto hiv» volevi le impostazioni di sicurezza.')]]);
  const casa = await home(app);
  await modelloFinto(app, [{ text: 'Non conosco questo comando.' }]);
  await casa.locator('#input').fill('/referto-hiv');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Non conosco questo comando.' }).first()).toBeVisible();
  await casa.waitForTimeout(500);
  console.log('rifletti', JSON.stringify(await rifletti(app)));
  console.log('righe prima', JSON.stringify(await righe(app)));
  await expect(riga(casa)).toHaveCount(1);
  await app.evaluate(async () => { for (const c of await globalThis.SN_FILO_CHATS.list()) await globalThis.SN_FILO_CHATS.remove(c.id); });
  await casa.waitForTimeout(800);
  console.log('barra dopo', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_IL_FILO.accaduti({ tipi: ['barra'] }, { incognito: false })))));
  console.log('righe dopo', JSON.stringify((await righe(app)).map((e) => e.voci.map((v) => [v.testo, v.fonte, v.perche]))));
  console.log('parole dopo', JSON.stringify(await parole(app)));
  await casa.reload();
  await casa.waitForTimeout(800);
  console.log('riga a schermo', await riga(casa).count());
});

test('E2 cosa sa la chat della riflessione: fatte e proposte', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, [[impara('bollette = enel energia'), impara('luce = enel energia')]], { settings: { autonomia: { livello: 'conservativo' } } });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  await aVuoto(app, 'luce');
  const casa = await home(app);
  await rifletti(app);
  await riga(casa).locator('.dash-pagine-testa').click();
  await riga(casa).getByRole('button', { name: 'Fallo' }).first().click();
  await casa.waitForTimeout(500);
  await modelloFinto(app, [{ text: 'Ecco.' }]);
  await casa.locator('#input').fill('cosa hai fatto stanotte?');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ecco.' }).first()).toBeVisible();
  const c = await chiamateAlModello(app);
  const t = JSON.stringify(c[c.length - 1]);
  for (const p of ['bollette', 'riflessione di fine giornata', 'luce', 'proposta', 'stanotte', 'Stanotte']) {
    const i = t.indexOf(p);
    console.log(p, i, i >= 0 ? t.slice(Math.max(0, i - 150), i + 250) : '');
  }
});

test('E3 incognito: la riga e i tasti', async ({ app, page }) => {
  test.setTimeout(90000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  await rifletti(app);
  await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.OPEN_INCOGNITO || 'open_incognito' }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } })).catch((e) => console.log('inc', e.message));
  await new Promise((r) => setTimeout(r, 4000));
  for (const w of app.windows()) if (w.url().startsWith('filo://newtab')) console.log(w.url(), await w.locator('.dash-riflessione').count().catch(() => -1));
  console.log('in incognito aperta parte?', JSON.stringify(await rifletti(app)));
});

test('E4 finestra stretta, testi lunghi, ricerca con la nota lunga', async ({ app }) => {
  test.setTimeout(90000);
  const lunga = 'la bolletta della luce della casa al mare che pago con mia sorella';
  await prepara(app, [[impara(`${lunga} = enel energia`), impara('bollette = enel energia, peso 3')]], { settings: { autonomia: { livello: 'conservativo' } } });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, lunga);
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  await riga(casa).locator('.dash-pagine-testa').click();
  await casa.waitForTimeout(400);
  await casa.screenshot({ path: `${SHOTS}/v5-proposte-larga.png` });
  await riga(casa).getByRole('button', { name: 'Fallo' }).first().click();
  await casa.waitForTimeout(400);
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(520, 700); });
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: `${SHOTS}/v5-proposte-stretta.png` });
  await (await campoRicerca(casa)).fill(lunga);
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: `${SHOTS}/v5-ricerca-stretta.png` });
});

test('E5 a parole dalla chat: non farlo più, togli la parola', async ({ app }) => {
  test.setTimeout(90000);
  await prepara(app, []);
  const prova = (chiave, valore) => app.evaluate(async (_e, a) => {
    const s = globalThis.SN_PREF.setterDellaChiave(a.chiave);
    if (!s) return 'nessun setter';
    const r = s.build(a.valore, await globalThis.SN_STORAGE.getSettings());
    return JSON.stringify(r);
  }, { chiave, valore });
  for (const [c, v] of [['ora_riflessione', 'alle dieci di sera'], ['ora_riflessione', 'dopo le 21'], ['ora_riflessione', '9 e mezza di sera'], ['ora_riflessione', 'mezzanotte'], ['ora_riflessione', "l'una di notte"], ['ora_riflessione', '25:00'],
    ['argomento_riflessione', 'non guardare più le ricerche'], ['argomento_riflessione', 'non guardare più le mie ricerche della home'], ['argomento_riflessione', 'smetti di guardare le ricerche della home'], ['argomento_riflessione', 'guarda anche le bollette'],
    ['parole_barra', 'bollette → enel energia'], ['parole_barra', 'togli bollette'], ['pausa_riflessione', 'mezz\'ora'], ['pausa_riflessione', '1 ora'], ['batteria_riflessione', '30%'], ['spesa_riflessione', '20 centesimi'], ['spesa_riflessione', '1 euro']]) {
    console.log(c, '|', v, '|', await prova(c, v));
  }
});
