// #1602 — «cambia il modello del deck builder», «metti qualcosa di più veloce» funzionano: la chat riconosce la
// funzione coi nomi delle persone (anche una famiglia), legge i modelli usabili, chiede l'OK dicendo il modello di
// adesso, e dopo il sì Opzioni → Modelli mostra la catena nuova; anche coi Modelli predefiniti accesi, dove la scelta
// sta sopra di loro e si toglie con «di serie» o da Opzioni. Senza il lavoro Filo rispondeva che non poteva.

import { test, expect } from './fixtures/electron.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd, CONFIRM_HOST } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

const OPTIONS_URL = 'filo://options/options.html';
const CATALOGO = [
  { id: 'deepseek/deepseek-v4-flash', pricing: { prompt: '0.00000009', completion: '0.00000018' } },
  { id: 'anthropic/claude-haiku-4.5', pricing: { prompt: '0.000001', completion: '0.000005' } },
];

async function listino(app) {
  await app.evaluate((_e, catalogo) => {
    const vero = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const url = String((input && input.url) || input);
      if (/^https:\/\/openrouter\.ai\/api\/v1\/models/.test(url)) {
        const data = url.includes('output_modalities') ? [] : catalogo;
        return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return vero(input, init);
    };
  }, CATALOGO);
}

async function configura(app, predefiniti) {
  await app.evaluate(async (_e, p) => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: p, modelRegistry: T.registry, models: { ...T.models }, apiKeys: { openrouter: 'k-test' }, modelliScelti: {},
    });
  }, predefiniti);
}

async function homeDi(app) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const p = app.windows().find((w) => { try { return w.url().startsWith('filo://newtab') && !w.url().includes('incognito'); } catch (_) { return false; } });
    if (p) { await p.waitForLoadState('domcontentloaded'); return p; }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('home non trovata');
}

// Un giro per elemento; `__visto` raccoglie tutto quello che il modello riceve, esiti degli strumenti compresi.
async function modelloFinto(app, giri) {
  await app.evaluate(async (_e, g) => {
    globalThis.__visto = [];
    let n = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      const giro = g[Math.min(n, g.length - 1)];
      n += 1;
      globalThis.__visto.push(messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n'));
      const calls = giro.toolCalls || [];
      for (const c of calls) { try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {} }
      if (giro.text) { try { onDelta && onDelta(giro.text); } catch (_) {} }
      return {
        model: attempts[0].model, provider: attempts[0].provider, usage: {},
        text: giro.text || '', toolCalls: calls, reasoningDetails: [], finishReason: calls.length ? 'tool_calls' : 'stop',
      };
    };
  }, giri);
}
const cambia = (valore, id = 'm1') => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'modello_funzione', valore }) });
const leggi = (cerca, id = 'l1') => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca }) });
const impostazioni = (app) => app.evaluate(async () => globalThis.SN_STORAGE.getSettings());
const visto = (app) => app.evaluate(() => (globalThis.__visto || []).join('\n'));

async function scrivi(page, testo) {
  await page.bringToFront();
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
}

async function conferma(chat) {
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  const testo = await confirmText(chat);
  await scrollConfirmToEnd(chat);
  const t0 = Date.now();
  await clickConfirm(chat, 'ok');
  return { testo, t0 };
}

test('«cambia il modello del deck builder con haiku»: OK col modello di adesso, poi le quattro funzioni dei Mazzi in Opzioni', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await listino(app);
  await configura(app, false);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  const mazzi = [A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER];

  await modelloFinto(app, [
    { toolCalls: [leggi('modello del deck builder'), cambia('deck builder: claude')] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto: i Mazzi usano claude.' },
  ]);
  await scrivi(chat, 'cambia il modello del deck builder con haiku, è lentissimo');
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await chat.screenshot({ path: 'tests/.shots/conferma-mazzi-adesso.png' });
  const { testo, t0 } = await conferma(chat);
  expect(testo).toMatch(/Modello per «Mazzi: chat di ricerca carte, parere su una carta, etichette automatiche, filtro dei risultati di ricerca»/);
  // I Mazzi girano su due catene: «Adesso» le dice tutte e due, e nessun confronto prende la prima per tutte (#1804.1).
  expect(testo).toMatch(/Adesso:\s*chat di ricerca carte, parere su una carta: deepseek, ripiego gemma; etichette automatiche, filtro dei risultati di ricerca: deepseek-flash, ripiego gemma-lite \(nella tua configurazione\)/);
  expect(testo).not.toMatch(/quello che usa adesso/);
  await expect.poll(async () => { const s = await impostazioni(app); return mazzi.map((a) => s.models[a]); }, { timeout: 8_000 }).toEqual(mazzi.map(() => 'claude'));
  // L'attesa si misura: dal sì al cambio salvato.
  const attesa = Date.now() - t0;
  console.log(`[misura] dal sì al modello cambiato: ${attesa} ms`);
  expect(attesa).toBeLessThan(3000);
  // La chat ha letto il modello di adesso e i modelli usabili; dopo il sì le dice chi serve quello nuovo.
  const tutto = await visto(app);
  expect(tutto).toMatch(/Mazzi — chat di ricerca carte: /);
  expect(tutto).toMatch(/claude → anthropic\/claude-haiku-4\.5[^,\n]*.*servito da: Anthropic, il produttore/);
  await expect.poll(() => visto(app), { timeout: 10_000 }).toMatch(/Ora usa claude \(nella tua configurazione\): anthropic\/claude-haiku-4\.5 servito da Anthropic, il produttore/);

  const opzioni = await openTab(OPTIONS_URL);
  const cella = opzioni.locator('#modelsGrid > div').filter({ has: opzioni.locator('label', { hasText: 'Mazzi — chat di ricerca carte' }) });
  await expect(cella.locator('.sn-chain-input').first()).toHaveValue('claude', { timeout: 8_000 });
});

test('«metti qualcosa di più veloce sul correttore» senza nome: Filo legge i modelli, propone, e dopo il sì cambia', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await listino(app);
  await configura(app, false);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);

  await modelloFinto(app, [
    { toolCalls: [leggi('modelli più veloci per il correttore')] },
    { text: 'Propongo deepseek-flash, servito da host indipendenti.', toolCalls: [cambia('correttore: deepseek-flash', 'm2')] },
    { text: 'Fatto.' },
  ]);
  await scrivi(chat, 'metti qualcosa di più veloce sul correttore');
  // Con le righe arriva come usarle: dire il modello di adesso e proporne uno dell'elenco (#1804.1).
  await expect.poll(() => visto(app), { timeout: 10_000 })
    .toMatch(/Nella riga «registro dei modelli» qui sopra ci sono i modelli che si possono usare adesso\. Prima di cambiare il modello di una funzione di' all'utente quello di adesso/);
  const tutto = await visto(app);
  // Il modello di adesso di ogni funzione e, per ogni modello usabile, prezzo e chi lo serve.
  expect(tutto).toMatch(/Dettatura \(trascrizione audio dal microfono\): /);
  // I prezzi all'italiana, come ogni numero che l'utente legge (#1261).
  expect(tutto).toMatch(/deepseek-flash → deepseek\/deepseek-v4-flash[^;\n]*0,09 \$ entrata[^;\n]*; servito da: host indipendenti ammessi da Filo/);
  await conferma(chat);
  await expect.poll(async () => { const s = await impostazioni(app); return [s.models[A.SPELLCHECK_SEMANTIC], s.models[A.SPELLCHECK_CONTEXT]]; }, { timeout: 8_000 })
    .toEqual(['deepseek-flash', 'deepseek-flash']);
});

test('coi Modelli predefiniti: la scelta va sopra di loro, Opzioni la mostra una volta, «di serie» la toglie', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await listino(app);
  await configura(app, true);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);

  await modelloFinto(app, [
    { toolCalls: [cambia('dettatura: nemotron-asr')] },
    { text: 'Ti chiedo conferma.' },
    { text: 'Fatto.' },
  ]);
  await scrivi(chat, 'per la dettatura usa nemotron');
  const { testo } = await conferma(chat);
  // Il modello di adesso lo dice il confronto dei costi; «Adesso» non lo ripete.
  expect(testo).toMatch(/quello che usa adesso \(«whisper»\)/);
  expect(testo).not.toMatch(/Adesso:/);
  await expect.poll(async () => ((await impostazioni(app)).modelliScelti || {})[A.TRANSCRIBE_AUDIO], { timeout: 8_000 }).toBe('nemotron-asr');
  await expect.poll(() => visto(app), { timeout: 10_000 }).toMatch(/Ora usa nemotron-asr \(scelto da te sopra i Modelli predefiniti\): \S+ servito da host indipendenti ammessi da Filo/);

  // Opzioni → Modelli la mostra nell'elenco delle funzioni cambiate, una volta sola.
  const opzioni = await openTab(OPTIONS_URL);
  const riga = opzioni.locator(`#sceltePerFunzioneList > [data-action="${A.TRANSCRIBE_AUDIO}"]`);
  await expect(riga).toHaveCount(1, { timeout: 8_000 });
  await expect(opzioni.locator('#sceltePerFunzioneList > *')).toHaveCount(1);
  await opzioni.screenshot({ path: 'tests/.shots/opzioni-modelli-scelti.png' });

  // «Di serie» dalla chat la toglie, e la pagina aperta lo segue da sé.
  await modelloFinto(app, [{ toolCalls: [cambia('dettatura: di serie', 'm3')] }, { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }]);
  await scrivi(chat, 'rimetti la dettatura di serie');
  await conferma(chat);
  await expect.poll(async () => ((await impostazioni(app)).modelliScelti || {})[A.TRANSCRIBE_AUDIO], { timeout: 8_000 }).toBe('');
  await expect(riga).toHaveCount(0, { timeout: 8_000 });
});

test('una famiglia coi Modelli predefiniti: «deck builder» cambia le quattro funzioni dei Mazzi sopra di loro', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await listino(app);
  await configura(app, true);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  const mazzi = [A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER];
  await modelloFinto(app, [{ toolCalls: [cambia('deck builder: claude')] }, { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }]);
  await scrivi(chat, 'metti haiku sul deck builder');
  const { testo } = await conferma(chat);
  await expect.poll(async () => { const s = (await impostazioni(app)).modelliScelti || {}; return mazzi.map((a) => String(s[a] || '').split(',')[0].trim()); }, { timeout: 8_000 })
    .toEqual(mazzi.map(() => 'claude'));
  // #1804.2 — la frase a cui l'utente dice sì dà i ripieghi di ogni funzione, gli stessi che si salvano.
  const s = (await impostazioni(app)).modelliScelti || {};
  expect([s[A.DECKS_CHAT], s[A.DECKS_AUTOTAG]]).toEqual(['claude, gemma', 'claude, gemma-lite']);
  expect(testo).toMatch(/Se non risponde, come il predefinito: chat di ricerca carte, parere su una carta passano a «gemma»; etichette automatiche, filtro dei risultati di ricerca passano a «gemma-lite»\./);
  expect(testo).not.toMatch(/Se non risponde passa a «gemma», come il predefinito/);
});

// #1804.2 — la chat che cerca solo il nome della funzione riceve, col modello di adesso, i modelli usabili e come proporli.
test('«correttore» letto da solo: arrivano anche il registro dei modelli e come proporne uno', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await listino(app);
  await configura(app, false);
  await modelloFinto(app, [{ toolCalls: [leggi('correttore')] }, { text: 'Ecco cosa usa.' }]);
  await scrivi(chat, 'metti qualcosa di più veloce sul correttore');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Ecco cosa usa.' })).toBeVisible({ timeout: 20_000 });
  const tutto = await visto(app);
  expect(tutto).toMatch(/Errori del correttore \(controllo rapido\)[^\n]*: \S/);
  expect(tutto).toMatch(/deepseek-flash → deepseek\/deepseek-v4-flash[^;\n]*\$0\.09 entrata/);
  expect(tutto).toMatch(/Nella riga «registro dei modelli» qui sopra ci sono i modelli che si possono usare adesso/);
});

// #1804 — la stessa regola del controllo prima dell'OK vale coi nomi delle persone: un modello che non partirebbe non
// chiede la conferma, e la famiglia resta com'era.
test('solo pesi aperti: «deck builder: claude» si rifiuta prima dell\'OK, i Mazzi restano come sono', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await configura(app, false);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ openWeightsOnly: true }));
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  const mazzi = [A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER];
  const prima = (await impostazioni(app)).models;
  await modelloFinto(app, [{ toolCalls: [cambia('deck builder: claude')] }, { text: 'Non parte.' }]);
  await scrivi(chat, 'metti haiku sul deck builder');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Non parte.' })).toBeVisible({ timeout: 20_000 });
  await expect(chat.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(await visto(app)).toMatch(/non parte con «solo modelli a pesi aperti»/);
  const dopo = (await impostazioni(app)).models;
  expect(mazzi.map((a) => dopo[a])).toEqual(mazzi.map((a) => prima[a]));
});

// #1804.1 — i modelli che la chat legge sono quelli che la conferma accetta: uno che adesso non partirebbe non è
// nell'elenco, resta solo il conto di quelli lasciati fuori.
test('solo pesi aperti: la lettura dei modelli lascia fuori claude e dice quanti non partono', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await listino(app);
  await configura(app, false);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ openWeightsOnly: true }));
  await modelloFinto(app, [{ toolCalls: [leggi('modelli più veloci per il correttore')] }, { text: 'Ecco i modelli.' }]);
  await scrivi(chat, 'quali modelli posso mettere sul correttore?');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Ecco i modelli.' })).toBeVisible({ timeout: 20_000 });
  const tutto = await visto(app);
  const registro = (tutto.match(/[^\n]*registro dei modelli \(soprannome → modello vero\)[^\n]*/) || [''])[0];
  expect(registro, 'la riga del registro non è arrivata').toMatch(/deepseek-flash → deepseek\/deepseek-v4-flash/);
  expect(registro).not.toMatch(/claude → anthropic/);
  expect(registro).toMatch(/\(\d+ (altro non parte|altri non partono) adesso, per la politica sui modelli o le impostazioni: non proporli\)/);
});

// #1804.1 — una famiglia tornata di serie può finire su catene diverse: la risposta e la riga dell'attività le dicono
// tutte, ognuna col suo nome, non quella della prima funzione per tutte e quattro.
test('«mazzi: di serie» coi modelli propri: la risposta e l\'attività dicono il modello di ogni funzione dei Mazzi', async ({ app, shell }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await listino(app);
  await configura(app, false);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  const mazzi = [A.DECKS_CHAT, A.DECKS_OPINION, A.DECKS_AUTOTAG, A.DECKS_SEARCH_FILTER];
  await app.evaluate(async (_e, mz) => {
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ models: { ...s.models, ...Object.fromEntries(mz.map((a) => [a, 'claude'])) } });
  }, mazzi);
  await modelloFinto(app, [{ toolCalls: [cambia('mazzi: di serie')] }, { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }]);
  await scrivi(chat, 'rimetti i mazzi di serie');
  await conferma(chat);
  await expect.poll(async () => { const s = await impostazioni(app); return mazzi.map((a) => s.models[a]); }, { timeout: 8_000 })
    .toEqual(['deepseek, gemma', 'deepseek, gemma', 'deepseek-flash, gemma-lite', 'deepseek-flash, gemma-lite']);
  const veri = await app.evaluate(() => {
    const reg = globalThis.SN_TEST_MODELS.registry;
    return ['deepseek', 'deepseek-flash'].map((n) => reg[n].model);
  });

  await expect.poll(() => visto(app), { timeout: 10_000 }).toMatch(/Impostazione applicata: Modello per «Mazzi/);
  const esito = ((await visto(app)).match(/[^\n]*Impostazione applicata: Modello per «Mazzi[^\n]*/) || [''])[0];
  expect(esito).toMatch(/chat di ricerca carte, parere su una carta: deepseek, ripiego gemma; etichette automatiche, filtro dei risultati di ricerca: deepseek-flash, ripiego gemma-lite \(nella tua configurazione\)/);
  for (const m of veri) expect(esito, `l'esito non nomina ${m}`).toContain(`${m} servito da`);
  // La riga sta nell'attività del messaggio, che a risposta finita si ripiega: conta il testo che ci si legge aprendola.
  const riga = chat.locator('.dash-activity-row', { hasText: 'Impostato · ' }).last();
  for (const m of veri) await expect(riga).toContainText(m, { timeout: 10_000 });
});

// #1804.1 — il modello di adesso si conta in un posto: con una catena salvata su un modello ritirato la lettura e la
// conferma dicono tutte e due il sostituto, quello che parte davvero.
test('un modello ritirato: la lettura e la conferma dicono lo stesso modello di adesso', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'conservativo');
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const chat = await homeDi(app);
  await listino(app);
  await configura(app, false);
  const A = await app.evaluate(() => globalThis.SN_CONST.ACTIONS);
  await app.evaluate(async (_e, az) => {
    const s = await globalThis.SN_STORAGE.getSettings();
    await globalThis.SN_STORAGE.updateSettings({ models: { ...s.models, ...Object.fromEntries(az.map((a) => [a, 'anthropic/claude-3.5-haiku'])) } });
  }, [A.SPELLCHECK_SEMANTIC, A.SPELLCHECK_CONTEXT]);
  await modelloFinto(app, [{ toolCalls: [leggi('modello del correttore'), cambia('correttore: deepseek-flash')] }, { text: 'Ti chiedo conferma.' }, { text: 'Fatto.' }]);
  await scrivi(chat, 'metti deepseek-flash sul correttore');
  const { testo } = await conferma(chat);
  expect(testo).toMatch(/Adesso:\s*anthropic\/claude-haiku-4\.5 \(nella tua configurazione\)/);
  await expect.poll(() => visto(app), { timeout: 10_000 }).toMatch(/: anthropic\/claude-haiku-4\.5 \(nella tua configurazione\)/);
  expect(await visto(app)).not.toMatch(/: anthropic\/claude-3\.5-haiku/);
});
