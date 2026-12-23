// #1685.2 — due home sulla stessa conversazione: un'azione confermata in una non parte una seconda volta dall'altra, un
// no lascia il bottone in tutte e due, e una conversazione cancellata se ne va intera anche da quella che la mostrava.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { clickConfirm, confirmState, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from './helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';

const RICHIESTA = 'accoda la riga al file';
const chatsDellaHome = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chatsDellaHome(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
const esitiDi = async (app, testo) => ((await chatCon(app, testo))?.messages || []).flatMap((m) => m.esiti || []);
const righe = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((r) => r.trim()).length : 0);
const accoda = (id, file, cosa) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `echo riga >> "${file}"`, spiegazione: `Accodo ${cosa}` }) });
const bottone = (page, cosa) => page.locator('.dash-bubble-filo .dash-action-btn', { hasText: cosa });
const ferma = (page) => page.waitForTimeout(1200);

async function apriPopup(page, b) {
  await b.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
}
async function si(page) {
  const { hasInput } = await confirmState(page);
  if (hasInput) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, hasInput ? 'danger' : 'ok');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
}
async function ok(page, b) {
  await apriPopup(page, b);
  await si(page);
}

// Due home aperte sulla stessa domanda ferma: `a` l'ha vissuta in diretta, `b` la rilegge dal filo.
async function dueHome({ app, shell, openTab }, giri, bottoni = 1) {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const a = await home(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
  await livelloAutonomia(app, 'conservativo');
  // Un primo giro col testo: senza, il turno si chiude sui bottoni e la seconda risposta non arriva.
  await modelloFinto(app, giri.map((g, i) => (i ? g : { text: 'Lo preparo.', ...g })));
  await chiedi(a, RICHIESTA);
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const b = await openTab('filo://newtab/');
  await expect(b.locator('.dash-bubble-filo .dash-action-btn-primary')).toHaveCount(bottoni, { timeout: 10_000 });
  const vaiA = () => shell.locator('.tab').first().click();
  const vaiB = () => shell.locator('.tab').nth(1).click();
  return { a, b, vaiA, vaiB };
}
const conCartella = (corpo) => async (fixture) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('due-home-');
  try {
    await corpo(fixture, join(dir, 'elenco.txt'), dir);
  } finally {
    await ripristina(fixture.app);
    togliCartella(dir);
  }
};

test('#1685.2 confermata in una home, nell\'altra il bottone è già una ricevuta: il comando e la ripresa sono uno solo', async ({ app, shell, openTab }) => conCartella(async (f, file) => {
  const { a, b, vaiA, vaiB } = await dueHome(f, [
    { toolCalls: [accoda('c1', file, 'la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' }, { text: 'Di niente.' },
  ]);
  const inB = await bottone(b, 'Accodo la riga').elementHandle();
  await vaiA();
  await ok(a, bottone(a, 'Accodo la riga'));
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' })).toBeVisible({ timeout: 10_000 });

  await vaiB();
  await expect.poll(() => inB.evaluate((n) => n.disabled), { message: 'nell\'altra home il bottone sa della conferma' }).toBe(true);
  await expect(b.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^✓ .*eseguito/i })).toHaveCount(1);
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' }), 'la ripresa si legge anche qui').toBeVisible({ timeout: 8_000 });
  await b.screenshot({ path: 'tests/.shots/due-home-ricevuta.png' });
  await inB.evaluate((n) => n.click());
  await ferma(b);
  await expect(b.locator(CONFIRM_HOST), 'non c\'è più niente da confermare').toHaveCount(0);
  expect(righe(file), 'una riga sola nel file').toBe(1);
  expect(await chiamateAlModello(app), 'una ripresa sola').toHaveLength(3);
  const chat = await chatCon(app, RICHIESTA);
  expect(chat.messages.map((m) => `${m.role}:${m.text}`), 'nessuna risposta in più senza parole')
    .toEqual([`user:${RICHIESTA}`, 'filo:Aspetto il tuo OK.', 'filo:Riga accodata.']);

  await chiedi(b, 'grazie');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(4);
  const storia = JSON.stringify((await chiamateAlModello(app))[3]);
  expect(storia).toMatch(/→ fatta: Accodo la riga/);
  expect(storia, 'per il modello non aspetta più il sì').not.toMatch(/non l'aveva ancora data/);
})({ app, shell, openTab }));

test('#1685.2 il popup aperto in tutte e due le home e due sì: il comando parte una volta e Filo riprende una volta', async ({ app, shell, openTab }) => conCartella(async (f, file) => {
  const { a, b, vaiA, vaiB } = await dueHome(f, [
    { toolCalls: [accoda('c1', file, 'la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' }, { text: 'Doppia.' },
  ]);
  await vaiA();
  await apriPopup(a, bottone(a, 'Accodo la riga'));
  await vaiB();
  await apriPopup(b, bottone(b, 'Accodo la riga'));
  await Promise.all([si(b), si(a)]);
  await expect.poll(() => righe(file), { timeout: 10_000 }).toBe(1);
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(3);
  await ferma(b);
  expect(righe(file)).toBe(1);
  expect(await chiamateAlModello(app)).toHaveLength(3);
  for (const p of [a, b]) await expect(p.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^✓/ })).toHaveCount(1);
  expect((await esitiDi(app, RICHIESTA)).map((v) => `${v.type}:${v.esito}`)).toEqual(['ESEGUI_COMANDO:fatto']);
})({ app, shell, openTab }));

test('#1685.2 confermata dalla chat riaperta, la home che l\'aveva chiesta in diretta dice la stessa cosa nel diario e sul bottone', async ({ app, shell, openTab }) => conCartella(async (f, file) => {
  const { a, b, vaiA } = await dueHome(f, [
    { toolCalls: [accoda('c1', file, 'la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' }, { text: 'Doppia.' },
  ]);
  await ok(b, bottone(b, 'Accodo la riga'));
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' })).toBeVisible({ timeout: 10_000 });
  await vaiA();
  const suA = a.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^✓ .*eseguito/i });
  await expect(suA).toHaveCount(1);
  await expect(suA).toBeDisabled();
  await a.locator('.dash-activity-head').first().click();
  await expect(a.locator('.dash-activity-row', { hasText: 'Comando eseguito' })).toHaveCount(1);
  await expect(a.locator('.dash-activity-row', { hasText: 'Conferma chiesta' })).toHaveCount(0);
  await a.screenshot({ path: 'tests/.shots/due-home-diretta.png' });
  await ferma(a);
  expect(righe(file)).toBe(1);
  expect(await chiamateAlModello(app)).toHaveLength(3);
})({ app, shell, openTab }));

test('#1685.2 un no in una home: l\'altra lo dice e tiene il bottone, che manda ancora il comando', async ({ app, shell, openTab }) => conCartella(async (f, file) => {
  const { a, b, vaiA, vaiB } = await dueHome(f, [
    { toolCalls: [accoda('c1', file, 'la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' },
  ]);
  await vaiA();
  await apriPopup(a, bottone(a, 'Accodo la riga'));
  await clickConfirm(a, 'cancel');
  await vaiB();
  const no = b.locator('.dash-bubble-filo .dash-activity-row', { hasText: 'detto no alla conferma' });
  await expect(no).toHaveCount(1);
  await expect(bottone(b, 'Accodo la riga')).toBeEnabled();
  await b.screenshot({ path: 'tests/.shots/due-home-no.png' });
  await ok(b, bottone(b, 'Accodo la riga'));
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' })).toBeVisible({ timeout: 10_000 });
  await expect(no, 'la riga del no non contraddice la ricevuta').toHaveCount(0);
  await vaiA();
  await expect(a.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^✓/ })).toHaveCount(1);
  expect(righe(file)).toBe(1);
  expect((await esitiDi(app, RICHIESTA)).map((v) => `${v.type}:${v.esito}`)).toEqual(['ESEGUI_COMANDO:fatto']);
})({ app, shell, openTab }));

test('#1685.2 dopo un no la chat riaperta ha la riga del no e il bottone, come in diretta: chi ci ripensa non richiede niente a Filo', async ({ app, shell, openTab }) => conCartella(async (f, file) => {
  const { a, vaiA } = await dueHome(f, [
    { toolCalls: [accoda('c1', file, 'la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Riga accodata.' },
  ]);
  await vaiA();
  await apriPopup(a, bottone(a, 'Accodo la riga'));
  await clickConfirm(a, 'cancel');
  await expect.poll(async () => (await esitiDi(app, RICHIESTA)).map((v) => v.motivo)).toEqual(['detto no alla conferma']);
  const { id } = await chatCon(app, RICHIESTA);
  await app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await a.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
  const bolla = a.locator('.dash-bubble-filo', { hasText: 'Aspetto il tuo OK.' });
  await expect(bolla.locator('.dash-activity-row')).toHaveText(/detto no alla conferma/, { timeout: 8_000 });
  await expect(a.locator(CONFIRM_HOST), 'il popup non si riapre da solo').toHaveCount(0);
  await a.screenshot({ path: 'tests/.shots/no-riaperta.png' });
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await a.reload();
  await expect(bottone(a, 'Accodo la riga')).toBeEnabled({ timeout: 8_000 });
  await a.screenshot({ path: 'tests/.shots/no-riaperta-scuro.png' });
  // Un altro no lascia le cose come stanno; il sì fa partire il comando, e la riga del no se ne va.
  await apriPopup(a, bottone(a, 'Accodo la riga'));
  await clickConfirm(a, 'cancel');
  await expect(bolla.locator('.dash-activity-row')).toHaveCount(1);
  await ok(a, bottone(a, 'Accodo la riga'));
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Riga accodata.' })).toBeVisible({ timeout: 10_000 });
  await expect(a.locator('.dash-activity-row', { hasText: 'detto no' })).toHaveCount(0);
  expect(righe(file)).toBe(1);
  expect(await chiamateAlModello(app)).toHaveLength(3);
})({ app, shell, openTab }));

test('#1685.2 due conferme della stessa risposta date in due home diverse: una ripresa sola, con tutti e due gli esiti', async ({ app, shell, openTab }) => conCartella(async (f, file) => {
  const { a, b, vaiA, vaiB } = await dueHome(f, [
    { toolCalls: [accoda('c1', file, 'la prima'), accoda('c2', file, 'la seconda')] },
    { text: 'Aspetto il tuo OK.' }, { text: 'Righe accodate.' }, { text: 'Doppia.' },
  ], 2);
  await vaiA();
  await ok(a, bottone(a, 'Accodo la prima'));
  await expect.poll(() => righe(file)).toBe(1);
  await vaiB();
  await expect(b.locator('.dash-bubble-filo .dash-action-btn', { hasText: /^✓/ })).toHaveCount(1);
  await ferma(b);
  expect(await chiamateAlModello(app), 'il secondo comando aspetta ancora').toHaveLength(2);
  await ok(b, bottone(b, 'Accodo la seconda'));
  await expect(b.locator('.dash-bubble-filo', { hasText: 'Righe accodate.' })).toBeVisible({ timeout: 10_000 });
  await ferma(b);
  const ch = await chiamateAlModello(app);
  expect(ch).toHaveLength(3);
  const ripresa = ch[2][ch[2].length - 1];
  expect((JSON.stringify(ripresa).match(/fatta: Comando eseguito/g) || []).length, 'la ripresa porta i due esiti').toBe(2);
  expect(righe(file)).toBe(2);
})({ app, shell, openTab }));

test('#1685.2 due conferme date nello stesso momento in due home: Filo riprende, e una volta sola', async ({ app, shell, openTab }) => conCartella(async (f, file) => {
  const { a, b, vaiA, vaiB } = await dueHome(f, [
    { toolCalls: [accoda('c1', file, 'la prima'), accoda('c2', file, 'la seconda')] },
    { text: 'Aspetto il tuo OK.' }, { text: 'Righe accodate.' }, { text: 'Doppia.' },
  ], 2);
  await vaiA();
  await apriPopup(a, bottone(a, 'Accodo la prima'));
  await vaiB();
  await apriPopup(b, bottone(b, 'Accodo la seconda'));
  await Promise.all([si(a), si(b)]);
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 10_000 }).toBe(3);
  await ferma(b);
  expect(await chiamateAlModello(app)).toHaveLength(3);
  expect(righe(file)).toBe(2);
})({ app, shell, openTab }));

test('#1685.2 cancellata da una home, la conversazione se ne va intera dall\'altra: «grazie» ne apre una nuova e il modello non rivede niente', async ({ app, shell, openTab }) => conCartella(async (f, file) => {
  const { a, b, vaiA, vaiB } = await dueHome(f, [
    { toolCalls: [accoda('c1', file, 'la riga')] }, { text: 'Aspetto il tuo OK.' }, { text: 'Di niente.' },
  ]);
  const { id } = await chatCon(app, RICHIESTA);
  await vaiB();
  await b.evaluate((c) => chrome.runtime.sendMessage({ type: 'filo_chat_delete', id: c }), id);
  await vaiA();
  await expect(a.locator('.dash-bubble-note', { hasText: 'tolta dal filo' })).toBeVisible({ timeout: 8_000 });
  await expect(a.locator('.dash-bubble, .dash-activity, .dash-action-btn'), 'né parole, né diario, né bottoni').toHaveCount(0);
  await a.screenshot({ path: 'tests/.shots/due-home-cancellata.png' });
  await chiedi(a, 'grazie');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Di niente.' })).toBeVisible({ timeout: 10_000 });
  const chats = await chatsDellaHome(app);
  expect(chats).toHaveLength(1);
  expect(chats[0].id).not.toBe(id);
  const ch = await chiamateAlModello(app);
  expect(JSON.stringify(ch[ch.length - 1])).not.toContain(RICHIESTA);
})({ app, shell, openTab }));

test('#1685.2 cancellata mentre l\'altra home sta rispondendo: la risposta non resta a schermo e non entra nella conversazione dopo', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const a = await home(app);
  await modelloFinto(app, [{ text: 'Segreto del Barocco.', ritardoMs: 4000 }, { text: 'Di niente.' }]);
  const b = await openTab('filo://newtab/');
  await expect(b.locator('#input')).toBeVisible();
  await shell.locator('.tab').first().click();
  await chiedi(a, 'parlami del Barocco');
  await expect.poll(async () => !!(await chatCon(app, 'parlami del Barocco')), { timeout: 5_000 }).toBe(true);
  const { id } = await chatCon(app, 'parlami del Barocco');
  await b.evaluate((c) => chrome.runtime.sendMessage({ type: 'filo_chat_delete', id: c }), id);
  await expect(a.locator('.dash-bubble-note', { hasText: 'tolta dal filo' })).toBeVisible({ timeout: 8_000 });
  await expect(a.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
  await expect(a.locator('.dash-bubble', { hasText: 'Barocco' })).toHaveCount(0);
  await expect(a.locator('.dash-bubble-note', { hasText: 'tolta dal filo' })).toBeVisible();
  await chiedi(a, 'grazie');
  await expect(a.locator('.dash-bubble-filo', { hasText: 'Di niente.' })).toBeVisible({ timeout: 10_000 });
  const chats = await chatsDellaHome(app);
  expect(chats.map((c) => c.id)).not.toContain(id);
  const ch = await chiamateAlModello(app);
  expect(JSON.stringify(ch[ch.length - 1])).not.toContain('Barocco');
  await ripristina(app);
});
