// Verifica #1813 giro 1: le strade che le prove del lavoro non toccano.
import { test, expect, lista, apri, schede, contaAvvisi } from '../../helpers/reteFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const impostazioni = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security);

const finestrelle = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => !w._filoTabs && w.isVisible() && !/^filo:/.test(w.webContents.getURL()))
  .map((w) => w.webContents.getURL()));

async function paginaSu(app, url) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => w.url() === url)), { timeout: 8000, message: `nessuna pagina su ${url}` }).toBe(true);
  return p;
}

async function nascondi(tab, sel) {
  await tab.locator(sel).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
}

test('A finestrella d\'accesso il cui primo indirizzo rimbalza sul sito della lista: si chiude e avvisa', async ({ app, shell, rete }) => {
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO DELLA LISTA</h1>');
  const accesso = rete.rimbalzo('sito.test', '/oauth/authorize', bersaglio) + '?client_id=a&response_type=code';
  const pagina = rete.pagina('articolo.test', '/', `<button id="b" onclick="window.open('${accesso}', 'accesso', 'width=500,height=400')">accedi</button>`);
  await apri(app, shell, pagina);
  const avvisi = await contaAvvisi(app);
  await (await paginaSu(app, pagina)).click('#b');
  await expect.poll(async () => (await avvisi()).length, { timeout: 6000 }).toBeGreaterThan(0);
  await shell.waitForTimeout(1500);
  expect(await finestrelle(app)).toEqual([]);
  expect(rete.colpi('blocked.test', '/')).toBe(0);
});

test('B riquadro del sito in lista dentro un riquadro di un altro sito: segnaposto e «Mostra»', async ({ app, shell, rete }) => {
  await lista(shell, ['blocked.test']);
  rete.pagina('blocked.test', '/emb', '<h1>INCORPORATO</h1>');
  const widget = rete.pagina('articolo.test', '/w', '<p>widget</p><iframe id="g" src="http://blocked.test/emb" width="300" height="150"></iframe>');
  const pagina = rete.pagina('sito.test', '/', `<h1>PAGINA</h1><iframe id="w" src="${widget}" width="520" height="300"></iframe>`);
  await apri(app, shell, pagina);
  const tab = await paginaSu(app, pagina);
  const dentro = tab.frameLocator('#w');
  await expect(dentro.locator('filo-riquadro-bloccato')).toContainText('Contenuto di blocked.test bloccato', { timeout: 6000 });
  expect(rete.colpi('blocked.test', '/emb')).toBe(0);
  await dentro.locator('filo-riquadro-bloccato button', { hasText: 'Mostra' }).click();
  await expect(dentro.frameLocator('#g').locator('h1')).toHaveText('INCORPORATO', { timeout: 6000 });
});

test('C riquadro che passa da un link accorciato e arriva sul sito in lista: segnaposto e «Mostra»', async ({ app, shell, rete }) => {
  await lista(shell, ['blocked.test']);
  rete.pagina('blocked.test', '/emb2', '<h1>INCORPORATO2</h1>');
  const corto = rete.rimbalzo('accorcia.test', '/x', 'http://blocked.test/emb2');
  const pagina = rete.pagina('sito.test', '/c', `<h1>PAGINA</h1><iframe id="f" src="${corto}" width="420" height="200"></iframe>`);
  await apri(app, shell, pagina);
  const tab = await paginaSu(app, pagina);
  await expect(tab.locator('filo-riquadro-bloccato')).toContainText('Contenuto di blocked.test bloccato', { timeout: 6000 });
  expect(rete.colpi('blocked.test', '/emb2')).toBe(0);
  await tab.locator('filo-riquadro-bloccato button', { hasText: 'Mostra' }).click();
  await expect(tab.frameLocator('#f').locator('h1')).toHaveText('INCORPORATO2', { timeout: 6000 });
});

test('D riquadro del sito in lista creato da uno script dopo il caricamento: segnaposto', async ({ app, shell, rete }) => {
  await lista(shell, ['blocked.test']);
  rete.pagina('blocked.test', '/emb3', '<h1>INCORPORATO3</h1>');
  const pagina = rete.pagina('sito.test', '/d', `<h1>PAGINA</h1><div id="post"></div><script>setTimeout(() => {
    const f = document.createElement('iframe'); f.width = 400; f.height = 200; f.src = 'http://blocked.test/emb3';
    document.getElementById('post').appendChild(f); }, 800)</script>`);
  await apri(app, shell, pagina);
  const tab = await paginaSu(app, pagina);
  await expect(tab.locator('filo-riquadro-bloccato')).toContainText('Contenuto di blocked.test bloccato', { timeout: 6000 });
  expect(rete.colpi('blocked.test', '/emb3')).toBe(0);
});

test('E in incognito pubblicità consentita e riquadro nascosto non restano scritti nelle impostazioni', async ({ app, shell, rete }) => {
  const corpo = '<h1 id="t">TITOLO</h1><div id="promo" style="width:320px;height:120px;background:#fc0;margin:20px">Offerta segreta</div><p>resto</p>';
  const url = rete.pagina('sito.test', '/i', corpo);
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito);
    return w && w._filoTabs ? w._filoTabs.tabs.length : 0;
  }), { timeout: 15000 }).toBe(1);
  await app.evaluate(({ BrowserWindow }, u) => {
    BrowserWindow.getAllWindows().find((x) => x._filoIncognito)._filoTabs.openTab(u);
  }, url);
  const tab = await paginaSu(app, url);
  await tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await nascondi(tab, '#promo');
  await expect(tab.locator('#promo')).toBeHidden({ timeout: 5000 });
  await tab.locator('#t').click({ button: 'right' });
  await menuDi(tab).scegli('Consenti la pubblicità qui');
  await tab.waitForTimeout(1000);
  const s = await impostazioni(app);
  expect({ riquadri: s.riquadriNascosti, pubblicita: (s.adblock || {}).eccezioni }).toEqual({ riquadri: [], pubblicita: [] });
});

test('F un annuncio del sito in una lista di notizie: alla visita dopo, spostato di un posto, resta nascosto e le notizie no', async ({ app, shell, rete }) => {
  const card = (t, extra = '') => `<div class="card" style="width:360px;height:80px;margin:8px;${extra}">${t}</div>`;
  const ad = card('Offerta del giorno, sponsorizzato', 'background:#fc0');
  const url = rete.pagina('sito.test', '/feed', (n) => `<h1>NOTIZIE</h1><section class="feed">${n === 1
    ? card('Notizia uno') + ad + card('Notizia due')
    : card('Notizia tre') + card('Notizia uno') + ad + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await nascondi(tab, '.card:has-text("Offerta del giorno")');
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Notizia tre' })).toBeVisible();
  await tab.waitForTimeout(500);
  const visibili = await tab.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => c.offsetParent !== null).map((c) => c.textContent));
  expect(visibili).toEqual(['Notizia tre', 'Notizia uno', 'Notizia due']);
});

test('G un annuncio in un riquadro dello stesso sito: il tasto destro offre «Nascondi questo riquadro»', async ({ app, shell, rete }) => {
  rete.pagina('sito.test', '/banner', '<body style="margin:0;background:#fc0"><h2 id="ad">Offerta del giorno</h2></body>');
  const url = rete.pagina('sito.test', '/g', '<h1>TITOLO</h1><iframe id="f" src="/banner" width="400" height="150"></iframe><p>resto</p>');
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await tab.waitForTimeout(800);
  await tab.frameLocator('#f').locator('#ad').click({ button: 'right' });
  const riquadro = tab.frames().find((f) => f.url().endsWith('/banner'));
  const menu = menuDi(riquadro);
  await expect(menu.principale.first()).toBeVisible({ timeout: 5000 });
  await menu.scegli('Nascondi questo riquadro');
  await expect(tab.locator('#f')).toBeHidden({ timeout: 5000 });
});

test('H «Annulla» sull\'avviso del riquadro nascosto lo rimette', async ({ app, shell, rete, avvisi }) => {
  const url = rete.pagina('sito.test', '/h', '<h1>T</h1><div id="promo" style="width:320px;height:120px;background:#fc0">Offerta</div><p>resto</p>');
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await nascondi(tab, '#promo');
  await expect(tab.locator('#promo')).toBeHidden({ timeout: 5000 });
  const carta = (await avvisi()).locator('.shell-notif', { hasText: 'Riquadro nascosto' }).first();
  await expect(carta).toBeVisible({ timeout: 5000 });
  await carta.locator('.shell-notif-action', { hasText: 'Annulla' }).click();
  await expect(tab.locator('#promo')).toBeVisible({ timeout: 5000 });
  expect((await impostazioni(app)).riquadriNascosti).toEqual([]);
});

test('J la pagina Sicurezza aperta mostra subito l\'eccezione e il riquadro nascosto aggiunti da un\'altra scheda', async ({ app, shell, rete, openTab }) => {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('#sec-adblock', { state: 'attached' });
  const url = rete.pagina('sito.test', '/j', '<h1 id="t">T</h1><div id="promo" style="width:320px;height:120px;background:#fc0">Offerta</div>');
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await tab.locator('#t').click({ button: 'right' });
  await menuDi(tab).scegli('Consenti la pubblicità qui');
  await nascondi(tab, '#promo');
  await expect.poll(async () => (await impostazioni(app)).riquadriNascosti.length, { timeout: 5000 }).toBe(1);
  await expect(sec.locator('#sec-adblock-eccezioni-list li', { hasText: 'sito.test' })).toBeVisible({ timeout: 5000 });
  await expect(sec.locator('#sec-riquadri-nascosti-list li', { hasText: 'Offerta' })).toBeVisible({ timeout: 5000 });
});

test('K «Blocca questo sito» col blocco dei siti spento: il sito si chiude davvero', async ({ app, shell, rete }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: false, blacklist: [] } } } }));
  const url = rete.pagina('sito.test', '/k', '<h1>SITO</h1>');
  await apri(app, shell, url);
  const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.activeId);
  await shell.evaluate((i) => window.filoShell.message({ type: 'eccezione_sito', chi: 'bloccati', dentro: true, tabId: i }), id);
  await expect.poll(async () => (await impostazioni(app)).siteBlock.blacklist, { timeout: 5000 }).toEqual(['sito.test']);
  await expect.poll(async () => (await schede(app)).some((u) => /code=blocked/.test(u)), { timeout: 6000 }).toBe(true);
});

test('I «Apri comunque» dalla pagina «Sito bloccato» su un contatore delle liste: l\'arrivo e il sito dopo bloccano ancora quel dominio', async ({ app, shell, rete }) => {
  await app.evaluate(() => { globalThis.__filoAdblock.setDomainsForTest(['tracker.test']); });
  await lista(shell, [], { useAdblockLists: true });
  for (const n of [1, 2]) rete.pagina('tracker.test', `/q${n}.png`, 'x');
  const secondo = rete.pagina('libero.test', '/i', '<h1>SECONDO</h1><img src="http://tracker.test/q2.png">');
  const articolo = rete.pagina('articolo.test', '/i', `<h1>ARTICOLO</h1><img src="http://tracker.test/q1.png"><a id="dopo" href="${secondo}">dopo</a>`);
  const contatore = rete.rimbalzo('tracker.test', '/ci', articolo);
  await shell.evaluate((u) => window.filoShell.tabs.open(u), contatore);
  let errore = null;
  await expect.poll(() => Boolean(errore = app.windows().find((w) => /^filo:\/\/error\//.test(w.url()))), { timeout: 8000 }).toBe(true);
  await errore.getByText('Apri comunque').first().click();
  await expect.poll(async () => (await schede(app)).includes(articolo), { timeout: 8000 }).toBe(true);
  const arrivo = await paginaSu(app, articolo);
  await arrivo.click('#dopo');
  await expect.poll(async () => (await schede(app)).includes(secondo), { timeout: 8000 }).toBe(true);
  await shell.waitForTimeout(800);
  expect([rete.colpi('tracker.test', '/ci'), rete.colpi('tracker.test', '/q1.png'), rete.colpi('tracker.test', '/q2.png')]).toEqual([1, 0, 0]);
});
