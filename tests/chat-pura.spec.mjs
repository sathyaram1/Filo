// #1381 — la Chat pura: due modelli affiancati rispondono alla stessa domanda, ognuno nella sua colonna; una
// conversazione non vede le altre né la memoria di Filo; una domanda tolta dal contesto non arriva più ai modelli; coi
// crediti di Filo il catalogo propone solo i modelli della politica. Senza l'app ogni prova è rossa: la pagina non c'era.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, CONFIRM_HOST } from './helpers/confirm.mjs';
import { htmlNegliAppunti } from './helpers/cronologiaAppunti.mjs';
import { grigliaDiPrima } from './helpers/tastiHome.mjs';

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
  // #2750 — dal tasto destro sulla risposta fermata la voce è lo stesso «Riprova» del tasto a schermo.
  await page.locator('.cp-risposta .cp-nota').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.voce('Riprova').first()).toBeAttached();
  await expect(menu.voce('Rifai la risposta')).toHaveCount(0);
  await menu.tastiera.press('Escape');
  await expect(menu.pannelli).toHaveCount(0);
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

  // #2556 — fra le eliminate, «Elimina per sempre» chiede prima: col no resta, col sì non c'è più.
  await voce.click({ button: 'right' });
  await menuDi(page).voce('Elimina').click();
  await page.locator('#eliminate summary').click();
  const tolta = page.locator('#elencoEliminate .cp-voce').first();
  await tolta.click({ button: 'right' });
  await menuDi(page).scegli('Elimina per sempre');
  await clickConfirm(page, 'cancel');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  await expect(tolta).toHaveCount(1);
  await tolta.click({ button: 'right' });
  await menuDi(page).scegli('Elimina per sempre');
  await clickConfirm(page);
  await expect(page.locator('#eliminate')).toBeHidden();
  await expect(page.locator('#conversazioni .cp-voce')).toHaveCount(0);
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

async function finestraCon(app, prefisso) {
  let w = null;
  await expect.poll(() => {
    w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } }) || null;
    return Boolean(w);
  }, { message: `nessuna finestra su ${prefisso}`, timeout: 10_000, intervals: [100] }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

// Una conversazione con una domanda e la risposta di DeepSeek, scritta nel magazzino con le regole di SN_CHAT_PURA.
async function conversazioneCon(app, titolo, domanda, risposta) {
  return app.evaluate(async (_e, a) => {
    const L = globalThis.SN_CHAT_PURA;
    const ora = Date.now();
    const id = `cp${ora.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    let c = L.aggiungiTurno(L.nuova({ id, modelli: [{ ref: 'deepseek', nome: 'DeepSeek' }], ora }), { id: 't1', domanda: a.domanda, ora }).conv;
    c = L.scriviRisposta(c, 't1', 'deepseek', { stato: 'ok', testo: a.risposta }, ora).conv;
    c = L.applica(c, { op: 'rinomina', titolo: a.titolo }, ora).conv;
    const k = globalThis.SN_CONST.STORAGE_KEYS.CHAT_PURA;
    const tutte = (await chrome.storage.local.get(k))[k] || {};
    await chrome.storage.local.set({ [k]: { ...tutte, [id]: c } });
    return id;
  }, { titolo, domanda, risposta });
}

test('la carta della home elenca le conversazioni, una voce apre quella e «Nuova conversazione» una vuota', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const id = await conversazioneCon(app, 'Filosofia del tempo', 'Che cos\'è il tempo?', 'Una misura del cambiamento.');
  await grigliaDiPrima(app);
  const home = await openTab('filo://newtab/');
  const carta = home.locator('.dash-carta', { hasText: 'Chat pura' });
  await expect(carta).toBeVisible({ timeout: 10_000 });
  await expect(carta).toContainText('Filosofia del tempo');
  await carta.scrollIntoViewIfNeeded();
  await home.screenshot({ path: 'tests/.shots/chat-pura-carta-home.png' });

  await carta.locator('.dash-carta-voce', { hasText: 'Filosofia del tempo' }).click();
  const aperta = await finestraCon(app, `${CHAT_PURA}#${id}`);
  await expect(aperta.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await expect(aperta.locator('.cp-voce[aria-current="true"]')).toHaveText(/Filosofia del tempo/);
  await expect(aperta.locator('.cp-domanda')).toHaveText(['Che cos\'è il tempo?']);
  await expect(aperta.locator('.cp-risposta')).toContainText('Una misura del cambiamento.');

  await carta.locator('.dash-carta-az.principale', { hasText: 'Nuova conversazione' }).click();
  const nuova = await finestraCon(app, `${CHAT_PURA}#nuova`);
  await expect(nuova.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await expect(nuova.locator('#nuova')).toHaveAttribute('aria-current', 'true');
  await expect(nuova.locator('.cp-turno')).toHaveCount(0);
  await expect(nuova.locator('.cp-voce[data-id][aria-current="true"]')).toHaveCount(0);
});

test('Ferma dal tasto destro su una risposta ferma solo quel modello; gli altri finiscono', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const reg = await registro(app);
  await app.evaluate(() => { globalThis.__cp_attesa = new Promise((r) => { globalThis.__cp_sblocca = r; }); });
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await aggiungi(page, 'gemma 4 31', reg.gemma.label);
  await chiedi(page, 'Una domanda lenta');
  const celle = page.locator('.cp-turno').last().locator('.cp-risposta');
  await expect(celle.locator('.cp-rotella')).toHaveCount(2);
  await celle.nth(1).click({ button: 'right' });
  await menuDi(page).voce('Ferma').click();
  await expect(celle.nth(1)).toHaveAttribute('data-stato', 'fermata', { timeout: 10_000 });
  await expect(celle.nth(0)).toHaveAttribute('data-stato', 'attesa');
  await app.evaluate(() => { globalThis.__cp_attesa = null; globalThis.__cp_sblocca(); });
  await expect(celle.nth(0)).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  await expect(celle.nth(0)).toContainText(`Risposta di ${reg.deepseek.model}`);
  await expect(celle.nth(1)).toHaveAttribute('data-stato', 'fermata');
});

test('Rifai la risposta chiama di nuovo il modello e tiene quella di prima: frecce, scelta per il contesto, Annulla', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const reg = await registro(app);
  await app.evaluate(() => { globalThis.__cp_testo = (m, n) => `Tentativo ${n} di ${m}`; });
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await chiedi(page, 'Dimmi una cosa');
  const cella = page.locator('.cp-turno').first().locator('.cp-risposta').first();
  await expect(cella).toContainText(`Tentativo 1 di ${reg.deepseek.model}`, { timeout: 10_000 });

  // La stessa domanda allo stesso modello arriva al modello: la memoria delle risposte non la ridà uguale.
  await cella.click({ button: 'right' });
  await menuDi(page).voce('Rifai la risposta').click();
  await expect(cella).toContainText(`Tentativo 2 di ${reg.deepseek.model}`, { timeout: 10_000 });
  await expect(cella.locator('.cp-tentativi')).toContainText('2 di 2');
  expect((await chiamate(app)).length).toBe(2);
  await page.screenshot({ path: 'tests/.shots/chat-pura-tentativi.png' });

  // La risposta di prima si rilegge, e quella mostrata è quella che il modello ricorda alla domanda dopo.
  await cella.locator('.cp-tentativi button[title="Risposta di prima"]').click();
  await expect(cella).toContainText(`Tentativo 1 di ${reg.deepseek.model}`);
  await expect(cella.locator('.cp-tentativi')).toContainText('1 di 2');
  await chiedi(page, 'E poi?');
  await expect(page.locator('.cp-turno')).toHaveCount(2);
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(3);
  expect((await chiamate(app)).at(-1).messages[1]).toEqual({ role: 'assistant', content: `Tentativo 1 di ${reg.deepseek.model}` });

  // Un altro Rifai si annulla: torna quella di prima, e il tentativo nuovo sparisce.
  await expect(page.locator('.cp-turno').last().locator('.cp-risposta')).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  await cella.click({ button: 'right' });
  await menuDi(page).voce('Rifai la risposta').click();
  await expect(cella).toContainText(`Tentativo 4 di ${reg.deepseek.model}`, { timeout: 10_000 });
  await page.locator('#esito button', { hasText: 'Annulla' }).click();
  await expect(cella).toContainText(`Tentativo 1 di ${reg.deepseek.model}`);
  await expect(cella.locator('.cp-tentativi')).toContainText('di 2');

  // Anche in un'altra conversazione la stessa domanda allo stesso modello parte davvero.
  await page.locator('#nuova').click();
  await chiedi(page, 'Dimmi una cosa');
  await expect(page.locator('.cp-risposta').first()).toContainText(`Tentativo 5 di ${reg.deepseek.model}`, { timeout: 10_000 });
});

test('una risposta che comincia con una graffa si vede com\'è mentre arriva; un modello tolto dal registro si ferma col suo messaggio', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const reg = await registro(app);
  await app.evaluate(() => {
    globalThis.__cp_testo = () => '{"voto": 3} e poi le ragioni';
    globalThis.__cp_scriviPrima = true;
    globalThis.__cp_attesa = new Promise((r) => { globalThis.__cp_sblocca = r; });
  });
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await aggiungi(page, 'gemma 4 31', reg.gemma.label);
  await chiedi(page, 'Dammi un voto');
  const celle = page.locator('.cp-turno').last().locator('.cp-risposta');
  await expect(celle.nth(0)).toHaveAttribute('data-stato', 'attesa');
  await expect(celle.nth(0)).toContainText('{"voto": 3} e poi le ragioni', { timeout: 10_000 });
  await app.evaluate(() => { globalThis.__cp_attesa = null; globalThis.__cp_sblocca(); globalThis.__cp_scriviPrima = false; globalThis.__cp_testo = null; });
  await expect(celle.nth(0)).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  await expect(celle.nth(0)).toContainText('{"voto": 3} e poi le ragioni');

  // Gemma esce dal registro: la sua colonna si ferma col messaggio, e nessuno risponde al suo posto.
  await app.evaluate(async () => {
    const reg = { ...globalThis.SN_TEST_MODELS.registry };
    delete reg.gemma;
    await globalThis.SN_STORAGE.updateSettings({ modelRegistry: reg });
  });
  const prima = (await chiamate(app)).length;
  await chiedi(page, 'E adesso?');
  const nuove = page.locator('.cp-turno').last().locator('.cp-risposta');
  await expect(nuove.nth(1)).toHaveAttribute('data-stato', 'errore', { timeout: 10_000 });
  await expect(nuove.nth(1)).toContainText('Questo modello non c\'è più');
  await expect(nuove.nth(0)).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  const dopo = (await chiamate(app)).slice(prima);
  expect(dopo.map((x) => x.model)).toEqual([reg.deepseek.model]);
});

test('coi crediti di Filo un indirizzo scritto fuori dalla politica non si sceglie: c\'è il perché', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app, { crediti: true });
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await page.locator('#aggiungi').click();
  await page.locator('#cerca').fill('openai/gpt-chiuso');
  await expect(page.locator('.cp-scelte h3', { hasText: 'Indirizzo scritto' })).toBeVisible();
  // Dice quale modello non parte e come usarlo lo stesso: le parole esatte possono cambiare.
  await expect(page.locator('.cp-scelte-motivo')).toContainText(/openai\/gpt-chiuso[\s\S]*tua chiave/, { timeout: 10_000 });
  await expect(page.locator('.cp-opzione', { hasText: 'openai/gpt-chiuso' })).toHaveCount(0);
  await page.screenshot({ path: 'tests/.shots/chat-pura-indirizzo-escluso.png' });
  // Nemmeno per un'altra strada: il main rifiuta il modello in una conversazione nuova e in una che c'è.
  const esiti = await page.evaluate(async () => {
    const { MSG } = window.SN_MSG;
    const nuova = await chrome.runtime.sendMessage({ type: MSG.CHAT_PURA_NUOVA, modelli: [{ ref: 'openai/gpt-chiuso', nome: 'x' }] });
    const c = await chrome.runtime.sendMessage({ type: MSG.CHAT_PURA_NUOVA });
    const cambio = await chrome.runtime.sendMessage({ type: MSG.CHAT_PURA_MODIFICA, id: c.conversazione.id, op: 'modelli', modelli: [...c.conversazione.modelli, { ref: 'openai/gpt-chiuso', nome: 'x' }] });
    return [nuova.errore, cambio.errore];
  });
  expect(esiti).toEqual(['modello_escluso', 'modello_escluso']);

  // Con la tua chiave lo stesso indirizzo, fuori dal catalogo letto, si sceglie.
  await configura(app, { crediti: false });
  await page.locator('#cerca').fill('vendor/nuovissimo');
  await expect(page.locator('.cp-opzione', { hasText: 'vendor/nuovissimo' })).toBeVisible({ timeout: 10_000 });
});

test('una conversazione trascinata nel campo porta ai modelli il suo contenuto; la memoria di Filo solo se data', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(async () => {
    const M = globalThis.SN_FILO_MEMORY;
    if (M && M.setMemory) await M.setMemory({ PROFILO: 'Si chiama Zorro e vive a Bologna' });
  });
  await conversazioneCon(app, 'Ricette', 'Come faccio il pesto?', 'Basilico, pinoli e olio.');
  const page = await openTab(`${CHAT_PURA}#nuova`);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  const voce = page.locator('.cp-voce[data-id]', { hasText: 'Ricette' });
  await voce.hover();
  await page.waitForTimeout(300);
  await voce.dragTo(page.locator('#domanda'));
  await expect(page.locator('#riferimenti .cp-rif b')).toHaveText('Ricette');
  await chiedi(page, 'Riassumi questa conversazione');
  await expect(page.locator('.cp-turno .cp-domanda .cp-rif b')).toHaveText('Ricette');
  await expect(page.locator('#riferimenti')).toBeHidden();
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  const domanda = (await chiamate(app)).at(-1).messages.at(-1).content;
  expect(domanda).toContain('Riassumi questa conversazione');
  expect(domanda).toContain('Riferimento «Ricette»');
  expect(domanda).toContain('Come faccio il pesto?');
  expect(domanda).toContain('Basilico, pinoli e olio.');
  expect(JSON.stringify((await chiamate(app)).at(-1).messages)).not.toContain('Zorro');
  await page.screenshot({ path: 'tests/.shots/chat-pura-riferimento.png' });

  // La memoria di Filo: dal tasto destro sulla conversazione, spenta finché non la si dà.
  await expect(page.locator('.cp-turno .cp-risposta').first()).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  await page.locator('.cp-voce[aria-current="true"]').click({ button: 'right' });
  await menuDi(page).voce('Accendi la memoria di Filo').click();
  await expect(page.locator('.cp-voce[aria-current="true"] .cp-voce-memoria')).toHaveCount(1);
  await chiedi(page, 'Come mi chiamo?');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
  const conMemoria = (await chiamate(app)).at(-1).messages;
  expect(conMemoria[0].role).toBe('system');
  expect(conMemoria[0].content).toContain('Zorro');
});

test('la memoria di Filo si dà dall\'icona accanto al campo, anche a una conversazione nuova prima della prima domanda', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(async () => {
    const M = globalThis.SN_FILO_MEMORY;
    if (M && M.setMemory) await M.setMemory({ PROFILO: 'Si chiama Zorro e vive a Bologna' });
  });
  const page = await openTab(`${CHAT_PURA}#nuova`);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  const icona = page.getByRole('button', { name: 'Memoria di Filo' });
  await expect(icona).toHaveAttribute('aria-pressed', 'false');
  await icona.click();
  await expect(icona).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#turni')).toContainText('vede la memoria di Filo');
  await page.screenshot({ path: 'tests/.shots/chat-pura-memoria.png' });
  await chiedi(page, 'Come mi chiamo?');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(1);
  const primi = (await chiamate(app)).at(-1).messages;
  expect(primi[0].role).toBe('system');
  expect(primi[0].content).toContain('Zorro');
  await expect(page.locator('.cp-voce[aria-current="true"] .cp-voce-memoria')).toHaveCount(1);
  // Spenta dalla stessa icona, la domanda dopo non la porta; una conversazione nuova riparte spenta.
  await expect(page.locator('.cp-turno .cp-risposta').first()).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  await icona.click();
  await expect(icona).toHaveAttribute('aria-pressed', 'false');
  await chiedi(page, 'E adesso?');
  await expect.poll(async () => (await chiamate(app)).length, { timeout: 10_000 }).toBe(2);
  expect(JSON.stringify((await chiamate(app)).at(-1).messages)).not.toContain('Zorro');
  await page.locator('#nuova').click();
  await expect(icona).toHaveAttribute('aria-pressed', 'false');
});

test('due conversazioni cambiate insieme: trascinarne una porta il suo contenuto di adesso', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const x = await conversazioneCon(app, 'Titolo vecchio', 'Domanda', 'Risposta vecchia');
  const y = await conversazioneCon(app, 'Altra', 'Altra domanda', 'Altra risposta');
  const page = await openTab(`${CHAT_PURA}#nuova`);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  const voce = page.locator(`.cp-voce[data-id="${x}"]`);
  await voce.hover();
  await page.waitForTimeout(300);
  await app.evaluate(async (_e, a) => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    await Promise.all([S.modifica(a.x, { op: 'rinomina', titolo: 'Titolo nuovo' }), S.modifica(a.y, { op: 'rinomina', titolo: 'Altra cambiata' })]);
  }, { x, y });
  await expect(voce).toContainText('Titolo nuovo');
  await expect(page.locator(`.cp-voce[data-id="${y}"]`)).toContainText('Altra cambiata');
  // Il puntatore resta sulla voce: il contenuto nuovo è già pronto senza ripassarci sopra.
  await page.waitForTimeout(300);
  await voce.dragTo(page.locator('#domanda'));
  await expect(page.locator('#riferimenti .cp-rif b')).toHaveText('Titolo nuovo');
});

test('i nomi dei modelli stanno sopra le loro colonne di risposte', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const reg = await registro(app);
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await aggiungi(page, 'gemma 4 31', reg.gemma.label);
  await page.locator('#aggiungi').click();
  await page.locator('#cerca').fill('Qwen3 Nuovo');
  await page.locator('.cp-opzione', { hasText: 'Qwen3 Nuovo' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.cp-modello')).toHaveCount(3);
  await chiedi(page, 'Ciao');
  await expect(page.locator('.cp-risposta').nth(2)).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  for (let i = 0; i < 3; i += 1) {
    const nome = await page.locator('.cp-modello').nth(i).boundingBox();
    const colonna = await page.locator('.cp-risposta').nth(i).boundingBox();
    expect(Math.abs(nome.x - colonna.x), `colonna ${i + 1}`).toBeLessThanOrEqual(1);
    expect(Math.abs(nome.width - colonna.width), `colonna ${i + 1}`).toBeLessThanOrEqual(1);
  }
  await page.screenshot({ path: 'tests/.shots/chat-pura-tre-colonne.png' });
});

test('aperta un\'altra conversazione mentre la pagina rilegge quella di prima, la pagina non torna indietro', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  const id = await conversazioneCon(app, 'Vecchia', 'Prima domanda', 'Prima risposta');
  const page = await openTab(`${CHAT_PURA}#${id}`);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await expect(page.locator('.cp-turno')).toHaveCount(1);
  // La macchina carica: la rilettura della conversazione aperta risponde tardi.
  await app.evaluate((_e, cid) => {
    const S = globalThis.SN_CHAT_PURA_SVC;
    const leggi = S.leggi;
    S.leggi = async (x) => { await new Promise((r) => setTimeout(r, x === cid ? 1200 : 0)); return leggi(x); };
  }, id);
  // Una risposta finita annuncia la conversazione: la pagina la rilegge, e intanto l'utente apre una conversazione nuova.
  await app.evaluate(async (_e, cid) => { await globalThis.SN_CHAT_PURA_SVC.modifica(cid, { op: 'rinomina', titolo: 'Vecchia!' }); }, id);
  await page.waitForTimeout(150);
  await page.locator('#nuova').click();
  await expect(page.locator('#nuova')).toHaveAttribute('aria-current', 'true');
  await page.waitForTimeout(2000);
  await expect(page.locator('#nuova')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.cp-turno')).toHaveCount(0);
  await chiedi(page, 'Domanda per la nuova');
  await expect(page.locator('.cp-voce[data-id]')).toHaveCount(2, { timeout: 10_000 });
  const vecchia = await app.evaluate(async (_e, cid) => (await globalThis.SN_CHAT_PURA_SVC.elenco()).find((x) => x.id === cid).turni, id);
  expect(vecchia).toBe(1);
});

test('«Copia la risposta» copia il testo come si legge, senza i segni della formattazione, e accanto quello coi collegamenti', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  await configura(app);
  await app.evaluate(() => { globalThis.__cp_testo = () => 'Vedi **bene** [la guida](https://guida.test/).'; });
  const page = await openTab(CHAT_PURA);
  await expect(page.locator('body')).toHaveAttribute('data-pronto', '1', { timeout: 10_000 });
  await chiedi(page, 'Da dove comincio?');
  const cella = page.locator('.cp-risposta').last();
  await expect(cella).toContainText('la guida', { timeout: 10_000 });
  // Finché la risposta arriva il menu ha «Ferma», non «Copia la risposta».
  await expect(cella).toHaveAttribute('data-stato', 'ok', { timeout: 10_000 });
  await cella.click({ button: 'right' });
  await menuDi(page).voce('Copia la risposta').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('Vedi bene la guida.');
  expect(await htmlNegliAppunti(app)).toMatch(/<strong>bene<\/strong> <a href="https:\/\/guida\.test\/">la guida<\/a>/);
  await page.locator('.cp-domanda').last().click({ button: 'right' });
  await menuDi(page).voce('Copia la domanda').click();
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('Da dove comincio?');
});
