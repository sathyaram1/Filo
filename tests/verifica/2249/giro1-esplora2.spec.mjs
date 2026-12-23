import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmState, confirmText, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { serverFinto, entraOwner } from './aiuti.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'verifica-2249');
let s;
const DOCS = {
  'config/credits': { limiteSettimanaleUsd: 11, sogliaLeggeraPct: 90, postiMassimi: 25, giorniPostoAttivo: 14, postiNuoviPerRete: 3, sogliaFrenoComunePct: 10, invitesMaxUses: 3, moltiplicatore: 3, margineFinitoUsd: 5, chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }], ripiegoPagamento: true },
  'config/automation': { enabled: true }, 'config/routines': { routinesEnabled: true, fixInstructions: 'Testo di partenza delle istruzioni.', cap2: 3, cap1: 1 }, 'config/supportModels': {},
};
test.beforeAll(async () => { mkdirSync(SHOTS, { recursive: true }); s = await serverFinto(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });
const imposta = (chiave, valore, id = 'g1') => ({ id, name: 'impostazioni', arguments: JSON.stringify({ azione: 'gestione_imposta', chiave, valore }) });
const ultima = async (app) => JSON.stringify((await chiamateAlModello(app)).at(-1));

test('A due cambi nello stesso turno', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [{ toolCalls: [imposta('limiteSettimanaleUsd', 15, 'a'), imposta('postiMassimi', 40, 'b')] }, { text: 'Fatti tutti e due.' }]);
  await chiedi(page, 'limite a 15 e posti a 40');
  for (const atteso of ['Limite settimanale → 15', 'Posti massimi → 40']) {
    await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain(atteso);
    await page.screenshot({ path: join(SHOTS, `due-${atteso.slice(0, 5)}.png`) });
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'ok');
  }
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatti tutti' })).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: join(SHOTS, 'due-fatti.png') });
  console.log('PATCH', JSON.stringify(s.patch));
  console.log('AL MODELLO', (await ultima(app)).slice(-1800));
  // il segno sulla bolla
  const segno = page.locator('.dash-cambi-segno, .dash-cambi button').first();
  console.log('SEGNI', await page.evaluate(() => [...document.querySelectorAll('[class*=dash-cambi]')].map((e) => `${e.tagName}.${e.className}:${e.textContent.slice(0, 200)}`).join('\n')));
});

test('B bozza nelle istruzioni', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  const campo = g.locator('#mgFixInstructions');
  await expect(campo).toHaveValue('Testo di partenza delle istruzioni.', { timeout: 15_000 });
  await campo.click();
  await g.keyboard.press('Control+End');
  await g.keyboard.type(' E una bozza lunga che sto ancora scrivendo.');
  await shell.locator('.tab').first().click();
  await modelloFinto(app, [{ toolCalls: [imposta('maxSessions', 5)] }, { text: 'Fatto.' }]);
  await chiedi(page, 'freno a 5');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Freno');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 15_000 });
  await shell.locator('.tab').nth(1).click();
  await expect(g.locator('#mgMaxSessions')).toBeVisible();
  console.log('SUBITO', await campo.inputValue(), '| attivo', await g.evaluate(() => document.activeElement?.id));
  await g.locator('#mgCap2').click();
  await g.waitForTimeout(1500);
  console.log('DOPO IL CLIC ALTROVE', await campo.inputValue(), '| maxSessions', await g.locator('#mgMaxSessions').inputValue());
});

test('B2 bozza in un campo già lasciato', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  const campo = g.locator('#mgFixInstructions');
  await expect(campo).toHaveValue('Testo di partenza delle istruzioni.', { timeout: 15_000 });
  await campo.fill('bozza nuova non salvata');
  await campo.blur();
  await g.waitForTimeout(800);
  console.log('SENZA CHAT', await campo.inputValue());
  await app.evaluate(() => { globalThis.__reqMain('./services/broadcast').broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.GESTIONE_CAMBIATA, scheda: 'automation' }); });
  await g.waitForTimeout(1500);
  console.log('DOPO UN CAMBIO DALLA CHAT', await campo.inputValue());
});

test('D annulla dal segno riaccende un automatismo', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [{ toolCalls: [imposta('enabled', 'spento')] }, { text: 'Spenta.' }]);
  await chiedi(page, 'spegni la modalità automatica');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Modalità automatica → spento');
  console.log('INPUT', (await confirmState(page)).hasInput);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Spenta.' })).toBeVisible({ timeout: 15_000 });
  s.patch.length = 0;
  const b = page.locator('.dash-cambi-annulla', { hasText: 'annulla' }).first();
  await b.evaluate((e) => e.click());
  await page.waitForTimeout(2000);
  console.log('CONFERMA?', JSON.stringify(await confirmState(page)));
  console.log('PATCH', JSON.stringify(s.patch));
  await page.screenshot({ path: join(SHOTS, 'segno-annullato.png') });
});

test('F cap mai impostato', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [{ toolCalls: [imposta('cap3', 4)] }, { text: 'Fatto cap.' }]);
  await chiedi(page, 'correzioni di livello 3 a 4');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Correzioni');
  console.log('RIQUADRO', await confirmText(page));
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto cap.' })).toBeVisible({ timeout: 15_000 });
  console.log('AL MODELLO', (await ultima(app)).slice(-500));
  console.log('SEGNI', await page.evaluate(() => [...document.querySelectorAll('.dash-cambi-stato')].map((e) => `${e.textContent}|${e.title}`).join('\n')));
});

test('G testo lungo, HTML e tema scuro', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await modelloFinto(app, [{ toolCalls: [imposta('fixInstructions', `<img src=x onerror=alert(1)> **grassetto**\nseconda riga 🙂 ${'parola '.repeat(300)}FINE`)] }, { text: 'Fatto testo.' }]);
  await chiedi(page, 'cambia le istruzioni di chi corregge');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Istruzioni');
  console.log('RIQUADRO', (await confirmText(page)).slice(0, 400), '...', (await confirmText(page)).slice(-400));
  await page.screenshot({ path: join(SHOTS, 'testo-lungo-scuro.png') });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto testo.' })).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: join(SHOTS, 'testo-lungo-fatto.png') });
  console.log('AL MODELLO', (await ultima(app)).slice(-700));
});

test('H server giù e lettura', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  s.giu = true;
  await modelloFinto(app, [{ toolCalls: [imposta('tetto elargibile', 15)] }, { text: 'Il server non risponde.' }]);
  const t = Date.now();
  await chiedi(page, 'tetto a 15');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'non risponde' })).toBeVisible({ timeout: 40_000 });
  console.log('MS', Date.now() - t, 'AL MODELLO', (await ultima(app)).slice(-500));
  await page.screenshot({ path: join(SHOTS, 'server-giu.png') });
});
