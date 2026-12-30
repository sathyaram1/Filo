// #1302.1 giro 1: la richiesta di «Continua» nella chat dei mazzi non è una bolla dell'utente, e niente di salvato si perde.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { mkdirSync } from 'node:fs';

const RICHIESTA = 'Continua da dove ti sei interrotto, senza ripetere quello che hai già scritto.';
const TAGLIO = 'La risposta si è interrotta qui: ha raggiunto la lunghezza massima.';
const TAGLIO_SERVIZIO = 'La risposta si è interrotta qui: il servizio AI si è fermato a metà.';

// Il primo seguito si taglia di nuovo, il secondo chiude; con __lento la chiamata aspetta, per fermarla.
async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.DECKS_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__visti = [];
    let seguiti = 0;
    const risposta = async ({ attempts, messages, signal }) => {
      const fatto = (text, finishReason = 'stop') => ({ text, finishReason, model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [] });
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('deck builder per Magic')) return fatto('{}');
      globalThis.__visti.push(messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: m.content })));
      if (globalThis.__lento) {
        await new Promise((ok, no) => {
          const t = setTimeout(ok, 20_000);
          signal?.addEventListener?.('abort', () => { clearTimeout(t); no(Object.assign(new Error('fermata'), { name: 'AbortError' })); });
        });
      }
      if (!JSON.stringify(messages.at(-1).content).includes('Continua da dove ti sei interrotto')) return fatto('Prima parte', 'length');
      seguiti += 1;
      return seguiti === 1 ? fatto('seconda parte', 'length') : fatto('terza e ultima parte.');
    };
    const P = globalThis.SN_PROVIDERS;
    P.completeWithFallback = risposta;
    P.streamCompleteWithFallback = async (o) => {
      const r = await risposta(o);
      try { o.onDelta && o.onDelta(r.text); } catch (_) {}
      return r;
    };
  });
}

const salvata = (app) => app.evaluate(async () => {
  const K = globalThis.SN_CONST.STORAGE_KEYS.DECK_CHATS;
  const all = (await globalThis.chrome.storage.local.get(K))[K] || {};
  return Object.values(all)[0]?.messages || [];
});

async function apriMazzo(app, openTab) {
  await home(app);
  const p = await openTab('filo://decks/decks.html');
  await p.waitForLoadState('domcontentloaded');
  await p.click('#newDeck');
  await expect(p.locator('#screenBuilder')).toBeVisible();
  return p;
}

test('due «Continua» di fila, uno fermato e riprovato: nessuna bolla in più, neanche riaprendo', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const p = await apriMazzo(app, openTab);
  await p.fill('#chatInput', 'che ne pensi?');
  await p.press('#chatInput', 'Enter');
  const continua = p.locator('[data-continua]');
  await expect(continua).toBeVisible({ timeout: 15_000 });

  await continua.click();
  await expect(p.locator('.dk-msg-bot').last()).toContainText('seconda parte', { timeout: 15_000 });
  await expect(p.locator('.dk-msg-user:visible')).toHaveText(['che ne pensi?']);

  await app.evaluate(() => { globalThis.__lento = true; });
  await continua.click();
  await expect(p.locator('#chatWait')).toBeVisible();
  await expect(p.locator('.dk-msg-user:visible')).toHaveText(['che ne pensi?']);
  await p.click('#chatStop');
  await expect(p.locator('.dk-msg-stopped')).toBeVisible();
  await expect(p.locator('#chatLog')).not.toContainText('Continua da dove');
  await app.evaluate(() => { globalThis.__lento = false; });
  await p.reload();
  await expect(p.locator('.dk-msg-stopped')).toBeVisible({ timeout: 15_000 });
  await expect(p.locator('.dk-msg-user:visible')).toHaveText(['che ne pensi?']);
  await p.locator('[data-retry]').click();
  await expect(p.locator('.dk-msg-bot').last()).toContainText('terza e ultima parte.', { timeout: 15_000 });
  await expect(p.locator('.dk-msg-bot')).toHaveCount(3);
  await expect(p.locator('.dk-msg-user:visible')).toHaveText(['che ne pensi?']);
  mkdirSync('tests/.shots', { recursive: true });
  await p.screenshot({ path: 'tests/.shots/1302.1-giro1-due-seguiti.png' });

  // Il modello ha ricevuto domanda, pezzi e richieste, nell'ordine.
  const ultimo = await app.evaluate(() => globalThis.__visti.at(-1));
  expect(ultimo.map((m) => m.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
  expect((await salvata(app)).map((m) => m.who)).toEqual(['user', 'bot', 'user', 'bot', 'user', 'bot']);
});

test('una chat salvata prima: la richiesta sparisce dalla vista, il salvato resta intero, la stessa frase scritta a mano si vede', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const p = await apriMazzo(app, openTab);
  await expect.poll(() => p.url()).toContain('#/deck/');
  const vecchia = [
    { who: 'user', text: 'prima domanda' },
    { who: 'bot', turn: 'a.1', reply: `Un pezzo\n${TAGLIO}` },
    { who: 'user', text: RICHIESTA },
    { who: 'bot', turn: 'a.2', reply: `altro pezzo\n${TAGLIO_SERVIZIO}` },
    { who: 'user', text: RICHIESTA },
    { who: 'bot', turn: 'a.3', reply: 'fine.' },
    { who: 'user', text: RICHIESTA },
    { who: 'bot', turn: 'a.4', reply: 'già finita.' },
  ];
  await app.evaluate(async (_e, { messages, id }) => {
    const K = globalThis.SN_CONST.STORAGE_KEYS.DECK_CHATS;
    await globalThis.chrome.storage.local.set({ [K]: { [id]: { messages, updatedAt: Date.now() } } });
  }, { messages: vecchia, id: decodeURIComponent(p.url().split('#/deck/')[1].split(/[/?]/)[0]) });
  await p.reload();
  await expect(p.locator('.dk-msg-bot')).toHaveCount(4, { timeout: 15_000 });
  await expect(p.locator('.dk-msg-user:visible')).toHaveText(['prima domanda', RICHIESTA]);
  await p.screenshot({ path: 'tests/.shots/1302.1-giro1-vecchia.png' });
  expect(await salvata(app)).toEqual(vecchia);

  await p.fill('#chatInput', 'e adesso?');
  await p.press('#chatInput', 'Enter');
  await expect(p.locator('.dk-msg-bot')).toHaveCount(5);
  await expect(p.locator('.dk-msg-bot').last()).toContainText('Prima parte', { timeout: 15_000 });
  await expect.poll(async () => (await salvata(app)).length).toBe(10);
  expect((await salvata(app)).slice(0, 8)).toEqual(vecchia);
});
