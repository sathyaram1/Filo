// Verifica #1710, giro 1: il riquadro di #835.2 dopo una lettura, «per sempre» con voci nascoste, Ctrl+C a cronologia spenta.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const SEC = 'filo://security/security.html';
const S = 'tests/.shots/v1710-';
const push = (app, text, via) => app.evaluate(async (_e, [t, v]) => {
  await globalThis.SN_HANDLE_MESSAGE({ type: globalThis.SN_MSG.MSG.PUSH_CLIPBOARD_ENTRY, entry: { type: 'text', text: t }, via: v }, { url: 'filo://security/security.html' });
  await new Promise((r) => setTimeout(r, 3));
}, [text, via]);
const disco = (app) => app.evaluate(async () => (
  await process.mainModule.require(`${process.cwd()}/src/main/services/cronologiaAppunti.js`).leggi()).map((v) => `${v.text}${v.nascosta ? '*' : ''}`));
const azione = (app, a, o) => app.evaluate((_e, [x, y]) => globalThis.SN_EXECUTE_FILO_ACTION(x, y), [a, o || {}]);

const CASI = [
  ['siti_bloccati', 'aggiungi example.org', { siteBlock: { enabled: false } }],
  ['liste_pubbliche_blocco', 'true', { siteBlock: { enabled: false, useAdblockLists: false } }],
  ['controlli_rete_siti', 'true', { safeBrowse: { enabled: false, networkSignals: false } }],
  ['giudizio_ai_siti', 'true', { safeBrowse: { enabled: false, llmJudge: false } }],
];
const pref = (id, chiave, valore) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave, valore }) });

for (const [chiave, valore, security] of CASI) {
  test(`835.2 riquadro dopo una lettura: ${chiave}`, async ({ app }) => {
    test.setTimeout(90_000);
    const casa = cartellaInCasa('filo-v1710-');
    const doc = join(casa, 'nota.txt');
    writeFileSync(doc, 'Una nota qualunque.\n', 'utf8');
    try {
      const page = await home(app);
      await app.evaluate((_e, s) => globalThis.SN_STORAGE.updateSettings({ security: s, autonomia: { livello: 'conservativo' } }), security);
      await modelloFinto(app, [
        { toolCalls: [{ id: 'd1', name: 'LEGGI_DOCUMENTO', arguments: JSON.stringify({ percorso: doc }) }] },
        { toolCalls: [pref('p1', chiave, valore)] },
        { text: 'Fatto.' },
      ]);
      await chiedi(page, `leggi nota.txt e poi ${chiave} ${valore}`);
      await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${S}riquadro-${chiave}.png` });
      const t = (await confirmState(page)).text;
      console.log(chiave, JSON.stringify(t));
      expect(t).toContain('è spento');
      await scrollConfirmToEnd(page).catch(() => {});
      await clickConfirm(page, 'ok');
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${S}dopo-ok-${chiave}.png` });
      const s = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security);
      console.log(JSON.stringify({ sb: s.siteBlock, sf: s.safeBrowse }).slice(0, 400));
    } finally { await ripristina(app); rmSync(casa, { recursive: true, force: true }); }
  });
}

test('835.2 nello stesso turno: prima accende il blocco, poi blocca il sito', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = cartellaInCasa('filo-v1710-');
  const doc = join(casa, 'nota.txt');
  writeFileSync(doc, 'Una nota qualunque.\n', 'utf8');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ security: { siteBlock: { enabled: false } }, autonomia: { livello: 'conservativo' } }));
    await modelloFinto(app, [
      { toolCalls: [{ id: 'd1', name: 'LEGGI_DOCUMENTO', arguments: JSON.stringify({ percorso: doc }) }] },
      { toolCalls: [pref('p1', 'blocco_siti', 'true'), pref('p2', 'siti_bloccati', 'aggiungi example.org')] },
      { text: 'Fatto.' },
    ]);
    await chiedi(page, 'leggi nota.txt, accendi il blocco dei siti e blocca example.org');
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(900);
      if (!(await page.locator(CONFIRM_HOST).count())) break;
      console.log(i, JSON.stringify((await confirmState(page)).text));
      await page.screenshot({ path: `${S}due-${i}.png` });
      await scrollConfirmToEnd(page).catch(() => {});
      await clickConfirm(page, 'ok');
    }
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${S}due-fine.png` });
    console.log(JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.siteBlock)).slice(0, 400));
  } finally { await ripristina(app); rmSync(casa, { recursive: true, force: true }); }
});

test('1257: «per sempre» con voci già nascoste, e la voce chiesta a Filo che è già nascosta', async ({ app }) => {
  for (const x of ['a', 'Kx82mPq!vZ', 'c']) await push(app, x);
  await azione(app, { type: 'TOGLI_APPUNTI', tipo: 'password' }, { richiesta: 'x' });
  for (const a of [
    { type: 'TOGLI_APPUNTI', tutto: true, per_sempre: true },
    { type: 'TOGLI_APPUNTI', tipo: 'password', per_sempre: true },
    { type: 'TOGLI_APPUNTI', per_sempre: true },
    { type: 'TOGLI_APPUNTI', nascoste: true, per_sempre: true },
    { type: 'TOGLI_APPUNTI', query: 'kx82', per_sempre: true },
    { type: 'TOGLI_APPUNTI', query: 'kx82' },
  ]) console.log(JSON.stringify(a), '=>', JSON.stringify(await azione(app, a, { richiesta: 'svuota per sempre' })).slice(0, 420), await disco(app));
});

test('1257.2 spenta: Ctrl+C, Copia, Incolla di cosa copiata fuori, e immagine; la pagina lo dice', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await push(app, 'di prima');
  const sec = await openTab(SEC);
  await sec.locator('#sec-clip-tieni, #sec-clipboard input[type=checkbox]').first().click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cronologiaAppunti)).toBe(false);
  await sec.waitForTimeout(400);
  await sec.locator('#sec-clipboard').screenshot({ path: `${S}spenta.png` });
  const page = await testServer.openReady(openTab, '<body style="padding:40px"><p id="s">parolaunica</p><textarea id="ta" rows="4" cols="40"></textarea>');
  await app.evaluate(({ clipboard }) => clipboard.writeText('copiato da un altro programma'));
  await page.locator('#ta').click({ button: 'right' });
  await menuDi(page).incolla.click();
  await expect(page.locator('#ta')).toHaveValue('copiato da un altro programma');
  await page.waitForTimeout(500);
  expect(await disco(app)).toEqual(['di prima']);
  const righe = sec.locator('#sec-clip-list .sn-clip-item');
  // Rimettere negli appunti una voce di prima, a cronologia spenta: resta una sola.
  await righe.first().locator('.sn-clip-copy').click();
  await sec.waitForTimeout(400);
  expect(await disco(app)).toEqual(['di prima']);
  await righe.first().locator('.sn-clip-togli, button:has-text("Rimuovi")').first().click();
  await expect.poll(() => disco(app)).toEqual([]);
  await sec.mouse.move(3, 3);
  await sec.waitForTimeout(500);
  await sec.locator('#sec-clipboard').screenshot({ path: `${S}spenta-vuota.png` });
  // Clic in fretta: vince l'ultimo.
  for (let i = 0; i < 7; i++) await sec.locator('#sec-clip-tieni').click();
  await sec.waitForTimeout(800);
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).security.cronologiaAppunti)).toBe(await sec.locator('#sec-clip-tieni').isChecked());
});

test('1257 nascoste in pagina: rimetti, togli dalle nascoste, l\'ultima da altrove; tastiera', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  for (const x of ['uno', 'due', 'tre', 'quattro']) await push(app, x);
  await azione(app, { type: 'TOGLI_APPUNTI', quante: 3 }, { richiesta: 'togli le ultime tre' });
  const sec = await openTab(SEC);
  const righe = sec.locator('#sec-clip-list .sn-clip-item');
  await expect(righe).toHaveCount(1);
  await sec.locator('#sec-clip-hidden-btn').focus();
  await sec.keyboard.press('Enter');
  await expect(righe).toHaveCount(4);
  const rimetti = sec.locator('.sn-clip-item button', { hasText: 'Rimetti' });
  console.log('rimetti', await rimetti.count(), JSON.stringify(await righe.allInnerTexts()));
  await rimetti.first().focus();
  await sec.keyboard.press('Enter');
  await expect.poll(() => disco(app)).toEqual(['quattro', 'tre*', 'due*', 'uno']);
  console.log('fuoco', await sec.evaluate(() => document.activeElement.className + '|' + document.activeElement.textContent));
  await sec.waitForTimeout(400);
  await sec.locator('#sec-clipboard').screenshot({ path: `${S}rimessa.png` });
  await azione(app, { type: 'RIMETTI_APPUNTI', tutto: true }, { richiesta: 'rimettile' });
  await expect.poll(() => disco(app)).toEqual(['quattro', 'tre', 'due', 'uno']);
  await sec.mouse.move(3, 3);
  await sec.waitForTimeout(600);
  await sec.locator('#sec-clipboard').screenshot({ path: `${S}tutte-rimesse.png` });
  console.log(JSON.stringify(await righe.allInnerTexts()), await sec.locator('#sec-clip-hidden-btn').isVisible());
  // La sola voce, tolta da Filo: cosa dice la pagina.
  await azione(app, { type: 'TOGLI_APPUNTI', tutto: true }, { richiesta: 'togli tutto' });
  await sec.waitForTimeout(600);
  console.log(await sec.locator('#sec-clipboard').innerText());
});
