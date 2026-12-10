// #1381 — la Chat pura: due modelli affiancati rispondono alla stessa domanda, ognuno nella sua colonna; una
// conversazione non vede le altre né la memoria di Filo; una domanda tolta dal contesto non arriva più ai modelli; coi
// crediti di Filo il catalogo propone solo i modelli della politica. Senza l'app ogni prova è rossa: la pagina non c'era.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const CHAT_PURA = 'filo://chatpura/chatpura.html';
const CATALOGO = [
  { id: 'qwen/qwen3-nuovo', name: 'Qwen3 Nuovo', created: 1_800_000_000, pricing: { prompt: '0.0000002', completion: '0.0000008' }, architecture: { output_modalities: ['text'] } },
  { id: 'openai/gpt-chiuso', name: 'GPT Chiuso', created: 1_790_000_000, pricing: { prompt: '0.000002', completion: '0.00001' }, architecture: { output_modalities: ['text'] } },
  { id: 'vendor/solo-immagini', name: 'Solo immagini', created: 1_795_000_000, pricing: {}, architecture: { output_modalities: ['image'] } },
];

// Modelli finti: ognuno risponde col SUO nome concreto, e ogni richiesta resta in __cp_chiamate con modello, messaggi e
// istruzioni di routing. Il catalogo del router è finto anche lui.
async function configura(app, { crediti = false } = {}) {
  await app.evaluate(async (_e, a) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek', [C.ACTIONS.CHAT_PURA]: '' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__cp_chiamate = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, signal }) => {
      const a = attempts[0];
      globalThis.__cp_chiamate.push({ model: a.model, messages: JSON.parse(JSON.stringify(messages)), routing: a.providerRouting || null });
      // Come un fornitore vero, un «Ferma» interrompe l'attesa, anche quello arrivato prima della chiamata.
      const fermata = () => Object.assign(new Error('fermata'), { name: 'AbortError' });
      if (signal && signal.aborted) throw fermata();
      // `__cp_testo(modello, n)` cambia il testo (n conta le chiamate a quel modello); `__cp_scriviPrima` lo manda
      // prima dell'attesa, come un modello che scrive e poi si ferma a pensare.
      const n = (globalThis.__cp_conta = globalThis.__cp_conta || {})[a.model] = (globalThis.__cp_conta[a.model] || 0) + 1;
      const text = globalThis.__cp_testo ? globalThis.__cp_testo(a.model, n) : `Risposta di ${a.model}`;
      if (globalThis.__cp_scriviPrima && onDelta) onDelta(text);
      if (globalThis.__cp_attesa) {
        await Promise.race([globalThis.__cp_attesa, new Promise((_, no) => {
          if (signal) signal.addEventListener('abort', () => no(fermata()), { once: true });
        })]);
      }
      if (!globalThis.__cp_scriviPrima && onDelta) onDelta(text);
      return { model: a.model, provider: a.provider, servedBy: 'HostFinto', usage: {}, text, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
    const S = globalThis.SN_CHAT_PURA_SVC;
    S.leggiCatalogo = async () => a.catalogo;
    const K = globalThis.SN_WALLET_MAIN;
    if (K) {
      if (!globalThis.__cp_keySource) globalThis.__cp_keySource = K.keySourceOf;
      K.keySourceOf = async (k) => (a.crediti ? 'personal' : globalThis.__cp_keySource(k));
    }
  }, { catalogo: CATALOGO, crediti });
}
const chiamate = (app) => app.evaluate(() => globalThis.__cp_chiamate || []);
const registro = (app) => app.evaluate(() => globalThis.SN_TEST_MODELS.registry);

async function aggiungi(page, cerca, nome) {
  await page.locator('#aggiungi').click();
  await page.locator('#cerca').fill(cerca);
  await page.locator('.cp-opzione', { hasText: nome }).first().click();
  await page.keyboard.press('Escape');
}
async function chiedi(page, testo) {
  await page.locator('#domanda').fill(testo);
  await page.locator('#domanda').press('Enter');
}

test('due modelli affiancati rispondono alla stessa domanda, ognuno nella sua colonna, e chi ha servito resta scritto', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const reg = await registro(app);
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  // Una conversazione nuova parte col modello della chat (la funzione della Chat pura è vuota).
  await expect(page.locator('.cp-modello')).toHaveText([reg.deepseek.label]);
  await aggiungi(page, 'gemma 4 31', reg.gemma.label);
  await expect(page.locator('.cp-modello')).toHaveText([reg.deepseek.label, reg.gemma.label]);

  const t0 = Date.now();
  await chiedi(page, 'Che cos\'è il tempo?');
  const celle = page.locator('.cp-turno').last().locator('.cp-risposta');
  await expect(celle).toHaveCount(2);
  await expect(celle.nth(0)).toContainText(`Risposta di ${reg.deepseek.model}`, { timeout: 10_000 });
  await expect(celle.nth(1)).toContainText(`Risposta di ${reg.gemma.model}`);
  // L'attesa si misura: coi modelli finti resta il tempo di Filo prima della chiamata (qui, senza rete, i controlli
  // sull'host che aspettano invano), che non deve superare i dieci secondi.
  const attesa = Date.now() - t0;
  test.info().annotations.push({ type: 'attesa della prima risposta', description: `${attesa} ms` });
  expect(attesa).toBeLessThan(10_000);
  await expect(page.locator('.cp-domanda').last()).toHaveText('Che cos\'è il tempo?');
  await expect(page.locator('#domanda')).toHaveValue('');

  const c = await chiamate(app);
  expect(c.map((x) => x.model).sort()).toEqual([reg.deepseek.model, reg.gemma.model].sort());
  for (const x of c) expect(x.messages).toEqual([{ role: 'user', content: 'Che cos\'è il tempo?' }]);
  // Chi ha servito è nella risposta salvata e nella Cronologia AI, come per ogni altra chiamata.
  await expect(celle.nth(0).locator('.cp-servita')).toHaveText(`${reg.deepseek.model} · servita da HostFinto`);
  await expect.poll(() => app.evaluate(async () => {
    const H = globalThis.SN_HISTORY;
    const voci = H && H.list ? await H.list() : [];
    return voci.filter((v) => v.action === globalThis.SN_CONST.ACTIONS.CHAT_PURA).map((v) => v.servedBy);
  }), { timeout: 5000 }).toEqual(['HostFinto', 'HostFinto']);

  // La seconda domanda: ogni modello rilegge la conversazione con le sue risposte, non con quelle dell'altro.
  await chiedi(page, 'E lo spazio?');
  await expect(page.locator('.cp-turno')).toHaveCount(2);
  await expect(page.locator('.cp-turno').last().locator('.cp-risposta').nth(1)).toContainText(`Risposta di ${reg.gemma.model}`, { timeout: 10_000 });
  const seconda = (await chiamate(app)).slice(2);
  const perGemma = seconda.find((x) => x.model === reg.gemma.model).messages;
  expect(perGemma).toEqual([
    { role: 'user', content: 'Che cos\'è il tempo?' },
    { role: 'assistant', content: `Risposta di ${reg.gemma.model}` },
    { role: 'user', content: 'E lo spazio?' },
  ]);
  await page.screenshot({ path: 'tests/.shots/chat-pura-affiancati.png' });

  // Riaperta, la conversazione è com'era: le domande, le due colonne e le risposte.
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await expect(page.locator('.cp-turno')).toHaveCount(2);
  await expect(page.locator('.cp-turno').first().locator('.cp-risposta').nth(1)).toContainText(`Risposta di ${reg.gemma.model}`);
  await expect(page.locator('.cp-voce[data-id]')).toHaveText([/Che cos'è il tempo\?/]);

  // Trascinato sull'altro, Gemma passa a sinistra con la sua colonna di risposte, e resta così.
  await page.locator('.cp-modello').nth(1).dragTo(page.locator('.cp-modello').nth(0));
  await expect(page.locator('.cp-modello')).toHaveText([reg.gemma.label, reg.deepseek.label]);
  await expect(page.locator('.cp-turno').first().locator('.cp-risposta').first()).toContainText(`Risposta di ${reg.gemma.model}`);
  const salvati = await app.evaluate(async () => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    return (await S.elenco())[0].modelli.map((m) => m.ref);
  });
  expect(salvati).toEqual(['gemma', 'deepseek']);
});

test('una conversazione non vede le altre né la memoria di Filo; una domanda tolta dal contesto non arriva più', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(async () => {
    const M = globalThis.SN_FILO_MEMORY;
    if (M && M.setMemory) await M.setMemory({ PROFILO: 'Si chiama Zorro e vive a Bologna' });
  });
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await chiedi(page, 'Ricorda che il mio colore è il verde');
  await expect(page.locator('.cp-risposta').first()).toContainText('Risposta di', { timeout: 10_000 });

  await page.locator('#nuova').click();
  await expect(page.locator('.cp-turno')).toHaveCount(0);
  await chiedi(page, 'Qual è il mio colore, e come mi chiamo?');
  await expect(page.locator('.cp-risposta').first()).toContainText('Risposta di', { timeout: 10_000 });
  const ultima = (await chiamate(app)).at(-1);
  expect(ultima.messages).toEqual([{ role: 'user', content: 'Qual è il mio colore, e come mi chiamo?' }]);
  expect(JSON.stringify(ultima.messages)).not.toMatch(/verde|Zorro|Bologna/);
  await expect(page.locator('.cp-voce[data-id]')).toHaveCount(2);

  // Il tasto destro sulla domanda la toglie dal contesto: la domanda dopo arriva da sola.
  await page.locator('.cp-domanda').first().click({ button: 'right' });
  await menuDi(page).voce('Togli dal contesto').click();
  await expect(page.locator('.cp-turno.cp-fuori')).toHaveCount(1);
  await chiedi(page, 'Ripeti');
  await expect(page.locator('.cp-turno').last().locator('.cp-risposta')).toContainText('Risposta di', { timeout: 10_000 });
  expect((await chiamate(app)).at(-1).messages).toEqual([{ role: 'user', content: 'Ripeti' }]);
  // Rimessa, torna con la sua risposta.
  await page.locator('.cp-domanda').first().click({ button: 'right' });
  await menuDi(page).voce('Rimetti nel contesto').click();
  await expect(page.locator('.cp-turno.cp-fuori')).toHaveCount(0);
  await chiedi(page, 'E adesso?');
  await expect(page.locator('.cp-turno')).toHaveCount(3);
  await expect.poll(async () => (await chiamate(app)).at(-1).messages.length, { timeout: 10_000 }).toBe(5);
});

test('Ferma tiene la conversazione, Riprova la completa; eliminata si ritrova e si ripristina', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(() => { globalThis.__cp_attesa = new Promise((r) => { globalThis.__cp_sblocca = r; }); });
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await chiedi(page, 'Una domanda lenta');
  await expect(page.locator('.cp-risposta .cp-rotella')).toHaveCount(1);
  await expect(page.locator('#ferma')).toBeVisible();
  await page.locator('#domanda').press('Escape');
  await expect(page.locator('.cp-risposta')).toHaveAttribute('data-stato', 'fermata', { timeout: 10_000 });
  await expect(page.locator('#ferma')).toBeHidden();
  await app.evaluate(() => { globalThis.__cp_attesa = null; globalThis.__cp_sblocca(); });
  await page.locator('.cp-risposta .cp-testo-tasto', { hasText: 'Riprova' }).click();
  await expect(page.locator('.cp-risposta')).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  await expect(page.locator('.cp-risposta')).toContainText('Risposta di');

  const voce = page.locator('.cp-voce[data-id]').first();
  await voce.click({ button: 'right' });
  await menuDi(page).voce('Elimina').click();
  await expect(page.locator('#conversazioni .cp-voce')).toHaveCount(0);
  await expect(page.locator('#eliminate summary')).toHaveText('Eliminate (1)');
  await page.locator('#esito button', { hasText: 'Annulla' }).click();
  await expect(page.locator('#conversazioni .cp-voce')).toHaveCount(1);
  await expect(page.locator('#eliminate')).toBeHidden();
});

test('il catalogo propone i modelli appena usciti; coi crediti di Filo solo quelli della politica', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await page.locator('#aggiungi').click();
  await expect(page.locator('.cp-opzione', { hasText: 'Qwen3 Nuovo' })).toBeVisible();
  await expect(page.locator('.cp-opzione', { hasText: 'GPT Chiuso' })).toBeVisible();
  await expect(page.locator('.cp-opzione', { hasText: 'Solo immagini' })).toHaveCount(0);
  await expect(page.locator('.cp-opzione', { hasText: 'Qwen3 Nuovo' })).toContainText('0,2 $ · 0,8 $');
  await page.screenshot({ path: 'tests/.shots/chat-pura-scelta.png' });
  await page.locator('.cp-opzione', { hasText: 'Qwen3 Nuovo' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.cp-modello')).toHaveCount(2);
  await chiedi(page, 'Ciao');
  await expect(page.locator('.cp-risposta').nth(1)).toContainText('Risposta di qwen/qwen3-nuovo', { timeout: 10_000 });
  // Il modello del catalogo passa dalle stesse regole di una voce del registro: le stesse istruzioni di routing.
  const c = await chiamate(app);
  const delCatalogo = c.find((x) => x.model === 'qwen/qwen3-nuovo');
  const delRegistro = c.find((x) => x.model !== 'qwen/qwen3-nuovo');
  // (I pesi dichiarati sono della voce del registro: il modello del catalogo non ne dichiara.)
  expect(delRegistro.routing && delRegistro.routing.ignore && delRegistro.routing.ignore.length).toBeGreaterThan(0);
  expect({ ...delCatalogo.routing, weights: null }).toEqual({ ...delRegistro.routing, weights: null });

  await configura(app, { crediti: true });
  await page.locator('#aggiungi').click();
  await expect(page.locator('.cp-opzione', { hasText: 'Qwen3 Nuovo' })).toBeVisible();
  await expect(page.locator('.cp-opzione', { hasText: 'GPT Chiuso' })).toHaveCount(0);
});

test('la carta della home elenca le conversazioni e ne apre una nuova', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(async () => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    const c = await S.crea({ modelli: [{ ref: 'deepseek', nome: 'DeepSeek' }] });
    await S.modifica(c.id, { op: 'rinomina', titolo: 'Filosofia del tempo' });
  });
  const home = await openTab('filo://newtab/');
  const carta = home.locator('.dash-carta', { hasText: 'Chat pura' });
  await expect(carta).toBeVisible({ timeout: 10_000 });
  await expect(carta).toContainText('Filosofia del tempo');
  await carta.scrollIntoViewIfNeeded();
  await home.screenshot({ path: 'tests/.shots/chat-pura-carta-home.png' });
});
