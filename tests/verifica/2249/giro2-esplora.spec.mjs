import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmState, confirmText, fillConfirmInput, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'v2249');
const DOCS = {
  'config/credits': { limiteSettimanaleUsd: 11, postiMassimi: 25, chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }], ripiegoPagamento: true },
  'config/automation': { enabled: false, routinesEnabled: true },
  'config/routines': { routinesEnabled: true, fixInstructions: 'Testo di partenza. '.repeat(120), cap2: 3, cap1: 1 },
  'config/supportModels': { judge1: 'alfa' },
  'config/models': {
    modelRegistry: { alfa: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' }, beta: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' } },
    models: { filo_chat: 'alfa', explain: 'alfa' },
    excludedProviders: ['Azzurro', 'Verde'],
    excludedProviderReasons: [{ name: 'Azzurro', kind: 'privacy', note: 'tiene i testi trenta giorni' }, { name: 'Verde', kind: '', note: '' }],
  },
};
let s;
test.beforeAll(async () => { mkdirSync(SHOTS, { recursive: true }); s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });

const chiamata = (argomenti, id = 'g1') => ({ id, name: 'impostazioni', arguments: JSON.stringify(argomenti) });
const imposta = (chiave, valore, id) => chiamata({ azione: 'gestione_imposta', chiave, valore }, id);
const giro = (...c) => ({ toolCalls: c });
const ultima = async (app) => JSON.stringify((await chiamateAlModello(app)).at(-1));
async function ok(page, parola) {
  if (parola) await fillConfirmInput(page, parola);
  await scrollConfirmToEnd(page);
  await clickConfirm(page, parola ? 'danger' : 'ok');
}

test('A motivo di un fornitore escluso dopo togli e annulla', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [giro(imposta('fornitori esclusi', 'togli Azzurro')), { text: 'Tolto.' }]);
  await chiedi(page, 'togli Azzurro dai fornitori esclusi');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Fornitori esclusi');
  await page.screenshot({ path: join(SHOTS, 'esclusi.png') });
  console.log('[A]', await confirmText(page));
  await ok(page, 'conferma');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Tolto.' })).toBeVisible({ timeout: 15_000 });
  console.log('[A] dopo togli', JSON.stringify(s.documenti['config/models'].excludedProviderReasons));
  const r = await app.evaluate(async () => globalThis.SN_REGISTRO_CAMBI.annulla(null, { confermato: true }));
  console.log('[A] annulla', JSON.stringify(r).slice(0, 200), JSON.stringify(s.documenti['config/models'].excludedProviders), JSON.stringify(s.documenti['config/models'].excludedProviderReasons));
  expect(s.documenti['config/models'].excludedProviderReasons.find((x) => x.name === 'Azzurro').note).toBe('tiene i testi trenta giorni');
});

test('A2 rimetti i fornitori esclusi predefiniti', async ({ app }) => {
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [giro(imposta('fornitori esclusi', 'predefinito')), { text: 'Rimessi.' }]);
  await chiedi(page, 'rimetti i fornitori esclusi predefiniti');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Fornitori esclusi');
  console.log('[A2]', await confirmText(page));
  console.log('[A2] di serie', await app.evaluate(() => JSON.stringify(globalThis.SN_CONST.DEFAULT_EXCLUDED_PROVIDERS)));
});

test('B due cambi nello stesso turno, autonomia al massimo', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await app.evaluate(async () => globalThis.SN_STORAGE.updateSettings({ autonomia: 5, security: { autonomia: 5 } }));
  await modelloFinto(app, [giro(imposta('modello.filo_chat', 'beta', 'a'), imposta('modello.explain', 'beta', 'b')), { text: 'Fatti.' }]);
  await chiedi(page, 'metti beta alla chat e a spiega');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Home');
  console.log('[B]', await confirmText(page));
  await page.screenshot({ path: join(SHOTS, 'modello.png') });
  await ok(page);
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Spiega');
  await ok(page);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatti.' })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, 'modello-fatti.png') });
  console.log('[B]', JSON.stringify(s.documenti['config/models'].models), (await ultima(app)).slice(-1500));
  expect(s.documenti['config/models'].models).toMatchObject({ filo_chat: 'beta', explain: 'beta' });
});

test('E testo lungo scuro', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await modelloFinto(app, [giro(imposta('istruzioni per chi corregge', 'Nuovo <b>testo</b> con «virgolette»\nsu due righe.')), { text: 'Fatto.' }]);
  await chiedi(page, 'cambia le istruzioni');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('Istruzioni');
  await page.screenshot({ path: join(SHOTS, 'testo-lungo-scuro.png') });
  const st = await confirmState(page);
  console.log('[E]', JSON.stringify(st).slice(0, 700));
  await ok(page, 'conferma');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto.' })).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: join(SHOTS, 'testo-lungo-fatto.png') });
  expect(s.documenti['config/routines'].fixInstructions).toContain('su due righe');
});

test('G lettura di tutto e per domanda: quanto pesa e se arriva intera', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  let n = 0;
  for (const cerca of ['', 'modelli predefiniti', 'modello traduzione', 'modello predefinito della traduzione', 'limite settimanale']) {
    n += 1;
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await modelloFinto(app, [giro(chiamata({ azione: 'gestione_leggi', cerca }, `l${n}`)), { text: `Letto ${n}.` }]);
    await chiedi(page, `leggi ${n}`);
    await expect(page.locator('.dash-bubble-filo', { hasText: `Letto ${n}.` })).toBeVisible({ timeout: 15_000 });
    const m = (await chiamateAlModello(app)).at(-1).filter((x) => x.role === 'tool').at(-1);
    console.log(`[G] «${cerca}»`, m.content.length, m.content.slice(0, 500), '\n ... ', m.content.slice(-400));
  }
  await page.screenshot({ path: join(SHOTS, 'letture.png') });
});

test('H annulla dopo che la pagina ha cambiato ancora, e senza accesso', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await modelloFinto(app, [giro(imposta('limite settimanale', 15)), { text: 'Ecco.' }]);
  await chiedi(page, 'limite a 15');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('15');
  await ok(page);
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Ecco.' })).toBeVisible({ timeout: 15_000 });
  s.documenti['config/credits'].limiteSettimanaleUsd = 30;
  await page.locator('.dash-cambi-annulla', { hasText: 'annulla' }).first().evaluate((e) => e.click());
  await page.waitForTimeout(1500);
  console.log('[H]', s.documenti['config/credits'].limiteSettimanaleUsd, await confirmText(page));
  await page.screenshot({ path: join(SHOTS, 'annulla-dopo.png') });
});

test('I server giù: il rifiuto si capisce', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  await app.evaluate(() => { globalThis.__f = globalThis.fetch; globalThis.fetch = async () => { throw new TypeError('fetch failed'); }; });
  await modelloFinto(app, [giro(imposta('limite settimanale', 15)), { text: 'Non va.' }]);
  await chiedi(page, 'limite a 15');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Non va.' })).toBeVisible({ timeout: 30_000 });
  console.log('[I]', (await ultima(app)).slice(-600));
  await page.screenshot({ path: join(SHOTS, 'giu.png') });
});

test('J gestione scura e chiara con le voci', async ({ app, openTab }) => {
  await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#predefiniti`);
  await expect(g.locator('#saveBtn')).toBeVisible({ timeout: 15_000 });
  await g.waitForTimeout(800);
  await g.screenshot({ path: join(SHOTS, 'predefiniti.png') });
});
