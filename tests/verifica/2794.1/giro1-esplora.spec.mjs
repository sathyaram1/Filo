// Verifica #2794.1, giro 1: le parole del no ai pannelli e l'evento riaperto, sulle strade non provate dal lavoro.

import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { clickConfirm, scrollConfirmToEnd, fillConfirmInput, CONFIRM_HOST } from '../../helpers/confirm.mjs';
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
async function ripresaDopo(app, page, testo) {
  await expect(page.locator('.dash-bubble-filo', { hasText: testo })).toBeVisible({ timeout: 10_000 });
  const ch = await chiamateAlModello(app);
  const ripresa = ch[ch.length - 1];
  return testoDi(ripresa[ripresa.length - 1]);
}
const NO_A = (domanda) => new RegExp(`NON fatta, l'utente ha detto NO alla conferma \\(non riproporla da te[^\\n]*\\): ${domanda}`);
const PULISCI = { id: 'i1', name: 'PULISCI_TAB', arguments: '{}' };

test('riaperta la chat, OK al comando e no all\'eliminazione dall\'archivio: la ripresa dice il no con la domanda', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartellaTemporanea('verifica-2794-');
  try {
    const page = await home(app);
    await app.evaluate(async () => {
      await globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } });
      for (const i of [1, 2]) await globalThis.SN_ARCHIVED_TABS.archive({ url: `https://vecchia-${i}.test/`, title: `Vecchia ${i}`, closedAt: new Date().toISOString() });
    });
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [
      { toolCalls: [{ id: 'a1', name: 'CANCELLA_ARCHIVIO', arguments: '{"tutto":true}' }, mkdir('c1', dir, 'venti')] },
      { text: 'Ti chiedo due conferme.' }, { text: 'RIPRESO RIAPERTA ARCHIVIO' },
    ]);
    await chiedi(page, 'svuota l\'archivio e crea la cartella venti');
    await expect(page.locator('.dash-delete-panel .dash-action-btn-danger')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const chat = await chatCon(app, 'svuota l\'archivio e crea la cartella venti');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id);
    const elimina = page.locator('.dash-delete-panel .dash-action-btn-danger');
    await expect(elimina, 'riaperta, l\'eliminazione si chiede ancora').toHaveCount(1, { timeout: 8_000 });
    await okAlBottone(page, page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Creo la cartella venti' }));
    await elimina.click();
    await clickConfirm(page, 'cancel', { timeout: 5_000 });
    const ultimo = await ripresaDopo(app, page, 'RIPRESO RIAPERTA ARCHIVIO');
    expect(ultimo).toMatch(/fatta: Comando eseguito[^\n]*venti/);
    expect(ultimo).toMatch(NO_A('Svuotare l\'archivio'));
    expect(ultimo).not.toMatch(/CANCELLA_ARCHIVIO/);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

test('no al riordino PRIMA dell\'OK al comando: la ripresa dice il no con la domanda', async ({ app }) => {
  test.setTimeout(60_000);
  const dir = cartellaTemporanea('verifica-2794-');
  try {
    const page = await home(app);
    await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true } }));
    await livelloAutonomia(app, 'conservativo');
    await modelloFinto(app, [{ toolCalls: [PULISCI, mkdir('c1', dir, 'ventuno')] }, { text: 'Ti chiedo due conferme.' }, { text: 'RIPRESO NO PRIMA' }]);
    await chiedi(page, 'riordina le schede e crea la cartella ventuno');
    const riordino = page.locator('.dash-action-btn', { hasText: 'Riordina e archivia' });
    await expect(riordino).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await riordino.click();
    await clickConfirm(page, 'cancel', { timeout: 10_000 });
    await page.waitForTimeout(800);
    expect((await chiamateAlModello(app)).length, 'il no da solo non fa ripartire').toBe(2);
    await okAlBottone(page, page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Creo la cartella ventuno' }));
    const ultimo = await ripresaDopo(app, page, 'RIPRESO NO PRIMA');
    expect(ultimo).toMatch(/fatta: Comando eseguito[^\n]*ventuno/);
    expect(ultimo).toMatch(NO_A('Riordinare le schede e archiviare quelle non più utili'));
    expect(ultimo).not.toMatch(/PULISCI_TAB/);
  } finally {
    await ripristina(app);
    togliCartella(dir);
  }
});

const campoIcs = (f, campo) => {
  const testo = readFileSync(f, 'utf8').replace(/\r?\n[ \t]/g, '');
  return ((testo.match(new RegExp(`^${campo}:(.*)$`, 'm')) || [])[1] || '').trim();
};
test('l\'evento aggiunto dalla chat riaperta ha il luogo come in diretta', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(({ shell }) => {
    globalThis.__openPathVero = shell.openPath;
    globalThis.__icsAperti = [];
    shell.openPath = async (f) => { globalThis.__icsAperti.push(f); return ''; };
  });
  const luogo = 'Ospedale San Paolo\nPadiglione B, secondo piano';
  try {
    const evento = { id: 'e1', name: 'EVENTO_CALENDARIO', arguments: JSON.stringify({ data: '2026-12-10', ora: '10:00', titolo: 'Visita', luogo }) };
    await modelloFinto(app, [{ text: 'Ecco la visita.', toolCalls: [evento] }, { text: '' }]);
    await chiedi(page, 'visita il 10 alle 10 al San Paolo, padiglione B');
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Aggiungi al calendario' });
    await expect(bottone).toHaveCount(1, { timeout: 8_000 });
    await bottone.click();
    await expect.poll(async () => (await app.evaluate(() => globalThis.__icsAperti.length)), { timeout: 10_000 }).toBe(1);
    await page.goto('filo://dashboard/dashboard.html');
    await modelloFinto(app, [{ text: 'Ecco di nuovo la visita.', toolCalls: [evento] }, { text: '' }]);
    await chiedi(page, 'segna la visita al San Paolo, padiglione B');
    await expect(page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Aggiungi al calendario' })).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const chat = await chatCon(app, 'segna la visita al San Paolo, padiglione B');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id);
    const riaperto = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Aggiungi al calendario' });
    await expect(riaperto).toHaveCount(1, { timeout: 8_000 });
    await riaperto.click();
    await expect.poll(async () => (await app.evaluate(() => globalThis.__icsAperti.length)), { timeout: 10_000 }).toBe(2);
    const [inDiretta, daRiaperta] = (await app.evaluate(() => globalThis.__icsAperti)).map((f) => campoIcs(f, 'LOCATION'));
    expect(inDiretta, 'in diretta il luogo va a capo').toContain('Ospedale San Paolo\\nPadiglione B');
    expect(daRiaperta, 'riaperta, lo stesso luogo').toBe(inDiretta);
  } finally {
    await app.evaluate(({ shell }) => { if (globalThis.__openPathVero) shell.openPath = globalThis.__openPathVero; });
    await ripristina(app);
  }
});
