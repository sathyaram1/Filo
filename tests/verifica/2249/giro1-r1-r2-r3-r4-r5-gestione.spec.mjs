// Verifica di #2249, giro 1: le prove dei rilievi, sull'app vera con server e modello finti (aiuti.mjs).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmState, confirmText, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { serverFinto, entraOwner } from './aiuti.mjs';

const PARTENZA = 'Testo di partenza delle istruzioni.';
const DOCS = {
  'config/credits': { limiteSettimanaleUsd: 11, postiMassimi: 25, ripiegoPagamento: true, chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }] },
  'config/automation': { enabled: true },
  'config/routines': { routinesEnabled: true, fixInstructions: PARTENZA, cap2: 3, cap1: 1 },
  'config/supportModels': {},
};
let s;
test.beforeAll(async () => { s = await serverFinto(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });

const chiamata = (argomenti, id = 'g1') => ({ toolCalls: [{ id, name: 'impostazioni', arguments: JSON.stringify(argomenti) }] });
const imposta = (chiave, valore) => chiamata({ azione: 'gestione_imposta', chiave, valore });
const ultima = async (app) => JSON.stringify((await chiamateAlModello(app)).at(-1));

async function cambiaDallaChat(app, page, chiave, valore, atteso) {
  await modelloFinto(app, [imposta(chiave, valore), { text: 'Cambiata.' }]);
  await chiedi(page, `cambia ${chiave}`);
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain(atteso);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Cambiata.' })).toBeVisible({ timeout: 15_000 });
}

test('r1 si trovano dalla chat anche le impostazioni della sezione «Impostazioni predefinite»', async ({ app }) => {
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [chiamata({ azione: 'gestione_leggi', cerca: 'modelli predefiniti' }), { text: 'Letti.' }]);
  await chiedi(page, 'che modello predefinito ha la chat, per tutti?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Letti.' })).toBeVisible({ timeout: 15_000 });
  expect(await ultima(app)).toContain('manage.html#predefiniti');
});

test('r2 la bozza che si sta scrivendo in Automazioni resta dopo un cambio dalla chat, anche uscendo dal campo', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  const campo = g.locator('#mgFixInstructions');
  await expect(campo).toHaveValue(PARTENZA, { timeout: 15_000 });
  await campo.click();
  await g.keyboard.press('Control+End');
  await g.keyboard.type(' E la mia bozza.');
  await shell.locator('.tab').first().click();
  await cambiaDallaChat(app, page, 'maxSessions', 5, 'Freno d\'emergenza → 5');
  await shell.locator('.tab').nth(1).click();
  await expect(campo).toHaveValue(`${PARTENZA} E la mia bozza.`);
  await g.locator('#mgCap2').click();
  await expect(g.locator('#mgMaxSessions')).toHaveValue('5', { timeout: 10_000 });
  await expect(campo).toHaveValue(`${PARTENZA} E la mia bozza.`);
});

test('r2 «Salva» premuto con calma dopo un cambio dalla chat salva la bozza, non il testo di prima', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  const campo = g.locator('#mgFixInstructions');
  await expect(campo).toHaveValue(PARTENZA, { timeout: 15_000 });
  await campo.click();
  await g.keyboard.press('Control+End');
  await g.keyboard.type(' E la mia bozza.');
  await shell.locator('.tab').first().click();
  await cambiaDallaChat(app, page, 'maxSessions', 5, 'Freno d\'emergenza → 5');
  await shell.locator('.tab').nth(1).click();
  await g.locator('#mgFixInstructionsSave').click({ delay: 400 });
  await expect.poll(() => s.patch.filter((p) => 'fixInstructions' in p.corpo).at(-1)?.corpo.fixInstructions, { timeout: 8_000 })
    .toBe(`${PARTENZA} E la mia bozza.`);
});

test('r3 «tetto dell\'account A» non propone di cambiare quello dell\'account B', async ({ app }) => {
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [imposta('tetto dell\'account A', 80), { text: 'Quale intendi?' }]);
  await chiedi(page, 'metti all\'80% il tetto dell\'account A');
  await expect.poll(async () => (await confirmText(page)) || (await page.locator('.dash-bubble-filo', { hasText: 'Quale intendi?' }).count()), { timeout: 15_000 }).toBeTruthy();
  expect(await confirmText(page)).not.toContain('account B');
  await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
});

test('r4 riaccendere un automatismo col segno «annulla» chiede la parola, come dalla chat', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await cambiaDallaChat(app, page, 'enabled', 'spento', 'Modalità automatica → spento');
  s.patch.length = 0;
  await page.locator('.dash-cambi-annulla', { hasText: 'annulla' }).first().evaluate((e) => e.click());
  await expect.poll(async () => !!(await confirmState(page))?.hasInput || s.patch.length > 0, { timeout: 10_000 }).toBe(true);
  expect(s.patch, 'niente si scrive prima della parola').toEqual([]);
  expect((await confirmState(page)).hasInput).toBe(true);
});

test('r5 un numero mai impostato prima: la riga «non si annulla» dice il motivo vero', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await cambiaDallaChat(app, page, 'cap3', 4, 'livello 3) → 4');
  const stato = page.locator('.dash-cambi-stato', { hasText: 'non si annulla' });
  await expect(stato).toHaveCount(1, { timeout: 10_000 });
  expect(await stato.getAttribute('title')).not.toMatch(/segreto/);
});
