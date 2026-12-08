// Lista dei siti bloccati su tutte le strade ed eccezioni per sito (#1813: #1277, #1276, #576.2).
// Rete finta: tests/helpers/reteFinta.mjs.

import { test, expect, lista, apri, schede, contaAvvisi, idAttiva, schedaSu } from './helpers/reteFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { tastoDestro, aspettaMenu, scegli, fotoDelMenu } from './helpers/menuLinguetta.mjs';

const impostazioni = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security);
const PAGINA_BLOCCATA = /^filo:\/\/error\/error\.html\?.*code=blocked/;

// Le finestre che il blocco dei popup ha fermato, contate dove il main le annuncia alla shell.
async function contaPopupFermati(app) {
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    globalThis.__popup1813 = 0;
    const orig = w.webContents.send.bind(w.webContents);
    w.webContents.send = (ch, ...a) => {
      if (ch === 'tabs:popup-blocked') globalThis.__popup1813 += 1;
      return orig(ch, ...a);
    };
  });
  return () => app.evaluate(() => globalThis.__popup1813);
}

async function sicurezza(openTab) {
  const p = await openTab('filo://security/');
  await p.waitForSelector('#sec-adblock', { state: 'attached' });
  return p;
}

const finestrelle = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => !w._filoTabs && w.isVisible() && !/^filo:/.test(w.webContents.getURL()))
  .map((w) => w.webContents.getURL()));

// La Page della finestra che sta su `url`: Playwright la vede qualche istante dopo che la finestra c'è.
async function paginaSu(app, url) {
  let p = null;
  await expect.poll(() => Boolean(p = app.windows().find((w) => w.url() === url)), { timeout: 8000, message: `nessuna pagina su ${url}` }).toBe(true);
  return p;
}

test('#1277.2: una finestrella d\'accesso che il server rimbalza sul sito della lista si chiude da sola, anche dopo aver mostrato una pagina', async ({ app, shell, rete }) => {
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO DELLA LISTA</h1>');
  const passo = rete.rimbalzo('sito.test', '/continua', bersaglio);
  const accesso = rete.pagina('sito.test', '/oauth/authorize', `<h1>ACCEDI</h1><a id="c" href="${passo}">continua</a>`) + '?client_id=a&response_type=code';
  const pagina = rete.pagina('articolo.test', '/', `<button id="b" onclick="window.open('${accesso}', 'accesso', 'width=500,height=400')">accedi</button>`);
  await apri(app, shell, pagina);
  await (await paginaSu(app, pagina)).click('#b');
  // La finestrella legittima si apre e carica.
  await expect.poll(() => finestrelle(app), { timeout: 6000 }).toEqual([accesso]);
  const fin = await paginaSu(app, accesso);
  await expect(fin.locator('h1')).toHaveText('ACCEDI');
  const avvisi = await contaAvvisi(app);
  await fin.click('#c');
  await expect.poll(() => finestrelle(app), { timeout: 6000 }).toEqual([]);
  expect((await avvisi()).length).toBeGreaterThan(0);
});

test('#1277.3: «Apri comunque» su un contatore delle liste vale per il link: la pagina d\'arrivo, un altro sito della scheda e una finestrella figlia bloccano ancora quel dominio', async ({ app, shell, rete, avvisi }) => {
  await app.evaluate(() => { globalThis.__filoAdblock.setDomainsForTest(['tracker.test']); });
  await lista(shell, [], { useAdblockLists: true });
  const img = (n) => `<img src="http://tracker.test/p${n}.png">`;
  for (const n of [1, 2, 3]) rete.pagina('tracker.test', `/p${n}.png`, 'x');
  const accesso = rete.pagina('sito.test', '/oauth/authorize', `<h1>ACCEDI</h1>${img(3)}`) + '?client_id=a&response_type=code';
  const secondo = rete.pagina('libero.test', '/', `<h1>SECONDO</h1>${img(2)}`);
  const articolo = rete.pagina('articolo.test', '/', `<h1>ARTICOLO</h1>${img(1)}
    <a id="dopo" href="${secondo}">dopo</a>
    <button id="b" onclick="window.open('${accesso}', 'accesso', 'width=500,height=400')">accedi</button>`);
  const contatore = rete.rimbalzo('tracker.test', '/c', articolo);
  const pagina = rete.pagina('sito.test', '/', `<a id="go" href="${contatore}">leggi</a>`);
  await apri(app, shell, pagina);
  await (await paginaSu(app, pagina)).evaluate(() => document.getElementById('go').click());
  const card = (await avvisi()).locator('.shell-notif', { hasText: 'Sito bloccato' }).first();
  await expect(card).toBeVisible({ timeout: 6000 });
  await card.locator('.shell-notif-action', { hasText: 'Apri comunque' }).click();
  await expect.poll(async () => (await schede(app)).includes(articolo), { timeout: 8000 }).toBe(true);
  // Il contatore è stato attraversato, l'immagine dello stesso dominio nella pagina d'arrivo no.
  expect(rete.colpi('tracker.test', '/c')).toBe(1);
  const arrivo = await paginaSu(app, articolo);
  await expect(arrivo.locator('h1')).toHaveText('ARTICOLO');
  await arrivo.click('#b');
  await expect.poll(() => finestrelle(app), { timeout: 6000 }).toEqual([accesso]);
  await expect((await paginaSu(app, accesso)).locator('h1')).toHaveText('ACCEDI');
  await arrivo.click('#dopo');
  await expect.poll(async () => (await schede(app)).includes(secondo), { timeout: 8000 }).toBe(true);
  await shell.waitForTimeout(800);
  expect([1, 2, 3].map((n) => rete.colpi('tracker.test', `/p${n}.png`))).toEqual([0, 0, 0]);
});

test('#1277.1: il riquadro di un sito in lista lascia il segnaposto, «Mostra» lo carica una volta, le immagini del sito passano', async ({ app, shell, rete }) => {
  await lista(shell, ['blocked.test']);
  rete.pagina('blocked.test', '/emb', '<h1>INCORPORATO</h1>');
  rete.pagina('blocked.test', '/foto.png', 'x');
  const pagina = rete.pagina('sito.test', '/', `<h1>PAGINA</h1>
    <iframe id="f" src="http://blocked.test/emb" width="420" height="200"></iframe><img src="http://blocked.test/foto.png">`);
  await apri(app, shell, pagina);
  const tab = await paginaSu(app, pagina);
  const segnaposto = tab.locator('filo-riquadro-bloccato');
  await expect(segnaposto).toContainText('Contenuto di blocked.test bloccato', { timeout: 6000 });
  expect(rete.colpi('blocked.test', '/emb')).toBe(0);
  await expect.poll(() => rete.colpi('blocked.test', '/foto.png')).toBeGreaterThan(0);
  await tab.screenshot({ path: 'tests/.shots/1813-segnaposto.png' });
  await segnaposto.locator('button', { hasText: 'Mostra' }).click();
  await expect.poll(() => rete.colpi('blocked.test', '/emb'), { timeout: 6000 }).toBe(1);
  await expect(tab.frameLocator('#f').locator('h1')).toHaveText('INCORPORATO');
  await expect(segnaposto).toHaveCount(0);
  // Per quella volta sola: ricaricata la pagina il riquadro è di nuovo fermo.
  await tab.reload();
  await expect(tab.locator('filo-riquadro-bloccato')).toContainText('Contenuto di blocked.test bloccato', { timeout: 6000 });
  expect(rete.colpi('blocked.test', '/emb')).toBe(1);
});

test('#1276.4: «Blocca questo sito» dal menu della scheda lo mette in lista, lo dice, e «Annulla» lo toglie', async ({ app, shell, rete, avvisi }) => {
  await lista(shell, []);
  const pagina = rete.pagina('sito.test', '/', '<h1>SITO</h1>');
  await apri(app, shell, pagina);
  const id = await idAttiva(app);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Blocca questo sito'));
  await fotoDelMenu(app, 'tests/.shots/1813-menu-scheda.png');
  await scegli(app, 'Blocca questo sito');
  await expect.poll(async () => (await impostazioni(app)).siteBlock.blacklist, { timeout: 5000 }).toEqual(['sito.test']);
  const carta = (await avvisi()).locator('.shell-notif', { hasText: 'sito.test è fra i siti bloccati' }).first();
  await expect(carta).toBeVisible({ timeout: 5000 });
  await expect.poll(async () => ((await schedaSu(app, 'sito.test')) || {}).caricata || '', { timeout: 6000 }).toMatch(PAGINA_BLOCCATA);
  await carta.locator('.shell-notif-action', { hasText: 'Annulla' }).click();
  await expect.poll(async () => (await impostazioni(app)).siteBlock.blacklist, { timeout: 5000 }).toEqual([]);
});

test('#1276.1: la pubblicità consentita dal tasto destro passa su quel sito e non sugli altri; tolta da Sicurezza torna bloccata', async ({ app, shell, rete, openTab }) => {
  await app.evaluate(() => { globalThis.__filoAdblock.setDomainsForTest(['tracker.test']); });
  await lista(shell, [], { useAdblockLists: false });
  rete.pagina('tracker.test', '/a1.png', 'x');
  rete.pagina('tracker.test', '/a2.png', 'x');
  const annuncio = (n) => `<script>document.write('<img src="http://tracker.test/a${n}.png?' + Date.now() + '">')</script>`;
  const su = rete.pagina('sito.test', '/', `<h1 id="t">SITO</h1>${annuncio(1)}`);
  const altrove = rete.pagina('articolo.test', '/', `<h1>ARTICOLO</h1>${annuncio(2)}`);
  await apri(app, shell, su);
  const tab = await paginaSu(app, su);
  await tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  expect(rete.colpi('tracker.test', '/a1.png')).toBe(0);
  await tab.locator('#t').click({ button: 'right' });
  await menuDi(tab).scegli('Consenti la pubblicità qui');
  await expect.poll(async () => (await impostazioni(app)).adblock.eccezioni, { timeout: 5000 }).toEqual(['sito.test']);
  await tab.reload();
  await expect.poll(() => rete.colpi('tracker.test', '/a1.png'), { timeout: 6000 }).toBe(1);
  await apri(app, shell, altrove);
  await expect((await paginaSu(app, altrove)).locator('h1')).toHaveText('ARTICOLO');
  await shell.waitForTimeout(500);
  expect(rete.colpi('tracker.test', '/a2.png')).toBe(0);
  // Il menu della scheda dice com'è adesso, e da Sicurezza l'eccezione si toglie.
  const id = (await schedaSu(app, 'sito.test')).id;
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Blocca la pubblicità qui'));
  await shell.keyboard.press('Escape');
  const sec = await sicurezza(openTab);
  const voce = sec.locator('#sec-adblock-eccezioni-list li', { hasText: 'sito.test' });
  await expect(voce).toBeVisible();
  await sec.screenshot({ path: 'tests/.shots/1813-sicurezza-eccezioni.png', fullPage: false });
  await voce.locator('button', { hasText: 'Togli' }).click();
  await expect.poll(async () => (await impostazioni(app)).adblock.eccezioni, { timeout: 5000 }).toEqual([]);
  await expect(sec.locator('#sec-adblock-eccezioni')).toBeHidden();
  await tab.reload();
  await expect(tab.locator('#t')).toHaveText('SITO');
  await shell.waitForTimeout(500);
  expect(rete.colpi('tracker.test', '/a1.png')).toBe(1);
});

test('#1276.2: «Consenti sempre su questo sito» apre la finestra e lascia aprire la successiva senza avviso; tolto da Sicurezza, l\'avviso torna', async ({ app, shell, rete, avvisi, openTab }) => {
  const pop = rete.pagina('articolo.test', '/pop', '<h1>POP</h1>');
  const su = rete.pagina('sito.test', '/', `<h1>SITO</h1><script>var n = 0; window.apriPop = function () { window.open('${pop}', 'p' + (++n), 'width=400,height=300'); };</script>`);
  await apri(app, shell, su);
  const tab = await paginaSu(app, su);
  const fermati = await contaPopupFermati(app);
  const aperte = async () => (await schede(app)).filter((u) => u === pop).length;
  await tab.evaluate(() => window.apriPop());
  const chip = (await avvisi()).locator('.shell-notif', { hasText: 'Bloccato popup' }).first();
  await expect(chip).toBeVisible({ timeout: 6000 });
  await chip.locator('.shell-notif-action', { hasText: 'Consenti sempre su questo sito' }).click();
  await expect.poll(aperte, { timeout: 6000 }).toBe(1);
  await expect.poll(async () => (await impostazioni(app)).popupConsentiti, { timeout: 5000 }).toEqual(['sito.test']);
  expect(await fermati()).toBe(1);
  await tab.evaluate(() => window.apriPop());
  await expect.poll(aperte, { timeout: 6000 }).toBe(2);
  expect(await fermati()).toBe(1);
  const sec = await sicurezza(openTab);
  const voce = sec.locator('#sec-popup-consentiti-list li', { hasText: 'sito.test' });
  await expect(voce).toBeVisible();
  await voce.locator('button', { hasText: 'Togli' }).click();
  await expect.poll(async () => (await impostazioni(app)).popupConsentiti, { timeout: 5000 }).toEqual([]);
  await tab.evaluate(() => window.apriPop());
  await expect.poll(fermati, { timeout: 5000 }).toBe(2);
  expect(await aperte()).toBe(2);
});

const pronta = (tab) => tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
const cardVisibili = (tab) => tab.evaluate(() => [...document.querySelectorAll('.card')].filter((c) => c.offsetParent !== null).map((c) => c.textContent));

test('#1813.1: in una lista che cambia «Nascondi questo riquadro» ritrova l\'annuncio dal testo, e un riquadro col suo nome senza posizione', async ({ app, shell, rete }) => {
  const card = (t, extra = '', cls = 'card') => `<div class="${cls}" style="width:360px;height:80px;margin:8px;${extra}">${t}</div>`;
  const ad = card('Offerta del giorno, sponsorizzato', 'background:#fc0');
  const url = rete.pagina('sito.test', '/feed', (n) => `<h1>NOTIZIE</h1><section class="feed">${n === 1
    ? card('Notizia uno') + ad + card('Notizia due')
    : card('Notizia tre') + card('Notizia uno') + ad + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Offerta del giorno' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  expect(await cardVisibili(tab)).toEqual(['Notizia uno', 'Notizia due']);
  // Alla visita dopo in cima c'è una notizia nuova: l'annuncio è sceso di un posto, le notizie restano tutte.
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Notizia tre' })).toBeVisible();
  await expect.poll(() => cardVisibili(tab), { timeout: 5000 }).toEqual(['Notizia tre', 'Notizia uno', 'Notizia due']);
  // Un riquadro che si distingue col suo nome si salva senza posizione.
  const conNome = rete.pagina('sito.test', '/vetrina', (n) => `<section class="feed">${n === 1
    ? card('Prodotto A') + card('Spazio partner', 'background:#fc0', 'card vetrina-partner') + card('Prodotto B')
    : card('Prodotto C') + card('Prodotto A') + card('Prodotto B') + card('Spazio partner', 'background:#fc0', 'card vetrina-partner')}</section>`);
  await tab.evaluate((u) => { location.href = u; }, conNome);
  await expect.poll(() => tab.url()).toBe(conNome);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Spazio partner' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect.poll(async () => (await impostazioni(app)).riquadriNascosti.find((v) => /partner/.test(v)), { timeout: 5000 })
    .toBe('sito.test\tdiv.card.vetrina-partner\tSpazio partner');
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Prodotto C' })).toBeVisible();
  await expect.poll(() => cardVisibili(tab), { timeout: 5000 }).toEqual(['Prodotto C', 'Prodotto A', 'Prodotto B']);
});

test('#1813.1: un annuncio in un riquadro incorporato, dello stesso sito o di un altro, si nasconde intero col tasto destro', async ({ app, shell, rete }) => {
  rete.pagina('sito.test', '/banner', '<body style="margin:0;background:#fc0"><h2 id="ad">Offerta del giorno</h2></body>');
  rete.pagina('articolo.test', '/banner', '<body style="margin:0;background:#9cf"><h2 id="ad">Promo di un altro sito</h2></body>');
  const url = rete.pagina('sito.test', '/g', `<h1>TITOLO</h1><iframe id="f" src="/banner" width="400" height="150"></iframe>
    <div class="slot"><iframe src="http://articolo.test/banner" width="400" height="150"></iframe></div><p id="resto">resto</p>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  const nelRiquadro = async (suffisso) => {
    let f = null;
    await expect.poll(() => Boolean(f = tab.frames().find((x) => x.url().endsWith(suffisso))), { timeout: 8000 }).toBe(true);
    // I content script di un riquadro si montano al primo gesto: il tasto destro li sveglia e si rigioca.
    await f.locator('#ad').waitFor();
    return f;
  };
  const stesso = await nelRiquadro('sito.test/banner');
  await stesso.locator('#ad').click({ button: 'right' });
  const menu = menuDi(stesso);
  await menu.locator('.sn-menu-griglia .sn-menu-row-overflow').first().click();
  await menu.locator('.sn-menu-item, .sn-menu-griglia .sn-menu-row-btn', { hasText: 'Nascondi questo riquadro' }).first().hover();
  await tab.waitForTimeout(400);
  await tab.screenshot({ path: 'tests/.shots/1813-1-menu-riquadro.png' });
  await menu.scegli('Nascondi questo riquadro');
  await expect(tab.locator('#f')).toBeHidden({ timeout: 5000 });
  const altro = await nelRiquadro('articolo.test/banner');
  await altro.locator('#ad').click({ button: 'right' });
  await menuDi(altro).scegli('Nascondi questo riquadro');
  await expect(tab.locator('iframe[src*="articolo.test"]')).toBeHidden({ timeout: 5000 });
  await expect(tab.locator('#resto')).toBeVisible();
  const voci = (await impostazioni(app)).riquadriNascosti;
  expect(voci).toHaveLength(2);
  expect(voci.every((v) => v.startsWith('sito.test\t'))).toBe(true);
  expect(voci.some((v) => /Riquadro di articolo\.test/.test(v))).toBe(true);
  // E restano nascosti alla visita dopo.
  await tab.reload();
  await expect(tab.locator('#resto')).toBeVisible();
  await expect(tab.locator('#f')).toBeHidden();
  await expect(tab.locator('iframe[src*="articolo.test"]')).toBeHidden();
});

test('#1813.1: «Blocca questo sito» col blocco dei siti spento lo dice, e «Riaccendi» chiude il sito', async ({ app, shell, rete, avvisi }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: false, blacklist: [] } } } }));
  const pagina = rete.pagina('sito.test', '/k', '<h1>SITO</h1>');
  await apri(app, shell, pagina);
  const id = await idAttiva(app);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Blocca questo sito'));
  await scegli(app, 'Blocca questo sito');
  const carta = (await avvisi()).locator('.shell-notif', { hasText: 'sito.test è fra i siti bloccati, ma il blocco dei siti è spento' }).first();
  await expect(carta).toBeVisible({ timeout: 5000 });
  await carta.screenshot({ path: 'tests/.shots/1813-1-blocco-spento.png' });
  await carta.locator('.shell-notif-action', { hasText: 'Riaccendi' }).click();
  await expect.poll(async () => (await impostazioni(app)).siteBlock.enabled, { timeout: 5000 }).toBe(true);
  await expect.poll(async () => ((await schedaSu(app, 'sito.test')) || {}).caricata || '', { timeout: 6000 }).toMatch(PAGINA_BLOCCATA);
});

test('#1813.1: con m.sito.test in lista il menu della scheda su www.sito.test offre «Blocca questo sito», e il clic lo blocca', async ({ app, shell, rete, avvisi }) => {
  await lista(shell, ['m.sito.test']);
  const pagina = rete.pagina('www.sito.test', '/', '<h1>WWW</h1>');
  await apri(app, shell, pagina);
  const id = await idAttiva(app);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Blocca questo sito'));
  await scegli(app, 'Blocca questo sito');
  await expect.poll(async () => (await impostazioni(app)).siteBlock.blacklist, { timeout: 5000 }).toEqual(['m.sito.test', 'sito.test']);
  await expect((await avvisi()).locator('.shell-notif', { hasText: 'sito.test è fra i siti bloccati' }).first()).toBeVisible({ timeout: 5000 });
  await expect.poll(async () => ((await schedaSu(app, 'www.sito.test')) || {}).caricata || '', { timeout: 6000 }).toMatch(PAGINA_BLOCCATA);
  // Adesso è in lista: il menu non lo offre più.
  await shell.keyboard.press('Escape');
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Consenti la pubblicità qui') && !v.some((x) => x.testo === 'Blocca questo sito'));
});

test('#1813.2: su un indirizzo numerico il menu della scheda non promette un blocco che la lista non sa fare', async ({ app, shell, rete, avvisi }) => {
  await lista(shell, []);
  rete.pagina('127.0.0.1', '/ip', '<h1>LOCALE</h1>');
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://127.0.0.1:${rete.port}/ip`);
  await expect.poll(async () => !!(await schedaSu(app, '127.0.0.1')), { timeout: 8000 }).toBe(true);
  const id = await idAttiva(app);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  let voci = [];
  await aspettaMenu(app, (v) => { voci = v; return v.some((x) => x.testo === 'Consenti la pubblicità qui'); });
  expect(voci.map((x) => x.testo)).not.toContain('Blocca questo sito');
  await fotoDelMenu(app, 'tests/.shots/1813-2-menu-indirizzo-numerico.png');
  await shell.keyboard.press('Escape');
  // La stessa richiesta per un'altra strada: rifiutata a voce, e la lista resta com'era.
  const r = await shell.evaluate((t) => window.filoShell.message({ type: 'eccezione_sito', chi: 'bloccati', dentro: true, tabId: t }), id);
  expect(r.ok).toBe(false);
  await expect((await avvisi()).locator('.shell-notif', { hasText: '127.0.0.1 non si può bloccare' }).first()).toBeVisible({ timeout: 5000 });
  expect((await impostazioni(app)).siteBlock.blacklist).toEqual([]);
});

test('#1813.2: col sito già in lista e il blocco dei siti spento, «Blocca questo sito» lo dice e «Riaccendi» lo chiude', async ({ app, shell, rete, avvisi }) => {
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { security: { siteBlock: { enabled: false, blacklist: ['sito.test'] } } } }));
  const pagina = rete.pagina('sito.test', '/e', '<h1>SITO</h1>');
  await apri(app, shell, pagina);
  const id = await idAttiva(app);
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Blocca questo sito'), 'col blocco spento e il sito in lista il menu non offre di bloccarlo');
  await scegli(app, 'Blocca questo sito');
  const carta = (await avvisi()).locator('.shell-notif', { hasText: 'sito.test è fra i siti bloccati, ma il blocco dei siti è spento' }).first();
  await expect(carta).toBeVisible({ timeout: 5000 });
  await expect(carta.locator('.shell-notif-action', { hasText: 'Annulla' })).toHaveCount(0);
  await carta.screenshot({ path: 'tests/.shots/1813-2-gia-in-lista-spento.png' });
  await carta.locator('.shell-notif-action', { hasText: 'Riaccendi' }).click();
  await expect.poll(async () => ((await schedaSu(app, 'sito.test')) || {}).caricata || '', { timeout: 6000 }).toMatch(PAGINA_BLOCCATA);
  expect((await impostazioni(app)).siteBlock.blacklist).toEqual(['sito.test']);
});

test('#1813.2: un annuncio nascosto si ritrova dalla sua scritta, anche quando alla visita dopo pubblicizza altro', async ({ app, shell, rete }) => {
  const card = (t, extra = '') => `<div class="card" style="width:360px;height:80px;margin:8px;${extra}">${t}</div>`;
  const giallo = 'background:#fc0';
  const url = rete.pagina('sito.test', '/feed', (n) => `<section class="feed">${n === 1
    ? card('Notizia uno') + card('Offerta del giorno · Sponsorizzato', giallo) + card('Notizia due')
    : card('Notizia tre') + card('Notizia uno') + card('Scarpe in saldo · Sponsorizzato', giallo)
      + card('Il comune ha sponsorizzato la sagra') + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Offerta del giorno' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Notizia tre' })).toBeVisible();
  // L'annuncio nuovo sparisce; la notizia che usa la parola in una frase resta.
  await expect.poll(() => cardVisibili(tab), { timeout: 5000 })
    .toEqual(['Notizia tre', 'Notizia uno', 'Il comune ha sponsorizzato la sagra', 'Notizia due']);
  // Uno spazio sponsorizzato fisso, con la scritta in un elemento suo, che a ogni visita mostra un prodotto diverso.
  const slot = (p) => `<div class="card" style="width:360px;height:80px;margin:8px;${giallo}"><small>Sponsorizzato</small><b>${p}</b></div>`;
  // Su un altro sito: su sito.test la voce di prima nasconde già ogni riquadro così con la sua scritta.
  const vetrina = rete.pagina('articolo.test', '/vetrina', (n) => `<section class="feed">${card('Prodotto A') + slot(n === 1 ? 'Frullatore' : 'Tostapane') + card('Prodotto B')}</section>`);
  await tab.evaluate((u) => { location.href = u; }, vetrina);
  await expect.poll(() => tab.url()).toBe(vetrina);
  await pronta(tab);
  await tab.locator('.card', { hasText: 'Frullatore' }).click({ button: 'right' });
  await menuDi(tab).scegli('Nascondi questo riquadro');
  await expect(tab.locator('.card', { hasText: 'Frullatore' })).toBeHidden({ timeout: 5000 });
  expect((await impostazioni(app)).riquadriNascosti.find((v) => /Frullatore/.test(v))).toMatch(/\tSponsorizzato · Frullatore$/);
  await tab.reload();
  await expect(tab.locator('.card', { hasText: 'Prodotto A' })).toBeVisible();
  await expect.poll(() => cardVisibili(tab), { timeout: 5000 }).toEqual(['Prodotto A', 'Prodotto B']);
});

test('#1813.2: la scritta da annuncio vale per un riquadro: un articolo con un banner «Pubblicità» dentro resta, «Sponsorizzato da» un marchio si ritrova, le iniziali «AD» di un autore no', async ({ app, shell, rete }) => {
  const stile = '<style>article{display:block;width:360px;min-height:80px;margin:8px;background:#eee}</style>';
  const visibili = (tab) => tab.evaluate(() => [...document.querySelectorAll('article')].filter((c) => c.offsetParent !== null).map((c) => c.textContent));
  const nascondi = async (tab, testo) => {
    await tab.locator('article', { hasText: testo }).first().click({ button: 'right' });
    await menuDi(tab).scegli('Nascondi questo riquadro');
    await expect(tab.locator('article', { hasText: testo }).first()).toBeHidden({ timeout: 5000 });
  };
  const vai = async (tab, u) => {
    await tab.evaluate((x) => { location.href = x; }, u);
    await expect.poll(() => tab.url()).toBe(u);
    await pronta(tab);
  };
  // Schede con classi generate dal sito: il riquadro si ritrova dal solo tipo, «article», su tutto il sito.
  const card = (t, c) => `<article class="css-${c}9f8e7d6c">${t}</article>`;
  const feed = rete.pagina('sito.test', '/feed', (n) => `${stile}<main>${n === 1
    ? card('Notizia uno', 'a') + card('Scarpe da corsa · Sponsorizzato da Corrimarca', 'b') + card('Notizia due', 'c')
    : card('Notizia tre', 'd') + card('Notizia uno', 'a') + card('Giacche invernali · Sponsorizzato da Vestimarca', 'b') + card('Notizia due', 'c')}</main>`);
  const pezzo = rete.pagina('sito.test', '/pezzo', `${stile}<main><article class="css-d1e2f3a4b5"><h1 id="titolo">Il consiglio comunale approva il bilancio</h1>
    <p>Primo paragrafo della notizia.</p><div><small>Pubblicità</small><div style="height:60px;background:#fc0">banner</div></div>
    <p id="resto">Secondo paragrafo della notizia.</p></article></main>`);
  await apri(app, shell, feed);
  const tab = await paginaSu(app, feed);
  await pronta(tab);
  await nascondi(tab, 'Scarpe da corsa');
  await tab.reload();
  await expect(tab.locator('article', { hasText: 'Notizia tre' })).toBeVisible();
  await expect.poll(() => visibili(tab), { timeout: 5000 }).toEqual(['Notizia tre', 'Notizia uno', 'Notizia due']);
  await vai(tab, pezzo);
  await tab.waitForTimeout(500);
  await expect(tab.locator('#titolo')).toBeVisible();
  await expect(tab.locator('#resto')).toBeVisible();
  // In un forum il cerchietto dell'autore porta le sue iniziali: nascosto un suo post, gli altri restano.
  const post = (chi, t) => `<article><span class="avatar">${chi}</span><p>${t}</p></article>`;
  const forum = rete.pagina('articolo.test', '/forum', (n) => `${stile}<main>${n === 1
    ? post('MR', 'Primo messaggio') + post('AD', 'Un messaggio che non voglio vedere') + post('LB', 'Terzo messaggio')
    : post('MR', 'Primo messaggio') + post('LB', 'Terzo messaggio') + post('AD', 'Un altro messaggio della stessa persona')}</main>`);
  await vai(tab, forum);
  await nascondi(tab, 'Un messaggio che non voglio vedere');
  await tab.reload();
  await expect(tab.locator('article', { hasText: 'Terzo messaggio' })).toBeVisible();
  await tab.waitForTimeout(500);
  expect(await visibili(tab)).toEqual(['MRPrimo messaggio', 'LBTerzo messaggio', 'ADUn altro messaggio della stessa persona']);
});

test('#1813.2: un riquadro riconosciuto dal testo ricompare subito, senza ricaricare, con «Annulla» e togliendolo da Sicurezza', async ({ app, shell, rete, avvisi, openTab }) => {
  const card = (t) => `<div class="card" style="width:360px;height:80px;margin:8px;background:#fc0">${t}</div>`;
  const url = rete.pagina('sito.test', '/lista', `<section class="feed">${card('Notizia uno') + card('Offerta del giorno') + card('Notizia due')}</section>`);
  await apri(app, shell, url);
  const tab = await paginaSu(app, url);
  await pronta(tab);
  const nascondi = async () => {
    await tab.locator('.card', { hasText: 'Offerta del giorno' }).click({ button: 'right' });
    await menuDi(tab).scegli('Nascondi questo riquadro');
    await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeHidden({ timeout: 5000 });
  };
  await nascondi();
  // Riconosciuto dal testo, non dal foglio di stile: è la strada che queste prove tengono.
  const salvate = (await impostazioni(app)).riquadriNascosti;
  expect(salvate).toHaveLength(1);
  expect(salvate[0]).toMatch(/^sito\.test\t.*:nth-of-type\(2\)\tOfferta del giorno$/);
  const carta = (await avvisi()).locator('.shell-notif', { hasText: 'Riquadro nascosto su sito.test' }).first();
  await carta.locator('.shell-notif-action', { hasText: 'Annulla' }).click();
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeVisible({ timeout: 5000 });
  expect((await impostazioni(app)).riquadriNascosti).toEqual([]);
  await nascondi();
  const sec = await sicurezza(openTab);
  await sec.locator('#sec-riquadri-nascosti-list li', { hasText: 'Offerta del giorno' }).locator('button', { hasText: 'Togli' }).click();
  await expect.poll(async () => (await impostazioni(app)).riquadriNascosti, { timeout: 5000 }).toEqual([]);
  await expect(tab.locator('.card', { hasText: 'Offerta del giorno' })).toBeVisible({ timeout: 5000 });
});

test('#1813.1: la finestrella d\'accesso aperta sul sito di «Apri comunque» lo perde come la scheda: uscita e tornata, quel dominio è fermo', async ({ app, shell, rete, avvisi }) => {
  await lista(shell, ['blocked.test']);
  const ritorno = rete.pagina('blocked.test', '/ritorno', '<h1>DI NUOVO</h1>');
  const fuori = rete.pagina('libero.test', '/', `<h1>FUORI</h1><a id="r" href="${ritorno}">torna</a>`);
  const accesso = rete.pagina('blocked.test', '/oauth/authorize', `<h1>ACCEDI</h1><a id="via" href="${fuori}">via</a>`) + '?client_id=a&response_type=code';
  const arrivo = rete.pagina('blocked.test', '/', `<h1>ARRIVO</h1><button id="b" onclick="window.open('${accesso}', 'accesso', 'width=500,height=400')">accedi</button>`);
  const pagina = rete.pagina('sito.test', '/', `<a id="go" href="${arrivo}">vai</a>`);
  await apri(app, shell, pagina);
  await (await paginaSu(app, pagina)).evaluate(() => document.getElementById('go').click());
  const card = (await avvisi()).locator('.shell-notif', { hasText: 'Sito bloccato' }).first();
  await expect(card).toBeVisible({ timeout: 6000 });
  await card.locator('.shell-notif-action', { hasText: 'Apri comunque' }).click();
  const tab = await paginaSu(app, arrivo);
  await expect(tab.locator('h1')).toHaveText('ARRIVO');
  // Aperta mentre la scheda è ancora sul sito consentito: il permesso lo riceve.
  await tab.click('#b');
  await expect.poll(() => finestrelle(app), { timeout: 6000 }).toEqual([accesso]);
  const fin = await paginaSu(app, accesso);
  await expect(fin.locator('h1')).toHaveText('ACCEDI');
  await fin.click('#via');
  await expect.poll(() => finestrelle(app), { timeout: 6000 }).toEqual([fuori]);
  const fermati = await contaAvvisi(app);
  // Il clic dello script: quello di Playwright aspetterebbe per sempre la navigazione fermata.
  await (await paginaSu(app, fuori)).evaluate(() => document.getElementById('r').click());
  await expect.poll(async () => (await fermati()).length, { timeout: 6000 }).toBeGreaterThan(0);
  expect(rete.colpi('blocked.test', '/ritorno')).toBe(0);
  expect(await finestrelle(app)).toEqual([fuori]);
  // La scheda non è uscita: per lei il sì vale ancora.
  await expect(tab.locator('h1')).toHaveText('ARRIVO');
});

test('#1813.1: «Consenti la pubblicità qui» dal menu della scheda lascia passare richieste e riquadri pubblicitari, solo su quel sito', async ({ app, shell, rete }) => {
  await app.evaluate(() => {
    const A = globalThis.__filoAdblock;
    A.setDomainsForTest(['tracker.test']);
    A.setCosmeticForTest('##.ad-slot\n##div[data-sponsor]');
  });
  await lista(shell, [], { useAdblockLists: false });
  rete.pagina('tracker.test', '/a1.png', 'x');
  rete.pagina('tracker.test', '/a2.png', 'x');
  const corpo = (n) => `<h1 id="t">PAGINA</h1><div class="ad-slot" style="height:90px">ANNUNCIO</div>
    <div data-sponsor="1" style="height:60px">SPONSOR</div><p id="testo">testo</p>
    <script>document.write('<img src="http://tracker.test/a${n}.png?' + Date.now() + '">')</script>`;
  const su = rete.pagina('sito.test', '/p', corpo(1));
  const altrove = rete.pagina('articolo.test', '/p', corpo(2));
  const visibile = (p, sel) => p.evaluate((s) => { const el = document.querySelector(s); return !!el && getComputedStyle(el).display !== 'none'; }, sel);
  await apri(app, shell, su);
  const tab = await paginaSu(app, su);
  await pronta(tab);
  await expect.poll(() => visibile(tab, '.ad-slot'), { timeout: 5000 }).toBe(false);
  await expect.poll(() => visibile(tab, '[data-sponsor]'), { timeout: 5000 }).toBe(false);
  expect(rete.colpi('tracker.test', '/a1.png')).toBe(0);
  const id = (await schedaSu(app, 'sito.test')).id;
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  await aspettaMenu(app, (v) => v.some((x) => x.testo === 'Consenti la pubblicità qui'));
  await scegli(app, 'Consenti la pubblicità qui');
  await expect.poll(async () => (await impostazioni(app)).adblock.eccezioni, { timeout: 5000 }).toEqual(['sito.test']);
  await tab.reload();
  await pronta(tab);
  await expect.poll(() => rete.colpi('tracker.test', '/a1.png'), { timeout: 6000 }).toBe(1);
  await expect.poll(() => visibile(tab, '.ad-slot'), { timeout: 5000 }).toBe(true);
  expect(await visibile(tab, '[data-sponsor]')).toBe(true);
  await apri(app, shell, altrove);
  const altra = await paginaSu(app, altrove);
  await pronta(altra);
  await expect.poll(() => visibile(altra, '.ad-slot'), { timeout: 5000 }).toBe(false);
  expect(await visibile(altra, '[data-sponsor]')).toBe(false);
  expect(rete.colpi('tracker.test', '/a2.png')).toBe(0);
});

test('#576.2: «Nascondi questo riquadro» lo nasconde e lo ricorda per il sito; altrove no; tolto da Sicurezza ricompare', async ({ app, shell, rete, openTab }) => {
  const corpo = `<h1>TITOLO</h1><div id="promo" style="width:320px;height:120px;background:#fc0;margin:20px">Offerta del giorno</div>
    <p id="testo">Il resto della pagina</p>`;
  const su = rete.pagina('sito.test', '/r', corpo);
  const altrove = rete.pagina('articolo.test', '/r', corpo);
  await apri(app, shell, su);
  const tab = await paginaSu(app, su);
  await tab.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  await tab.locator('#promo').click({ button: 'right' });
  const menu = menuDi(tab);
  await menu.locator('.sn-menu-griglia .sn-menu-row-overflow').first().click();
  await menu.locator('.sn-menu-item, .sn-menu-griglia .sn-menu-row-btn', { hasText: 'Nascondi questo riquadro' }).first().hover();
  await tab.waitForTimeout(400);
  await menu.superficie.screenshot({ path: 'tests/.shots/1813-menu-pagina.png' });
  await menu.scegli('Nascondi questo riquadro');
  await expect(tab.locator('#promo')).toBeHidden({ timeout: 5000 });
  await expect(tab.locator('#testo')).toBeVisible();
  const salvati = await impostazioni(app);
  expect(salvati.riquadriNascosti).toEqual(['sito.test\t#promo\tOfferta del giorno']);
  await tab.reload();
  await expect(tab.locator('#testo')).toBeVisible();
  await expect(tab.locator('#promo')).toBeHidden();
  // Un altro sito con lo stesso disegno, in un'altra scheda e nella stessa: lì resta.
  await apri(app, shell, altrove);
  await expect((await paginaSu(app, altrove)).locator('#promo')).toBeVisible();
  await tab.evaluate((u) => { location.href = u; }, altrove);
  await expect.poll(() => tab.url()).toBe(altrove);
  await expect(tab.locator('#promo')).toBeVisible();
  await tab.evaluate((u) => { location.href = u; }, su);
  await expect.poll(() => tab.url()).toBe(su);
  await expect(tab.locator('#testo')).toBeVisible();
  await expect(tab.locator('#promo')).toBeHidden();
  const sec = await sicurezza(openTab);
  const voce = sec.locator('#sec-riquadri-nascosti-list li', { hasText: 'Offerta del giorno' });
  await expect(voce).toContainText('sito.test');
  await sec.screenshot({ path: 'tests/.shots/1813-sicurezza-riquadri.png' });
  await voce.locator('button', { hasText: 'Togli' }).click();
  await expect.poll(async () => (await impostazioni(app)).riquadriNascosti, { timeout: 5000 }).toEqual([]);
  // La pagina aperta lo rimette subito, e ricaricata resta così.
  await expect(tab.locator('#promo')).toBeVisible({ timeout: 5000 });
  await tab.reload();
  await expect(tab.locator('#promo')).toBeVisible();
});
