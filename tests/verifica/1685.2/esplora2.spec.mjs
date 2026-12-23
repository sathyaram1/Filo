import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const chats = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chats(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
const righe = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((r) => r.trim()).length : 0);
const cmd = (id, comando, cosa) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando, spiegazione: cosa }) });
const testoFilo = (p) => p.evaluate(() => [...document.querySelectorAll('.dash-bubble, .dash-activity-row, .dash-action-btn, .dash-bubble-note, .dash-nascosta')].map((n) => `${n.className.split(' ').slice(0, 2).join('.')}${n.disabled ? '[off]' : ''}: ${n.innerText.replace(/\s+/g, ' ').slice(0, 200)}${n.title ? ` {${n.title}}` : ''}`));
const log = (t, x) => console.log(`\n### ${t}\n${typeof x === 'string' ? x : JSON.stringify(x, null, 1)}`);
const FEEDBACK = { id: 'f1', name: 'INVIA_FEEDBACK', arguments: '{"testo":"Il timer non suona.","titolo":"Timer muto"}' };

async function si(page) {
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
const finiti = async (app, n) => expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(n);

test('E1 segnalazione: no, riaperta, OK da due home', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const a = await prepara(app, shell, [{ text: 'La mando agli sviluppatori.', toolCalls: [FEEDBACK] }, { text: 'Inviata, grazie.' }, { text: 'R2.' }]);
  await app.evaluate(() => { globalThis.__inv = []; globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__inv.push(p); await new Promise((r) => setTimeout(r, 1500)); return { id: 'fb-1', seq: 1 }; }; });
  await chiedi(a, 'segnala che il timer non suona');
  await expect(a.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await clickConfirm(a, 'cancel');
  await a.waitForTimeout(1500);
  await a.locator('.dash-activity-head').first().click().catch(() => {});
  log('A dopo no', await testoFilo(a));
  await a.screenshot({ path: 'tests/.shots/es-e1-diretta.png' });
  const b = await openTab('filo://newtab/');
  await b.waitForTimeout(2000);
  log('B riaperta', await testoFilo(b));
  await b.screenshot({ path: 'tests/.shots/es-e1-riaperta.png' });
  // popup in tutte e due
  await b.locator('.dash-action-btn-primary').click();
  await expect(b.locator(CONFIRM_HOST)).toBeVisible();
  await shell.locator('.tab').first().click();
  await a.locator('.dash-action-btn-primary').click();
  await expect(a.locator(CONFIRM_HOST)).toBeVisible();
  await si(a);
  await a.waitForTimeout(300);
  log('B durante', { p: await confirmState(b), t: await testoFilo(b) });
  await a.waitForTimeout(4000);
  await shell.locator('.tab').nth(1).click();
  await b.waitForTimeout(500);
  log('B dopo', { p: !!(await confirmState(b)), t: await testoFilo(b) });
  await b.screenshot({ path: 'tests/.shots/es-e1-popup-orfano.png' });
  if (await confirmState(b)) await si(b);
  await b.waitForTimeout(3000);
  log('inviate', await app.evaluate(() => globalThis.__inv.length));
  log('chiamate', (await chiamateAlModello(app)).length);
  log('B fine', await testoFilo(b));
  log('A fine', await testoFilo(a));
  await b.reload(); await b.waitForTimeout(1500);
  log('B ricaricata', await testoFilo(b));
  await ripristina(app);
});

test('E5 riordino in due home: guasto poi riprova dall\'altra', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const a = await prepara(app, shell, [{ text: 'Ci penso.', toolCalls: [{ id: 'i1', name: 'PULISCI_TAB', arguments: '{}' }] }, { text: 'Valuto le schede.' }, { text: 'R3.' }, { text: 'R4.' }]);
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    globalThis.__t = 0;
    win._filoTabs.runAutoTriage = async () => { globalThis.__t += 1; await new Promise((r) => setTimeout(r, 800)); return globalThis.__t === 1 ? { giudizioMancato: true } : { archived: 2 }; };
  });
  await chiedi(a, 'riordina le schede');
  await expect(a.locator('.dash-action-btn', { hasText: 'Riordina e archivia' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('#sendBtn')).toBeVisible();
  await finiti(app, 2);
  const b = await openTab('filo://newtab/');
  await expect(b.locator('.dash-bubble-filo .dash-action-btn-primary')).toHaveCount(1, { timeout: 10_000 });
  await shell.locator('.tab').first().click();
  await a.locator('.dash-action-btn-primary').click();
  await expect(a.locator(CONFIRM_HOST)).toBeVisible();
  await si(a);
  await a.waitForTimeout(400);
  log('B durante', await testoFilo(b));
  await a.waitForTimeout(3000);
  log('A dopo guasto', await testoFilo(a));
  await shell.locator('.tab').nth(1).click();
  await b.waitForTimeout(1000);
  log('B dopo guasto', await testoFilo(b));
  await b.screenshot({ path: 'tests/.shots/es-e5-guasto.png' });
  await b.locator('.dash-action-btn-primary').first().click();
  await expect(b.locator(CONFIRM_HOST)).toBeVisible();
  await si(b);
  await b.waitForTimeout(3500);
  log('B dopo riprova', await testoFilo(b));
  log('A dopo riprova di B', await testoFilo(a));
  log('riordini', await app.evaluate(() => globalThis.__t));
  log('chiamate', (await chiamateAlModello(app)).length);
  await ripristina(app);
});

test('E9 nascosta in B mentre A la mostra; e mentre A risponde', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const dir = cartellaTemporanea('es-');
  const file = join(dir, 'x.txt');
  try {
    const a = await prepara(app, shell, [{ text: 'Lo preparo.', toolCalls: [cmd('c1', `echo riga >> "${file}"`, 'Accodo la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' }, { text: 'Risposta lenta.', ritardoMs: 3500 }, { text: 'R5' }]);
    await chiedi(a, 'accoda');
    await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
    await expect(a.locator('#sendBtn')).toBeVisible();
    const b = await openTab('filo://newtab/');
    await expect(b.locator('.dash-bubble-filo .dash-action-btn-primary')).toHaveCount(1, { timeout: 10_000 });
    const { id } = await chatCon(app, 'accoda');
    await b.evaluate((c) => chrome.runtime.sendMessage({ type: 'filo_chat_nascondi', id: c, nascosta: true }), id);
    await shell.locator('.tab').first().click();
    await a.waitForTimeout(1000);
    log('A nascosta', await testoFilo(a));
    await a.locator('.dash-nascosta-rimetti').click().catch((e) => log('rimetti', String(e).slice(0, 200)));
    await a.waitForTimeout(1200);
    log('A rimessa', await testoFilo(a));
    log('B rimessa', await testoFilo(b));
    const bt = a.locator('.dash-action-btn-primary');
    if (await bt.count()) {
      await bt.first().click();
      await expect(a.locator(CONFIRM_HOST)).toBeVisible();
      await si(a);
      await a.waitForTimeout(3000);
      log('A OK', await testoFilo(a));
      log('B OK', await testoFilo(b));
    }
    await chiedi(a, 'dimmi piano');
    await a.waitForTimeout(1000);
    const c2 = await chatCon(app, 'dimmi piano');
    log('chat di dimmi piano', { stessa: c2 && c2.id === id });
    if (c2) await b.evaluate((c) => chrome.runtime.sendMessage({ type: 'filo_chat_nascondi', id: c, nascosta: true }), c2.id);
    await a.waitForTimeout(5000);
    log('A nascosta mentre risponde', await testoFilo(a));
    await a.screenshot({ path: 'tests/.shots/es-e9.png' });
    const r = a.locator('.dash-nascosta-rimetti');
    if (await r.count()) { await r.last().click(); await a.waitForTimeout(1200); log('A rimessa 2', await testoFilo(a)); }
  } finally { await ripristina(app); togliCartella(dir); }
});

test('E10 due impostazioni in fila: il popup in A, la risposta in B', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const a = await prepara(app, shell, [{ text: 'Mando tutte e due.', toolCalls: [FEEDBACK, { id: 'f2', name: 'INVIA_FEEDBACK', arguments: '{"testo":"La sveglia è bassa.","titolo":"Sveglia bassa"}' }] }, { text: 'Fatte.' }, { text: 'Doppia.' }]);
  await app.evaluate(() => { globalThis.__inv = []; globalThis.SN_FEEDBACK.submit = async (p) => { globalThis.__inv.push(p.name); return { id: 'fb-1', seq: 1 }; }; });
  await chiedi(a, 'segnala il timer e la sveglia');
  await expect(a.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await a.waitForTimeout(1500);
  const b = await openTab('filo://newtab/');
  await b.waitForTimeout(2000);
  log('B', await testoFilo(b));
  const bb = b.locator('.dash-action-btn-primary');
  const n = await bb.count();
  log('bottoni in B', n);
  for (let i = 0; i < n; i += 1) {
    if (!(await bb.nth(i).isEnabled())) continue;
    await bb.nth(i).click();
    await expect(b.locator(CONFIRM_HOST)).toBeVisible();
    await si(b);
    await b.waitForTimeout(2000);
  }
  log('B dopo due sì', await testoFilo(b));
  log('inviate', await app.evaluate(() => globalThis.__inv));
  log('chiamate', (await chiamateAlModello(app)).length);
  await shell.locator('.tab').first().click();
  await a.waitForTimeout(500);
  log('A popup', await confirmState(a));
  for (let i = 0; i < 3 && await confirmState(a); i += 1) { await si(a); await a.waitForTimeout(1500); log(`A popup ${i}`, await confirmState(a)); }
  await a.waitForTimeout(2500);
  log('A fine', await testoFilo(a));
  log('inviate', await app.evaluate(() => globalThis.__inv));
  log('chiamate', (await chiamateAlModello(app)).length);
  await ripristina(app);
});
