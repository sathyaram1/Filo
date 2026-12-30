// #2096 (#1620.2) — le altre chat come la home: al passaggio del mouse sotto domande e risposte compaiono Copia e
// Rispondi senza spostare niente; Copia mette il testo negli appunti, Rispondi lo cita nel campo della stessa chat.
// Aiuto nell'Editor e su un sito, riquadro, Mazzi, scambi delle app nella home. I modelli sono finti.

import { test, expect } from './fixtures/electron.mjs';
import { home } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { seleziona } from './helpers/selezione.mjs';
import { htmlNegliAppunti } from './helpers/cronologiaAppunti.mjs';
import { apriAiuto, chiediAllAiuto } from './helpers/strumentiEditor.mjs';
import { paginaDellAiuto, statoDi, conta, clicca, tastieraDi, scrivi } from './helpers/riquadri.mjs';

async function prepara(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash', [C.ACTIONS.DECKS_CHAT]: 'deepseek-flash', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__domande = [];
    const P = globalThis.SN_PROVIDERS;
    const risposta = ({ attempts, messages }) => {
      const fatto = (text) => ({ text, model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], finishReason: 'stop' });
      const tutto = JSON.stringify(messages);
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const ultimo = messages[messages.length - 1] || {};
      if (tutto.includes('preparare la dashboard')) return fatto('{"message":"","suggestions":[]}');
      if (sistema.includes('# Protocollo di risposta')) return fatto(JSON.stringify({ text: '[Il](https://guida.test/licheni) capitolo sui licheni **va accorciato**.\n\nIl resto regge.', status: 'done' }));
      // La chat dei Mazzi lavora con gli strumenti (#976): una conversazione è testo, senza modulo.
      if (sistema.includes('deck builder per Magic')) return fatto('Per questo mazzo servono [più pescate](https://guida.test/pescate).');
      if (sistema.startsWith(globalThis.SN_CONST.PROMPTS.filoChatStatic())) {
        globalThis.__domande.push(messages.filter((m) => m.role === 'user')
          .map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n'));
        return fatto('Va bene.');
      }
      return fatto('{}');
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => {
      const r = risposta(o);
      try { o.onDelta && o.onDelta(r.text); } catch (_) {}
      return r;
    };
  });
}

const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

// La geometria dei messaggi e dello scorrimento della chat, al pixel.
const geometria = (pagina, contenitore, messaggi) => pagina.evaluate(([c, m]) => {
  const el = document.querySelector(c);
  return {
    alto: el.scrollHeight, scrollTop: el.scrollTop,
    msg: [...el.querySelectorAll(m)].map((n) => { const r = n.getBoundingClientRect(); return [r.top, r.height, r.width]; }),
  };
}, [contenitore, messaggi]);

// Hover su ogni messaggio: la barra compare e niente si muove. Poi Copia e Rispondi sull'ultimo `filo`.
async function provaChat(app, pagina, { contenitore, messaggi, risposta, campo, testoCopiato, citato, collegamento }) {
  await pagina.mouse.move(1, 1);
  const ferma = await geometria(pagina, contenitore, messaggi);
  const tutti = pagina.locator(`${contenitore} :is(${messaggi})`);
  const n = await tutti.count();
  expect(n).toBeGreaterThanOrEqual(2);
  for (let k = 0; k < n; k++) {
    await tutti.nth(k).hover();
    await expect(tutti.nth(k).locator('.sn-azioni-msg')).toBeVisible();
    expect(await geometria(pagina, contenitore, messaggi), `passando sul messaggio ${k}`).toEqual(ferma);
  }
  const r = pagina.locator(risposta).last();
  await r.hover();
  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  await r.getByRole('button', { name: 'Copia' }).click();
  await expect(r.getByRole('button', { name: 'Copiato' })).toBeVisible();
  await expect.poll(() => appunti(app)).toBe(testoCopiato);
  // E accanto la forma formattata, per dove si formatta (#2557).
  expect(await htmlNegliAppunti(app)).toContain(collegamento);
  await r.hover();
  await r.getByRole('button', { name: 'Rispondi' }).click();
  // In un campo di una riga la citazione sta fra virgolette basse, in una casella su una riga sua.
  const unaRiga = await pagina.locator(campo).evaluate((el) => el.tagName !== 'TEXTAREA');
  await expect(pagina.locator(campo)).toHaveValue(unaRiga ? `«${citato}» ` : `> ${citato}\n`);
  await expect(pagina.locator(campo)).toBeFocused();
}

test('l’Aiuto dell’Editor: Copia e Rispondi sotto domanda e risposta, anche dal tasto destro', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, 'Cosa ne pensi del capitolo sui licheni?');
  await expect(editor.locator('.sn-sidebar-msg-assistant', { hasText: 'licheni va accorciato' })).toBeVisible({ timeout: 10_000 });
  await provaChat(app, editor, {
    contenitore: '.sn-sidebar-conv', messaggi: '.sn-sidebar-msg-user, .sn-sidebar-msg-assistant',
    risposta: '.sn-sidebar-msg-assistant', campo: '.sn-sidebar-input textarea',
    testoCopiato: 'Il capitolo sui licheni va accorciato.\n\nIl resto regge.', citato: 'Il capitolo sui licheni va accorciato. Il resto regge.',
    collegamento: '<a href="https://guida.test/licheni">Il</a> capitolo sui licheni <strong>va accorciato</strong>',
  });
  await editor.screenshot({ path: 'tests/.shots/2096-aiuto-editor.png' });

  await editor.locator('.sn-sidebar-input textarea').fill('');
  const domanda = editor.locator('.sn-sidebar-msg-user').last();
  await domanda.click({ button: 'right' });
  await expect(menuDi(editor).voce('Rispondi').first()).toBeVisible();
  await menuDi(editor).voce('Copia il messaggio').first().click();
  await expect.poll(() => appunti(app)).toBe('Cosa ne pensi del capitolo sui licheni?');
});

test('#2346: nell’Aiuto Rispondi cita solo il passo selezionato, e i passi dopo si aggiungono in fondo, dopo il commento', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  const editor = await openTab('filo://editor/editor.html');
  await editor.waitForSelector('#doc');
  await apriAiuto(app, editor);
  await chiediAllAiuto(editor, 'Cosa ne pensi del capitolo sui licheni?');
  const risposta = editor.locator('.sn-sidebar-msg-assistant', { hasText: 'licheni va accorciato' });
  await expect(risposta).toBeVisible({ timeout: 10_000 });
  const campo = editor.locator('.sn-sidebar-input textarea');
  await campo.fill('');

  await seleziona(risposta, 'Il resto regge.');
  await risposta.hover();
  await risposta.getByRole('button', { name: 'Rispondi' }).click();
  await expect(campo).toHaveValue('> Il resto regge.\n');
  await campo.press('End');
  await campo.pressSequentially('davvero?');
  await seleziona(risposta, 'licheni va accorciato');
  await risposta.hover();
  await risposta.getByRole('button', { name: 'Rispondi' }).click();
  await expect(campo).toHaveValue('> Il resto regge.\ndavvero?\n> licheni va accorciato\n');

  // Dal tasto destro su una selezione la voce lo dice, e cita lo stesso solo il passo.
  await campo.fill('');
  await seleziona(risposta, 'capitolo sui licheni');
  const r = await risposta.evaluate((el) => {
    const radice = el.getRootNode();
    const s = radice !== document && radice.getSelection ? radice.getSelection() : getSelection();
    const b = s.getRangeAt(0).getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  });
  await editor.mouse.click(r.x, r.y, { button: 'right' });
  await menuDi(editor).voce('Rispondi a questo passo').first().click();
  await expect(campo).toHaveValue('> capitolo sui licheni\n');
});

test('l’Aiuto sopra un sito: la barra compare sotto la risposta senza spostarla, e Copia copia', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await home(app);
  const sito = await testServer.openReady(openTab, '<!doctype html><title>Iscrizioni</title><h1>Iscriviti</h1>');
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', 'dove mi iscrivo?');
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
  await expect(aiuto.locator('.sn-sidebar-msg-assistant').last()).toContainText('licheni', { timeout: 10_000 });
  await provaChat(app, aiuto, {
    contenitore: '.sn-sidebar-conv', messaggi: '.sn-sidebar-msg-user, .sn-sidebar-msg-assistant',
    risposta: '.sn-sidebar-msg-assistant', campo: '.sn-sidebar-input textarea',
    testoCopiato: 'Il capitolo sui licheni va accorciato.\n\nIl resto regge.', citato: 'Il capitolo sui licheni va accorciato. Il resto regge.',
    collegamento: '<a href="https://guida.test/licheni">Il</a> capitolo sui licheni <strong>va accorciato</strong>',
  });
});

test('i Mazzi: Copia e Rispondi sotto domanda e risposta, senza spostare la chat', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await prepara(app);
  await home(app);
  const mazzi = await openTab('filo://decks/decks.html');
  await mazzi.waitForLoadState('domcontentloaded');
  await mazzi.click('#newDeck');
  await expect(mazzi.locator('#screenBuilder')).toBeVisible();
  await mazzi.fill('#chatInput', 'che ne pensi del mazzo?');
  await mazzi.press('#chatInput', 'Enter');
  await expect(mazzi.locator('.dk-msg-bot').last()).toContainText('servono più pescate', { timeout: 15_000 });
  await provaChat(app, mazzi, {
    contenitore: '#chatLog', messaggi: '.dk-msg-user, .dk-msg-bot.sn-con-azioni-msg',
    risposta: '.dk-msg-bot.sn-con-azioni-msg', campo: '#chatInput',
    testoCopiato: 'Per questo mazzo servono più pescate.', citato: 'Per questo mazzo servono più pescate.',
    collegamento: '<a href="https://guida.test/pescate">più pescate</a>',
  });
  await mazzi.screenshot({ path: 'tests/.shots/2096-mazzi.png' });
  // Il tasto destro sul messaggio ha le stesse azioni dei tasti.
  await mazzi.fill('#chatInput', '');
  await mazzi.locator('.dk-msg-user').last().click({ button: 'right' });
  await expect(menuDi(mazzi).voce('Rispondi').first()).toBeVisible();
  await menuDi(mazzi).voce('Copia il messaggio').first().click();
  await expect.poll(() => appunti(app)).toBe('che ne pensi del mazzo?');
  await mazzi.locator('.dk-msg-bot.sn-con-azioni-msg').last().click({ button: 'right' });
  await menuDi(mazzi).voce('Rispondi').first().click();
  await expect(mazzi.locator('#chatInput')).toHaveValue(/servono più pescate/);
});

test('uno scambio di un’app nella home: Copia e Rispondi, e la risposta parte citata col suo posto', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const casa = await home(app);
  const mazzi = await openTab('filo://decks/decks.html');
  await mazzi.waitForLoadState('domcontentloaded');
  await mazzi.click('#newDeck');
  await mazzi.fill('#chatInput', 'che ne pensi del mazzo?');
  await mazzi.press('#chatInput', 'Enter');
  await expect(mazzi.locator('.dk-msg-bot').last()).toContainText('servono più pescate', { timeout: 15_000 });
  await shell.evaluate(async () => {
    const s = await window.filoShell.tabs.snapshot();
    const t = s.tabs.find((x) => String(x.url || '').startsWith('filo://newtab'));
    if (t) await window.filoShell.tabs.activate(t.id);
  });
  const riga = casa.locator('#bubbles .dash-riga-app');
  await expect(riga).toHaveCount(1, { timeout: 10_000 });
  await riga.locator('.dash-riga-app-testa').click();
  const risposta = riga.locator('.dash-riga-app-msg-filo');
  await expect(risposta).toContainText('servono più pescate');

  await casa.mouse.move(1, 1);
  const ferma = await geometria(casa, '#bubbles', '.dash-riga-app-msg, .dash-riga-app');
  for (const m of [riga.locator('.dash-riga-app-msg-user'), risposta]) {
    await m.hover();
    await expect(m.locator('.sn-azioni-msg')).toBeVisible();
    expect(await geometria(casa, '#bubbles', '.dash-riga-app-msg, .dash-riga-app')).toEqual(ferma);
  }
  // Dal tasto destro come dai tasti.
  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  await riga.locator('.dash-riga-app-msg-user').click({ button: 'right' });
  await expect(menuDi(casa).voce('Rispondi').first()).toBeVisible();
  await menuDi(casa).voce('Copia il messaggio').first().click();
  await expect.poll(() => appunti(app)).toBe('che ne pensi del mazzo?');
  await risposta.hover();
  await risposta.getByRole('button', { name: 'Copia' }).click();
  await expect.poll(() => appunti(app)).toBe('Per questo mazzo servono più pescate.');
  expect(await htmlNegliAppunti(app)).toContain('<a href="https://guida.test/pescate">più pescate</a>');
  await risposta.hover();
  await risposta.getByRole('button', { name: 'Rispondi' }).click();
  await expect(casa.locator('#citazione')).toContainText('servono più pescate');
  await casa.screenshot({ path: 'tests/.shots/2096-righe-citazione.png' });
  await casa.locator('#input').fill('quali carte?');
  await casa.locator('#input').press('Enter');
  // La domanda arriva al modello con la citazione in testa: il posto nella chat dei Mazzi, che si rilegge da lì (il
  // testo di un'altra app resta fuori dal canale di Filo, come nel resto del filo).
  const chatMazzi = (await app.evaluate(async () => (await globalThis.SN_IL_FILO.chats()).find((c) => c.app === 'mazzi')))?.id;
  const conCitazione = () => app.evaluate(() => globalThis.__domande.flatMap((t) => t.split('\n')).find((r) => r.includes("(l'utente risponde")) || '');
  await expect.poll(conCitazione, { timeout: 20_000 }).toContain('dalla chat dei Mazzi');
  expect(await conCitazione()).toContain(chatMazzi);

  // #2346.1: citato un passo solo, il clic sulla citazione lo riseleziona nello scambio, anche richiuso e riaprendo la home.
  const selezionato = () => casa.evaluate(() => getSelection().toString().trim());
  const deseleziona = () => casa.evaluate(() => getSelection().removeAllRanges());
  await expect(casa.locator('#input')).toBeEditable({ timeout: 15_000 });
  await seleziona(risposta, 'servono più');
  await risposta.hover();
  await risposta.getByRole('button', { name: 'Rispondi' }).click();
  await expect(casa.locator('#citazione .dash-citazione-testo')).toHaveText('servono più');
  await deseleziona();
  await casa.locator('#citazione .dash-citazione-vai').click();
  await expect.poll(selezionato).toBe('servono più');
  await casa.locator('#input').fill('quante?');
  await casa.locator('#input').press('Enter');
  const citata = casa.locator('#bubbles > .dash-bubble-user', { hasText: 'quante?' }).locator('.dash-citata');
  await expect(citata).toHaveAttribute('data-testo', 'servono più');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_IL_FILO.chats()).flatMap((c) => c.messages)
    .some((m) => m.role === 'user' && m.text === 'quante?')), { timeout: 15_000 }).toBe(true);
  await riga.locator('.dash-riga-app-testa').click();
  await expect(risposta).toBeHidden();
  await citata.click();
  await expect(risposta).toBeVisible();
  await expect.poll(selezionato).toBe('servono più');
  await casa.reload();
  await expect(citata).toHaveAttribute('data-testo', 'servono più', { timeout: 15_000 });
  await citata.click();
  await expect(risposta).toBeVisible({ timeout: 10_000 });
  await expect.poll(selezionato).toBe('servono più');
});

// Il riquadro di Traduci: la risposta ha Copia e Rispondi sempre a schermo, la domanda dopo li ha al passaggio del mouse.
const PAGINA = '<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;padding:40px;font:16px sans-serif">'
  + '<p style="font-size:20px">Il <span id="parola">gatto</span> dorme.</p></body></html>';

test('il riquadro: Rispondi accanto a Copia sotto la risposta, e Copia e Rispondi sotto la domanda dopo', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSLATE_SELECTION]: 'deepseek-flash', [C.ACTIONS.FOLLOWUP || 'followup']: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const rs = ['The **cat** sleeps.', 'Cats sleep.'];
    let n = 0;
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...globalThis.SN_PROVIDER_OPENROUTER,
      streamComplete: async ({ onDelta }) => { const t = rs[n++] || 'Altro.'; onDelta(t); return { text: t, usage: {} }; },
    };
  });
  const page = await testServer.openReady(openTab, PAGINA);
  await page.locator('#parola').dblclick();
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    globalThis.__filoShortcuts.dispatch('translate-selection', win);
  });
  await expect.poll(() => conta(app, page, '.sn-msg-rispondi'), { timeout: 15_000 }).toBe(1);
  expect(await conta(app, page, '.sn-msg-copia')).toBe(1);
  await clicca(app, page, '.sn-msg-rispondi');
  await expect.poll(async () => (await statoDi(app, page, '.sn-popup-input'))?.valore || '').toBe('> The cat sleeps.\n');

  const dove = await scrivi(app, page, '.sn-popup-input', 'and the plural?');
  await dove.keyboard.press('Enter');
  await expect.poll(() => conta(app, page, '.sn-msg-copia'), { timeout: 15_000 }).toBe(2);
  // Sopra la domanda la barra compare e niente si sposta.
  const prima = await statoDi(app, page, '.sn-msg-user');
  const mouse = await tastieraDi(app, page);
  await mouse.mouse.move(prima.x + prima.width / 2, prima.y + prima.height / 2);
  await expect.poll(async () => (await statoDi(app, page, '.sn-msg-user .sn-azioni-msg'))?.visibile, { timeout: 5_000 }).toBe(true);
  const dopo = await statoDi(app, page, '.sn-msg-user');
  expect([dopo.x, dopo.y, dopo.width, dopo.height]).toEqual([prima.x, prima.y, prima.width, prima.height]);
  await app.evaluate(({ clipboard }) => clipboard.writeText(''));
  await clicca(app, page, '.sn-msg-user .sn-azioni-msg-tasto[data-azione="copia"]');
  // La domanda è partita con la citazione in testa: si copia com'è stata scritta.
  await expect.poll(() => appunti(app)).toBe('> The cat sleeps.\nand the plural?');
});
