// Esplorazione del giro 3, da cancellare.
import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera, campoRicerca } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const S = 'tests/.shots/e3450';
mkdirSync(S, { recursive: true });

const impara = (valore) => ({ name: 'impostazioni', id: valore, args: { azione: 'imposta', chiave: 'parole_barra', valore, fonte: 'x', perche: 'y' } });
async function prepara(app, copione, settings = {}) {
  await homeIntera(app);
  await app.evaluate(async (_e, { copione, settings }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry, ...settings });
    globalThis.__rifl = { copione, chiamate: [] };
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const base = { provider: attempts[0].provider, model: attempts[0].model, usage: { promptTokens: 2000, completionTokens: 50, costUsd: 0.01 } };
      if (!String(messages[0].content).includes('rileggi la sua giornata')) return { ...base, text: '{}' };
      const r = globalThis.__rifl;
      r.chiamate.push(JSON.parse(JSON.stringify(messages)));
      const giro = r.copione.shift();
      return { ...base, text: giro ? '' : 'fatto', toolCalls: (giro || []).map((c) => ({ id: c.id, name: c.name, arguments: JSON.stringify(c.args) })) };
    };
    const R = globalThis.SN_RIFLESSIONE;
    const sera = R.apre(R.giornoDi(Date.now()), '22:00') + 60000;
    globalThis.SN_RIFLESSIONE_MAIN.imposta({ adesso: () => Math.max(Date.now() + 1000, sera), fermo: () => 1200, batteria: async () => null });
  }, { copione, settings });
}
const visita = (app, titolo, url) => app.evaluate((_e, v) => globalThis.SN_IL_FILO.registraVisita(v, { incognito: false }), { url, titolo });
const rifletti = (app) => app.evaluate(() => globalThis.SN_RIFLESSIONE_MAIN.controlla());
const parole = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).paroleBarra);
const aVuoto = (app, testo, dove = 'filo') => app.evaluate((_e, m) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, ...m, risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } }), { testo, dove });

test('A pagine delicate nell app vera: campo password visto, sito segnato, casa, scheda chiusa', async ({ app }) => {
  test.setTimeout(120000);
  await prepara(app, []);
  await visita(app, 'Referto SEGRETOUNO', 'https://area.example/referto?t=GETTONE1');
  await visita(app, 'Referto SEGRETODUE', 'http://192.168.1.1/referto');
  await visita(app, 'Referto PUBBLICO', 'https://blog.example/referto');
  await app.evaluate(async () => {
    await globalThis.SN_DELICATE.segnaCampi('https://area.example/login');
  });
  await aVuoto(app, 'referto');
  await aVuoto(app, '/referto', 'comando');
  console.log('A', JSON.stringify(await rifletti(app)));
  const { chiamate } = await app.evaluate(() => globalThis.__rifl);
  const t = chiamate[0][1].content;
  console.log(t.slice(t.indexOf('# le ricerche')));
  expect(t).not.toMatch(/SEGRETO|GETTONE|192\.168/);
});

test('B tempi: archivio grande e molte ricerche a vuoto', async ({ app }) => {
  test.setTimeout(240000);
  await prepara(app, []);
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ora = Date.now();
    const ev = Array.from({ length: 20000 }, (_, i) => E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito${i % 500}.example/${i}`, titolo: `Pagina numero ${i} ${i % 5 ? 'giardino' : 'orto'} con un titolo lungo` }, { ts: new Date(ora - (20000 - i) * 60000).toISOString(), dispositivo: qui }));
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
    const A = globalThis.SN_ARCHIVED_TABS;
    const finte = Array.from({ length: 8000 }, (_, i) => ({ id: `z${i}`, url: `https://chiuso${i % 700}.example/${i}`, title: `Chiusa ${i} giardino`, summary: 'un riassunto della pagina con parecchie parole dentro per farla lunga', closedAt: new Date(ora - i * 60000).toISOString() }));
    A.list = async () => finte;
  });
  for (let i = 0; i < 30; i++) await aVuoto(app, i % 2 ? `giardino zz${i}` : `qwe${i}`);
  await aVuoto(app, 'giardino');
  const m = await app.evaluate(async () => {
    const Main = globalThis.SN_RIFLESSIONE_MAIN;
    let ultimo = Date.now(); let peggiore = 0; let somma = 0;
    const t = setInterval(() => { const o = Date.now(); const d = o - ultimo - 20; if (d > 50) somma += d; peggiore = Math.max(peggiore, d); ultimo = o; }, 20);
    const inizio = Date.now();
    const p = Main.controlla();
    let pronta = 0;
    while (!globalThis.__rifl.chiamate.length && Date.now() - inizio < 200000) await new Promise((r) => setTimeout(r, 20));
    pronta = Date.now() - inizio;
    const r = await p; clearInterval(t);
    return { r, pronta, peggiore, somma };
  });
  console.log('B', JSON.stringify(m));
  // chi torna mentre prepara
  await app.evaluate(async () => { await globalThis.SN_STORAGE.setRaw('filo_riflessione', null); globalThis.__rifl.chiamate = []; });
  const n = await app.evaluate(async () => {
    const Main = globalThis.SN_RIFLESSIONE_MAIN;
    const p = Main.controlla();
    await new Promise((r) => setTimeout(r, 300));
    Main.imposta({ fermo: () => 0 });
    const t = Date.now();
    const r = await p;
    return { r, fermata: Date.now() - t, chiamate: globalThis.__rifl.chiamate.length };
  });
  console.log('B torna', JSON.stringify(n));
});

test('C scrittura lenta, markup, incognito, riga stretta', async ({ app, shell }) => {
  test.setTimeout(120000);
  await prepara(app, [[impara('gatti = orche'), impara('<img src=x onerror=alert(1)> = orche marine'), impara('felini = orche')]]);
  await visita(app, 'Orche marine del Nord <b>x</b>', 'https://mare.example/orche');
  const casa = await home(app);
  const campo = await campoRicerca(casa);
  for (const k of 'gatti') { await casa.keyboard.type(k); await casa.waitForTimeout(700); }
  await casa.waitForTimeout(3000);
  await campo.press('Escape');
  await aVuoto(app, '<img src=x onerror=alert(1)>');
  await aVuoto(app, 'felini');
  console.log('C eventi', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_IL_FILO.accaduti({ tipi: ['barra'] }, { incognito: false })).map((e) => [e.dove, e.testo, e.risultati]))));
  console.log('C', JSON.stringify(await rifletti(app)), JSON.stringify(await parole(app)));
  const riga = casa.locator('.dash-riflessione');
  await expect(riga).toHaveCount(1);
  await riga.locator('.dash-pagine-testa').click();
  await casa.screenshot({ path: `${S}/c-riga.png` });
  console.log(await riga.locator('.dash-riflessione-voce').allTextContents());
  const v = riga.locator('.dash-riflessione-voce').first();
  await v.click({ button: 'right' });
  await casa.waitForTimeout(500);
  console.log('menu voce', JSON.stringify(await menuDi(casa).scritte()));
  await casa.keyboard.press('Escape');
  await (await campoRicerca(casa)).fill('<img src=x onerror=alert(1)>');
  await casa.waitForTimeout(1500);
  await casa.screenshot({ path: `${S}/c-cerca.png` });
  expect(await casa.locator('#cercaRisultati img[src="x"]').count()).toBe(0);
  // si cancella la cronologia del sito: riga e parola
  await app.evaluate(async () => { await globalThis.SN_IL_FILO.cancellaPagine?.({}); });
});

test('D crediti finiti: tasto destro; e proposte allo scuro in finestra stretta', async ({ app }) => {
  test.setTimeout(120000);
  await prepara(app, [[impara('bollette = enel energia'), impara('luce = enel energia')]], { autonomia: { livello: 'conservativo' }, theme: 'dark' });
  await visita(app, 'Enel Energia, la tua fornitura', 'https://enel.example/fornitura');
  await aVuoto(app, 'bollette'); await aVuoto(app, 'luce');
  const casa = await home(app);
  await rifletti(app);
  const riga = casa.locator('.dash-riflessione');
  await riga.locator('.dash-pagine-testa').click();
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.setSize(620, 700); });
  await casa.waitForTimeout(800);
  await casa.screenshot({ path: `${S}/d-stretta.png` });
  // «Fallo» dal tasto destro
  await riga.locator('.dash-riflessione-voce').first().click({ button: 'right' });
  await expect.poll(() => menuDi(casa).scritte()).toEqual(expect.arrayContaining(['Fallo', 'No']));
  await menuDi(casa).scegli('Fallo');
  await expect.poll(() => parole(app)).toEqual({ 'bollette = enel energia': 2 });
  await casa.reload();
  await expect(riga).toHaveCount(1);
  console.log('D', await riga.locator('.dash-pagine-testo').textContent());
});

test('E a parole in chat e in incognito', async ({ app }) => {
  test.setTimeout(120000);
  await prepara(app, []);
  const casa = await home(app);
  await modelloFinto(app, [{ toolCalls: [
    { id: 'a', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'riflessione', valore: 'false' }) },
    { id: 'b', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'ora_riflessione', valore: '21' }) },
    { id: 'c', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'argomento_riflessione', valore: 'non guardare più le ricerche' }) },
    { id: 'd', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'pausa_riflessione', valore: 'mezz\'ora' }) },
    { id: 'e', name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave: 'spesa_riflessione', valore: '20 centesimi' }) },
  ] }, { text: 'Fatto tutto.' }]);
  await casa.locator('#input').fill('non rileggere più la giornata, e se la riaccendo dopo le 21');
  await casa.locator('#input').press('Enter');
  await expect(casa.locator('.dash-bubble', { hasText: 'Fatto tutto.' })).toBeVisible({ timeout: 20000 });
  await casa.screenshot({ path: `${S}/e-chat.png` });
  console.log('E', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riflessione)));
  const ch = await app.evaluate(() => globalThis.__chatFinta_calls.at(-1).filter((m) => m.role === 'tool').map((m) => String(m.content).slice(0, 300)));
  console.log(ch.join('\n'));
});
