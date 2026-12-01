// Verifica #2794 giro 1: porte del no che viaggia con la ripresa, pannelli in sospeso, schede da chiudere riaperte.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, confirmText, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const chatsDellaHome = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chatsDellaHome(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
const dimenticaLaMemoria = (app, id) => app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
async function riapri(app, page, id) {
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
}
async function okAlBottone(page, bottone) {
  await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 5_000 });
  if (await page.locator(`${CONFIRM_HOST} input`).count()) await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(bottone).toHaveText(/^✓/, { timeout: 10_000 });
}
const mkdir = (id, dir, nome) => ({ id, name: 'ESEGUI_COMANDO', arguments: JSON.stringify({ comando: `mkdir "${join(dir, nome)}"`, spiegazione: `Creo la cartella ${nome}` }) });
const testoDi = (m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content || ''));
const senzaIcona = (t) => String(t || '').replace(/^[^A-Za-zÀ-ÿ]+/, '').trim();
const NO = /NON fatta, l'utente ha detto NO alla conferma \(non riproporla da te/;

test('a riaperta, no al primo bottone e OK al secondo: la ripresa porta il no con le sue parole', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartellaTemporanea('verifica-2794-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [
      { text: 'Creo le due cartelle.', toolCalls: [mkdir('c1', dir, 'sei'), mkdir('c2', dir, 'otto')] },
      { text: 'Aspetto i tuoi OK.' },
      { text: 'RIPRESA.' },
    ]);
    await chiedi(page, 'crea le cartelle sei e otto');
    await expect(page.locator('.dash-bubble-filo', { hasText: 'Aspetto i tuoi OK' })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const chat = await chatCon(app, 'crea le cartelle sei e otto');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id);
    const bottoni = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: /Creo la cartella/ });
    await expect(bottoni).toHaveCount(2, { timeout: 8_000 });
    await bottoni.filter({ hasText: 'sei' }).click();
    await clickConfirm(page, 'cancel', { timeout: 5_000 });
    await page.waitForTimeout(1200);
    await okAlBottone(page, bottoni.filter({ hasText: 'otto' }));
    await expect(page.locator('.dash-bubble-filo', { hasText: 'RIPRESA.' })).toBeVisible({ timeout: 10_000 });
    const ch = await chiamateAlModello(app);
    const ripresa = ch[ch.length - 1];
    const tutto = ripresa.map(testoDi).join('\n');
    console.log('RIPRESA-A>>>', tutto.slice(-2500));
    expect(tutto).toMatch(/fatta: Comando eseguito[^\n]*otto/);
    expect(tutto).toMatch(new RegExp(`${NO.source}[^\\n]*sei`));
    expect(tutto).not.toMatch(/non l'aveva ancora data/);
    expect(existsSync(join(dir, 'sei'))).toBe(false);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('f in diretta, riordino e comando: OK al comando, no al riordino, la ripresa dice il no con la domanda', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartellaTemporanea('verifica-2794-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [
      { toolCalls: [{ id: 'i1', name: 'PULISCI_TAB', arguments: '{}' }, mkdir('c1', dir, 'undici')] },
      { text: 'Ti chiedo due conferme.' }, { text: 'RIPRESO CON TUTTO' },
    ]);
    await chiedi(page, 'riordina le schede e crea la cartella undici');
    const riordino = page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' });
    await expect(riordino).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await okAlBottone(page, page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Creo la cartella undici' }));
    await riordino.click();
    await clickConfirm(page, 'cancel', { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'RIPRESO CON TUTTO' })).toBeVisible({ timeout: 10_000 });
    const ch = await chiamateAlModello(app);
    const ultimo = testoDi(ch[ch.length - 1][ch[ch.length - 1].length - 1]);
    console.log('RIPRESA-F>>>', JSON.stringify(ch[ch.length - 1].slice(-4), null, 1).slice(-5000));
    expect(ch[ch.length - 1].map(testoDi).join('\n')).toMatch(new RegExp(`${NO.source}[^\\n]*Riordinare le schede`));
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('b riaperta, riordino e comando: OK al comando, no al riordino, la ripresa porta il no', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartellaTemporanea('verifica-2794-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [
      { toolCalls: [{ id: 'i1', name: 'PULISCI_TAB', arguments: '{}' }, mkdir('c1', dir, 'nove')] },
      { text: 'Ti chiedo due conferme.' }, { text: 'RIPRESO CON TUTTO' },
    ]);
    await chiedi(page, 'riordina le schede e crea la cartella nove');
    await expect(page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' })).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const rigaLive = await page.locator('.dash-activity .dash-activity-row').allTextContents();
    console.log('RIGHE-LIVE-B>>>', JSON.stringify(rigaLive));
    const chat = await chatCon(app, 'riordina le schede e crea la cartella nove');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id);
    await expect(page.locator('.dash-bubble-user', { hasText: 'riordina le schede' })).toBeVisible({ timeout: 8_000 });
    await page.waitForTimeout(800);
    console.log('RIGHE-RIAPERTA-B>>>', JSON.stringify(await page.locator('.dash-bubble-filo .dash-activity-row').allTextContents()));
    console.log('BOTTONI-RIAPERTA-B>>>', JSON.stringify(await page.locator('.dash-bubble-filo .dash-action-btn').allTextContents()));
    await okAlBottone(page, page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Creo la cartella nove' }));
    const riordino = page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' });
    await expect(riordino).toBeVisible({ timeout: 5_000 });
    await riordino.click();
    await clickConfirm(page, 'cancel', { timeout: 10_000 });
    await expect(page.locator('.dash-bubble-filo', { hasText: 'RIPRESO CON TUTTO' })).toBeVisible({ timeout: 10_000 });
    const ch = await chiamateAlModello(app);
    const tutto = ch[ch.length - 1].map(testoDi).join('\n');
    console.log('RIPRESA-B>>>', tutto.slice(-2500));
    expect(tutto).toMatch(/fatta: Comando eseguito[^\n]*nove/);
    expect(tutto).toMatch(NO);
    expect(tutto).not.toMatch(/non l'aveva ancora data/);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('c il riordino lasciato in sospeso: la riga della domanda è la stessa in diretta e riaperta', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  await modelloFinto(app, [{ toolCalls: [{ id: 'i1', name: 'PULISCI_TAB', arguments: '{}' }] }, { text: 'Valuto le schede.' }]);
  await chiedi(page, 'riordina le schede');
  await expect(page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
  const live = page.locator('.dash-activity .dash-activity-row', { hasText: 'Conferma chiesta' });
  await expect(live).toHaveCount(1, { timeout: 5_000 });
  const inDiretta = senzaIcona(await live.textContent());
  console.log('C-LIVE>>>', inDiretta);
  const chat = await chatCon(app, 'riordina le schede');
  await dimenticaLaMemoria(app, chat.id);
  await riapri(app, page, chat.id);
  await expect(page.locator('.dash-bubble-user', { hasText: 'riordina le schede' })).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(1000);
  const tutte = await page.locator('.dash-bubble-filo .dash-activity-row').allTextContents();
  console.log('C-RIAPERTA>>>', JSON.stringify(tutte));
  const riaperta = tutte.map(senzaIcona).filter((t) => t.startsWith('Conferma chiesta'));
  if (riaperta.length) expect(riaperta[0]).toBe(inDiretta);
  await ripristina(app);
});

test('d schede da chiudere lasciate in sospeso: riaperta dopo un riavvio, l\'OK al bottone le chiude', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await openTab(testServer.html('<title>Alfa</title><p>alfa'));
  await openTab(testServer.html('<title>Beta</title><p>beta', { pubblico: true }));
  const titoli = async () => (await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs.map((t) => t.title)));
  await expect.poll(titoli, { timeout: 10_000 }).toEqual(expect.arrayContaining(['Alfa', 'Beta']));
  const h = (await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).tabs)).find((t) => String(t.url).startsWith('filo://newtab'));
  await shell.evaluate((id) => window.filoShell.tabs.activate(id), h.id);
  try {
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ text: 'Te lo chiedo.', toolCalls: [{ id: 'k1', name: 'CHIUDI_SCHEDE', arguments: JSON.stringify({ tutte: true }) }] }, { text: '' }, { text: '' }]);
    await chiedi(page, 'chiudi tutte le altre schede');
    await expect.poll(() => confirmText(page), { timeout: 20_000 }).toMatch(/Alfa|Beta/);
    await expect.poll(async () => (await chatCon(app, 'chiudi tutte le altre schede'))?.messages.flatMap((m) => m.esiti || []).map((v) => v.esito), { timeout: 8_000 })
      .toEqual(['chiesto']);
    const chat = await chatCon(app, 'chiudi tutte le altre schede');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id);
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn-primary');
    await expect(bottone).toHaveCount(1, { timeout: 8_000 });
    await bottone.click();
    await expect.poll(() => confirmText(page), { timeout: 10_000 }).toMatch(/Alfa|Beta/);
    await scrollConfirmToEnd(page).catch(() => {});
    await clickConfirm(page, 'ok');
    await expect.poll(titoli, { timeout: 10_000 }).not.toEqual(expect.arrayContaining(['Alfa']));
    expect(await titoli()).not.toContain('Beta');
    await expect(bottone).toHaveText(/^✓/, { timeout: 10_000 });
  } finally {
    await ripristina(app);
  }
});

test('e un no al bottone dato dopo il turno: il diario in diretta dice il no come la chat riaperta', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartellaTemporanea('verifica-2794-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ text: 'Creo la cartella.', toolCalls: [mkdir('c1', dir, 'dieci')] }, { text: 'Aspetto il tuo OK.' }]);
    await chiedi(page, 'crea la cartella dieci');
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Creo la cartella dieci' });
    await bottone.click();
    await clickConfirm(page, 'cancel', { timeout: 5_000 });
    const righe = page.locator('.dash-activity .dash-activity-row');
    await expect.poll(async () => (await chatCon(app, 'crea la cartella dieci'))?.messages.flatMap((m) => m.esiti || []).map((v) => v.motivo), { timeout: 8_000 })
      .toEqual(['detto no alla conferma']);
    await page.waitForTimeout(800);
    const live = (await righe.allTextContents()).map(senzaIcona);
    console.log('E-LIVE>>>', JSON.stringify(live));
    const chat = await chatCon(app, 'crea la cartella dieci');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id);
    await expect(page.locator('.dash-bubble-user', { hasText: 'crea la cartella dieci' })).toBeVisible({ timeout: 8_000 });
    await page.waitForTimeout(800);
    const riaperta = (await page.locator('.dash-bubble-filo .dash-activity-row').allTextContents()).map(senzaIcona);
    console.log('E-RIAPERTA>>>', JSON.stringify(riaperta));
    expect(live.filter((t) => /Conferma chiesta/.test(t))).toEqual([]);
    expect(live).toEqual(riaperta);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});
