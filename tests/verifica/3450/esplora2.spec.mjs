// Esplorazione del giro 3, da cancellare.
import { test } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

const S = 'tests/.shots/e3450';
mkdirSync(S, { recursive: true });
test.describe.configure({ retries: 0 });

const PROVE = {
  spegni: ['riflessione', 'false'], ora: ['ora_riflessione', '21'], argomento: ['argomento_riflessione', 'non guardare più le ricerche'],
  pausa: ['pausa_riflessione', 'mezz\'ora'], spesa: ['spesa_riflessione', '20 centesimi'], batteria: ['batteria_riflessione', '30%'],
};
test('E a parole in chat, una per volta', async ({ app }) => {
  test.setTimeout(180000);
  await homeIntera(app);
  await app.evaluate(async () => { const T = globalThis.SN_TEST_MODELS; await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry }); });
  const casa = await home(app);
  for (const [n, [chiave, valore]] of Object.entries(PROVE)) {
    await modelloFinto(app, [{ toolCalls: [{ id: `a${n}`, name: 'impostazioni', arguments: JSON.stringify({ azione: 'imposta', chiave, valore }) }] }, { text: `Fatto ${n}.` }]);
    await casa.locator('#input').fill(`cambia la riflessione: ${n}`);
    await casa.locator('#input').press('Enter');
    const ok = await casa.locator('.dash-bubble', { hasText: `Fatto ${n}.` }).first().waitFor({ timeout: 8000 }).then(() => true, () => false);
    await casa.screenshot({ path: `${S}/e-${n}.png` });
    const r = await app.evaluate(async () => ({ s: (await globalThis.SN_STORAGE.getSettings()).riflessione, n: (globalThis.__chatFinta_calls || []).length, t: (globalThis.__chatFinta_calls || []).flat().filter((m) => m.role === 'tool').map((m) => String(m.content).slice(0, 300)).slice(-1) }));
    console.log(n, ok, JSON.stringify(r));
    if (!ok) { await casa.keyboard.press('Escape'); await casa.waitForTimeout(500); }
  }
});

test('B tempi puliti', async ({ app }) => {
  test.setTimeout(240000);
  await homeIntera(app);
  const m = await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry });
    const Main = globalThis.SN_RIFLESSIONE_MAIN; const R = globalThis.SN_RIFLESSIONE;
    const oggi = R.giornoDi(Date.now());
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ora = Date.now();
    const ev = Array.from({ length: 20000 }, (_, i) => E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito${i % 500}.example/${i}`, titolo: `Pagina numero ${i} ${i % 5 ? 'giardino' : 'orto'} con un titolo lungo` }, { ts: new Date(ora - (20000 - i) * 120000 - 3600e3).toISOString(), dispositivo: qui }));
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
    const finte = Array.from({ length: 8000 }, (_, i) => ({ id: `z${i}`, url: `https://chiuso${i % 700}.example/${i}`, title: `Chiusa ${i} giardino`, summary: 'un riassunto della pagina con parecchie parole dentro per farla lunga', closedAt: new Date(ora - i * 60000).toISOString() }));
    globalThis.SN_ARCHIVED_TABS.list = async () => finte;
    for (let i = 0; i < 30; i++) await require('./src/main/services/accaduti').barra({ testo: i % 2 ? `giardino zz${i}` : `qwe${i}`, dove: 'filo', risultati: 0 }).catch(() => {});
    return oggi;
  }).catch((e) => String(e));
  console.log('prep', m);
  const giro = (torna) => app.evaluate(async (_e, torna) => {
    const Main = globalThis.SN_RIFLESSIONE_MAIN; const R = globalThis.SN_RIFLESSIONE;
    const oggi = R.giornoDi(Date.now());
    const mando = (testo) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, testo, dove: 'filo', risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } });
    if (!torna) for (let i = 0; i < 30; i++) await mando(i % 2 ? `giardino zz${i}` : `qwe${i}`);
    let chiamata = 0;
    Main.imposta({ adesso: () => Date.now() + 1000, chiama: async () => { chiamata = Date.now(); return { text: 'fatto', toolCalls: [], usd: 0.01 }; }, stima: async () => 0.01 });
    await globalThis.SN_STORAGE.setRaw('filo_riflessione', null);
    let ultimo = Date.now(); let peggiore = 0; let somma = 0;
    const t = setInterval(() => { const o = Date.now(); const d = o - ultimo - 20; if (d > 50) somma += d; peggiore = Math.max(peggiore, d); ultimo = o; }, 20);
    const stop = new AbortController();
    const inizio = Date.now();
    let fermo = 0;
    if (torna) setTimeout(() => { fermo = Date.now(); stop.abort(); }, torna);
    const r = await Main.rifletti(oggi, stop.signal);
    clearInterval(t);
    return { r, totale: Date.now() - inizio, prontaDopo: chiamata && chiamata - inizio, peggiore, somma, dopoIlRitorno: fermo ? Date.now() - fermo : null };
  }, torna);
  console.log('B', JSON.stringify(await giro(0)));
  console.log('B di nuovo', JSON.stringify(await giro(0)));
  console.log('B torna', JSON.stringify(await giro(200)));
  console.log('ricerca sola', await app.evaluate(async () => { const t = Date.now(); await globalThis.SN_CODA_FILO.cerca('giardino zz1', { incognito: false }); return Date.now() - t; }));
});
