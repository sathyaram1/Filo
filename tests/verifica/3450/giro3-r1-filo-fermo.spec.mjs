// #3450 giro 3 — Mentre la riflessione prepara le ricerche a vuoto Filo deve rispondere e accorgersi che l'utente è
// tornato: con un filo di qualche mese ogni ricerca si rifà da capo senza mai cedere il passo.
import { test, expect } from '../../fixtures/electron.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';

async function misura(app, { pagine, ricerche }) {
  await homeIntera(app);
  return app.evaluate(async (_e, { pagine, ricerche }) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({ useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, models: { ...T.models }, modelRegistry: T.registry });
    const Main = globalThis.SN_RIFLESSIONE_MAIN;
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ora = Date.now();
    // Quattro mesi circa di pagine, spalmate: la giornata di oggi resta normale.
    const passo = (120 * 86400e3) / pagine;
    const ev = Array.from({ length: pagine }, (_, i) => E.crea(E.TIPI.NAVIGAZIONE, { url: `https://sito${i % 500}.example/${i}`, titolo: `Pagina numero ${i} ${i % 5 ? 'giardino' : 'orto'} con un titolo lungo` }, { ts: new Date(ora - (pagine - i) * passo).toISOString(), dispositivo: qui }));
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
    for (let i = 0; i < ricerche; i++) {
      await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.FILO_BARRA, testo: `introvabile qwz${'abcdefghijklmnopqrstuvwxyz'[i]}`, dove: 'filo', risultati: 0 }, { url: 'filo://newtab/', tab: { id: 1, url: 'filo://newtab/' } });
    }
    let chiamata = 0;
    Main.imposta({ adesso: () => Date.now() + 1000, chiama: async () => { chiamata = Date.now(); return { text: 'fatto', toolCalls: [], usd: 0.01 }; }, stima: async () => 0.01 });
    const stop = new AbortController();
    let ultimo = Date.now();
    let peggiore = 0;
    const batti = () => { const o = Date.now(); peggiore = Math.max(peggiore, o - ultimo - 20); ultimo = o; };
    const t = setInterval(batti, 20);
    const inizio = Date.now();
    setTimeout(() => stop.abort(), 100);
    const r = await Main.rifletti(globalThis.SN_RIFLESSIONE.giornoDi(ora), stop.signal);
    const durata = Date.now() - inizio;
    batti();
    clearInterval(t);
    return { esito: r.esito, durata, peggiore, chiamata: chiamata ? chiamata - inizio : null };
  }, { pagine, ricerche });
}

for (const [pagine, ricerche] of [[5000, 5], [20000, 5], [20000, 15]]) {
  test(`r1 ${pagine} pagine e ${ricerche} ricerche a vuoto: chi torna subito trova Filo che risponde`, async ({ app }) => {
    test.setTimeout(120_000);
    const m = await misura(app, { pagine, ricerche });
    console.log(`[misura] ${pagine} pagine, ${ricerche} ricerche: ${JSON.stringify(m)}`);
    expect(m.peggiore).toBeLessThan(1000);
    expect(m.esito).toBe('interrotta');
  });
}
