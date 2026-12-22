// #826 — L'Aiuto aperto dal menu di una scheda sa quando la scheda è stata aperta, e non manda l'elenco delle altre.
// La data la mette il main, anche dopo un riavvio di Filo; quella che manda la pagina non conta.
// Senza il lavoro al modello non arriva nessuna data, e la risposta finta resta senza ora.

import { test, expect } from './helpers/reteFinta.mjs';
import { nelloStrato, paginaDellAiuto } from './helpers/riquadri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const PAGINA_A = '<title>Pagina A</title><body style="padding:40px;font:16px sans-serif"><h1>Articolo A</h1></body>';
const PAGINA_B = '<title>Pagina B sorella</title><body style="padding:40px;font:16px sans-serif"><h1>Articolo B</h1></body>';
const RE_APERTURA = /l'utente l'ha aperta (.*?)\(([^)]+)\)/;

async function preparaModelli(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_FILO_MEMORY.setOnboarding({ done: true, ticked: [], thread: [] });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash', [C.ACTIONS.HELP]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
  });
}

// Il modello finto dell'Aiuto ripete l'ora di apertura che legge nel contesto del passo (l'ultimo messaggio, #1098);
// le chiamate dell'Aiuto restano in __visti.
async function aiutoFinto(app) {
  await app.evaluate((_e, sorgente) => {
    const re = new RegExp(sorgente);
    const P = globalThis.SN_PROVIDERS;
    globalThis.__visti = [];
    const risposta = ({ attempts, messages }) => {
      const sistema = String((messages.find((m) => m.role === 'system') || {}).content || '');
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!sistema.includes('# Protocollo di risposta')) return { ...base, text: '{"message":"Ciao.","suggestions":[],"issues":[]}' };
      globalThis.__visti.push(JSON.parse(JSON.stringify(messages)));
      const c = messages[messages.length - 1].content;
      const passo = typeof c === 'string' ? c : c.filter((p) => p.type === 'text').map((p) => p.text).join('\n');
      const m = passo.match(re);
      const text = m ? `L'hai aperta ${m[1]}(${m[2]}).` : 'Non so quando l\'hai aperta.';
      return { ...base, text: JSON.stringify({ text, status: 'done' }) };
    };
    P.completeWithFallback = async (o) => risposta(o);
    P.streamCompleteWithFallback = async (o) => risposta(o);
  }, RE_APERTURA.source);
}

async function apri(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url() === url) || null; return !!page; }, { timeout: 10_000 }).toBe(true);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  return page;
}

const schedaDi = (app, url) => app.evaluate(({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => x.url === u);
  return t ? { id: t.id, openedAt: t.openedAt, quando: globalThis.SN_FILO_CONTESTO.quando(Date.parse(t.openedAt)) } : null;
}, url);

// Su un sito l'Aiuto sta nello strato sopra la scheda (#1509.3): lì si guarda e si scrive.
const aiutoDi = (app, page) => paginaDellAiuto(app, page);

async function chiedi(app, page, testo) {
  const aiuto = await aiutoDi(app, page);
  await aiuto.waitForSelector('.sn-sidebar-input textarea', { timeout: 8_000 });
  await aiuto.fill('.sn-sidebar-input textarea', testo);
  await aiuto.press('.sn-sidebar-input textarea', 'Enter');
}

const testoDi = (messaggi) => (messaggi || []).map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');

test('Aiuto dal menu della scheda: il primo messaggio porta la data di apertura e nessuna altra scheda', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', PAGINA_A);
  const urlB = rete.pagina('example.org', '/b', PAGINA_B);
  const pageA = await apri(app, shell, urlA);
  await apri(app, shell, urlB);
  await preparaModelli(app);
  await aiutoFinto(app);

  const a = await schedaDi(app, urlA);
  expect(a && a.quando).toBeTruthy();
  await shell.evaluate((id) => window.filoShell.tabs.help(id), a.id);
  await expect((await aiutoDi(app, pageA)).locator('.sn-sidebar[data-invoked-from="tab"]')).toBeVisible({ timeout: 8_000 });
  await chiedi(app, pageA, 'quando l\'ho aperta?');

  // L'utente legge l'ora vera di apertura nella risposta.
  await expect((await aiutoDi(app, pageA)).locator('.sn-sidebar-msg-assistant').last()).toContainText(`(${a.quando})`, { timeout: 15_000 });

  const primo = testoDi((await app.evaluate(() => globalThis.__visti))[0]);
  expect(primo).toMatch(new RegExp(`l'utente l'ha aperta (meno di un minuto|\\d+ minut[oi]) fa \\(${a.quando.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`));
  expect(primo).toContain('Adesso è ');
  // L'elenco delle altre schede non esce: né l'indirizzo né il titolo dell'altra pagina dello stesso sito.
  expect(primo).not.toContain('example.org/b');
  expect(primo).not.toContain('Pagina B sorella');
});

// La voce del tasto destro apre la chat della home accanto alla pagina (#2259): la guida sulla pagina la apre la chat.
test('dalla guida chiesta in chat c\'è la stessa data, e quella scritta dalla pagina non conta', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', PAGINA_A);
  const pageA = await apri(app, shell, urlA);
  await preparaModelli(app);
  await aiutoFinto(app);
  const a = await schedaDi(app, urlA);

  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__filoShortcuts.dispatch('guida-sulla-pagina', BrowserWindow.getAllWindows().find((w) => w._filoTabs), 'chat');
  });
  await expect((await aiutoDi(app, pageA)).locator('.sn-sidebar')).toBeVisible({ timeout: 8_000 });
  // Il mondo dell'Aiuto (lo strato sopra la scheda) prova a dire al main un'altra data di apertura.
  await nelloStrato(app, pageA, () => {
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (msg, ...rest) => {
      if (msg && msg.type === 'ai_request' && msg.payload) msg.payload.schedaApertaIl = '2001-01-01T08:00:00.000Z';
      return orig(msg, ...rest);
    };
  });
  await chiedi(app, pageA, 'da quanto è aperta questa scheda?');

  await expect((await aiutoDi(app, pageA)).locator('.sn-sidebar-msg-assistant').last()).toContainText(`(${a.quando})`, { timeout: 15_000 });
  const primo = testoDi((await app.evaluate(() => globalThis.__visti))[0]);
  expect(primo).not.toContain('2001');
});

test('dopo un riavvio la scheda ricorda quando era stata aperta', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', PAGINA_A);
  await preparaModelli(app);
  const ieri = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
  const treOre = new Date(Date.now() - 3 * 3600 * 1000).toISOString();

  // La sessione salvata da un Filo precedente: la scheda era aperta da ieri.
  await app.evaluate(async ({ BrowserWindow }, args) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    await globalThis.SN_STORAGE.setRaw(tm._sessionKey(), { tabs: [args.url], colors: [null], aperte: [args.ieri], pagine: [args.treOre], activeIndex: 0 });
    await tm.restoreSession();
  }, { url: urlA, ieri, treOre });

  const a = await schedaDi(app, urlA);
  expect(a.openedAt).toBe(ieri);
  // E torna nella sessione che si salva, per il riavvio dopo.
  const salvata = await app.evaluate(({ BrowserWindow }, u) => {
    const s = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.sessionState();
    return { aperta: s.aperte[s.tabs.indexOf(u)], pagina: s.pagine[s.tabs.indexOf(u)] };
  }, urlA);
  expect(salvata).toEqual({ aperta: ieri, pagina: treOre });

  let pageA = null;
  await expect.poll(() => { pageA = app.windows().find((w) => w.url() === urlA) || null; return !!pageA; }, { timeout: 10_000 }).toBe(true);
  await pageA.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await aiutoFinto(app);
  await shell.evaluate((id) => window.filoShell.tabs.help(id), a.id);
  await expect((await aiutoDi(app, pageA)).locator('.sn-sidebar[data-invoked-from="tab"]')).toBeVisible({ timeout: 8_000 });
  await chiedi(app, pageA, 'quando l\'ho aperta?');

  await expect((await aiutoDi(app, pageA)).locator('.sn-sidebar-msg-assistant').last()).toContainText(`1 giorno e 2 ore fa (${a.quando})`, { timeout: 15_000 });
  // La pagina che la scheda mostrava prima del riavvio c'era da tre ore, non da adesso.
  expect(testoDi((await app.evaluate(() => globalThis.__visti))[0])).toContain('La pagina che mostra adesso ci è arrivata dopo, 3 ore fa');
});

test('scheda aperta da due ore, pagina raggiunta adesso con un collegamento: l\'Aiuto sa che la pagina è appena arrivata', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', PAGINA_A.replace('</h1>', '</h1><a id="vai" href="/b">vai</a>'));
  const urlB = rete.pagina('example.org', '/b', PAGINA_B);
  const pageA = await apri(app, shell, urlA);
  await preparaModelli(app);
  const due = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  const id = await app.evaluate(({ BrowserWindow }, args) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === args.u);
    t.openedAt = args.due;
    return t.id;
  }, { u: urlA, due });

  await pageA.click('#vai');
  let pageB = null;
  await expect.poll(() => { pageB = app.windows().find((w) => w.url() === urlB) || null; return !!pageB; }, { timeout: 10_000 }).toBe(true);
  await pageB.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  await aiutoFinto(app);
  await shell.evaluate((i) => window.filoShell.tabs.help(i), id);
  await expect((await aiutoDi(app, pageB)).locator('.sn-sidebar[data-invoked-from="tab"]')).toBeVisible({ timeout: 8_000 });
  await chiedi(app, pageB, 'quando ho aperto questa pagina?');
  await expect.poll(async () => (await app.evaluate(() => globalThis.__visti)).length, { timeout: 15_000 }).toBeGreaterThan(0);

  const primo = testoDi((await app.evaluate(() => globalThis.__visti))[0]);
  expect(primo).toContain("l'utente l'ha aperta 2 ore fa");
  expect(primo).toContain('La pagina che mostra adesso ci è arrivata dopo, meno di un minuto fa');
});

// #826.1 — l'ora d'arrivo della pagina la cambia solo un documento nuovo.
const schedaPerId = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
  return t ? { url: t.url, paginaDal: t.paginaDal, paginaIgnota: t.paginaIgnota } : null;
}, id);

async function chiediEAspetta(app, shell, page, id, testo) {
  await aiutoFinto(app);
  await shell.evaluate((i) => window.filoShell.tabs.help(i), id);
  await expect((await aiutoDi(app, page)).locator('.sn-sidebar[data-invoked-from="tab"]')).toBeVisible({ timeout: 8_000 });
  await chiedi(app, page, testo);
  await expect.poll(async () => (await app.evaluate(() => globalThis.__visti)).length, { timeout: 15_000 }).toBeGreaterThan(0);
  return testoDi((await app.evaluate(() => globalThis.__visti))[0]);
}

test('scheda aperta da due ore su una mappa che riscrive l\'indirizzo: la pagina non è «appena arrivata»', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/mappa', PAGINA_A);
  const pageA = await apri(app, shell, urlA);
  await preparaModelli(app);
  const due = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  const id = await app.evaluate(({ BrowserWindow }, args) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === args.u);
    t.openedAt = args.due;
    return t.id;
  }, { u: urlA, due });

  // La mappa si sposta: l'indirizzo cambia due volte nella stessa pagina.
  await pageA.evaluate(() => { history.pushState({}, '', '/mappa/@45.46,9.19,13z'); location.hash = 'strato-bici'; });
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toContain('@45.46,9.19,13z');

  const primo = await chiediEAspetta(app, shell, pageA, id, 'quando ho aperto questa pagina?');
  expect(primo).toContain("l'utente l'ha aperta 2 ore fa");
  expect(primo).not.toContain('La pagina che mostra adesso');
  expect(primo).not.toContain('meno di un minuto fa');
  await expect((await aiutoDi(app, pageA)).locator('.sn-sidebar-msg-assistant').last()).toContainText('2 ore fa', { timeout: 15_000 });
});

test('A, poi un collegamento a B, poi Indietro: A riprende l\'ora in cui era arrivata', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  const urlA = rete.pagina('example.org', '/a', PAGINA_A.replace('</h1>', '</h1><a id="vai" href="/a2">vai</a>'));
  const urlA2 = rete.pagina('example.org', '/a2', PAGINA_A.replace('Articolo A', 'Articolo A2').replace('</h1>', '</h1><a id="vai" href="/b">vai</a>'));
  const urlB = rete.pagina('example.org', '/b', PAGINA_B);
  const pageA = await apri(app, shell, urlA);
  await preparaModelli(app);
  const tre = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
  const id = await app.evaluate(({ BrowserWindow }, args) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === args.u);
    t.openedAt = args.tre;
    return t.id;
  }, { u: urlA, tre });
  const suPagina = async (url) => {
    let p = null;
    await expect.poll(() => { p = app.windows().find((w) => w.url() === url) || null; return !!p; }, { timeout: 10_000 }).toBe(true);
    await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
    return p;
  };

  await pageA.click('#vai');
  const pageA2 = await suPagina(urlA2);
  // A2 è arrivata due ore fa: l'ora si inietta nella voce, l'orologio vero non si sposta.
  const due = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  await datata(app, id, due);
  await pageA2.click('#vai');
  await suPagina(urlB);
  expect((await schedaPerId(app, id)).paginaDal).not.toBe(due);

  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  const tornata = await suPagina(urlA2);
  await expect.poll(async () => (await schedaPerId(app, id)).paginaDal, { timeout: 5_000 }).toBe(due);
  const primo = await chiediEAspetta(app, shell, tornata, id, 'quando ho aperto questa pagina?');
  expect(primo).toContain("l'utente l'ha aperta 3 ore fa");
  expect(primo).toContain('La pagina che mostra adesso ci è arrivata dopo, 2 ore fa');
  expect(primo).not.toContain('meno di un minuto fa');

  // Ancora Indietro: A è arrivata con la scheda, e di un'ora sua non si parla.
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  await suPagina(urlA);
  await expect.poll(async () => schedaPerId(app, id), { timeout: 5_000 }).toMatchObject({ paginaDal: null, paginaIgnota: false });
});

// #1717.1 — i passi nella cronologia che non passano dai tasti di Filo, e la voce che vale più dell'indirizzo.
const pagina = (titolo, extra = '') => `<title>${titolo}</title><body style="padding:40px;font:16px sans-serif"><h1>${titolo}</h1>${extra}</body>`;

async function suPagina(app, url) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url() === url && !w.isClosed()) || null; return !!p; }, { timeout: 10_000 }).toBe(true);
  await p.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 10_000 });
  return p;
}

const idDi = (app, url) => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.url === u).id, url);

// La pagina in vista è arrivata a `dal`: l'ora si inietta nella sua voce, l'orologio vero non si sposta.
async function datata(app, id, dal) {
  const voce = await app.evaluate(({ BrowserWindow }, args) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === args.id);
    t._arrivo.voci.set(t._arrivo.chiave, args.dal);
    t._arrivo = { ...t._arrivo, dal: args.dal };
    t.paginaDal = args.dal;
    return t._arrivo.chiave;
  }, { id, dal });
  expect(voce, 'la pagina in vista ha la sua voce').toBeTruthy();
}

const dueOreFa = () => new Date(Date.now() - 2 * 3600 * 1000).toISOString();

test('A, collegamento a B, Indietro di Filo, poi l\'«avanti» del sito: B riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', pagina('Pagina A', '<a id="vai" href="/b">vai</a><button id="avanti" onclick="history.forward()">avanti</button>'));
  const urlB = rete.pagina('example.org', '/b', pagina('Pagina B'));
  const pageA = await apri(app, shell, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  await suPagina(app, urlB);
  const due = dueOreFa();
  await datata(app, id, due);

  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  const tornata = await suPagina(app, urlA);
  await expect.poll(async () => (await schedaPerId(app, id)).paginaDal, { timeout: 5_000 }).toBeNull();
  // Il pulsante «avanti» del sito: lo stesso passo che fa il tasto Avanti di Filo.
  await tornata.click('#avanti');
  await suPagina(app, urlB);
  await expect.poll(async () => schedaPerId(app, id), { timeout: 5_000 }).toMatchObject({ url: urlB, paginaDal: due, paginaIgnota: false });
});

test('il collegamento «torna indietro» del sito riprende l\'ora della voce come Indietro di Filo', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', pagina('Pagina A', '<a id="vai" href="/a2">vai</a>'));
  const urlA2 = rete.pagina('example.org', '/a2', pagina('Pagina A2', '<a id="vai" href="/b">vai</a>'));
  const urlB = rete.pagina('example.org', '/b', pagina('Pagina B', '<a id="torna" href="#" onclick="history.back(); return false">torna indietro</a>'));
  const pageA = await apri(app, shell, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  const pageA2 = await suPagina(app, urlA2);
  const due = dueOreFa();
  await datata(app, id, due);
  await pageA2.click('#vai');
  const pageB = await suPagina(app, urlB);
  await expect.poll(async () => (await schedaPerId(app, id)).paginaDal, { timeout: 5_000 }).not.toBe(due);

  await pageB.click('#torna');
  await suPagina(app, urlA2);
  await expect.poll(async () => schedaPerId(app, id), { timeout: 5_000 }).toMatchObject({ url: urlA2, paginaDal: due, paginaIgnota: false });
});

test('home, articolo, di nuovo la home dal collegamento, due volte Indietro: la prima home non prende l\'ora della seconda', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlHome = rete.pagina('example.org', '/', pagina('Giornale', '<a id="vai" href="/articolo">articolo</a>'));
  const urlArt = rete.pagina('example.org', '/articolo', pagina('Articolo', '<a id="home" href="/">home</a>'));
  const pageHome = await apri(app, shell, urlHome);
  const id = await idDi(app, urlHome);
  await pageHome.click('#vai');
  const pageArt = await suPagina(app, urlArt);
  await pageArt.click('#home');
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 10_000 }).toBe(urlHome);
  await expect.poll(async () => (await schedaPerId(app, id)).paginaDal, { timeout: 5_000 }).not.toBeNull();
  const seconda = (await schedaPerId(app, id)).paginaDal;

  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 10_000 }).toBe(urlArt);
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 10_000 }).toBe(urlHome);
  // La prima home è arrivata con la scheda: nessuna ora sua, e non quella della seconda visita.
  await expect.poll(async () => schedaPerId(app, id), { timeout: 5_000 }).toMatchObject({ paginaDal: null, paginaIgnota: false });
  // Avanti fino in fondo: la seconda visita ritrova la sua.
  await shell.evaluate((i) => window.filoShell.tabs.forward(i), id);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 10_000 }).toBe(urlArt);
  await shell.evaluate((i) => window.filoShell.tabs.forward(i), id);
  await expect.poll(async () => schedaPerId(app, id), { timeout: 10_000 }).toMatchObject({ url: urlHome, paginaDal: seconda });
});

test('dopo una pagina di Filo, Indietro fa rinascere la scheda sul sito: la pagina riprende la sua ora', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/a', pagina('Pagina A', '<a id="vai" href="/a2">vai</a>'));
  const urlA2 = rete.pagina('example.org', '/a2', pagina('Pagina A2'));
  const pageA = await apri(app, shell, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  await suPagina(app, urlA2);
  const due = dueOreFa();
  await datata(app, id, due);
  const vista = () => app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i).view.webContents.id, id);
  const primaVista = await vista();

  await app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.navigate(i, 'filo://newtab/'), id);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 10_000 }).toMatch(/^filo:\/\/newtab\//);
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 10_000 }).toBe(urlA2);
  expect(await vista(), 'la scheda è rinata in una vista nuova').not.toBe(primaVista);
  await expect.poll(async () => schedaPerId(app, id), { timeout: 5_000 }).toMatchObject({ paginaDal: due, paginaIgnota: false });
  // Ancora Indietro, un'altra rinascita: A è arrivata con la scheda.
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  await expect.poll(async () => schedaPerId(app, id), { timeout: 10_000 }).toMatchObject({ url: urlA, paginaDal: null, paginaIgnota: false });
});

test('«di questa pagina non si sa l\'ora» si salva e resta tale dopo un riavvio', async ({ app, shell, rete }) => {
  test.setTimeout(90_000);
  const urlA = rete.pagina('example.org', '/a', pagina('Pagina A', '<a id="vai" href="/b">vai</a>'));
  const urlB = rete.pagina('example.org', '/b', pagina('Pagina B'));
  const urlC = rete.pagina('example.org', '/c', pagina('Pagina C'));
  await preparaModelli(app);
  const pageA = await apri(app, shell, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  await suPagina(app, urlB);
  // La voce di A è stata scordata (il tetto delle voci): tornarci dice che non si sa.
  await app.evaluate(({ BrowserWindow }, i) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((x) => x.id === i);
    for (const k of [...t._arrivo.voci.keys()]) if (k !== t._arrivo.chiave) t._arrivo.voci.delete(k);
  }, id);
  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  await expect.poll(async () => schedaPerId(app, id), { timeout: 10_000 }).toMatchObject({ url: urlA, paginaDal: null, paginaIgnota: true });
  const salvata = await app.evaluate(({ BrowserWindow }, u) => {
    const s = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.sessionState();
    const i = s.tabs.indexOf(u);
    return { ignota: s.ignote[i], pagina: s.pagine[i] };
  }, urlA);
  expect(salvata).toEqual({ ignota: true, pagina: null });

  // Un Filo riavviato rilegge la sessione: la scheda riaperta resta senza ora, anche dopo che la sua vista l'ha caricata.
  const ieri = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
  await app.evaluate(async ({ BrowserWindow }, args) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    await globalThis.SN_STORAGE.setRaw(tm._sessionKey(), { tabs: [args.url], colors: [null], aperte: [args.ieri], pagine: [null], ignote: [true], activeIndex: 0 });
    await tm.restoreSession();
  }, { url: urlC, ieri });
  const pageC = await suPagina(app, urlC);
  const idC = await idDi(app, urlC);
  await expect.poll(async () => schedaPerId(app, idC), { timeout: 5_000 }).toMatchObject({ paginaDal: null, paginaIgnota: true });
  const primo = await chiediEAspetta(app, shell, pageC, idC, 'quando ho aperto questa pagina?');
  expect(primo).toContain('tornata dalla cronologia');
  expect(primo).not.toContain('meno di un minuto fa');
});

test('elenco, articolo, Indietro, di nuovo lo stesso articolo dal collegamento: l\'articolo è appena arrivato', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  const urlA = rete.pagina('example.org', '/elenco', pagina('Elenco', '<a id="vai" href="/articolo">articolo</a>'));
  const urlB = rete.pagina('example.org', '/articolo', pagina('Articolo'));
  const pageA = await apri(app, shell, urlA);
  const id = await idDi(app, urlA);
  await pageA.click('#vai');
  await suPagina(app, urlB);
  const due = dueOreFa();
  await datata(app, id, due);

  await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
  const tornata = await suPagina(app, urlA);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlA);
  const clic = Date.now();
  await tornata.click('#vai');
  await suPagina(app, urlB);
  await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urlB);
  const s = await schedaPerId(app, id);
  expect(s.paginaIgnota).toBe(false);
  expect(s.paginaDal, 'il clic di adesso è un arrivo nuovo, non il ritorno della visita di due ore fa').not.toBe(due);
  expect(Date.parse(s.paginaDal)).toBeGreaterThanOrEqual(clic - 1000);
});

test('una scheda con più di cinquanta pagine aperte di fila: Indietro riprende l\'ora della pagina di prima', async ({ app, shell, rete }) => {
  test.setTimeout(120_000);
  // Chromium tiene 50 voci per vista: oltre, ogni pagina nuova ne scarta una.
  const N = 54;
  const urls = [];
  for (let i = 0; i < N; i++) {
    urls.push(rete.pagina('example.org', `/p${i}`, pagina(`Pagina ${i}`, i < N - 1 ? `<a id="vai" href="/p${i + 1}">avanti</a>` : '')));
  }
  let page = await apri(app, shell, urls[0]);
  const id = await idDi(app, urls[0]);
  const ore = [];
  for (let i = 1; i < N; i++) {
    ore[i - 1] = (await schedaPerId(app, id)).paginaDal;
    await page.click('#vai');
    page = await suPagina(app, urls[i]);
    await expect.poll(async () => (await schedaPerId(app, id)).url, { timeout: 5_000 }).toBe(urls[i]);
  }
  for (const k of [N - 2, N - 3]) {
    await shell.evaluate((i) => window.filoShell.tabs.back(i), id);
    await suPagina(app, urls[k]);
    expect(ore[k], 'la pagina aveva la sua ora').toBeTruthy();
    await expect.poll(async () => schedaPerId(app, id), { timeout: 5_000 }).toMatchObject({ url: urls[k], paginaDal: ore[k], paginaIgnota: false });
  }
});
