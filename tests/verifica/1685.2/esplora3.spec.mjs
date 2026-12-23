import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const righe = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((r) => r.trim()).length : 0);
const chatCon = (app, testo) => app.evaluate((_e, t) => globalThis.SN_FILO_CHATS.list().then((l) => l.find((c) => !c.app && c.messages.some((m) => m.text === t)) || null), testo);
const cmd = (id, comando, cosa) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione: cosa }) });
const FEEDBACK = { id: 'f1', name: 'INVIA_FEEDBACK', arguments: '{"testo":"Il timer non suona.","titolo":"Timer muto"}' };
const bottoneDi = (page) => page.locator('.dash-bubble-filo .dash-action-btn-primary');
async function si(page) {
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  const { hasInput } = await confirmState(page);
  if (hasInput) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, hasInput ? 'danger' : 'ok');
}
async function prepara(app, shell, giri) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const a = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, giri);
  return a;
}

test('ext1 la risposta scritta in B dopo un OK compare in A quando ci si torna', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('es-');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [cmd('c1', `echo riga >> "${join(dir, 'x')}"`, 'Accodo')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' }]);
    await chiedi(a, 'accoda la riga');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const b = await openTab('filo://newtab/');
    await expect(bottoneDi(b)).toHaveCount(1, { timeout: 10_000 });
    await bottoneDi(b).click();
    await si(b);
    await expect(b.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' })).toBeVisible({ timeout: 10_000 });
    await b.waitForTimeout(1500);
    await shell.locator('.tab').first().click();
    await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' })).toBeVisible({ timeout: 8_000 });
    await a.waitForTimeout(1000);
    await expect(a.locator('.dash-bubble')).toHaveCount(3);
  } finally { await ripristina(app); togliCartella(dir); }
});

test('ext2 un messaggio scritto in B compare in A quando ci si torna', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const a = await prepara(app, shell, [{ text: 'Uno.' }, { text: 'Due.' }]);
  await chiedi(a, 'prima');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Uno.' })).toBeVisible({ timeout: 10_000 });
  const b = await openTab('filo://newtab/');
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Uno.' })).toBeVisible({ timeout: 10_000 });
  await chiedi(b, 'seconda');
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Due.' })).toBeVisible({ timeout: 10_000 });
  await b.waitForTimeout(1500);
  await shell.locator('.tab').first().click();
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Due.' })).toBeVisible({ timeout: 8_000 });
  await ripristina(app);
});

test('ext3 la ricevuta della segnalazione inviata non resta «Inviare…:»', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const a = await prepara(app, shell, [{ text: 'La preparo.', toolCalls: [FEEDBACK] }, { text: 'Guarda.' }, { text: 'Inviata.' }]);
  await app.evaluate(() => { globalThis.SN_FEEDBACK.submit = async () => ({ id: 'fb-1', seq: 1 }); });
  await chiedi(a, 'segnala che il timer non suona');
  await expect(a.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await si(a);
  await expect(bottoneDi(a)).toHaveText(/^✓/, { timeout: 8_000 });
  await a.screenshot({ path: 'tests/.shots/ext3.png' });
  expect(await bottoneDi(a).innerText()).not.toMatch(/Inviare/);
  await ripristina(app);
});

for (const ricarica of [false, true]) {
  test(`sn ${ricarica ? 'ricaricata' : 'in diretta'}: il primo sì, il secondo no: Filo riprende`, async ({ app, shell }) => {
    test.setTimeout(90_000);
    const dir = cartellaTemporanea('es-');
    const f = join(dir, 'x');
    try {
      const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [cmd('c1', `echo uno >> "${f}"`, 'Accodo uno'), cmd('c2', `echo due >> "${f}"`, 'Accodo due')] }, { text: 'Aspetto il tuo OK.' }, { text: 'R1.' }, { text: 'R2.' }]);
      await chiedi(a, 'accoda due righe');
      await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
      await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
      await a.locator('.dash-action-btn', { hasText: 'Accodo uno' }).click();
      await si(a);
      await expect.poll(() => righe(f)).toBe(1);
      await a.waitForTimeout(800);
      if (ricarica) await a.reload();
      await a.locator('.dash-action-btn', { hasText: 'Accodo due' }).click();
      await expect(a.locator(CONFIRM_HOST)).toBeVisible();
      await clickConfirm(a, 'cancel');
      await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 5_000 }).toBe(3);
    } finally { await ripristina(app); togliCartella(dir); }
  });
}

test('gr riaperta: un no e un sì, e il sì prima del no', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('es-');
  const f = join(dir, 'x');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [cmd('c1', `echo uno >> "${f}"`, 'Accodo uno'), cmd('c2', `echo due >> "${f}"`, 'Accodo due')] }, { text: 'Aspetto il tuo OK.' }, { text: 'R1.' }, { text: 'R2.' }]);
    await chiedi(a, 'accoda due righe');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const { id } = await chatCon(app, 'accoda due righe');
    await app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
    await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
    await a.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
    await expect(bottoneDi(a)).toHaveCount(2, { timeout: 8_000 });
    await bottoneDi(a).nth(0).click();
    await si(a);
    await a.waitForTimeout(1500);
    expect(await chiamateAlModello(app), 'il secondo aspetta').toHaveLength(2);
    // Chiusa e riaperta a metà: resta da dare solo il secondo.
    await a.reload();
    await expect(bottoneDi(a)).toHaveCount(1, { timeout: 8_000 });
    await bottoneDi(a).click();
    await expect(a.locator(CONFIRM_HOST)).toBeVisible();
    await clickConfirm(a, 'cancel');
    await a.waitForTimeout(2000);
    console.log('chiamate dopo reload + no', (await chiamateAlModello(app)).length, 'righe', righe(f));
    await bottoneDi(a).click();
    await si(a);
    await a.waitForTimeout(3000);
    const ch = await chiamateAlModello(app);
    console.log('chiamate dopo il sì', ch.length, 'righe', righe(f));
    const m = ch[ch.length - 1]; console.log(JSON.stringify(m.slice(-2)).slice(0, 2500));
    console.log(JSON.stringify((await chatCon(app, 'accoda due righe')).messages.map((x) => [x.role, x.text, (x.esiti || []).map((e) => e.esito)])));
  } finally { await ripristina(app); togliCartella(dir); }
});
