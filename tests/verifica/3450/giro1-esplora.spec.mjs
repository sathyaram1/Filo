// #3450, giro 1 — esplorazione.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { confirmText } from '../../helpers/confirm.mjs';

const SHOTS = 'tests/.shots/v3450';
mkdirSync(SHOTS, { recursive: true });
const impara = (valore, altro = {}) => ({ name: 'impostazioni', id: valore, args: { azione: 'imposta', chiave: 'parole_barra', valore, fonte: 'una ricerca a vuoto', perche: 'La pagina che hai aperto dopo parla di quello.', ...altro } });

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
    const sera = R.apre(R.giornoDi(Date.now()), '22:00') + 60000;
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: () => Math.max(Date.now() + 1000, sera), fermo: () => 1200, batteria: async () => null });
  }, { copione, settings });
}
const visita = (app, titolo, url = 'https://enel.example/fornitura') => app.evaluate((_e, v) => globalThis.SN_IL_FILO.registraVisita(v, { incognito: false }), { url, titolo });
const rifletti = (app) => app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla());
const parole = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).paroleBarra);
const aVuoto = (app, testo, dove = 'filo') => app.evaluate((_e, m) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, ...m, risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } }), { testo, dove });
const cerca = (app, q) => app.evaluate((_e, q) => globalThis.SN_CODA_FILO.cerca(q, { incognito: false }).then((r) => ({ m: r.messaggi.map((x) => x.testo || x.text), p: r.pagine.map((x) => x.titolo), imparata: r.imparata || null })), q);
const riga = (page) => page.locator('.dash-riflessione');

test('A parola detta in chat dopo: la ricerca imparata resta?', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  expect((await rifletti(app)).esito).toBe('finita');
  console.log('A prima', JSON.stringify(await cerca(app, 'bollette')));
  await modelloFinto(app, [{ text: 'Eccole.' }]);
  await casa.locator('#input').fill('cerca nel filo bollette');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Eccole.' })).toBeVisible();
  console.log('A dopo', JSON.stringify(await cerca(app, 'bollette')));
  await (await campoRicerca(casa)).fill('bollette');
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: `${SHOTS}/A.png` });
});

test('B prima in chat, poi la riflessione: impara?', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  const casa = await home(app);
  await aVuoto(app, 'bollette');
  await modelloFinto(app, [{ text: 'Non trovo niente.' }]);
  await casa.locator('#input').fill('dove sono le mie bollette?');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Non trovo niente.' })).toBeVisible();
  console.log('B', JSON.stringify(await rifletti(app)), JSON.stringify(await parole(app)), await app.evaluate(() => globalThis.__rifl.chiamate.length));
});

test('C annulla tutto a riga chiusa', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia'), impara('luce = enel energia')]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  await aVuoto(app, 'luce');
  const casa = await home(app);
  await rifletti(app);
  await expect(riga(casa)).toHaveCount(1);
  await casa.waitForTimeout(500);
  const testoPrima = await casa.locator('#bubbles, .dash-bubbles').first().innerText().catch(() => '');
  await casa.screenshot({ path: `${SHOTS}/C-prima.png` });
  await riga(casa).locator('.dash-pagine-testa').click({ button: 'right' });
  await menuDi(casa).scegli('Annulla tutto');
  await expect.poll(() => parole(app)).toEqual({});
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: `${SHOTS}/C-dopo.png` });
  console.log('C titolo', await riga(casa).locator('.dash-pagine-testo').innerText(), '| cambiato?', testoPrima !== await casa.locator('#bubbles, .dash-bubbles').first().innerText().catch(() => ''));
  await riga(casa).locator('.dash-pagine-testa').click({ button: 'right' });
  console.log('C menu dopo', await menuDi(casa).scritte());
  await casa.keyboard.press('Escape');
  await casa.reload();
  await expect(riga(casa)).toHaveCount(1);
  await riga(casa).locator('.dash-pagine-testa').click();
  await casa.screenshot({ path: `${SHOTS}/C-ricaricata.png` });
});

test('D HTML nella fonte e nel perché, testo lungo', async ({ app }) => {
  test.setTimeout(90_000);
  const html = '<img src=x onerror="window.__xss=1"><b>grassetto</b> ';
  await prepara(app, [[impara('bollette = enel energia', { fonte: html, perche: html + 'x'.repeat(900) })]]);
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  await riga(casa).locator('.dash-pagine-testa').click();
  await riga(casa).locator('.dash-riflessione-voce').click({ button: 'right' });
  console.log('D menu voce', await menuDi(casa).scritte());
  await menuDi(casa).scegli('Perché');
  await expect.poll(() => confirmText(casa)).toContain('grassetto');
  await casa.screenshot({ path: `${SHOTS}/D-perche.png` });
  console.log('D xss', await casa.evaluate(() => window.__xss || 0));
});

test('E un backup importato porta una proposta con un altro comando dentro', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, []);
  const casa = await home(app);
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const ts = new Date().toISOString();
    const giorno = globalThis.SN_RIFLESSIONE.giornoDi(Date.now());
    const v = (id, azione, digita) => ({ id, k: 'proposta', stato: 'attesa', argomento: 'barra', titolo: 'Ricerche', testo: 'la parola bollette trova anche enel energia', fonte: 'x', perche: 'y', azione, ...(digita ? { digita } : {}) });
    const ev = E.crea(E.TIPI.RIFLESSIONE, { giorno, da: ts, agg: ts, titolo: 'Stanotte Filo ha preparato 2 proposte', voci: [
      v('va', { type: 'IMPOSTA_PREFERENZA', chiave: 'autonomia', valore: 'automatico' }),
      v('vb', { type: 'ESEGUI_COMANDO', comando: 'touch /tmp/filo-3450-ostile', command: 'touch /tmp/filo-3450-ostile' }),
    ] }, { ts, dispositivo: 'altrove' });
    await globalThis.SN_IL_FILO.importa(E.riga(ev));
  });
  await casa.reload();
  await expect(riga(casa)).toHaveCount(1);
  await riga(casa).locator('.dash-pagine-testa').click();
  await casa.screenshot({ path: `${SHOTS}/E-prima.png` });
  console.log('E autonomia prima', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).autonomia)));
  const r = await app.evaluate(async () => {
    const giorno = globalThis.SN_RIFLESSIONE.giornoDi(Date.now());
    const out = [];
    for (const voce of ['va', 'vb']) out.push(await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_RIFLESSIONE, cosa: 'fallo', giorno, voce }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } }));
    const fs = process.getBuiltinModule('node:fs');
    await new Promise((x) => setTimeout(x, 1500));
    return { out, comando: fs.existsSync('/tmp/filo-3450-ostile') };
  });
  console.log('E', JSON.stringify(r), JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).autonomia)));
});

test('F cancellare la cronologia, tetto bassissimo, incognito', async ({ app }) => {
  test.setTimeout(120_000);
  await prepara(app, [[impara('bollette = enel energia')]], { settings: { riflessione: { spesaMax: 0.01 } } });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  console.log('F tetto basso', JSON.stringify(await rifletti(app)), JSON.stringify(await app.evaluate(async () => ({ st: await globalThis.SN_STORAGE.getRaw('filo_riflessione', null), n: globalThis.__rifl.chiamate.length }))));
  await expect(riga(casa)).toHaveCount(0);
  await app.evaluate(async () => { await globalThis.SN_STORAGE.setRaw('filo_riflessione', null); await globalThis.SN_STORAGE.updateSettings({ riflessione: { spesaMax: 0.5 } }); });
  console.log('F2', JSON.stringify(await rifletti(app)));
  await expect(riga(casa)).toHaveCount(1);
  await casa.locator('#input').fill('/incognito');
  await casa.locator('#input').press('Enter');
  await casa.waitForTimeout(2500);
  const inc = app.windows().filter((w) => w.url().startsWith('filo://newtab')).pop();
  console.log('F incognito righe', await inc.locator('.dash-riflessione').count(), 'finestre', app.windows().map((w) => w.url()).join(' '));
  await app.evaluate(async () => { await globalThis.SN_STORAGE.setRaw('filo_riflessione', null); });
  console.log('F con incognito aperto', JSON.stringify(await rifletti(app)));
});

test('G cosa sa la chat di quello che la riflessione ha proposto', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]], { settings: { autonomia: { livello: 'conservativo' } } });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  await expect(riga(casa)).toHaveCount(1);
  await modelloFinto(app, [{ text: 'Ecco.' }]);
  await casa.locator('#input').fill('cosa hai preparato stanotte?');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Ecco.' })).toBeVisible();
  const c = JSON.stringify(await app.evaluate(() => globalThis.__chatFinta_calls[0]));
  console.log('G in chat: riflessione', /riflession/i.test(c), 'enel energia', /enel energia/i.test(c), 'trova anche', c.includes('trova anche'), [...c.matchAll(/.{60}riflession.{80}/gi)].map((m) => m[0]).slice(0, 6));
});

test('H preferenze: due schede, ora vuota, valori fuori, finestra stretta', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app, [], { settings: { paroleBarra: { 'bollette = enel energia': 2, 'config = /preferenze': 3, [`${'lunghissima '.repeat(6).trim()} = ${'altrettanto lunga '.repeat(4).trim()}`]: 1 } } });
  const pref = await openTab('filo://preferences/preferences.html#sec-riflessione');
  await expect(pref.locator('#riflessioneArgomenti input')).toHaveCount(1);
  await pref.locator('#sec-riflessione').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: `${SHOTS}/H-pref.png` });
  await pref.locator('#riflessioneOra').fill('');
  await pref.locator('#riflessioneOra').blur();
  console.log('H ora vuota', await pref.locator('#riflessioneOra').inputValue(), JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riflessione)));
  await pref.locator('#riflessioneOra').fill('23:30');
  await pref.locator('#riflessioneSpesa').fill('0');
  await pref.locator('#riflessioneSpesa').blur();
  await pref.locator('#riflessionePausa').fill('999');
  await pref.locator('#riflessionePausa').blur();
  await pref.waitForTimeout(500);
  console.log('H dopo', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riflessione)), await pref.locator('#riflessioneSpesa').inputValue(), await pref.locator('#riflessionePausa').inputValue());
  await pref.locator('#riflessioneSpesa').scrollIntoViewIfNeeded();
  await pref.screenshot({ path: `${SHOTS}/H-avanzate.png` });
  console.log('H stima', await pref.locator('#riflessioneStima').innerText());
});
