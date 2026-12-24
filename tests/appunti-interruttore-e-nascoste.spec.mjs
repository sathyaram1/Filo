// #1257 — la cronologia degli appunti si spegne dalla Sicurezza e si gestisce chiedendo a Filo: togliere nasconde
// (si rimette dalla pagina o a parole), «per sempre» vuole la parola «conferma». Ogni prova guarda quello che
// l'utente vede e quello che resta su disco.

import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState, fillConfirmInput, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SEC = 'filo://security/security.html';
const PAGINA = '<!doctype html><body style="padding:40px"><p id="uno">primocopiato</p><p id="due">secondocopiato</p>'
  + '<textarea id="ta" rows="4" cols="40"></textarea></body>';

const suDisco = (app) => app.evaluate(async () => (await process.mainModule.require('./services/cronologiaAppunti').leggi())
  .map((v) => ({ text: v.text, nascosta: !!v.nascosta })));
const testi = async (app) => (await suDisco(app)).map((v) => v.text);
const semina = (app, voci) => app.evaluate(async (_e, l) => {
  for (const text of l) {
    await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text } }, { url: 'filo://security/security.html' });
    await new Promise((r) => setTimeout(r, 3));
  }
}, voci);
const dallaSicurezza = (app, tipo) => app.evaluate((_e, t) => globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG[t] }, { url: 'filo://security/security.html' }), tipo);
const scrittaDagliAppunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());

async function copiaDalMenu(page, id) {
  await page.locator(id).dblclick();
  await page.locator(id).click({ button: 'right' });
  await menuDi(page).icona('copy').first().click();
}
async function incollaDalMenu(page) {
  await page.locator('#ta').fill('');
  await page.locator('#ta').click({ button: 'right' });
  await menuDi(page).incolla.click();
}

async function homeDi(app) {
  let p;
  await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://newtab') && !w.url().includes('incognito')); return !!p; }, { timeout: 10_000 }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return p;
}
const configura = (app, tema = 'light') => app.evaluate(async (_e, theme) => {
  const C = globalThis.SN_CONST;
  await globalThis.SN_STORAGE.updateSettings({
    useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
    models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry, theme,
  });
}, tema);

// Il modello finto chiama un'azione al primo giro e poi risponde; tiene ogni esito che gli arriva.
async function filoFa(app, name, args, text) {
  await app.evaluate(async (_e, { name: n, args: a, text: t }) => {
    globalThis.__app_orig = globalThis.__app_orig || globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.__app_letto = [];
    let giro = 0;
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta, onToolCall }) => {
      giro += 1;
      globalThis.__app_letto = messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '')));
      const toolCalls = giro === 1 ? [{ id: `a${Date.now()}`, name: n, arguments: JSON.stringify(a) }] : [];
      for (const c of toolCalls) onToolCall?.({ id: c.id, name: c.name });
      if (giro > 1) onDelta?.(t);
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: giro > 1 ? t : '', toolCalls, reasoningDetails: [], finishReason: toolCalls.length ? 'tool_calls' : 'stop' };
    };
  }, { name, args, text });
}
const ripristina = (app) => app.evaluate(() => { if (globalThis.__app_orig) globalThis.SN_PROVIDERS.streamCompleteWithFallback = globalThis.__app_orig; });
async function scrivi(chat, testo) {
  await chat.bringToFront();
  await chat.locator('#input').fill(testo);
  await chat.locator('#sendBtn').click();
}

test('interruttore spento: né Copia né Incolla aggiungono voci, e quelle di prima restano; riacceso, una copia nuova compare', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  testServer.setHtml(PAGINA);
  await semina(app, ['di prima']);
  const sec = await openTab(SEC);
  await expect(sec.locator('#sec-clip-list')).toContainText('di prima', { timeout: 10_000 });
  await expect(sec.locator('#sec-clip-tieni'), 'acceso di serie').toBeChecked();
  await sec.locator('#sec-clip-tieni').click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cronologiaAppunti)).toBe(false);

  const page = await openTab(testServer.url);
  await copiaDalMenu(page, '#uno');
  await expect.poll(() => scrittaDagliAppunti(app), { message: 'la copia deve riuscire lo stesso' }).toBe('primocopiato');
  await incollaDalMenu(page);
  await expect(page.locator('#ta')).toHaveValue('primocopiato');
  await page.waitForTimeout(800);
  expect(await testi(app)).toEqual(['di prima']);

  await dallaSicurezza(app, 'GET_CLIPBOARD_HISTORY');
  await sec.bringToFront();
  await expect(sec.locator('#sec-clip-list .sn-clip-item')).toHaveCount(1);
  await sec.locator('#sec-clip-tieni').click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cronologiaAppunti)).toBe(true);
  await page.bringToFront();
  await copiaDalMenu(page, '#due');
  await expect.poll(() => testi(app)).toEqual(['secondocopiato', 'di prima']);
  await expect(sec.locator('#sec-clip-list')).toContainText('secondocopiato');
});

test('«togli dagli appunti la password che ho copiato»: sparisce senza conferma, dalla Sicurezza si rivede e si rimette', async ({ app, openTab, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  await semina(app, ['Kx82mPq!vZ', 'la lista della spesa']);
  const chat = await homeDi(app);
  const sec = await openTab(SEC);
  const righe = sec.locator('#sec-clip-list .sn-clip-item');
  await expect(righe).toHaveCount(2, { timeout: 10_000 });
  await expect(sec.locator('#sec-clip-hidden-btn')).toBeHidden();

  await filoFa(app, 'TOGLI_APPUNTI', { tipo: 'password' }, 'Fatto, non la vedi più.');
  await scrivi(chat, 'togli dagli appunti la password che ho copiato');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Fatto, non la vedi più.' })).toBeVisible({ timeout: 15_000 });
  await expect(chat.locator(CONFIRM_HOST)).toHaveCount(0);
  expect(await suDisco(app)).toEqual([{ text: 'la lista della spesa', nascosta: false }, { text: 'Kx82mPq!vZ', nascosta: true }]);
  const letto = (await app.evaluate(() => globalThis.__app_letto)).join('\n');
  expect(letto, 'il modello ha letto il contenuto di una voce').not.toContain('Kx82mPq!vZ');
  await chat.screenshot({ path: 'tests/.shots/appunti-chat-nascosta.png' });

  // Dalla pagina: si rivede, si rimette.
  await sec.bringToFront();
  await expect(righe).toHaveCount(1);
  const occhio = sec.locator('#sec-clip-hidden-btn');
  await expect(occhio).toContainText('1');
  await sec.locator('#sec-clipboard').scrollIntoViewIfNeeded();
  await sec.screenshot({ path: 'tests/.shots/appunti-sicurezza-una-nascosta.png' });
  await occhio.click();
  await expect(righe).toHaveCount(2);
  await sec.screenshot({ path: 'tests/.shots/appunti-sicurezza-nascoste-in-vista.png' });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await expect.poll(() => sec.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toMatch(/25\d, 25\d/);
  await sec.waitForTimeout(400);
  await sec.screenshot({ path: 'tests/.shots/appunti-sicurezza-nascoste-scuro.png' });
  await righe.nth(1).locator('.sn-clip-rimetti').click();
  await expect.poll(async () => (await suDisco(app)).some((v) => v.nascosta)).toBe(false);
  await expect(occhio).toBeHidden();

  // A parole, andata e ritorno.
  await filoFa(app, 'TOGLI_APPUNTI', { tipo: 'password' }, 'Nascosta di nuovo.');
  await scrivi(chat, 'toglila ancora');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Nascosta di nuovo.' })).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await suDisco(app)).filter((v) => v.nascosta).length).toBe(1);
  await filoFa(app, 'RIMETTI_APPUNTI', {}, 'Rimessa al suo posto.');
  await scrivi(chat, 'no, rimettila');
  await expect(chat.locator('.dash-bubble-filo', { hasText: 'Rimessa al suo posto.' })).toBeVisible({ timeout: 15_000 });
  expect((await suDisco(app)).some((v) => v.nascosta)).toBe(false);
  await ripristina(app);
});

test('«svuota per sempre la cronologia degli appunti» vuole la parola «conferma»; una copia fatta intanto resta', async ({ app, openTab, shell }) => {
  test.setTimeout(120_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  await semina(app, ['uno', 'due']);
  const chat = await homeDi(app);
  await filoFa(app, 'TOGLI_APPUNTI', { tutto: true, per_sempre: true }, 'Ti chiedo conferma.');
  await scrivi(chat, 'svuota per sempre la cronologia degli appunti');
  const bottone = chat.locator('.dash-action-btn-primary').last();
  await expect(bottone).toBeVisible({ timeout: 20_000 });
  if (!(await chat.locator(CONFIRM_HOST).count())) await bottone.click();
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const s = await confirmState(chat);
  expect(s.hasInput, 'svuotare per sempre vuole la parola, non un OK').toBe(true);
  expect(s.text).toContain('Svuotare per sempre la cronologia degli appunti: 2 voci');
  await chat.screenshot({ path: 'tests/.shots/appunti-chat-svuota.png' });
  expect((await testi(app)).sort()).toEqual(['due', 'uno']);

  // Il riquadro diceva due voci: quella copiata mentre era aperto non se ne va.
  await semina(app, ['arrivata dopo']);
  await fillConfirmInput(chat, 'conferma');
  await scrollConfirmToEnd(chat);
  await clickConfirm(chat, 'danger');
  await expect.poll(() => testi(app), { timeout: 10_000 }).toEqual(['arrivata dopo']);
  const sec = await openTab(SEC);
  await expect(sec.locator('#sec-clip-list .sn-clip-item')).toHaveCount(1, { timeout: 10_000 });
  await ripristina(app);
});

test('spegnere la cronologia si può chiedere a Filo, e la pagina già aperta segue', async ({ app, openTab, shell }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  await configura(app);
  const chat = await homeDi(app);
  const sec = await openTab(SEC);
  await expect(sec.locator('#sec-clip-tieni')).toBeChecked({ timeout: 10_000 });
  await filoFa(app, 'IMPOSTA_PREFERENZA', { chiave: 'cronologia_appunti', valore: false }, 'Fatto.');
  await scrivi(chat, 'non tenere più la cronologia degli appunti');
  await expect(chat.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await scrollConfirmToEnd(chat);
  const s = await confirmState(chat);
  if (s.hasInput) await fillConfirmInput(chat, 'conferma');
  await clickConfirm(chat, s.hasInput ? 'danger' : 'ok');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cronologiaAppunti)).toBe(false);
  await sec.bringToFront();
  await expect(sec.locator('#sec-clip-tieni')).not.toBeChecked({ timeout: 5_000 });
  await expect(sec.locator('#sec-clip-empty')).toBeVisible();
  await ripristina(app);
});
