// #2796.1 — un modello che a ogni giro ripropone la stessa impostazione in attesa dell'OK: il turno si chiude al giro
// dopo, con una proposta sola e la sua frase, invece di richiamarlo fino al budget. Modello finto; regola in giroAzioni.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello, idDellaRichiesta } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import {
  CONFIRM_HOST, clickConfirm, aspettaConfermaPronta, scrollConfirmToEnd, fillConfirmWords,
} from './helpers/confirm.mjs';

const FRASE = 'Vuoi che spenga l\'installazione automatica degli aggiornamenti?';
const spegni = (n) => ({
  text: FRASE,
  toolCalls: [{ id: `p${n}`, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore: 'spento' }) }],
});
const automatici = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings())?.aggiornamenti?.automatici);

test.afterEach(async ({ app }) => { await ripristina(app); });

test('la stessa proposta ripetuta a ogni giro: due chiamate, un pulsante, la frase come risposta', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  const prima = await automatici(app);
  await modelloFinto(app, Array.from({ length: 60 }, (_, i) => spegni(i + 1)));
  const inizio = Date.now();
  await chiedi(page, 'non aggiornarti da solo');

  const bolla = page.locator('.dash-bubble-filo', { hasText: FRASE }).last();
  await expect(bolla).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 30_000 });
  console.log(`[misura] turno con la proposta ripetuta: ${Date.now() - inizio} ms`);
  expect((await chiamateAlModello(app)).length, 'il giro che la ripete chiude il turno').toBe(2);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Mi sono fermato' })).toHaveCount(0);
  const bottoni = page.locator('.dash-bubble-filo .dash-action-btn-primary', { hasText: 'Filo vuole impostare' });
  await expect(bottoni).toHaveCount(1);
  await expect(bottoni.first()).toContainText('Installa gli aggiornamenti da solo');
  expect(await automatici(app), 'niente è cambiato prima dell\'OK').toBe(prima);
  // Nel diario un nodo solo, la proposta: il giro che l'ha ripetuta non lascia un «Non partita».
  const nodi = page.locator('.dash-activity-seg-label');
  await expect(nodi).toHaveCount(1);
  await expect(nodi.first()).toContainText('Conferma chiesta');

  // L'OK sull'unico pulsante spegne davvero l'impostazione.
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: 'tests/.shots/chat-proposta-ripetuta.png' });
  await aspettaConfermaPronta(page);
  await scrollConfirmToEnd(page);
  // Abbassa una difesa: si scrive «conferma» e il tasto è quello rosso.
  await fillConfirmInput(page, 'conferma');
  await clickConfirm(page, 'danger');
  await expect.poll(() => automatici(app), { timeout: 10_000 }).toBe(false);
});

// #2796.2 — la ripetizione che non è una copia esatta e sola: un'altra forma del valore, una lettura rifatta accanto, o
// la copia nella stessa risposta. In tutti i casi una richiesta sola in chat e il turno chiuso al più al secondo giro.
const proposta = (id, valore) => ({ id, name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'aggiornamenti_automatici', valore }) });
const leggi = (id) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca: 'aggiornamenti' }) });

async function turno(app, giri) {
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  const prima = await automatici(app);
  await modelloFinto(app, giri);
  const inizio = Date.now();
  await chiedi(page, 'non aggiornarti da solo');
  await expect(page.locator('.dash-bubble-filo').last()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 60_000 });
  const ms = Date.now() - inizio;
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Mi sono fermato' })).toHaveCount(0);
  const bottoni = page.locator('.dash-bubble-filo .dash-action-btn-primary', { hasText: 'Filo vuole impostare' });
  await expect(bottoni).toHaveCount(1);
  await expect(bottoni.first()).toContainText('Installa gli aggiornamenti da solo');
  expect(await automatici(app), 'niente è cambiato prima dell\'OK').toBe(prima);
  return { page, ms, chiamate: (await chiamateAlModello(app)).length };
}

test('la stessa modifica col valore scritto ogni volta in un\'altra forma: un pulsante, due chiamate', async ({ app }) => {
  test.setTimeout(120_000);
  const forme = [false, 'false', 'spento', 'off'];
  const r = await turno(app, Array.from({ length: 60 }, (_, i) => ({ text: FRASE, toolCalls: [proposta(`f${i}`, forme[i % forme.length])] })));
  console.log(`[misura] turno con la proposta in altre forme: ${r.ms} ms`);
  expect(r.chiamate, 'il giro con la stessa modifica in un\'altra forma chiude il turno').toBe(2);
  await expect(r.page.locator('.dash-bubble-filo', { hasText: FRASE }).last()).toBeVisible();
});

test('la proposta insieme alla stessa lettura a ogni giro: il turno si chiude al secondo giro', async ({ app }) => {
  test.setTimeout(120_000);
  const r = await turno(app, [{ text: FRASE, toolCalls: [leggi('l1'), proposta('c1', false)] }]);
  console.log(`[misura] turno con lettura e proposta ripetute: ${r.ms} ms`);
  expect(r.chiamate, 'un giro senza niente di nuovo chiude il turno').toBe(2);
  await expect(r.page.locator('.dash-bubble-filo', { hasText: FRASE }).last()).toBeVisible();
});

// #2796.3 — il modello finto, come alcuni veri, rimanda gli stessi id a ogni giro: il secondo giro ha letto davvero, e il
// diario lo dice nel suo nodo invece di scriverlo sul primo e lasciare un «Non partita».
async function letturaEPropostaStessiId(app, argomenti) {
  const lettura = { id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify(argomenti) };
  const r = await turno(app, [{ text: FRASE, toolCalls: [lettura, proposta('c1', false)] }]);
  expect(r.chiamate).toBe(2);
  const nodi = r.page.locator('.dash-activity-seg-label');
  await expect(nodi).toHaveCount(2);
  await expect(nodi.nth(1)).toContainText('Lette le impostazioni');
  await expect(r.page.locator('.dash-activity', { hasText: 'Non partita' })).toHaveCount(0);
}

test('la lettura della voce degli aggiornamenti e la proposta con gli stessi id a ogni giro: il diario dice la seconda lettura', async ({ app }) => {
  test.setTimeout(120_000);
  await letturaEPropostaStessiId(app, { cerca: 'aggiornamenti' });
});

test('la lettura di tutte le impostazioni e la proposta con gli stessi id a ogni giro: il diario dice la seconda lettura', async ({ app }) => {
  test.setTimeout(120_000);
  await letturaEPropostaStessiId(app, {});
});

test('due letture diverse con lo stesso id in due giri: due righe nel diario, al modello torna il suo id', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const lettura = (cerca) => ({ id: 'l1', name: 'LEGGI_IMPOSTAZIONI', arguments: JSON.stringify({ cerca }) });
  await modelloFinto(app, [
    { toolCalls: [lettura('aggiornamenti')] },
    { toolCalls: [lettura('tema')] },
    { text: 'Ecco come sono impostati.' },
  ]);
  await chiedi(page, 'come sono gli aggiornamenti e il tema?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco come sono impostati.' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#stopBtn')).toBeHidden({ timeout: 60_000 });
  const chiamate = await chiamateAlModello(app);
  expect(chiamate.length).toBe(3);
  const ultima = chiamate[2];
  const chiesti = ultima.filter((m) => m.role === 'assistant' && m.tool_calls).flatMap((m) => m.tool_calls.map((c) => c.id));
  const risposti = ultima.filter((m) => m.role === 'tool').map((m) => m.tool_call_id);
  expect(chiesti).toEqual(['l1', 'l1']);
  expect(risposti, 'ogni esito risponde all\'id scritto dal modello').toEqual(['l1', 'l1']);
  await expect(page.locator('.dash-activity', { hasText: 'Non partita' })).toHaveCount(0);
  await expect(page.locator('.dash-activity-seg-label')).toHaveCount(2);
});

// #2796.4 — il giro che ripete lettura e proposta chiude il turno e si conserva: al messaggio dopo torna al modello con
// gli id che aveva scritto lui, non con quelli resi unici per il diario, o la chat smette di rispondere.
test('il giro che chiude il turno con gli stessi id: al messaggio dopo il modello riceve i suoi id e la chat risponde', async ({ app }) => {
  test.setTimeout(120_000);
  const giro = { text: FRASE, toolCalls: [leggi('l1'), proposta('c1', false)] };
  const r = await turno(app, [giro, giro, { text: 'Il tema è quello di sistema.' }]);
  expect(r.chiamate).toBe(2);
  // La conferma aperta copre il tasto di invio: si scrive e si manda con Invio, senza rispondere alla proposta.
  await r.page.locator('#input').fill('e il tema com\'è?');
  await r.page.locator('#input').press('Enter');
  await expect(r.page.locator('.dash-bubble-filo', { hasText: 'Il tema è quello di sistema.' })).toBeVisible({ timeout: 30_000 });
  await expect(r.page.locator('#stopBtn')).toBeHidden({ timeout: 60_000 });
  const chiamate = await chiamateAlModello(app);
  expect(chiamate.length).toBe(3);
  const { chiesti, risposti, senzaChiamata } = idDellaRichiesta(chiamate[2]);
  expect(chiesti, 'i due giri del turno prima, il secondo compreso').toEqual(['l1', 'c1', 'l1', 'c1']);
  expect(risposti, 'ogni esito risponde all\'id scritto dal modello').toEqual(['l1', 'c1', 'l1', 'c1']);
  expect(senzaChiamata).toEqual([]);
});

test('la stessa proposta più volte nella stessa risposta: un pulsante, un nodo nel diario', async ({ app }) => {
  test.setTimeout(120_000);
  const r = await turno(app, [
    { text: FRASE, toolCalls: [proposta('d1', 'spento'), proposta('d2', 'off'), proposta('d3', 'spento')] },
    { text: 'Ti ho chiesto conferma: il pulsante è qui sopra.' },
  ]);
  expect(r.chiamate, 'una proposta e la sua copia: il modello riparte una volta per rispondere').toBeLessThanOrEqual(2);
  const nodi = r.page.locator('.dash-activity-seg-label');
  await expect(nodi).toHaveCount(1);
  await expect(nodi.first()).toContainText('Conferma chiesta');
  await expect(r.page.locator('.dash-activity', { hasText: 'Non partita' })).toHaveCount(0);
  await r.page.screenshot({ path: 'tests/.shots/chat-proposta-ripetuta-stessa-risposta.png' });
});
