// Verifica #1710, giro 1: esplorazione dal lato dell'utente (si cancella se non tiene un rilievo).
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SEC = 'filo://security/security.html';
const S = 'tests/.shots/v1710-';
const push = (app, text, via) => app.evaluate(async (_e, [t, v]) => {
  await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text: t }, via: v }, { url: 'filo://security/security.html' });
  await new Promise((r) => setTimeout(r, 3));
}, [text, via]);
const disco = (app) => app.evaluate(async () => (
  await process.mainModule.require(`${process.cwd()}/src/main/services/cronologiaAppunti.js`).leggi()).map((v) => `${v.text}${v.nascosta ? '*' : ''}`));
const azione = (app, a, o) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, o || {}]);

test('872.3 pagina e chat: stessa frase, e succede quello che dice', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await app.evaluate(async () => {
    const ora = new Date().toISOString();
    await globalThis.SN_ARCHIVED_TABS.archive({ url: 'https://oggi.test/a', title: 'Chiusa oggi', openedAt: ora, closedAt: ora });
    await globalThis.SN_FILO_CHATS.append('chat-resta', { role: 'user', text: 'una chat' });
  });
  const sec = await openTab(SEC);
  for (const id of ['ora', 'oggi', 'tutto']) {
    await sec.locator(`#sec-visite-${id}`).click();
    await expect(sec.locator(CONFIRM_HOST)).toBeVisible();
    const t = await confirmText(sec);
    console.log(id, JSON.stringify(t));
    if (id === 'oggi') await sec.screenshot({ path: `${S}cancella-oggi.png` });
    const dellaChat = await azione(app, { type: 'CANCELLA_PAGINE', periodo: { ora: 'ultima_ora', oggi: 'oggi', tutto: 'tutto' }[id] }, { richiesta: 'cancella la cronologia' });
    console.log('chat:', JSON.stringify(dellaChat.describe));
    expect(t).toContain(dellaChat.describe);
    await clickConfirm(sec, 'cancel');
    await expect(sec.locator(CONFIRM_HOST)).toHaveCount(0);
  }
  await sec.locator('#sec-visite-oggi').click();
  await clickConfirm(sec, 'ok');
  await expect(sec.locator('#sec-visite-hint')).toContainText('Cancellate');
  console.log(await sec.locator('#sec-visite-hint').textContent());
  expect(await app.evaluate(async () => (await globalThis.SN_ARCHIVED_TABS.list()).length)).toBe(0);
  expect(await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.get('chat-resta'))?.messages.length)).toBe(1);
});

const CASI = [
  ['siti_bloccati', 'aggiungi example.org', { siteBlock: { enabled: false } }],
  ['liste_pubbliche_blocco', 'true', { siteBlock: { enabled: false, useAdblockLists: false } }],
  ['controlli_rete_siti', 'true', { safeBrowse: { enabled: false, networkSignals: false } }],
  ['giudizio_ai_siti', 'true', { safeBrowse: { enabled: false, llmJudge: false } }],
];
for (const livello of ['conservativo', 'default']) {
  test(`835.2 ${livello}: l'avviso nel riquadro o nell'esito`, async ({ app }) => {
    test.setTimeout(180_000);
    const page = await home(app);
    for (const [chiave, valore, security] of CASI) {
      await app.evaluate((_e, [s, l]) => globalThis.SN_STORAGE.updateSettings({ security: s, autonomia: { livello: l } }), [security, livello]);
      await modelloFinto(app, [{ toolCalls: [{ id: `a-${chiave}`, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave, valore }) }] }, { text: `RISPOSTA ${chiave}` }]);
      await chiedi(page, `prova ${chiave}`);
      await expect(page.locator('.dash-bubble-filo', { hasText: `RISPOSTA ${chiave}` })).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(700);
      const bottone = page.locator('.dash-action-btn-primary').last();
      if (!(await page.locator(CONFIRM_HOST).count()) && await bottone.count()) await bottone.click();
      const aperto = await page.locator(CONFIRM_HOST).count();
      console.log(livello, chiave, 'riquadro:', aperto ? JSON.stringify((await confirmState(page)).text) : 'nessuno');
      if (aperto) {
        if (chiave === 'siti_bloccati') await page.screenshot({ path: `${S}riquadro-${livello}.png` });
        expect((await confirmState(page)).text).toContain('è spento');
        await scrollConfirmToEnd(page).catch(() => {});
        await clickConfirm(page, 'ok');
        await page.waitForTimeout(700);
      } else {
        const letto = await app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls.at(-1)));
        expect(letto).toContain('è spento');
      }
      await ripristina(app);
    }
    await page.screenshot({ path: `${S}chat-${livello}.png` });
    const s = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security);
    expect(s.siteBlock.blacklist).toContain('example.org');
    expect(s.siteBlock.useAdblockLists && s.safeBrowse.networkSignals && s.safeBrowse.llmJudge).toBe(true);
  });
}

test('1257.3/4 lista ferma: svuotata e nascosta da altrove, col puntatore sopra', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  for (let i = 9; i >= 0; i--) await push(app, `voce-${i}`);
  const sec = await openTab(SEC);
  const righe = sec.locator('#sec-clip-list .sn-clip-item');
  await expect(righe).toHaveCount(10);
  await righe.nth(4).scrollIntoViewIfNeeded();
  await righe.nth(4).locator('.sn-clip-copy').hover();
  const misura = () => sec.evaluate(() => ({
    lista: document.querySelector('#sec-clip-list').offsetHeight, doc: document.documentElement.scrollHeight, y: scrollY,
    r4: document.querySelectorAll('.sn-clip-item')[4]?.getBoundingClientRect().top,
  }));
  const prima = await misura();
  // Filo ne nasconde una.
  await azione(app, { type: 'TOGLI_APPUNTI', query: 'voce-4' }, { richiesta: 'togli voce-4' });
  await expect(righe.nth(4)).toHaveClass(/sn-clip-gone/);
  console.log('nascosta:', await righe.nth(4).innerText(), await righe.nth(4).locator('.sn-clip-copy').getAttribute('title'));
  expect(await misura()).toEqual(prima);
  // Il menu «Incolla» di un'altra scheda svuota tutto.
  await app.evaluate(() => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.CLEAR_CLIPBOARD_HISTORY }, { url: 'filo://editor/editor.html' }));
  await expect(sec.locator('.sn-clip-gone')).toHaveCount(10);
  await sec.waitForTimeout(300);
  console.log(prima, await misura());
  await sec.screenshot({ path: `${S}barrate.png` });
  expect(await misura()).toEqual(prima);
  for (const t of await sec.locator('.sn-clip-copy').evaluateAll((l) => l.map((b) => `${b.title}|${b.disabled}`))) expect(t).not.toContain('Rimetti');
  // Il suggerimento vero, al passaggio.
  await righe.nth(5).locator('.sn-clip-copy').hover();
  await sec.waitForTimeout(1200);
  await sec.screenshot({ path: `${S}barrate-hover.png` });
  await sec.mouse.move(3, 3);
  await expect(righe).toHaveCount(0);
  await sec.waitForTimeout(400);
  await sec.screenshot({ path: `${S}vuota-con-nascosta.png` });
  console.log(await disco(app));
});

test('1257 nascosta: Incolla non la riporta in vista, una copia nuova sì; e la pagina la rimuove davvero', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, '<body style="padding:40px"><p><span id="s">Kx82mPqvZ</span></p><textarea id="ta" rows="4" cols="40"></textarea>');
  const copia = async () => {
    await page.locator('#s').dblclick(); await page.locator('#s').click({ button: 'right' }); await menuDi(page).icona('copy').first().click();
  };
  await push(app, 'altro');
  await copia();
  await expect.poll(() => disco(app)).toEqual(['Kx82mPqvZ', 'altro']);
  const r = await azione(app, { type: 'TOGLI_APPUNTI', tipo: 'password' }, { richiesta: 'togli la password' });
  console.log(JSON.stringify(r));
  await expect.poll(() => disco(app)).toEqual(['Kx82mPqvZ*', 'altro']);
  await page.locator('#ta').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await expect(page.locator('#ta')).toHaveValue('Kx82mPqvZ');
  await page.waitForTimeout(700);
  expect(await disco(app)).toEqual(['Kx82mPqvZ*', 'altro']);
  // Copiata di nuovo dall'utente: torna in vista, una volta sola.
  await copia();
  await expect.poll(() => disco(app)).toEqual(['Kx82mPqvZ', 'altro']);
  await azione(app, { type: 'TOGLI_APPUNTI', tipo: 'password' }, { richiesta: 'togli la password' });
  const sec = await openTab(SEC);
  await sec.locator('#sec-clip-hidden-btn').click();
  await sec.locator('.sn-clip-hidden-item .sn-clip-togli').click();
  await expect.poll(() => disco(app)).toEqual(['altro']);
  await sec.waitForTimeout(500);
  await sec.screenshot({ path: `${S}dopo-rimuovi-nascosta.png` });
});

test('1257 per sempre: senza parole dell\'utente non parte; con «conferma» resta la copia arrivata dopo', async ({ app }) => {
  for (const x of ['a', 'b', 'c']) await push(app, x);
  for (const [a, o] of [
    [{ type: 'TOGLI_APPUNTI', tutto: true, per_sempre: true }, { richiesta: 'svuota per sempre la cronologia degli appunti' }],
    [{ type: 'TOGLI_APPUNTI', tutto: true, per_sempre: 'true' }, { richiesta: 'togli gli appunti' }],
    [{ type: 'TOGLI_APPUNTI', tutto: 'sì' }, { richiesta: 'togli tutto' }],
    [{ type: 'RIMETTI_APPUNTI', quante: 2 }, {}],
    [{ type: 'TOGLI_APPUNTI', query: '   ' }, {}],
    [{ type: 'TOGLI_APPUNTI', query: '<b>x</b>'.repeat(500) }, {}],
    [{ type: 'TOGLI_APPUNTI', quante: -3 }, {}],
    [{ type: 'TOGLI_APPUNTI', quante: 9999 }, {}],
    [{ type: 'RIMETTI_APPUNTI' }, {}],
  ]) {
    const r = await azione(app, a, o);
    console.log(JSON.stringify(a).slice(0, 90), '=>', JSON.stringify(r).slice(0, 500), await disco(app));
  }
});

test('aspetto: sezione appunti, chiaro e scuro, stretta', async ({ app, openTab }) => {
  for (const x of ['una cosa', 'https://example.org/x', 'Kx82mPq!vZ', 'testo '.repeat(60)]) await push(app, x);
  await azione(app, { type: 'TOGLI_APPUNTI', tipo: 'password' }, { richiesta: 'x' });
  const sec = await openTab(SEC);
  for (const tema of ['light', 'dark']) {
    await app.evaluate((_e, t) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: t } }, { url: 'filo://security/security.html' }), tema);
    await sec.waitForTimeout(500);
    await sec.locator('#sec-clipboard').scrollIntoViewIfNeeded();
    await sec.locator('#sec-clipboard').screenshot({ path: `${S}sezione-${tema}.png` });
  }
  await sec.locator('#sec-clip-hidden-btn').click();
  await sec.locator('#sec-clipboard').screenshot({ path: `${S}sezione-dark-nascoste.png` });
  await sec.locator('#sec-clip-clear').click();
  console.log(await confirmText(sec));
  await sec.screenshot({ path: `${S}svuota-conferma.png` });
  await clickConfirm(sec, 'cancel');
  await sec.locator('#sec-clip-hidden-btn').click();
  await sec.locator('#sec-clip-search').fill('una');
  await sec.locator('#sec-clip-clear').click();
  console.log(await confirmText(sec));
  await clickConfirm(sec, 'cancel');
  await sec.locator('#sec-clip-search').fill('Kx82');
  await sec.waitForTimeout(200);
  await sec.locator('#sec-clipboard').screenshot({ path: `${S}sezione-cerca-nascosta.png` });
});
