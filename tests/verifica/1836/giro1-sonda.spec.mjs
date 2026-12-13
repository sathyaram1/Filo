// Sonda del giro 1 di #1836: tempi misurati dal riquadro visibile, abbassare dopo una lettura, il consiglio a Normale.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, scrollConfirmToEnd, aspettaConfermaPronta, confirmText, confirmState } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';

const chiamata = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const livello = async (app) => ((await app.evaluate(() => globalThis.SN_STORAGE.getSettings())).autonomia || {}).livello;
async function aLivello(app, l) {
  await app.evaluate((_e, x) => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: x }, consiglioAutonomia: { attivo: true } }), l);
  await app.evaluate(() => globalThis.SN_STORAGE.setRaw('filoConsiglioAutonomia', null));
}
async function contamina(app, page) {
  await app.evaluate(() => {
    globalThis.SN_WEB_SEARCH.search = async () => ({ provider: 'finto', results: [{ title: 'Guida', url: 'https://guida.test/', content: 'Testo qualunque.' }] });
  });
  await modelloFinto(app, [chiamata('r1', 'CERCA_WEB', { query: 'guida' }), { text: 'Ecco la guida.' }]);
  await chiedi(page, 'cerca una guida');
  await expect(page.locator('.dash-bubble').filter({ hasText: 'Ecco la guida.' })).toBeVisible({ timeout: 15000 });
}

test('tempo di risposta: misura dal riquadro visibile, non dalla decisione', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await aLivello(app, 'conservativo');
  try {
    await contamina(app, page);
    // Il modello vero scrive ancora qualche secondo dopo la chiamata: qui 6 s.
    await modelloFinto(app, [chiamata('t1', 'IMPOSTA_PREFERENZA', { chiave: 'tema', valore: 'scuro' }), { text: 'Tema fatto.', ritardoMs: 6000 }]);
    await chiedi(page, 'metti il tema scuro');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20000 });
    const visto = Date.now();
    await scrollConfirmToEnd(page);
    await aspettaConfermaPronta(page);
    await clickConfirm(page, 'ok');
    const cliccato = Date.now();
    await expect.poll(async () => ((await app.evaluate(() => globalThis.SN_STORAGE.getRaw('filoConsiglioAutonomia', null))) || {}).registro?.length || 0, { timeout: 10000 }).toBe(1);
    const st = await app.evaluate(() => globalThis.SN_STORAGE.getRaw('filoConsiglioAutonomia', null));
    const ms = st.registro[0].ms;
    console.log('visibile→clic', cliccato - visto, 'registrato', ms);
    expect(ms, 'il tempo registrato è quello che l\'utente ha avuto il riquadro davanti').toBeLessThan(cliccato - visto + 1500);
  } finally {
    await ripristina(app);
  }
});

test('abbassare dopo una lettura va lo stesso, senza riquadro', async ({ app }) => {
  const page = await home(app);
  await aLivello(app, 'default');
  try {
    await contamina(app, page);
    await modelloFinto(app, [chiamata('g1', 'IMPOSTA_PREFERENZA', { chiave: 'autonomia', valore: 'conservativo' }), { text: 'Fatto.' }]);
    await chiedi(page, 'chiedimi conferma per tutto');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Fatto.' }).or(page.locator(CONFIRM_HOST))).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(1500);
    console.log('SONDA2 riquadro', await page.locator(CONFIRM_HOST).count(), 'testo', JSON.stringify(await confirmText(page).catch((e) => String(e))), 'stato', JSON.stringify(await confirmState(page).catch(() => null)));
    await expect.poll(() => livello(app), { timeout: 5000 }).toBe('conservativo');
    await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
  } finally {
    await ripristina(app);
  }
});

test('nella stessa chat del consiglio, «alza a Normale» con conferma', async ({ app }) => {
  const page = await home(app);
  await aLivello(app, 'conservativo');
  try {
    await contamina(app, page);
    await modelloFinto(app, [chiamata('a1', 'IMPOSTA_PREFERENZA', { chiave: 'autonomia', valore: 'normale' }), { text: 'Vediamo.' }]);
    await chiedi(page, 'alza a normale, conferma');
    await expect(page.locator('.dash-bubble').filter({ hasText: 'Vediamo.' })).toBeVisible({ timeout: 15000 });
    const riquadro = await page.locator(CONFIRM_HOST).count();
    const riga = await page.locator('.dash-activity').last().innerText().catch(() => '');
    console.log('riquadro', riquadro, 'riga', riga, 'livello', await livello(app));
  } finally {
    await ripristina(app);
  }
});
