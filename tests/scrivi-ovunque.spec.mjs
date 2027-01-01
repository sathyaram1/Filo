// #4303 — chi scrive fuori da una casella trova in basso la barra di Filo con tutte le lettere; i tasti che il sito usa, e
// quelli battuti in un campo, restano del sito, e una pagina non la apre da sola. Regole: patterns/la-barra-dei-tasti-chiede-alla-pagina.md

import { test, expect } from './fixtures/electron.mjs';
import { batti, tastieraAllaPagina } from './helpers/barraIndirizzo.mjs';
import { modelloFinto, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { menuAperto, scegliNelMenu } from './helpers/barra.mjs';

// M toglie l'audio, K si ferma all'evento, J sposta il fuoco su una riga: tre modi in cui un sito usa un tasto.
const SITO = `<!doctype html><title>Un articolo</title><body style="height:3000px"><input id="q"><input id="w"><video id="v"></video>
  <p tabindex="0" id="riga">Il knockout serve a capire cosa fa un gene.</p><script>
  window.tasti = '';
  addEventListener('keydown', (e) => {
    window.tasti += e.key;
    if (e.key === 'm') { const v = document.getElementById('v'); v.muted = !v.muted; }
    if (e.key === 'k') e.preventDefault();
    if (e.key === 'j') document.getElementById('riga').focus();
  });</script></body>`;

const stato = (app) => app.evaluate(({ BrowserWindow, webContents }) => {
  const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
  const c = tm.chatAccanto;
  return {
    barra: c.barraVisibile(), colonna: c.visibile(), bordi: c.vista ? c.vista.getBounds() : null,
    pagina: tm.tabs.find((x) => x.id === tm.activeId).view.getBounds(),
    allaPagina: webContents.getFocusedWebContents() === tm.tabs.find((x) => x.id === tm.activeId).view.webContents,
  };
});
const barra = (app, si) => expect.poll(() => stato(app).then((s) => s.barra)).toBe(si);
const spenti = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).scriviOvunque.siti);

// La casella già caricata, come la trova chi sta leggendo una pagina da qualche secondo.
async function apri(app, openTab, testServer, sito = SITO) {
  const page = await testServer.openReady(openTab, sito);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto._vista(); });
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto.pronta)).toBe(true);
  await tastieraAllaPagina(app);
  return { page, chat: app.windows().find((p) => p.url().includes('accanto=1')) };
}

test('«riassumi» scritto di corsa su un articolo entra intero nella barra, dove sta quella della home, e Invio lo manda', async ({ app, openTab, testServer }) => {
  await modelloFinto(app, [{ text: 'Il knockout toglie un gene.' }]);
  try {
    const home = await openTab('filo://newtab/');
    await home.waitForTimeout(600);
    const sua = await home.locator('#inputForm').boundingBox();
    const { page, chat } = await apri(app, openTab, testServer);
    await batti(app, [...'riassumi']);
    await expect(chat.locator('#input')).toHaveValue('riassumi');
    await barra(app, true);
    expect(await page.evaluate(() => window.tasti), 'il sito vede solo la prima lettera').toBe('r');

    const { bordi, pagina } = await stato(app);
    const mia = await chat.locator('#inputForm').boundingBox();
    expect([bordi.x + mia.x, bordi.y + mia.y, mia.width, mia.height].map(Math.round), 'stesso posto della home')
      .toEqual([pagina.x + sua.x, pagina.y + sua.y, sua.width, sua.height].map(Math.round));

    await batti(app, ['Return']);
    await expect.poll(async () => JSON.stringify(await chiamateAlModello(app))).toContain('riassumi');
    await expect.poll(() => stato(app)).toMatchObject({ barra: false, colonna: true, allaPagina: true });
  } finally { await ripristina(app); }
});

test('chi comincia a scrivere mentre la casella si sta ancora caricando la trova con tutte le lettere', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, SITO);
  await tastieraAllaPagina(app);
  const pronta = await app.evaluate(({ BrowserWindow }) => {
    const c = BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.chatAccanto;
    c._butta();
    c._vista();
    return c.pronta;
  });
  expect(pronta).toBe(false);
  await batti(app, [...'riassumi']);
  await barra(app, true);
  await expect.poll(() => app.windows().find((p) => p.url().includes('accanto=1'))?.locator('#input').inputValue()).toBe('riassumi');
});

test('un tasto che il sito usa resta suo con quelli dopo, e così ciò che si scrive in un campo', async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  for (const k of ['m', 'k', 'j']) {
    const prima = await page.evaluate(() => { window.tasti = ''; document.activeElement.blur(); return document.getElementById('v').muted; });
    await batti(app, [k, 'i', 'o']);
    await expect.poll(() => page.evaluate(() => window.tasti), `${k}: le lettere arrivano tutte al sito`).toBe(`${k}io`);
    expect((await stato(app)).barra, `${k}: la barra non compare`).toBe(false);
    if (k === 'm') expect(await page.evaluate(() => document.getElementById('v').muted)).toBe(!prima);
    await page.waitForTimeout(1700);
  }
  await page.locator('#q').click();
  await batti(app, [...'mare']);
  await expect(page.locator('#q')).toHaveValue('mare');
  expect((await stato(app)).barra).toBe(false);
});

test('in una tendina le lettere scelgono la voce', async ({ app, openTab, testServer }) => {
  const voci = ['Agrigento', 'Milano', 'Modena', 'Monza', 'Roma'].map((x) => `<option>${x}</option>`).join('');
  const { page } = await apri(app, openTab, testServer, `<!doctype html><title>Modulo</title><body><select id="s">${voci}</select></body>`);
  await batti(app, ['Tab', ...'mon']);
  await expect(page.locator('#s')).toHaveValue('Monza');
  expect((await stato(app)).barra).toBe(false);
});

// Un riquadro di un altro sito, un componente, un campo che si riconosce solo dal nome: a schermo sono campi come gli altri.
const ACCESSO = '<input name="user"><input type="password">';
for (const [dove, dentro] of [
  ['in un riquadro di un altro sito', (s) => `<iframe src="${s.html(ACCESSO).replace('127.0.0.1', 'localhost')}"></iframe>`],
  ['dentro un componente', () => `<div id="h"></div><script>document.getElementById('h').attachShadow({ mode: 'open' }).innerHTML = '${ACCESSO}';</script>`],
  ['detto solo dall’etichetta', () => '<label>Numero carta <input name="n"></label>'],
]) {
  test(`dove si vede un campo per password o carta non compare: ${dove}`, async ({ app, shell, openTab, testServer }) => {
    // L'avviso di sito sospetto terrebbe lui la tastiera.
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { safeBrowse: { trustedSites: ['127.0.0.1', 'localhost'] } } } }));
    const { page } = await apri(app, openTab, testServer, `<!doctype html><title>Accedi</title><body>${dentro(testServer)}</body>`);
    await page.waitForTimeout(800);
    await tastieraAllaPagina(app);
    await batti(app, [...'passw0rd']);
    await page.waitForTimeout(700);
    expect((await stato(app)).barra).toBe(false);
  });
}

for (const come of ['clic', 'dito']) {
  test(`a barra aperta, una password scritta nel riquadro di un altro sito resta nel suo campo: ${come}`, async ({ app, shell, openTab, testServer }) => {
    await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { safeBrowse: { trustedSites: ['127.0.0.1', 'localhost'] } } } }));
    const riquadro = testServer.html(ACCESSO).replace('127.0.0.1', 'localhost');
    const { page, chat } = await apri(app, openTab, testServer, `<!doctype html><title>Paga</title><body><iframe hidden src="${riquadro}"></iframe>
      <script>window.tasti = ''; addEventListener('keydown', (e) => { window.tasti += e.key; });</script></body>`);
    await batti(app, [...'ciao']);
    await expect(chat.locator('#input')).toHaveValue('ciao');
    // Il passo del pagamento arriva dopo: quando la barra si è aperta nessun campo segreto era in vista.
    await page.evaluate(() => { document.querySelector('iframe').hidden = false; });
    const campo = page.frameLocator('iframe').locator('[type=password]');
    await campo.click({ trial: true });
    const r = await campo.boundingBox();
    const punto = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    if (come === 'clic') await page.mouse.click(punto.x, punto.y);
    else {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [punto] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await expect(campo).toBeFocused();
    await page.waitForTimeout(300);
    // I tasti di prova passano da Filo ma arrivano al documento della pagina, quelli di Playwright al campo senza passarne.
    await page.evaluate(() => { window.tasti = ''; });
    await batti(app, [...'segreta']);
    await expect.poll(() => page.evaluate(() => window.tasti), 'Filo li lascia alla pagina').toBe('segreta');
    await page.keyboard.type('segreta');
    await expect(campo).toHaveValue('segreta');
    await expect(chat.locator('#input')).toHaveValue('ciao');
  });
}

test('ciò che si scrive nella barra non va a un modello prima di Invio, nemmeno dal correttore', async ({ app, openTab, testServer }) => {
  await modelloFinto(app, [{ text: 'ok' }]);
  try {
    await app.evaluate(() => {
      globalThis.__partiti = [];
      for (const n of ['completeWithFallback', 'streamCompleteWithFallback']) {
        const vero = globalThis.SN_PROVIDERS[n];
        globalThis.SN_PROVIDERS[n] = (a) => { globalThis.__partiti.push(JSON.stringify(a.messages || '')); return vero(a); };
      }
    });
    const { chat } = await apri(app, openTab, testServer);
    // La casella della chat ha già il correttore addosso quando diventa la barra.
    await chat.waitForTimeout(3000);
    await batti(app, [...'dimmi', 'Space', ...'perche', 'Space', ...'il', 'Space', ...'codyce', 'Space', ...'sbalia']);
    await expect(chat.locator('#input')).toHaveValue('dimmi perche il codyce sbalia');
    await chat.waitForTimeout(6000);
    expect(await app.evaluate(() => globalThis.__partiti.filter((m) => m.includes('codyce')))).toEqual([]);
  } finally { await ripristina(app); }
});

test('una pagina che simula i tasti non la apre',async ({ app, openTab, testServer }) => {
  const { page } = await apri(app, openTab, testServer);
  await page.evaluate(() => {
    for (const key of 'ciao') for (const t of ['keydown', 'keypress', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(t, { key, bubbles: true }));
  });
  await page.waitForTimeout(600);
  expect((await stato(app)).barra).toBe(false);
  await batti(app, ['c']);
  await barra(app, true);
});

test('dal tasto destro si spegne su un sito: lì non torna, e «Annulla» la rimette', async ({ app, openTab, testServer, avvisi }) => {
  const { page, chat } = await apri(app, openTab, testServer);
  await batti(app, ['c', 'i']);
  await barra(app, true);
  await chat.locator('#input').dispatchEvent('contextmenu', { bubbles: true, button: 2, clientX: 60, clientY: 30 });
  await scegliNelMenu(await menuAperto(app), 'Non aprirla su questo sito');
  await barra(app, false);
  await expect.poll(() => spenti(app)).toContain('127.0.0.1');
  await tastieraAllaPagina(app);
  await page.evaluate(() => { window.tasti = ''; });
  await batti(app, ['c', 'i']);
  await expect.poll(() => page.evaluate(() => window.tasti)).toBe('ci');
  expect((await stato(app)).barra).toBe(false);

  // Un avviso appena nato non prende clic per un istante.
  const annulla = (await avvisi()).locator('.shell-notif.show', { hasText: 'La barra non si apre più' }).getByText('Annulla', { exact: true });
  await expect(annulla).toBeEnabled();
  await annulla.dispatchEvent('click');
  await expect.poll(() => spenti(app)).not.toContain('127.0.0.1');
  await tastieraAllaPagina(app);
  await batti(app, ['c', 'i']);
  await barra(app, true);
});
