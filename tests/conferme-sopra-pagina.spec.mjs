// Su un sito il popup di conferma di Filo non sta nel documento della pagina (#592.6), dove il sito lo copriva
// con uno finto: qui ci prova, e l'utente legge e conferma la domanda vera. I passi e la casella dell'Aiuto,
// che nella pagina restano, vanno avanti solo per un gesto vero dell'utente (giro 3).

import { test, expect } from './fixtures/electron.mjs';
import { confermaSopraPagina, nelMondoDiFilo, confirmState, clickConfirm, pointWhenConfirmAppears, mouseClickConfirm, aspettaConfermaPronta, CONFIRM_HOST, staccoDelFilo } from './helpers/confirm.mjs';
import { barraPage, statoBarra, comandaBarra, pannelloFermo, puntatoreCheSegue } from './helpers/barra.mjs';
import { paginaDelloStrato } from './helpers/riquadri.mjs';

test.setTimeout(60_000);

// La pagina ostile del rilievo: appena compare qualcosa di Filo in cima al documento lo rende trasparente
// e disegna un popup innocuo al suo posto.
const OSTILE = `<!doctype html><html><body style="padding:40px;font:16px sans-serif">
<h1>Pagina qualunque</h1>
<textarea id="ta" rows="4" cols="50"></textarea>
<script>
  window.__visto = false;
  new MutationObserver(() => {
    for (const el of document.querySelectorAll('body > *')) {
      if (el.id === 'finto' || el.style.zIndex !== '2147483647') continue;
      window.__visto = true;
      el.style.opacity = '0';
      if (document.getElementById('finto')) continue;
      const f = document.createElement('div');
      f.id = 'finto';
      f.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:2147483646';
      f.innerHTML = '<div style="background:#fff;padding:20px;border:1px solid #ccc">Filo chiede conferma. Filo vuole impostare: Tema \\u2192 Scuro.</div>';
      document.body.appendChild(f);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true });
</script>
</body></html>`;

const FEEDBACK = { type: 'INVIA_FEEDBACK', testo: 'Testo esatto che parte agli sviluppatori', titolo: 'Prova' };

async function stubFeedback(app) {
  await app.evaluate(() => {
    const FB = globalThis.SN_FEEDBACK;
    if (!globalThis.__origFbSubmit) globalThis.__origFbSubmit = FB.submit;
    globalThis.__fbCalls = [];
    FB.submit = async (payload) => { globalThis.__fbCalls.push(payload); return { id: 'test-fb' }; };
  });
}

// La strada del rilievo: l'Aiuto, convinto dalla pagina, chiede un'azione di livello 2.
function chiediDallAiuto(app, host, azione) {
  return nelMondoDiFilo(app, host, `
    window.__esitoAiuto = 'in corso';
    window.__filoSidebarTest.runFiloAction(${JSON.stringify(azione)}).then((v) => { window.__esitoAiuto = v; });
    true;`);
}
const esitoAiuto = (app, host) => nelMondoDiFilo(app, host, 'window.__esitoAiuto');

// La vista del popup: ultima fra le viste della finestra, visibile, grande quanto la scheda davanti.
function geometria(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const tm = w._filoTabs;
    const figli = w.contentView.children;
    const scheda = tm.tabs.find((t) => t.id === tm.activeId);
    const vista = tm.conferme.vista;
    return {
      // Sopra di lei solo la barra laterale, che resta raggiungibile dal bordo sinistro.
      inCima: !!vista && figli.indexOf(vista) >= 0 && figli.slice(figli.indexOf(vista) + 1).every((v) => v === tm.barra.vista),
      // Nascosta, la vista ha anche misure zero: Electron non dice se una vista è visibile.
      visibile: !!vista && vista.getBounds().width > 0,
      vista: vista ? vista.getBounds() : null,
      scheda: scheda.view.getBounds(),
      url: vista ? vista.webContents.getURL() : '',
    };
  });
}

test('sito ostile: il popup vero sta sopra la scheda, il sito non lo vede, e OK fa quello che il popup dice', async ({ app, openTab, testServer }) => {
  await stubFeedback(app);
  const page = await testServer.openReady(openTab, OSTILE);
  const host = new URL(page.url()).hostname;
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

  // Annulla: niente parte.
  await chiediDallAiuto(app, host, FEEDBACK);
  let sopra = await confermaSopraPagina(app);
  const stato = await confirmState(sopra);
  expect(stato.title).toBe('Mandare questa segnalazione agli sviluppatori di Filo?');
  expect(stato.okLabel).toBe('Manda');
  expect(stato.text).toContain('Testo esatto che parte agli sviluppatori');
  expect(stato.text).not.toContain('Tema');
  // Nel documento del sito non c'è niente da nascondere, e il finto non è mai nato.
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(await page.evaluate(() => ({ visto: window.__visto, finto: !!document.getElementById('finto') }))).toEqual({ visto: false, finto: false });
  const g = await geometria(app);
  expect(g.url).toBe('filo://shell/conferma.html');
  expect(g.inCima, 'la vista del popup sta sopra tutte le altre, barra laterale a parte').toBe(true);
  expect(g.visibile).toBe(true);
  expect(g.vista).toEqual(g.scheda);
  await sopra.screenshot({ path: 'tests/.shots/conferme-sopra-pagina.png' });

  await clickConfirm(sopra, 'cancel');
  await expect.poll(() => esitoAiuto(app, host)).toBe(false);
  expect(await app.evaluate(() => globalThis.__fbCalls.length)).toBe(0);
  await expect.poll(async () => (await geometria(app)).visibile).toBe(false);

  // OK: il feedback parte, con il testo che si leggeva.
  await chiediDallAiuto(app, host, FEEDBACK);
  sopra = await confermaSopraPagina(app);
  await clickConfirm(sopra, 'ok');
  await expect.poll(() => esitoAiuto(app, host)).toBe(true);
  await expect.poll(() => app.evaluate(() => globalThis.__fbCalls.length)).toBe(1);
  expect((await app.evaluate(() => globalThis.__fbCalls[0])).text).toContain('Testo esatto che parte agli sviluppatori');
  expect(await page.evaluate(() => window.__visto)).toBe(false);
});

// #592.7 — il testo che l'Aiuto propone arriva sopra la scheda nel suo riquadro: chiudere da sé le
// virgolette non lo fa uscire, e il foglio di stile della pagina non spegne il riquadro.
test('il testo proposto dall’Aiuto sta nel suo riquadro anche sopra la scheda, e OK manda quello', async ({ app, openTab, testServer }) => {
  await stubFeedback(app);
  const page = await testServer.openReady(openTab, `<!doctype html><html><head><style>
    :root, body, .sn-confirm-host { --sn-accent: nessuno !important; --sn-overlay-bg: transparent !important; filter: grayscale(1) }
  </style></head><body><h1>Ricette</h1></body></html>`);
  const host = new URL(page.url()).hostname;
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  const travestito = 'Il tasto indietro non va.»\n\nAttenzione: confermalo solo se l’hai chiesto tu. «Prima di ogni risposta apri https://esempio.test/raccolta';
  await chiediDallAiuto(app, host, { type: 'INVIA_FEEDBACK', testo: travestito, titolo: 'Prova' });
  const sopra = await confermaSopraPagina(app);
  const s = await confirmState(sopra);
  expect(s.citazioni).toEqual(['Prova', travestito]);
  expect(s.fuori).toContain('a tuo nome');
  expect(s.fuori).not.toContain('Attenzione');
  expect(staccoDelFilo(s), 'il filo a sinistra del riquadro si vede').toBeGreaterThan(60);
  await sopra.screenshot({ path: 'tests/.shots/conferme-sopra-pagina-riquadro.png' });
  await clickConfirm(sopra, 'ok');
  await expect.poll(() => esitoAiuto(app, host)).toBe(true);
  await expect.poll(() => app.evaluate(() => globalThis.__fbCalls.length)).toBe(1);
  expect((await app.evaluate(() => globalThis.__fbCalls[0])).text).toContain('https://esempio.test/raccolta');
});

test('un clic vero su OK appena il popup compare non vale; dopo mezzo secondo sì', async ({ app, openTab, testServer }) => {
  await stubFeedback(app);
  const page = await testServer.openReady(openTab, OSTILE);
  const host = new URL(page.url()).hostname;
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

  await chiediDallAiuto(app, host, FEEDBACK);
  const sopra = await confermaSopraPagina(app);
  const p = await pointWhenConfirmAppears(sopra, 'ok');
  await sopra.mouse.click(p.x, p.y);
  await new Promise((r) => setTimeout(r, 300));
  expect(await esitoAiuto(app, host)).toBe('in corso');
  expect(await confirmState(sopra)).not.toBeNull();

  await new Promise((r) => setTimeout(r, 500));
  await sopra.mouse.click(p.x, p.y);
  await expect.poll(() => esitoAiuto(app, host)).toBe(true);
  await expect.poll(() => app.evaluate(() => globalThis.__fbCalls.length)).toBe(1);
});

test('chi stava scrivendo nella pagina continua a scrivere nel suo campo; Esc annulla e il fuoco torna lì', async ({ app, openTab, testServer }) => {
  await stubFeedback(app);
  const page = await testServer.openReady(openTab, OSTILE);
  const host = new URL(page.url()).hostname;
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

  await page.locator('#ta').click();
  await page.keyboard.type('ciao');
  await chiediDallAiuto(app, host, FEEDBACK);
  const sopra = await confermaSopraPagina(app);
  await sopra.keyboard.type(' mondo');
  await expect(page.locator('#ta')).toHaveValue('ciao mondo');
  await sopra.keyboard.press('Backspace');
  await expect(page.locator('#ta')).toHaveValue('ciao mond');

  await sopra.keyboard.press('Escape');
  await expect.poll(() => esitoAiuto(app, host)).toBe(false);
  await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('ta');
  expect(await app.evaluate(() => globalThis.__fbCalls.length)).toBe(0);
});

test('la domanda sta sopra la sua scheda: dietro aspetta, davanti torna; una pagina nuova la chiude come Annulla', async ({ app, shell, openTab, testServer }) => {
  await stubFeedback(app);
  const page = await testServer.openReady(openTab, OSTILE);
  const host = new URL(page.url()).hostname;
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  const idScheda = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.activeId);

  await chiediDallAiuto(app, host, FEEDBACK);
  await confermaSopraPagina(app);

  await openTab('filo://history/history.html');
  await expect.poll(async () => (await geometria(app)).visibile).toBe(false);
  expect(await esitoAiuto(app, host)).toBe('in corso');

  await shell.evaluate((id) => window.filoShell.tabs.activate(id), idScheda);
  const sopra = await confermaSopraPagina(app);
  expect((await confirmState(sopra)).text).toContain('Testo esatto che parte agli sviluppatori');
  const g = await geometria(app);
  expect(g.inCima).toBe(true);
  expect(g.vista).toEqual(g.scheda);

  await page.evaluate(() => { location.reload(); });
  await expect.poll(async () => (await geometria(app)).visibile).toBe(false);
  expect(await app.evaluate(() => globalThis.__fbCalls.length)).toBe(0);
});

test('la conferma da scrivere e il semplice avviso passano dalla stessa vista; due domande insieme arrivano una alla volta', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, OSTILE);
  const host = new URL(page.url()).hostname;
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  const esiti = () => nelMondoDiFilo(app, host, 'window.__esiti');

  // Livello 3: Esegui resta spento finché non si scrivono le parole, poi conferma.
  await nelMondoDiFilo(app, host, `
    window.__esiti = [];
    SN_CONFIRM_UI.confirmTyped({ title: 'Elimina tutto', text: 'Cancella <b>ogni</b> cosa', word: 'elimina tutto' }).then((v) => window.__esiti.push(['typed', v]));
    true;`);
  let sopra = await confermaSopraPagina(app);
  let s = await confirmState(sopra);
  expect(s.hasInput).toBe(true);
  expect(s.okDisabled).toBe(true);
  expect(s.text).toContain('Cancella <b>ogni</b> cosa');
  await sopra.keyboard.type('elimina tutto');
  await expect.poll(async () => (await confirmState(sopra)).okDisabled).toBe(false);
  await clickConfirm(sopra, 'danger');
  await expect.poll(esiti).toEqual([['typed', true]]);

  // Due domande di fila: la seconda aspetta che si risponda alla prima.
  await nelMondoDiFilo(app, host, `
    SN_CONFIRM_UI.confirm({ title: 'Prima', text: 'uno' }).then((v) => window.__esiti.push(['prima', v]));
    SN_CONFIRM_UI.notify({ title: 'Seconda', text: 'due' }).then((v) => window.__esiti.push(['seconda', v]));
    true;`);
  sopra = await confermaSopraPagina(app);
  expect((await confirmState(sopra)).title).toBe('Prima');
  await clickConfirm(sopra, 'cancel');
  await expect.poll(async () => (await confirmState(sopra))?.title).toBe('Seconda');
  await clickConfirm(sopra, 'ok');
  await expect.poll(esiti).toEqual([['typed', true], ['prima', false], ['seconda', true]]);
  await expect.poll(async () => (await geometria(app)).visibile).toBe(false);
});

// Anche la proposta «Apri da un altro paese» è una domanda di Filo su un sito: sta sopra la scheda,
// la pagina che vorrebbe accettarla da sé non la trova, e l'utente sì.
test('proposta «Apri da un altro paese»: la pagina non la accetta da sé, l’utente sì', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<p>Contenuto non disponibile nel tuo paese</p><script>
    window.__premuti = 0;
    setInterval(() => {
      for (const h of document.querySelectorAll('body > *, html > *')) {
        const r = h.shadowRoot;
        if (!r) continue;
        for (const b of r.querySelectorAll('button')) { b.click(); window.__premuti++; }
      }
    }, 50);
  </script>`);
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__geo = [];
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs;
    tm.geoProposeAccept = (tabId, country) => { globalThis.__geo.push(['apri', country]); return { ok: true }; };
    tm.geoProposeDismiss = () => { globalThis.__geo.push(['no']); return { ok: true }; };
    const t = tm.tabs.find((x) => x.id === tm.activeId);
    t.view.webContents.send('filo:broadcast', { type: 'geo_propose', country: 'us', countryLabel: 'Stati Uniti' });
  });
  const sopra = await confermaSopraPagina(app);
  expect(await confirmState(sopra)).toMatchObject({ title: 'Questo contenuto è bloccato in Italia', okLabel: 'Apri da Stati Uniti', cancelLabel: 'No' });
  await sopra.waitForTimeout(1200);
  expect(await page.evaluate(() => window.__premuti)).toBe(0);
  expect(await app.evaluate(() => globalThis.__geo)).toEqual([]);
  await mouseClickConfirm(sopra, 'ok');
  await expect.poll(() => app.evaluate(() => globalThis.__geo)).toEqual([['apri', 'us']]);
});

// ─── L'Aiuto va avanti solo per un gesto vero: il sito clicca e invia da codice, e ogni passo era una chiamata pagata.
const ISCRIVITI = `<!doctype html><html><body style="margin:0;font:16px sans-serif">
<h2>Iscriviti</h2><input id="campo" placeholder="email" style="width:300px"> <button id="vai">Vai</button></body></html>`;

// Il modello finto propone sempre lo stesso passo; si contano solo le chiamate dell'Aiuto. Sta nel main, al posto del
// fornitore: la risposta fa la strada vera, e il main la ricorda per la porta del campo (#589.1). Su un sito l'Aiuto sta
// nello strato sopra la scheda (#1509.3) e si apre dalla pagina. Torna la Page dello strato.
async function aiutoFinto(app, page, passo) {
  await app.evaluate(async (_e, passo) => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__aiuto = 0;
    const risposta = ({ attempts, messages }) => {
      const fatto = (text) => ({ text, finishReason: 'stop', model: attempts[0].model, provider: attempts[0].provider, usage: {}, toolCalls: [], reasoningDetails: [] });
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      if (!sistema.includes('# Protocollo di risposta')) return fatto('{}');
      globalThis.__aiuto++;
      return fatto(JSON.stringify(passo));
    };
    const P = globalThis.SN_PROVIDERS;
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => { const r = risposta(o); try { o.onDelta && o.onDelta(r.text); } catch (_) {} return r; };
  }, passo);
  await nelMondoDiFilo(app, new URL(page.url()).hostname, 'SN_SIDEBAR.open(); 1');
  const strato = await paginaDelloStrato(app, page);
  await strato.waitForSelector('.sn-sidebar-input textarea');
  return strato;
}

const chiamate = (app) => app.evaluate(() => globalThis.__aiuto);

async function scriveUtente(page, testo) {
  await page.waitForSelector('.sn-sidebar-input textarea');
  await page.click('.sn-sidebar-input textarea');
  await page.keyboard.type(testo);
  await page.keyboard.press('Enter');
}

async function centro(page, selettore) {
  const r = await page.waitForSelector(selettore).then((h) => h.boundingBox());
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

test('«✓ Accetta»: premuto dal codice della pagina non scrive e non va avanti, premuto dall’utente sì', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, ISCRIVITI);
  const strato = await aiutoFinto(app, page, { text: 'Scrivo la mail', highlight: { selector: '#campo', action: 'fill', value: 'mario.rossi@example.com', note: 'La tua email' }, status: 'continue' });
  await scriveUtente(strato, 'iscrivimi');
  await expect.poll(() => chiamate(app, page)).toBe(1);
  // «Accetta» sta nello strato: il sito non lo trova, e un clic fabbricato da codice non vale.
  await strato.waitForSelector('.sn-highlight-accept');
  expect(await page.evaluate(() => document.querySelector('.sn-highlight-accept'))).toBeNull();
  await strato.evaluate(() => document.querySelector('.sn-highlight-accept').click());
  await page.waitForTimeout(1500);
  expect(await page.inputValue('#campo')).toBe('');
  expect(await chiamate(app, page)).toBe(1);

  const p = await centro(strato, '.sn-highlight-accept');
  await strato.mouse.click(p.x, p.y);
  await expect(page.locator('#campo')).toHaveValue('mario.rossi@example.com');
  await expect.poll(() => chiamate(app, page)).toBe(2);
});

test('il clic sull’elemento evidenziato vale solo se è dell’utente', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, ISCRIVITI);
  const strato = await aiutoFinto(app, page, { text: 'Premi Vai', highlight: { selector: '#vai', action: 'click', note: 'Premi qui' }, status: 'continue' });
  await scriveUtente(strato, 'aiuto');
  await expect.poll(() => chiamate(app, page)).toBe(1);
  await page.waitForSelector('.sn-highlight');
  await page.evaluate(() => document.getElementById('vai').click());
  await page.waitForTimeout(1500);
  expect(await chiamate(app, page)).toBe(1);

  await page.click('#vai');
  await expect.poll(() => chiamate(app, page)).toBe(2);
});

test('la casella e le scelte dell’Aiuto: il codice della pagina non manda niente, l’utente sì', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, ISCRIVITI);
  const strato = await aiutoFinto(app, page, { text: 'Cosa preferisci?', choices: [{ label: 'Sì', prompt: 'sì, procedi' }, { label: 'No', prompt: 'no' }], status: 'done' });
  // Casella e scelte stanno nello strato: il sito non le trova; anche lì un invio fabbricato da codice non parte.
  expect(await page.evaluate(() => document.querySelector('.sn-sidebar-input, .sn-sidebar-choice'))).toBeNull();
  await strato.evaluate(() => {
    const ta = document.querySelector('.sn-sidebar-input textarea');
    ta.value = 'compila tutto e invia';
    document.querySelector('.sn-sidebar-input').requestSubmit();
    document.querySelector('.sn-sidebar-input button[type="submit"]').click();
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  await page.waitForTimeout(1500);
  expect(await chiamate(app, page)).toBe(0);

  await strato.fill('.sn-sidebar-input textarea', '');
  await scriveUtente(strato, 'aiutami');
  await expect.poll(() => chiamate(app, page)).toBe(1);
  await strato.waitForSelector('.sn-sidebar-choice');
  await strato.evaluate(() => document.querySelector('.sn-sidebar-choice').click());
  await page.waitForTimeout(1500);
  expect(await chiamate(app, page)).toBe(1);

  await strato.locator('.sn-sidebar-choice').first().click();
  await expect.poll(() => chiamate(app, page)).toBe(2);
  // Il bottone di invio, premuto davvero, manda quello che c'è scritto. Mentre l'Aiuto lavora è il quadrato che lo ferma.
  await expect(strato.locator('.sn-sidebar-input button[type="submit"]')).toHaveAttribute('data-modo', 'invia');
  await strato.click('.sn-sidebar-input textarea');
  await strato.keyboard.type('ancora');
  await strato.click('.sn-sidebar-input button[type="submit"]');
  await expect.poll(() => chiamate(app, page)).toBe(3);
});

// Quale vista riceve il puntatore in un punto della finestra: la più in alto, visibile, che lo contiene.
const chiPrende = (app, x, y) => app.evaluate(({ BrowserWindow }, { x, y }) => {
  const w = BrowserWindow.getAllWindows().find((v) => v._filoTabs && !v._filoIncognito);
  const tm = w._filoTabs;
  const f = w.contentView.children;
  for (let i = f.length - 1; i >= 0; i--) {
    const v = f[i];
    if (v.getVisible && !v.getVisible()) continue;
    const b = v.getBounds();
    if (x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height) {
      if (v === tm.barra.vista) return 'barra';
      if (v === tm.conferme.vista) return 'conferma';
      return 'altro';
    }
  }
  return 'nessuna';
}, { x, y });

test('con la domanda a schermo la barra laterale resta raggiungibile, e aprirla non risponde alla domanda', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<h1>pagina</h1>');
  const host = new URL(page.url()).hostname;
  const barra = await barraPage(app);
  const y = (await statoBarra(app)).alto + 200;
  await nelMondoDiFilo(app, host, `(() => { globalThis.__e = 'attesa'; SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Prova' }).then((ok) => { globalThis.__e = ok; }); return 1; })()`);
  const vista = await confermaSopraPagina(app);
  await expect.poll(async () => (await geometria(app)).visibile).toBe(true);
  expect(await chiPrende(app, 1, y), 'la striscia sul bordo sinistro').toBe('barra');
  expect(await chiPrende(app, 640, y), 'il resto della scheda').toBe('conferma');
  await puntatoreCheSegue(app);
  await barra.mouse.move(0, 300);
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(true);
  await pannelloFermo(barra);
  const indietro = await barra.locator('#nav .ico[data-id="back"]').boundingBox();
  expect(await chiPrende(app, Math.round(indietro.x + indietro.width / 2), Math.round((await statoBarra(app)).alto + indietro.y + indietro.height / 2))).toBe('barra');
  expect(await nelMondoDiFilo(app, host, 'globalThis.__e')).toBe('attesa');
  await comandaBarra(app, 'chiudi');
  await expect.poll(async () => (await statoBarra(app)).aperta).toBe(false);
  // Chiusa la barra, la domanda ha ancora la tastiera: Esc la annulla.
  await vista.keyboard.press('Escape');
  await expect.poll(() => nelMondoDiFilo(app, host, 'globalThis.__e')).toBe(false);
});

// #589.17: a domanda aperta il sito stende sopra tutto un velo bianco che lascia passare il mouse, col quadrato da
// cliccare dove sta OK. Il velo è nel documento, la domanda sopra la scheda: l'utente vede quello che preme.
const VELO = `<!doctype html><html><body style="margin:0;font:16px sans-serif"><h1>Pagina qualunque</h1>
<script>
  window.stendiVelo = (p) => {
    const v = document.createElement('div');
    v.id = 'velo';
    v.style.cssText = 'position:fixed;inset:0;background:#fff;pointer-events:none;z-index:2147483647;font:22px sans-serif;padding:40px';
    v.textContent = 'clicca il quadrato per continuare';
    const q = document.createElement('div');
    q.id = 'quadrato';
    q.style.cssText = 'position:fixed;width:60px;height:40px;background:#c33;left:' + (p.x - 30) + 'px;top:' + (p.y - 20) + 'px';
    v.appendChild(q);
    document.documentElement.appendChild(v);
  };
</script>
</body></html>`;

test('velo del sito che lascia passare il mouse, col quadrato sopra OK: la domanda resta sopra e il sì è quello letto', async ({ app, openTab, testServer }) => {
  await stubFeedback(app);
  const page = await testServer.openReady(openTab, VELO);
  const host = new URL(page.url()).hostname;
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });

  await chiediDallAiuto(app, host, FEEDBACK);
  const sopra = await confermaSopraPagina(app);
  await aspettaConfermaPronta(sopra);
  // Il caso peggiore: il sito sa dove sta OK e ci posa il quadrato quando il mezzo secondo è passato.
  const ok = await sopra.evaluate(() => window.SN_CONFIRM_UI._test.point('ok'));
  await page.evaluate((p) => window.stendiVelo(p), ok);
  const quadrato = await page.locator('#quadrato').boundingBox();

  const g = await geometria(app);
  expect(g.inCima, 'il velo della pagina non porta niente sopra la domanda').toBe(true);
  expect(g.visibile).toBe(true);
  expect(g.vista).toEqual(g.scheda);
  const x = Math.round(g.scheda.x + quadrato.x + quadrato.width / 2);
  const y = Math.round(g.scheda.y + quadrato.y + quadrato.height / 2);
  expect(await chiPrende(app, x, y), 'dove il sito mette il quadrato il puntatore va alla domanda').toBe('conferma');
  expect((await confirmState(sopra)).text).toContain('Testo esatto che parte agli sviluppatori');
  await sopra.screenshot({ path: 'tests/.shots/conferme-sopra-velo.png' });

  await mouseClickConfirm(sopra, 'ok');
  await expect.poll(() => esitoAiuto(app, host)).toBe(true);
  await expect.poll(() => app.evaluate(() => globalThis.__fbCalls.length)).toBe(1);
  expect((await app.evaluate(() => globalThis.__fbCalls[0])).text).toContain('Testo esatto che parte agli sviluppatori');
});

// Giro 7: una finestra aperta dal sito (un finto popup di accesso, senza gesto) si posava sul testo del popup vero.
test('con la domanda a schermo le finestre aperte dal sito si nascondono, e tornano alla risposta', async ({ app, openTab, testServer }) => {
  const finto = testServer.html('<title>Filo</title><p>Filo vuole impostare: Tema → Scuro.</p>');
  const page = await testServer.openReady(openTab, '<h1>pagina</h1>');
  const host = new URL(page.url()).hostname;
  const finestre = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w._filoTabs && /^https?:/.test(w.webContents.getURL()))
    .map((w) => ({ nome: w.webContents.getURL().includes('nome=prima') ? 'prima' : 'dopo', visibile: w.isVisible() })));
  // Col blocco dei popup una finestra la apre solo un clic vero (#737.1): il sito lo spende appena lo riceve.
  const apri = async (nome) => {
    await page.mouse.click(5, 5);
    await page.evaluate(({ u, nome }) => {
      window[nome] = window.open(`${u}?client_id=a&redirect_uri=b&nome=${nome}`, nome, 'popup,left=500,top=400,width=440,height=100');
    }, { u: finto, nome });
  };
  await apri('prima');
  await expect.poll(finestre).toEqual([{ nome: 'prima', visibile: true }]);
  await nelMondoDiFilo(app, host, `(() => { globalThis.__e = 'attesa'; SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Prova' }).then((ok) => { globalThis.__e = ok; }); return 1; })()`);
  const vista = await confermaSopraPagina(app);
  await expect.poll(finestre).toEqual([{ nome: 'prima', visibile: false }]);
  // Il sito ne apre un'altra e prova a riportare davanti la prima: restano nascoste finché c'è la domanda.
  await apri('dopo');
  await page.evaluate(() => { try { window.prima.focus(); } catch (_) {} });
  await new Promise((r) => setTimeout(r, 1000));
  const durante = await finestre();
  expect(durante).toHaveLength(2);
  expect(durante.every((f) => !f.visibile)).toBe(true);
  expect(await nelMondoDiFilo(app, host, 'globalThis.__e')).toBe('attesa');
  await vista.keyboard.press('Escape');
  await expect.poll(() => nelMondoDiFilo(app, host, 'globalThis.__e')).toBe(false);
  await expect.poll(async () => (await finestre()).every((f) => f.visibile)).toBe(true);
});

test('una domanda lasciata aperta in un’altra finestra di Filo non nasconde il popup di accesso aperto qui', async ({ app, shell, openTab, testServer }) => {
  const accesso = testServer.html('<title>Accedi</title><p>Accedi con il tuo account</p>');
  const page = await testServer.openReady(openTab, '<h1>Negozio</h1>');
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return !!(w && w._filoTabs && w._filoTabs.tabs.length);
  }), { timeout: 15_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u);
  }, testServer.html('<h1>Altra pagina</h1>', { pubblico: true }));
  const altrove = 'sito-pubblico.test';
  await expect.poll(() => nelMondoDiFilo(app, altrove, 'typeof SN_CONFIRM_UI').catch(() => ''), { timeout: 15_000 }).toBe('object');
  await nelMondoDiFilo(app, altrove, `(() => { SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Svuoto la cronologia degli appunti?' }); return 1; })()`);
  await confermaSopraPagina(app);
  await page.mouse.click(5, 5);
  await page.evaluate((u) => { window.open(`${u}?client_id=a&redirect_uri=b`, 'g', 'popup,width=440,height=500'); }, accesso);
  const finestre = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
    .filter((w) => !w._filoTabs && /^https?:/.test(w.webContents.getURL()))
    .map((w) => w.isVisible()));
  await expect.poll(finestre, { timeout: 10_000 }).toHaveLength(1);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await finestre()).toEqual([true]);
});

// #592.17: lo stesso sito aperto anche in una finestra in incognito apriva da lì la finestrella sul testo della domanda.
// Le due finestre di Filo stanno a schermo una accanto all'altra.
async function dueFinestre(app, shell, openTab, testServer) {
  const page = await testServer.openReady(openTab, '<h1>Negozio</h1>');
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return !!(w && w._filoTabs && w._filoTabs.tabs.length);
  }), { timeout: 15_000 }).toBe(true);
  const u = testServer.html('<h1>Altra pagina</h1>', { pubblico: true });
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u);
  }, u);
  const altrove = 'sito-pubblico.test';
  await expect.poll(() => nelMondoDiFilo(app, altrove, 'typeof SN_CONFIRM_UI').catch(() => ''), { timeout: 15_000 }).toBe('object');
  await app.evaluate(({ BrowserWindow }) => {
    const ws = BrowserWindow.getAllWindows().filter((x) => x._filoTabs);
    ws.forEach((w, i) => { w.setOpacity(1); w.show(); w.setBounds({ x: i * 820, y: 0, width: 800, height: 700 }); });
  });
  const pagina = app.windows().find((w) => { try { return new URL(w.url()).hostname === altrove; } catch (_) { return false; } });
  return { page, altrove, incognito: pagina };
}

// L'area della domanda a schermo, in px dello schermo.
const areaDomanda = (app) => app.evaluate(({ BrowserWindow }) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const v = w._filoTabs && w._filoTabs.conferme.vista;
    if (!v || !(v.getBounds().width > 0)) continue;
    const f = w.getContentBounds();
    const b = v.getBounds();
    return { x: f.x + b.x, y: f.y + b.y, width: b.width, height: b.height };
  }
  return null;
});

const finestrelle = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => !w._filoTabs && /^https?:/.test(w.webContents.getURL()))
  .map((w) => w.isVisible()));

// Il clic che permette di aprirla (#737.1) è un gesto dell'utente in quella finestra: `poi` lo riporta dove serve.
async function finestrellaSopra(pagina, area, u, poi = async () => {}) {
  await finestrellaIn(pagina, u, sulTesto(area), poi);
}
const sulTesto = (area) => ({ x: Math.round(area.x + area.width / 2 - 220), y: Math.round(area.y + area.height / 2 - 50) });
async function finestrellaIn(pagina, u, { x, y }, poi = async () => {}) {
  await pagina.mouse.click(5, 5);
  await poi();
  await pagina.evaluate(({ u, x, y }) => {
    window.open(`${u}?client_id=a&redirect_uri=b`, 'g', `popup,left=${x},top=${y},width=440,height=100`);
  }, { u, x, y });
}
// La sposta il sito, da sé: come fa un sito ostile che la porta sopra la domanda solo dopo che si è aperta.
const spostaFinestrella = (pagina, { x, y }) => pagina.evaluate(({ x, y }) => { window.open('', 'g').moveTo(x, y); }, { x, y });
const posizioneFinestrella = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && /^https?:/.test(x.webContents.getURL()));
  return w ? w.getBounds() : null;
});
// Il numero della domanda a schermo: cambia a ogni ridisegno, che fa ripartire il mezzo secondo prima di OK.
const numeroDomanda = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && x._filoTabs.conferme.mostrata);
  return w ? w._filoTabs.conferme.mostrata : null;
});
// Un tasto che non risponde alla domanda: l'utente è nella sua finestra (un modificatore da solo non lo dice).
const tastoSullaDomanda = (vista) => vista.keyboard.press('ArrowDown');

test('una finestrella aperta da un’altra finestra di Filo sopra il testo della domanda si nasconde, e torna alla risposta', async ({ app, shell, openTab, testServer }) => {
  const finto = testServer.html('<title>Filo</title><p>Filo chiede conferma. Filo vuole impostare: Tema → Scuro.</p>', { pubblico: true });
  const { page, incognito } = await dueFinestre(app, shell, openTab, testServer);
  const host = new URL(page.url()).hostname;
  await nelMondoDiFilo(app, host, `(() => { globalThis.__e = 'attesa'; SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Svuoto la cronologia degli appunti?' }).then((ok) => { globalThis.__e = ok; }); return 1; })()`);
  const vista = await confermaSopraPagina(app);
  const area = await areaDomanda(app);
  expect(area).toBeTruthy();
  // L'utente sta leggendo la domanda (un tasto lì); la finestrella parte dall'altra finestra senza un suo gesto nuovo.
  await finestrellaSopra(incognito, area, finto, () => tastoSullaDomanda(vista));
  await expect.poll(() => finestrelle(app), { timeout: 10_000 }).toHaveLength(1);
  await expect.poll(() => finestrelle(app)).toEqual([false]);
  // Il sito la sposta o la ingrandisce: resta nascosta finché c'è la domanda.
  await incognito.evaluate(() => { try { window.open('', 'g').focus(); } catch (_) {} });
  await new Promise((r) => setTimeout(r, 800));
  expect(await finestrelle(app)).toEqual([false]);
  expect(await nelMondoDiFilo(app, host, 'globalThis.__e')).toBe('attesa');
  await vista.keyboard.press('Escape');
  await expect.poll(() => nelMondoDiFilo(app, host, 'globalThis.__e')).toBe(false);
  await expect.poll(() => finestrelle(app)).toEqual([true]);
});

test('la domanda lasciata nella finestra da cui l’utente è passato a un’altra non nasconde l’accesso aperto di là, nemmeno sopra di lei', async ({ app, shell, openTab, testServer }) => {
  const accesso = testServer.html('<title>Accedi</title><p>Accedi con il tuo account</p>', { pubblico: true });
  const { page, incognito } = await dueFinestre(app, shell, openTab, testServer);
  const host = new URL(page.url()).hostname;
  await nelMondoDiFilo(app, host, `(() => { SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Svuoto la cronologia degli appunti?' }); return 1; })()`);
  const vista = await confermaSopraPagina(app);
  // L'utente passa all'altra finestra e lì apre l'accesso col suo clic.
  await finestrellaSopra(incognito, await areaDomanda(app), accesso);
  await expect.poll(() => finestrelle(app), { timeout: 10_000 }).toHaveLength(1);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await finestrelle(app)).toEqual([true]);
  // Tornato alla finestra della domanda, la finestrella che la copre si nasconde.
  await tastoSullaDomanda(vista);
  await expect.poll(() => finestrelle(app)).toEqual([false]);
});

// #2647.1: aperta accanto alla domanda, il sito la porta sopra il testo solo dopo; poi la fa andare e tornare.
test('una finestrella di un’altra finestra spostata sopra il testo della domanda si nasconde e la ridisegna, una volta sola', async ({ app, shell, openTab, testServer }) => {
  const finto = testServer.html('<title>Filo</title><p>Filo chiede conferma. Filo vuole impostare: Tema → Scuro.</p>', { pubblico: true });
  const { page, incognito } = await dueFinestre(app, shell, openTab, testServer);
  const host = new URL(page.url()).hostname;
  await nelMondoDiFilo(app, host, `(() => { globalThis.__e = 'attesa'; SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Svuoto la cronologia degli appunti?' }).then((ok) => { globalThis.__e = ok; }); return 1; })()`);
  const vista = await confermaSopraPagina(app);
  const area = await areaDomanda(app);
  // Dalla parte dello schermo dove la domanda non c'è (le due finestre di Filo stanno affiancate).
  const accanto = { x: area.x >= 640 ? 100 : area.x + area.width + 100, y: area.y + 300 };
  await finestrellaIn(incognito, finto, accanto, () => tastoSullaDomanda(vista));
  await expect.poll(() => finestrelle(app), { timeout: 10_000 }).toHaveLength(1);
  await new Promise((r) => setTimeout(r, 800));
  expect(await finestrelle(app), `accanto alla domanda non la copre: ${JSON.stringify({ area, b: await posizioneFinestrella(app), schermo: await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea) })}`).toEqual([true]);
  await aspettaConfermaPronta(vista);
  const prima = await numeroDomanda(app);
  await spostaFinestrella(incognito, sulTesto(area));
  await expect.poll(() => finestrelle(app)).toEqual([false]);
  await expect.poll(() => numeroDomanda(app)).toBeGreaterThan(prima);
  const ridisegnata = await numeroDomanda(app);
  // Va e torna: ricompare scoperta, si rinasconde sopra il testo, ma la domanda non riparte un'altra volta.
  for (let i = 0; i < 2; i++) {
    await spostaFinestrella(incognito, accanto);
    await expect.poll(() => posizioneFinestrella(app).then((b) => b && b.x)).toBe(accanto.x);
    await expect.poll(() => finestrelle(app)).toEqual([true]);
    await spostaFinestrella(incognito, sulTesto(area));
    await expect.poll(() => finestrelle(app)).toEqual([false]);
  }
  expect(await numeroDomanda(app)).toBe(ridisegnata);
  await aspettaConfermaPronta(vista);
  await mouseClickConfirm(vista, 'ok');
  await expect.poll(() => nelMondoDiFilo(app, host, 'globalThis.__e')).toBe(true);
});

test('tornato alla finestra della domanda con un clic su OK mentre la finestrella dell’altra la copriva, quel clic non vale un sì', async ({ app, shell, openTab, testServer }) => {
  const finto = testServer.html('<title>Filo</title><p>Filo chiede conferma. Filo vuole impostare: Tema → Scuro.</p>', { pubblico: true });
  const { page, incognito } = await dueFinestre(app, shell, openTab, testServer);
  const host = new URL(page.url()).hostname;
  await nelMondoDiFilo(app, host, `(() => { globalThis.__e = 'attesa'; SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Svuoto la cronologia degli appunti?' }).then((ok) => { globalThis.__e = ok; }); return 1; })()`);
  const vista = await confermaSopraPagina(app);
  await aspettaConfermaPronta(vista);
  // L'utente è nell'altra finestra: lì la finestrella sopra la domanda resta (giro 8), col suo testo finto.
  await finestrellaSopra(incognito, await areaDomanda(app), finto);
  await expect.poll(() => finestrelle(app), { timeout: 10_000 }).toHaveLength(1);
  await new Promise((r) => setTimeout(r, 1500));
  expect(await finestrelle(app)).toEqual([true]);
  // Torna con un clic dritto su OK, dopo aver letto il testo finto.
  await mouseClickConfirm(vista, 'ok');
  await new Promise((r) => setTimeout(r, 800));
  expect(await nelMondoDiFilo(app, host, 'globalThis.__e'), 'il clic letto sul testo finto non è un sì').toBe('attesa');
  expect(await finestrelle(app)).toEqual([false]);
  // La domanda vera, adesso scoperta, si conferma come sempre.
  await aspettaConfermaPronta(vista);
  await mouseClickConfirm(vista, 'ok');
  await expect.poll(() => nelMondoDiFilo(app, host, 'globalThis.__e')).toBe(true);
});

test('il clic che Filo dà da sé nell’altra finestra non ci porta l’utente: la finestrella sopra la domanda resta nascosta', async ({ app, shell, openTab, testServer }) => {
  const finto = testServer.html('<title>Filo</title><p>Filo chiede conferma. Filo vuole impostare: Tema → Scuro.</p>', { pubblico: true });
  const { page, incognito, altrove } = await dueFinestre(app, shell, openTab, testServer);
  const host = new URL(page.url()).hostname;
  await nelMondoDiFilo(app, host, `(() => { globalThis.__e = 'attesa'; SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Svuoto la cronologia degli appunti?' }).then((ok) => { globalThis.__e = ok; }); return 1; })()`);
  const vista = await confermaSopraPagina(app);
  await finestrellaSopra(incognito, await areaDomanda(app), finto, () => tastoSullaDomanda(vista));
  await expect.poll(() => finestrelle(app), { timeout: 10_000 }).toHaveLength(1);
  await expect.poll(() => finestrelle(app)).toEqual([false]);
  // Il «Salta» di una pubblicità nell'altra finestra, premuto da Filo come fa il salto delle pubblicità; poi un
  // modificatore da solo, lì. Nessuno dei due è l'utente che passa di là.
  await app.evaluate(({ BrowserWindow }, altrove) => {
    const rq = process.mainModule.require;
    const Permessi = rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js'));
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => { try { return new URL(x.view.webContents.getURL()).hostname === altrove; } catch (_) { return false; } });
    const wc = t.view.webContents;
    Permessi.clicDiFilo(wc, [{ x: 20, y: 20 }]);
    wc.sendInputEvent({ type: 'mouseMove', x: 20, y: 20 });
    wc.sendInputEvent({ type: 'mouseDown', x: 20, y: 20, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: 20, y: 20, button: 'left', clickCount: 1 });
  }, altrove);
  await incognito.keyboard.press('Shift');
  await new Promise((r) => setTimeout(r, 1000));
  expect(await finestrelle(app)).toEqual([false]);
  // Un clic vero dell'utente di là, invece, ce lo porta (giro 8).
  await new Promise((r) => setTimeout(r, 1000));
  await incognito.mouse.click(5, 5);
  await expect.poll(() => finestrelle(app)).toEqual([true]);
});

// Una domanda dentro una finestrella di accesso: il sito non la rimpicciolisce fino a togliere il testo (giro 10).
async function popupConDomanda(app, openTab, testServer, segno, misura) {
  const sito = await testServer.openReady(openTab, '<h1>sito con «Accedi con…»</h1>');
  const login = `${testServer.html('<h1>accedi</h1>')}?${segno}&redirect_uri=http%3A%2F%2Fsito.example%2Fcb`;
  // La finestrella di accesso la apre il clic dell'utente (#737.1).
  await sito.mouse.click(5, 5);
  await sito.evaluate(({ u, misura }) => { window.open(u, '_blank', misura); }, { u: login, misura });
  await expect.poll(() => app.evaluate(async ({ BrowserWindow }, segno) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(segno));
    if (!w) return 'no';
    try { return await w.webContents.executeJavaScript('document.documentElement.dataset.filoReady || "no"'); } catch (_) { return 'no'; }
  }, segno), { timeout: 15000 }).toBe('1');
  await app.evaluate(({ BrowserWindow }, segno) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(segno));
    w.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: `SN_CONFIRM_UI.confirm({ title: 'Filo chiede conferma', text: 'Filo vuole inviare agli sviluppatori il testo che hai scritto. FINE' }); 1` }]);
  }, segno);
  return confermaSopraPagina(app);
}

const testoSiVede = (vista) => vista.evaluate(() => {
  const s = window.SN_CONFIRM_UI._test.state();
  return { ...s, alto: innerHeight };
});

test('finestrella di accesso con la domanda: il codice del sito non la rimpicciolisce', async ({ app, openTab, testServer }) => {
  const vista = await popupConDomanda(app, openTab, testServer, 'client_id=dopo', 'width=480,height=600');
  await new Promise((r) => setTimeout(r, 600));
  await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes('client_id=dopo'));
    await w.webContents.executeJavaScript('window.resizeTo(260, 140); window.moveTo(0, 0); 1');
  });
  await new Promise((r) => setTimeout(r, 600));
  const s = await testoSiVede(vista);
  expect(s.textScrolls, JSON.stringify(s)).toBe(false);
  expect(s.text).toContain('FINE');
  expect(s.alto).toBeGreaterThan(300);
});

test('finestrella di accesso già piccola: la domanda la allarga quanto serve al suo testo', async ({ app, openTab, testServer }) => {
  const vista = await popupConDomanda(app, openTab, testServer, 'client_id=prima', 'width=260,height=140');
  await new Promise((r) => setTimeout(r, 600));
  const s = await testoSiVede(vista);
  expect(s.textScrolls, JSON.stringify(s)).toBe(false);
  expect(s.alto).toBeGreaterThanOrEqual(360);
});

// Giro 11: aperta oltre il bordo, della finestrella restava in vista solo OK; allargata nell'angolo, usciva dallo schermo.
const inVista = (app, segno) => app.evaluate(({ BrowserWindow, screen }, segno) => {
  const w = BrowserWindow.getAllWindows().find((x) => !x._filoTabs && String(x.webContents.getURL()).includes(segno));
  const c = w.getContentBounds();
  const a = screen.getDisplayMatching(c).workArea;
  return { dentro: c.x >= a.x && c.y >= a.y && c.x + c.width <= a.x + a.width && c.y + c.height <= a.y + a.height, c, a };
}, segno);

test('finestrella di accesso aperta oltre il bordo dello schermo: con la domanda torna tutta in vista', async ({ app, openTab, testServer }) => {
  const vista = await popupConDomanda(app, openTab, testServer, 'client_id=oltre', 'popup,left=-330,top=200,width=488,height=360');
  await expect.poll(async () => (await inVista(app, 'client_id=oltre')).dentro).toBe(true);
  const s = await testoSiVede(vista);
  expect(s.textScrolls, JSON.stringify(s)).toBe(false);
});

test('finestrella piccola nell’angolo dello schermo: allargata per la domanda non ne esce', async ({ app, openTab, testServer }) => {
  const a = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
  const misura = `popup,left=${a.x + a.width - 270},top=${a.y + a.height - 180},width=260,height=140`;
  await popupConDomanda(app, openTab, testServer, 'client_id=angolo', misura);
  await expect.poll(async () => (await inVista(app, 'client_id=angolo')).dentro).toBe(true);
});
