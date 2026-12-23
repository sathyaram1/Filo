// #1685.2, giro 1 — quello che resta fuori posto in una home quando la conferma è già finita altrove: il popup ancora
// aperto (r1), l'esito che nessuno scrive perché la home dell'OK se n'è andata (r2), la nota del guasto sotto la
// ricevuta (r3); e la ripresa persa quando la chat si riapre fra le due risposte (r4).

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const righe = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((r) => r.trim()).length : 0);
const chatCon = (app, testo) => app.evaluate((_e, t) => globalThis.SN_FILO_CHATS.list().then((l) => l.find((c) => !c.app && c.messages.some((m) => m.text === t)) || null), testo);
const comando = (cmd) => ({ id: 'c1', name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: cmd, spiegazione: 'Accodo la riga' }) });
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
const segnalazioniFinte = (app) => app.evaluate(() => {
  globalThis.__inviate = 0;
  globalThis.SN_FEEDBACK.submit = async () => { globalThis.__inviate += 1; return { id: 'fb-1', seq: 1 }; };
});

test('r1 la segnalazione inviata dall\'altra home: qui il popup aperto da solo non chiede più di inviarla', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const a = await prepara(app, shell, [{ text: 'La preparo.', toolCalls: [FEEDBACK] }, { text: 'Guarda il testo.' }, { text: 'Inviata.' }]);
  await segnalazioniFinte(app);
  try {
    await chiedi(a, 'segnala che il timer non suona');
    await expect(a.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const b = await openTab('filo://newtab/');
    await expect(bottoneDi(b)).toHaveCount(1, { timeout: 10_000 });
    await bottoneDi(b).click();
    await si(b);
    await expect.poll(() => app.evaluate(() => globalThis.__inviate), { timeout: 10_000 }).toBe(1);
    await shell.locator('.tab').first().click();
    await expect(bottoneDi(a)).toHaveText(/^✓/, { timeout: 8_000 });
    await a.screenshot({ path: 'tests/.shots/giro1-r1-popup.png' });
    await expect(a.locator(CONFIRM_HOST), 'la domanda ha già avuto il suo sì').toHaveCount(0, { timeout: 3_000 });
  } finally { await ripristina(app); }
});

test('r1 la conversazione cancellata: il popup di un suo bottone non resta aperto a chiedere', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('popup-');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [comando(`echo riga >> "${join(dir, 'x.txt')}"`)] }, { text: 'Aspetto il tuo OK.' }]);
    await chiedi(a, 'accoda la riga');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const b = await openTab('filo://newtab/');
    await expect(bottoneDi(b)).toHaveCount(1, { timeout: 10_000 });
    await shell.locator('.tab').first().click();
    await bottoneDi(a).click();
    await expect(a.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    const { id } = await chatCon(app, 'accoda la riga');
    await b.evaluate((c) => chrome.runtime.sendMessage({ type: 'filo_chat_delete', id: c }), id);
    await expect(a.locator('.dash-bubble-note', { hasText: 'tolta dal filo' })).toBeVisible({ timeout: 8_000 });
    await expect(a.locator(CONFIRM_HOST), 'il bottone non c\'è più: nemmeno la sua domanda').toHaveCount(0, { timeout: 3_000 });
  } finally { await ripristina(app); togliCartella(dir); }
});

test('r2 la home dell\'OK si chiude mentre il comando gira: l\'altra sa com\'è finita, e il bottone non resta muto', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('mezzo-');
  const file = join(dir, 'x.txt');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [comando(`sleep 3; echo riga >> "${file}"`)] }, { text: 'Aspetto il tuo OK.' }, { text: 'Fatto.' }]);
    await chiedi(a, 'accoda la riga');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const b = await openTab('filo://newtab/');
    await expect(bottoneDi(b)).toHaveCount(1, { timeout: 10_000 });
    await shell.locator('.tab').first().click();
    await bottoneDi(a).click();
    await si(a);
    await expect(bottoneDi(b)).toBeDisabled({ timeout: 3_000 });
    await a.goto('filo://history/history.html');
    await expect.poll(() => righe(file), { timeout: 15_000 }).toBe(1);
    await shell.locator('.tab').nth(1).click();
    await expect.poll(async () => (await chatCon(app, 'accoda la riga')).messages.flatMap((m) => m.esiti || []).map((v) => v.esito),
      { timeout: 8_000, message: 'la conversazione sa che il comando è stato eseguito' }).toEqual(['fatto']);
    await expect(b.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^✓/ })).toHaveCount(1, { timeout: 5_000 });
  } finally { await ripristina(app); togliCartella(dir); }
});

test('r4 un sì, la chat riaperta, un no: Filo riprende con l\'esito del sì, come in diretta', async ({ app, shell }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('fra-');
  const file = join(dir, 'x.txt');
  const accoda = (id, cosa) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `echo riga >> "${file}"`, spiegazione: `Accodo ${cosa}` }) });
  try {
    const a = await prepara(app, shell, [{ text: 'Li preparo.', toolCalls: [accoda('c1', 'la prima'), accoda('c2', 'la seconda')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Prima accodata.' }]);
    await chiedi(a, 'accoda due righe');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await a.locator('.dash-action-btn', { hasText: 'Accodo la prima' }).click();
    await si(a);
    await expect.poll(async () => (await chatCon(app, 'accoda due righe')).messages.flatMap((m) => m.esiti || []).map((v) => v.esito), { timeout: 8_000 }).toEqual(['fatto', 'chiesto']);
    await a.reload();
    await a.locator('.dash-action-btn', { hasText: 'Accodo la seconda' }).click();
    await expect(a.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    await clickConfirm(a, 'cancel');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 6_000, message: 'tutte le conferme hanno avuto risposta, una è un sì: il lavoro riprende' }).toBe(3);
  } finally { await ripristina(app); togliCartella(dir); }
});

test('r3 il riordino fallito qui e riuscito dall\'altra home: sotto la ricevuta non resta la nota del guasto', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const a = await prepara(app, shell, [{ text: 'Ci penso.', toolCalls: [{ id: 'i1', name: 'PULISCI_TAB', arguments: '{}' }] }, { text: 'Valuto le schede.' }, { text: 'Non riuscito.' }, { text: 'Riuscito.' }]);
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    let n = 0;
    win._filoTabs.runAutoTriage = async () => { n += 1; return n === 1 ? { giudizioMancato: true } : { archived: 2 }; };
  });
  try {
    await chiedi(a, 'riordina le schede');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Valuto le schede.' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const b = await openTab('filo://newtab/');
    await expect(bottoneDi(b)).toHaveCount(1, { timeout: 10_000 });
    await shell.locator('.tab').first().click();
    await bottoneDi(a).click();
    await si(a);
    await expect(a.locator('.dash-riordino-motivo')).toHaveCount(1, { timeout: 10_000 });
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Non riuscito.' })).toBeVisible({ timeout: 10_000 });
    await shell.locator('.tab').nth(1).click();
    await expect(bottoneDi(b)).toBeEnabled({ timeout: 8_000 });
    await bottoneDi(b).click();
    await si(b);
    await shell.locator('.tab').first().click();
    await expect(bottoneDi(a)).toHaveText(/^✓ .*2 archiviate/, { timeout: 8_000 });
    await a.screenshot({ path: 'tests/.shots/giro1-r3-nota.png' });
    await expect(a.locator('.dash-riordino-motivo'), 'la ricevuta e il guasto insieme si contraddicono').toHaveCount(0, { timeout: 3_000 });
  } finally { await ripristina(app); }
});
