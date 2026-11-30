import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from './helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';

const chatCon = async (app, testo) => (await app.evaluate(() => globalThis.SN_FILO_CHATS.list())).find((c) => !c.app && c.messages.some((m) => m.text === testo)) || null;
const mkdir = (id, dir, nome) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `mkdir "${join(dir, nome)}"`, spiegazione: `Creo la cartella ${nome}` }) });
const TERMINALE = { id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: '{"chiave":"modalita_terminale","valore":true}' };
const stampa = (ch) => { for (const [i, c] of ch.entries()) console.log(`--- chiamata ${i}\n` + c.filter((m) => m.role !== 'system').map((m) => `[${m.role}] ${typeof m.content === 'string' ? m.content : JSON.stringify(m.content)}${m.tool_calls ? ' TOOLS ' + JSON.stringify(m.tool_calls) : ''}`).join('\n')); };

test('sonda: si al bottone, stessa sessione', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('sonda-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ text: 'Creo la cartella.', toolCalls: [mkdir('c1', dir, 'nuova')] }, { text: '' }, { text: 'Ok uno.' }, { text: 'Ok due.' }]);
    await chiedi(page, 'crea la cartella nuova');
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Creo la cartella nuova' });
    await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
    if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
    await expect(bottone).toHaveText(/^✓/, { timeout: 10_000 });
    await expect.poll(async () => (await chatCon(app, 'crea la cartella nuova'))?.messages.flatMap((m) => m.esiti || []).map((v) => v.esito), { timeout: 8_000 }).toEqual(['fatto']);
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    const a = (await chiamateAlModello(app)).length;
    await chiedi(page, 'grazie');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBeGreaterThan(a);
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(1500);
    const b = (await chiamateAlModello(app)).length;
    await chiedi(page, 'e adesso?');
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBeGreaterThan(b);
    const ch = await chiamateAlModello(app);
    stampa(ch);
    const chat = await chatCon(app, 'crea la cartella nuova');
    console.log('--- ARCHIVIO\n' + JSON.stringify(chat.messages.map((m) => ({ role: m.role, text: m.text, actions: m.actions, esiti: m.esiti, confermaDopo: m.confermaDopo }))));
    expect(JSON.stringify(ch[ch.length - 1])).not.toContain('azioni di questo turno');
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('sonda: no al popup, stessa sessione', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: false } }));
  await modelloFinto(app, [{ text: '', toolCalls: [TERMINALE] }, { text: 'Va bene.' }, { text: 'Ok.' }]);
  await chiedi(page, 'accendi il terminale');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await clickConfirm(page, 'cancel');
  await page.waitForTimeout(1500);
  await chiedi(page, 'come va?');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(2);
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  await chiedi(page, 'e adesso?');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(3);
  const ch = await chiamateAlModello(app);
  stampa(ch);
  const righe = await page.locator('.dash-activity-row').allTextContents();
  console.log('--- RIGHE ' + righe.join(' | '));
  console.log('--- BOLLE ' + (await page.locator('.dash-bubble-filo').allInnerTexts()).join(' || '));
  console.log('--- ATTIVITA ' + (await page.locator('.dash-activity').allInnerTexts()).join(' || '));
  expect(JSON.stringify(ch[2])).toMatch(/detto NO alla conferma/);
  expect(JSON.stringify(ch[2])).not.toContain('azioni di questo turno');
  await ripristina(app);
});
