// Lista dei siti bloccati (#590) vista dalla chat della home: cosa sa il modello di un'apertura fermata,
// quando lo sa, e l'«Apri comunque» che la chat tiene dopo che la notifica se n'è andata.
// Rete finta: tests/helpers/reteFinta.mjs; modello finto: tests/helpers/chatFinta.mjs.

import { test, expect, lista, schede, contaAvvisi } from './helpers/reteFinta.mjs';
import { home, modelloFinto as soloModelloFinto, guardianoPassa, chiamateAlModello, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { aspettaFinestra } from './fixtures/electron.mjs';
import { nelloStrato, paginaDelloStrato } from './helpers/riquadri.mjs';

// Gli indirizzi di qui li scrive il modello finto: senza un guardiano che risponde l'apertura aspetterebbe un OK (#4500).
async function modelloFinto(app, giri) {
  await soloModelloFinto(app, giri);
  await guardianoPassa(app);
}
const naviga = (url, id = 'n1', extra = {}) => ({ id, name: 'NAVIGA', arguments: JSON.stringify({ url, etichetta: 'pagina', ...extra }) });
const risposteAlModello = async (app, giro) => JSON.stringify(((await chiamateAlModello(app))[giro] || []).filter((m) => m && m.role !== 'system'));
const suBloccato = async (app) => (await schede(app)).filter((u) => u.includes('blocked.test'));
const lettura = { id: 'c1', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' };
// Il testo di un giro che chiude il turno arriva in streaming prima delle azioni: la fine del turno la dice l'invio
// che torna al posto del quadrato.
const turnoFinito = (page) => expect(page.locator('#sendBtn')).toBeVisible({ timeout: 30_000 });

test('NAVIGA verso una pagina che dichiara di rimandare al sito della lista dopo un secondo: il modello sa che non si è aperta', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const ponte = rete.pagina('accorcia.test', '/p', `<meta http-equiv="refresh" content="1;url=${bersaglio}"><h1>Stai lasciando il sito…</h1>`);
  const page = await home(app);
  await modelloFinto(app, [{ toolCalls: [naviga(ponte)] }, { text: 'RISPOSTA' }]);
  try {
    await chiedi(page, 'apri quel link');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA' })).toBeVisible({ timeout: 20_000 });
    expect(await risposteAlModello(app, 1)).toContain('Pagina NON aperta');
    await expect(page.getByRole('button', { name: /^Apri comunque/ })).toBeVisible();
  } finally {
    await ripristina(app);
  }
});

test('tre NAVIGA nello stesso giro: le schede nascono insieme, non una dopo il caricamento dell\'altra', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const urls = ['/a', '/b', '/c'].map((p) => rete.pagina('libero.test', p, `<h1>${p}</h1>`, { ritardoMs: 800 }));
  const page = await home(app);
  // Un'apertura in una scheda dietro non chiude il turno (#575): il modello riparte e lo chiude lui.
  await modelloFinto(app, [{ toolCalls: urls.map((u, i) => naviga(u, `n${i}`, { background: true })) }, { text: 'Aperte.' }]);
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    globalThis.__nascite = [];
    const orig = w._filoTabs.openTab.bind(w._filoTabs);
    w._filoTabs.openTab = (u, o) => { globalThis.__nascite.push(Date.now()); return orig(u, o); };
  });
  try {
    await chiedi(page, 'apri le tre pagine');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Aperte' })).toBeVisible({ timeout: 30_000 });
    await turnoFinito(page);
    const nascite = await app.evaluate(() => globalThis.__nascite);
    expect(nascite).toHaveLength(3);
    expect(nascite[2] - nascite[0]).toBeLessThan(500);
  } finally {
    await ripristina(app);
  }
});

test('NAVIGA fermata dalla lista: uscita la notifica dall\'angolo, «Apri comunque» resta in chat e apre il sito una volta sola', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const page = await home(app);
  // La risposta di un modello vero, dopo l'esito dell'azione, arriva dopo qualche secondo.
  await modelloFinto(app, [{ toolCalls: [naviga(bersaglio)] }, { ritardoMs: 3000, text: 'Non l’ho aperta: è fra i siti che hai bloccato.' }]);
  try {
    await chiedi(page, 'apri quella pagina');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Non l’ho aperta' })).toBeVisible({ timeout: 20_000 });
    expect(await risposteAlModello(app, 1)).toContain('sotto la tua risposta c\'è «Apri comunque»');
    // Nella home la notifica lascia l'angolo e vola in cima alla colonna delle carte (#2390).
    await expect(shell.locator('.shell-notif:not([data-luogo="colonna"])', { hasText: 'Sito bloccato' })).toHaveCount(0, { timeout: 8000 });
    await expect(page.locator('#accade > .dash-carta[data-tipo="cornice"]', { hasText: 'Sito bloccato' })).toHaveCount(1);
    const bottone = page.getByRole('button', { name: /^Apri comunque/ });
    await expect(bottone).toBeVisible();
    await bottone.dblclick();
    await expect.poll(async () => (await suBloccato(app)).length, { timeout: 8000 }).toBe(1);
    await page.waitForTimeout(800);
    expect(await suBloccato(app)).toEqual([bersaglio]);
  } finally {
    await ripristina(app);
  }
});

// #1685.5 — riaperta, la chat ridisegna i bottoni con la stessa scelta della risposta in diretta.
test('NAVIGA fermata dalla lista: riaperta la chat dopo un riavvio, «Apri comunque» c\'è ancora e apre il sito', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const page = await home(app);
  await modelloFinto(app, [{ toolCalls: [naviga(bersaglio)] }, { text: 'Non l’ho aperta: è fra i siti che hai bloccato.' }]);
  try {
    await chiedi(page, 'apri quella pagina bloccata');
    await expect(page.getByRole('button', { name: /^Apri comunque/ })).toBeVisible({ timeout: 20_000 });
    await turnoFinito(page);
    const chat = (await app.evaluate(() => globalThis.SN_FILO_CHATS.list()))
      .find((c) => c.messages.some((m) => m.text === 'apri quella pagina bloccata'));
    await app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), chat.id);
    await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), chat.id);
    await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(chat.id)}`);
    await expect(page.locator('.dash-bubble-user', { hasText: 'apri quella pagina bloccata' })).toBeVisible({ timeout: 8_000 });
    const bottone = page.locator('.dash-bubble-filo').getByRole('button', { name: /^Apri comunque blocked\.test/ });
    await expect(bottone, 'riaperta, il sito si apre ancora dal suo bottone').toHaveCount(1, { timeout: 5_000 });
    await page.screenshot({ path: 'tests/.shots/chat-bottoni-riaperti-apri-comunque.png' });
    await bottone.click();
    await expect.poll(async () => (await suBloccato(app)).length, { timeout: 8000 }).toBe(1);
  } finally {
    await ripristina(app);
  }
});

const ponteLento =(bersaglio, ms) => `<h1>Stai lasciando il sito…</h1><script>setTimeout(() => location.replace(${JSON.stringify(bersaglio)}), ${ms})</script>`;

test('la pagina aperta da NAVIGA che più tardi si sposta da sé sul sito della lista: la chat lo dice, e il modello al turno dopo', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const avvisi = await contaAvvisi(app);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const ponte = rete.pagina('accorcia.test', '/lento', ponteLento(bersaglio, 2500));
  const page = await home(app);
  // L'apertura riuscita chiude il turno (#1130): la frase va scritta insieme, e il blocco arriva a turno finito.
  await modelloFinto(app, [{ text: 'Ecco la pagina.', toolCalls: [naviga(ponte)] }, { text: 'SECONDO-TURNO' }]);
  try {
    await chiedi(page, 'apri quel link');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco la pagina' })).toBeVisible({ timeout: 20_000 });
    await turnoFinito(page);
    expect(await chiamateAlModello(app)).toHaveLength(1);
    await expect(page.locator('.dash-action-link-chip')).toBeVisible();
    await expect.poll(async () => (await avvisi()).length, { timeout: 8000 }).toBeGreaterThan(0);
    await expect(page.getByRole('button', { name: /^Apri comunque/ })).toBeVisible({ timeout: 4000 });
    await expect(page.locator('.dash-action-link-chip')).toHaveCount(0);
    await expect(page.locator('.dash-bubble-actions')).toContainText('Link non aperto · blocked.test è fra i siti bloccati');

    await chiedi(page, 'si è aperta?');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'SECONDO-TURNO' })).toBeVisible({ timeout: 20_000 });
    expect(await risposteAlModello(app, 1)).toContain('si sono spostate da sole su un sito bloccato');
  } finally {
    await ripristina(app);
  }
});

test('il blocco più tardivo arriva mentre il modello sta ancora rispondendo: la chat lo dice lo stesso', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const ponte = rete.pagina('accorcia.test', '/lento', ponteLento(bersaglio, 2500));
  const page = await home(app);
  // Con una lettura nel giro il modello lavora ancora quando il blocco arriva: un'apertura da sola chiuderebbe il turno (#1130).
  await modelloFinto(app, [{ toolCalls: [naviga(ponte), lettura] }, { ritardoMs: 4000, text: 'Ecco la pagina.' }]);
  try {
    await chiedi(page, 'apri quel link');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco la pagina' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Apri comunque/ })).toBeVisible({ timeout: 2000 });
    await expect(page.locator('.dash-action-link-chip')).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});

test('dopo un clic dell\'utente nella pagina aperta da NAVIGA, un sito della lista fermato non cambia la chat', async ({ app, shell, rete, avvisi }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const aperta = rete.pagina('libero.test', '/', `<a id="l" href="${bersaglio}" style="font-size:40px">vai</a>`);
  const page = await home(app);
  await modelloFinto(app, [{ text: 'Ecco la pagina.', toolCalls: [naviga(aperta)] }]);
  try {
    await chiedi(page, 'apri quella pagina');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco la pagina' })).toBeVisible({ timeout: 20_000 });
    await turnoFinito(page);
    const tab = await aspettaFinestra(app, (w) => w.url().includes('libero.test'), 'la pagina aperta da NAVIGA');
    await tab.click('#l', { noWaitAfter: true });
    await expect((await avvisi()).locator('.shell-notif', { hasText: 'Sito bloccato' }).first()).toBeVisible({ timeout: 6000 });
    await page.waitForTimeout(800);
    await expect(page.locator('.dash-action-link-chip')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Apri comunque/ })).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});

test('NAVIGA verso una pagina che rimanda da sé a un accorciatore che rimbalza sul sito della lista: il modello e la chat lo sanno', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const corto = rete.rimbalzo('accorcia.test', '/r', bersaglio);
  const ponte = rete.pagina('sito.test', '/ponte', `<h1>Stai lasciando il sito…</h1><script>location.replace(${JSON.stringify(corto)})</script>`);
  const page = await home(app);
  await modelloFinto(app, [{ toolCalls: [naviga(ponte)] }, { text: 'RISPOSTA' }]);
  try {
    await chiedi(page, 'apri quel link');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'RISPOSTA' })).toBeVisible({ timeout: 20_000 });
    expect(await suBloccato(app)).toEqual([]);
    expect(await risposteAlModello(app, 1)).toContain('Pagina NON aperta');
    await expect(page.getByRole('button', { name: 'Apri comunque blocked.test' })).toBeVisible();
  } finally {
    await ripristina(app);
  }
});

test('due NAVIGA fermate nello stesso giro: ogni «Apri comunque» dice il suo sito', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test', 'xn--mnchen-3ya.de']);
  const a = rete.pagina('blocked.test', '/', '<h1>SITO A</h1>');
  const b = rete.pagina('xn--mnchen-3ya.de', '/', '<h1>SITO B</h1>');
  const page = await home(app);
  await modelloFinto(app, [{ toolCalls: [naviga(a, 'n1'), naviga(b, 'n2')] }, { text: 'Tutte e due sono fra i siti bloccati.' }]);
  try {
    await chiedi(page, 'apri le due pagine');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Tutte e due' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Apri comunque/ })).toHaveText(['Apri comunque blocked.test', 'Apri comunque münchen.de']);
  } finally {
    await ripristina(app);
  }
});

// L'assistente sulla pagina si apre dai content script della pagina web, e su un sito sta nello strato sopra la scheda
// (#1509.3): `tab` è la Page dello strato, dove stanno il diario e i bottoni, `sito` quella della pagina. `naviga`
// chiede l'apertura dall'Aiuto, nello strato; `esegui` gira nel mondo dei content script della pagina.
async function assistenteSu(app, shell, pagina, host) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), pagina);
  await expect.poll(async () => (await schede(app)).includes(pagina), { timeout: 8000 }).toBe(true);
  await shell.waitForTimeout(800);
  const esegui = (code) => app.evaluate(async ({ BrowserWindow }, [c, h]) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => String(x.url).includes(h));
    return t.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: c }]);
  }, [code, host]);
  await esegui('window.SN_SIDEBAR.open(), 1');
  const sito = app.windows().find((w) => w.url().includes(host));
  const tab = await paginaDelloStrato(app, sito);
  await tab.waitForSelector('.sn-sidebar-input textarea');
  const naviga = (url) => nelloStrato(app, sito, (u) => globalThis.__filoSidebarTest.runFiloAction({ type: 'NAVIGA', url: u }), url);
  return { tab, sito, naviga, esegui };
}

test('assistente sulla pagina: NAVIGA fermata, sotto c\'è «Apri comunque» col sito, che riporta la notifica di Filo: il sì si dà lì', async ({ app, shell, rete, avvisi }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const { tab, naviga: apri, esegui } = await assistenteSu(app, shell, rete.pagina('sito.test', '/', '<h1>PAGINA</h1>'), 'sito.test');
  expect(await apri(bersaglio)).toBe(false);
  const altro = rete.pagina('www.blocked.test', '/altro', '<h1>ALTRO</h1>');
  expect(await esegui(`chrome.runtime.sendMessage({ type: 'apri_comunque', url: ${JSON.stringify(altro)} })`)).toMatchObject({ ok: false });
  await expect(tab.locator('.sn-sidebar-log').last()).toContainText('blocked.test è fra i siti bloccati');
  const bottone = tab.locator('.sn-sidebar button', { hasText: 'Apri comunque blocked.test' });
  await expect(bottone).toBeVisible();
  await tab.screenshot({ path: 'tests/.shots/590-assistente-apri-comunque.png' });
  // Andata via la notifica dell'apertura fermata, il bottone la riporta; il sito si apre solo da lì.
  const notifica = shell.locator('.shell-notif', { hasText: 'Sito bloccato: blocked.test' });
  const aSchermo = (await avvisi()).locator('.shell-notif', { hasText: 'Sito bloccato: blocked.test' });
  await expect(notifica).toHaveCount(0, { timeout: 10_000 });
  await bottone.click();
  await expect(aSchermo).toBeVisible({ timeout: 6000 });
  await tab.waitForTimeout(500);
  expect(await suBloccato(app)).toEqual([]);
  await aSchermo.locator('.shell-notif-action', { hasText: 'Apri comunque' }).click();
  await expect.poll(() => suBloccato(app), { timeout: 8000 }).toEqual([bersaglio]);
});

// Il bottone sta nello strato sopra la scheda: il codice della pagina non lo trova. Lì, un clic fabbricato non vale.
const bottoneDelloStrato = () => [...document.querySelectorAll('.sn-sidebar button')].find((x) => /Apri comunque/.test(x.textContent));

test('assistente sulla pagina: la pagina non trova «Apri comunque», e un suo velo sullo schermo non lo fa premere', async ({ app, shell, rete, avvisi }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const { tab, sito, naviga: apri } = await assistenteSu(app, shell, rete.pagina('sito.test', '/', '<h1>PAGINA</h1><p style="height:3000px">testo lungo</p>'), 'sito.test');
  expect(await apri(bersaglio)).toBe(false);
  await expect(tab.locator('.sn-sidebar button', { hasText: 'Apri comunque blocked.test' })).toBeVisible();
  expect(await sito.evaluate(() => document.querySelectorAll('.sn-sidebar, .sn-sidebar button').length)).toBe(0);
  const notifica = shell.locator('.shell-notif', { hasText: 'Sito bloccato: blocked.test' });
  const aSchermo = (await avvisi()).locator('.shell-notif', { hasText: 'Sito bloccato: blocked.test' });
  await expect(aSchermo.first()).toBeVisible({ timeout: 6000 });
  await aSchermo.first().locator('.shell-notif-close').click();
  await expect(notifica).toHaveCount(0, { timeout: 3000 });
  // Un velo trasparente del sito grande quanto lo schermo, e un clic dell'utente sul testo della pagina.
  await sito.evaluate(() => { const v = document.createElement('div'); v.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;opacity:0;z-index:2147483647'; document.body.append(v); });
  await sito.mouse.click(200, 300);
  await sito.waitForTimeout(1500);
  await expect(aSchermo).toHaveCount(0);
  expect(await suBloccato(app)).toEqual([]);
});

// #592.16: un sito uscito dalla lista nel frattempo «Apri comunque» lo apre subito; lo preme solo l'utente.
test('assistente sulla pagina: «Apri comunque» premuto da codice non fa niente, dall\'utente riporta la notifica', async ({ app, shell, rete, avvisi }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const { tab, naviga: apri } = await assistenteSu(app, shell, rete.pagina('sito.test', '/', '<h1>PAGINA</h1>'), 'sito.test');
  expect(await apri(bersaglio)).toBe(false);
  const bottone = tab.locator('.sn-sidebar button', { hasText: 'Apri comunque blocked.test' });
  await expect(bottone).toBeVisible();
  const notifica = shell.locator('.shell-notif', { hasText: 'Sito bloccato: blocked.test' });
  const aSchermo = (await avvisi()).locator('.shell-notif', { hasText: 'Sito bloccato: blocked.test' });
  await expect(aSchermo.first()).toBeVisible({ timeout: 6000 });
  await aSchermo.first().locator('.shell-notif-close').click();
  await expect(notifica).toHaveCount(0, { timeout: 3000 });

  await tab.evaluate(([trova]) => {
    const b = new Function(`return (${trova})()`)();
    b.focus();
    b.click();
    b.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1 }));
  }, [bottoneDelloStrato.toString()]);
  await tab.waitForTimeout(1500);
  await expect(aSchermo).toHaveCount(0);
  expect(await suBloccato(app)).toEqual([]);

  await bottone.click();
  await expect(aSchermo.first()).toBeVisible({ timeout: 6000 });
  expect(await suBloccato(app)).toEqual([]);
});

test('assistente sulla pagina: la pagina aperta che dopo qualche secondo si sposta da sé sul sito della lista cambia il diario', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await lista(shell, ['blocked.test']);
  const bersaglio = rete.pagina('blocked.test', '/', '<h1>SITO</h1>');
  const ponte = rete.pagina('accorcia.test', '/lento', ponteLento(bersaglio, 2500));
  const { tab, naviga: apri } = await assistenteSu(app, shell, rete.pagina('sito.test', '/', '<h1>PAGINA</h1>'), 'sito.test');
  expect(await apri(ponte)).toBe(true);
  await expect(tab.locator('.sn-sidebar-log').last()).toContainText('blocked.test è fra i siti bloccati', { timeout: 8000 });
  await expect(tab.locator('.sn-sidebar button', { hasText: 'Apri comunque blocked.test' })).toBeVisible();
  expect(await suBloccato(app)).toEqual([]);
});

// La riga dell'apertura fermata nel diario dell'assistente: intera (il motivo sta in fondo), e il diario non scorre di lato.
const rigaIntera = (tab) => tab.evaluate(() => {
  const l = [...document.querySelectorAll('.sn-sidebar-log')].pop();
  const c = document.querySelector('.sn-sidebar-conv');
  return { testo: l.textContent, tagliata: l.scrollWidth > l.clientWidth, diarioDiLato: c.scrollWidth > c.clientWidth };
});

test('assistente sulla pagina: la riga di un\'apertura fermata dalle liste pubbliche o verso un nome lunghissimo si legge intera', async ({ app, shell, rete }) => {
  test.setTimeout(60_000);
  await app.evaluate(() => { globalThis.__filoAdblock.setDomainsForTest(['doubleclick.net']); });
  await shell.evaluate(() => window.filoShell.message({
    type: 'update_settings',
    settings: { security: { siteBlock: { enabled: true, useAdblockLists: true, blacklist: ['blocked.test'] } } },
  }));
  await shell.waitForTimeout(300);
  const { tab, naviga: apri } = await assistenteSu(app, shell, rete.pagina('sito.test', '/', '<h1>PAGINA</h1>'), 'sito.test');
  expect(await apri('https://www.doubleclick.net/')).toBe(false);
  await expect(tab.locator('.sn-sidebar button', { hasText: 'Apri comunque www.doubleclick.net' })).toBeVisible();
  expect(await rigaIntera(tab)).toMatchObject({ testo: expect.stringContaining('è fra i siti di pubblicità e tracciamento'), tagliata: false, diarioDiLato: false });
  const lungo = 'www.un-nome-di-sito.davvero-molto.lungo-per-provare.i-bottoni-della.chat-e-del.diario.blocked.test';
  expect(await apri(`https://${lungo}/`)).toBe(false);
  await expect(tab.locator('.sn-sidebar button', { hasText: `Apri comunque ${lungo}` })).toBeVisible();
  expect(await rigaIntera(tab)).toMatchObject({ testo: expect.stringContaining(`${lungo} è fra i siti bloccati`), tagliata: false, diarioDiLato: false });
  await tab.screenshot({ path: 'tests/.shots/590-assistente-riga-intera.png' });
});
