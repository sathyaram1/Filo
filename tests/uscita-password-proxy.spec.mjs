// #2776.5 — un'uscita fermata per la password del proxy: chi guarda Filo legge la causa vera e come riprovare; il modello,
// la pagina aperta e il filo restano con la frase generica. Nella chat della nuova scheda, riaperta, e nell'Aiuto di un sito.

import { test, expect } from './fixtures/electron.mjs';
import { paginaDellAiuto } from './helpers/riquadri.mjs';

const PROXY = 'http://mario:sunshine@gate.example.net:7000';
const CAUSA = 'Non ho fatto la ricerca: conteneva la password del tuo proxy. Cambiando quella password puoi riprovare';
const GENERICA = 'non ho fatto la ricerca: conteneva una chiave di un servizio che custodisco';

// Il modello finto chiede sempre la stessa ricerca, la prima volta di ogni messaggio dell'utente, poi chiude con «Finito.».
async function prepara(app) {
  await app.evaluate(async (_e, proxy) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' }, proxy: { datacenter: proxy },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__ricerche = [];
    globalThis.__visti = [];
    globalThis.SN_WEB_SEARCH.search = async ({ query }) => {
      globalThis.__ricerche.push(query);
      return { provider: 'finto', results: [{ title: 'Brano', url: 'https://musica.example/t', snippet: 'Un brano del 1983.' }] };
    };
    const risposta = (attempts, messages, onToolCall) => {
      const t = JSON.stringify(messages);
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {}, reasoningDetails: [] };
      if (t.includes('preparare la dashboard')) return { ...base, text: '{"message":"","suggestions":[]}' };
      if (t.includes('scritto in un campo editabile')) return { ...base, text: '{"issues":[]}' };
      globalThis.__visti.push(t);
      if (t.includes('# Protocollo di risposta')) {
        const ultimo = JSON.stringify([...messages].reverse().find((m) => m.role === 'user'));
        return { ...base, text: ultimo.includes('cercami') ? '{"action":"web_search","query":"walking on sunshine"}' : '{"text":"Finito.","status":"done"}' };
      }
      const ultimo = messages.map((m) => m.role).lastIndexOf('user');
      if (messages.slice(ultimo + 1).some((m) => m.role === 'tool')) return { ...base, text: 'Finito.', toolCalls: [], finishReason: 'stop' };
      const c = { id: `r${globalThis.__visti.length}`, name: 'CERCA_WEB', arguments: '{"query":"walking on sunshine"}' };
      try { onToolCall && onToolCall({ id: c.id, name: c.name }); } catch (_) {}
      return { ...base, text: '', toolCalls: [c], finishReason: 'tool_calls' };
    };
    const P = globalThis.SN_PROVIDERS;
    P.completeWithFallback = async ({ attempts, messages }) => risposta(attempts, messages, null);
    P.streamCompleteWithFallback = async ({ attempts, messages, onToolCall }) => risposta(attempts, messages, onToolCall);
  }, PROXY);
}
const ricerche = (app) => app.evaluate(() => globalThis.__ricerche);
// Quello che i modelli hanno letto: che l'uscita è stata fermata (`saputo`), non la causa vera. Il confronto dà un sì o un
// no: i messaggi interi riempirebbero l'uscita della prova.
async function modelliSenzaCausa(app, saputo) {
  const visti = (await app.evaluate(() => globalThis.__visti)).join('\n');
  expect(visti.includes(saputo), 'il modello non sa della ricerca fermata').toBe(true);
  expect(/password del tuo proxy|Cambiando quella password/.test(visti), 'la causa vera è arrivata a un modello').toBe(false);
}
async function pagina(app, prefisso) {
  await expect.poll(() => app.windows().some((w) => w.url().startsWith(prefisso)), { timeout: 10_000 }).toBe(true);
  const p = app.windows().find((w) => w.url().startsWith(prefisso));
  await expect(p.locator('#input')).toBeVisible();
  return p;
}
async function chiedi(page, testo, quante) {
  await page.locator('#input').fill(testo);
  await page.locator('#sendBtn').click();
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Finito.' })).toHaveCount(quante, { timeout: 20_000 });
}

test('in chat la ricerca fermata dice che la parola è la password del proxy, anche riaperta, e cambiandola parte', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const page = await pagina(app, 'filo://newtab');
  await chiedi(page, 'cercami quel brano', 1);
  expect(await ricerche(app)).toEqual([]);
  await expect(page.locator('.dash-activity-row', { hasText: CAUSA })).toHaveCount(1);
  // Si legge senza aprire niente: la risposta del modello dice solo la frase generica.
  await expect(page.getByRole('button', { name: CAUSA })).toBeVisible();
  await page.screenshot({ path: 'tests/.shots/uscita-password-proxy-chat.png' });

  let id = null;
  await expect.poll(async () => {
    id = await page.evaluate(async () => {
      const r = await chrome.runtime.sendMessage({ type: 'filo_chats_list' });
      return ((r && r.chats) || [])[0]?.id || null;
    });
    return id;
  }, { timeout: 10_000 }).toBeTruthy();
  await openTab(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  const riaperta = await pagina(app, 'filo://dashboard/dashboard.html?chat=');
  await expect(riaperta.locator('.dash-activity-row', { hasText: CAUSA })).toHaveCount(1, { timeout: 10_000 });
  // Il turno di prima torna al modello con la conversazione, senza la causa.
  await chiedi(riaperta, 'cercami di nuovo', 2);
  await modelliSenzaCausa(app, GENERICA);
  expect(await ricerche(app)).toEqual([]);

  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ proxy: { datacenter: 'http://mario:Nuova7Password@gate.example.net:7000' } }));
  await chiedi(riaperta, 'riprova adesso', 3);
  expect(await ricerche(app)).toEqual(['walking on sunshine']);
});

test('nell\'Aiuto di un sito la causa sta nell\'avviso di Filo, non nella pagina, né per il modello, né nel filo', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, '<!doctype html><title>Musica</title><h1>Un sito di musica</h1>');
  await prepara(app);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'cercami quel brano');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');

  const vista = await avvisi();
  await expect(vista.locator('.shell-notif-msg', { hasText: CAUSA })).toBeVisible({ timeout: 20_000 });
  await vista.screenshot({ path: 'tests/.shots/uscita-password-proxy-avviso.png' });
  await expect(aiuto.locator('.sn-sidebar-log', { hasText: GENERICA }).first()).toBeVisible({ timeout: 10_000 });
  await expect(aiuto.locator('.sn-sidebar').getByText('Finito.')).toBeVisible({ timeout: 20_000 });
  expect(await aiuto.locator('.sn-sidebar').innerText()).not.toContain('del tuo proxy');
  expect(await page.content()).not.toContain('del tuo proxy');
  await modelliSenzaCausa(app, 'NON è partita');
  expect(await ricerche(app)).toEqual([]);
  const filo = await app.evaluate(async () => {
    await globalThis.SN_IL_FILO.quandoFermo();
    return JSON.stringify(await globalThis.SN_IL_FILO.accaduti());
  });
  expect(filo).not.toContain('del tuo proxy');
});
