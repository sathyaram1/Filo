// Giro 3 di #2249, dopo il riallineamento: dove il lavoro e main si toccano (stime di costo, sessioni fino a 40).
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const DOCS = {
  'config/credits': { limiteSettimanaleUsd: 11, postiMassimi: 25 },
  'config/automation': { enabled: false, routinesEnabled: true },
  'config/routines': { routinesEnabled: true, maxSessions: 12 },
  'config/models': {
    modelRegistry: { alfa: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' }, beta: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' } },
    models: { filo_chat: 'alfa', explain: 'alfa' },
  },
};
let s;
test.beforeAll(async () => { s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });
const chiamata = (a) => ({ toolCalls: [{ id: 'g1', name: 'impostazioni', arguments: JSON.stringify(a) }] });

test('il freno d’emergenza a 40, il massimo nuovo di main, si imposta dalla chat e la pagina aperta lo mostra', async ({ app, shell, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  await expect(g.locator('#mgMaxSessions')).toHaveValue('12', { timeout: 15_000 });
  await expect(g.locator('#mgMaxSessions')).toHaveAttribute('max', '40');
  await expect(g.locator('#mgRiservatiTetto')).toHaveValue('20');
  await expect(g.locator('#mgRiservatiTetto')).toHaveAttribute('max', '40');
  await g.locator('#mgRiservatiTetto').fill('33');
  await shell.locator('.tab').first().click();
  await modelloFinto(app, [chiamata({ azione: 'gestione_imposta', chiave: 'maxSessions', valore: 40 }), { text: 'Fatto quaranta.' }]);
  await chiedi(page, 'porta il freno a 40');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('40');
  expect(await confirmText(page)).toContain('Adesso: 12');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Fatto quaranta.' })).toBeVisible({ timeout: 15_000 });
  expect(s.documenti['config/routines'].maxSessions).toBe(40);
  await expect(g.locator('#mgMaxSessions')).toHaveValue('40', { timeout: 10_000 });
  await expect(g.locator('#mgRiservatiTetto'), 'la bozza resta').toHaveValue('33');

  await modelloFinto(app, [chiamata({ azione: 'gestione_leggi', cerca: 'riservati' }), { text: 'Letto.' }]);
  await chiedi(page, 'quante sessioni ha la routine riservati?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Letto.' })).toBeVisible({ timeout: 15_000 });
  const letto = (await chiamateAlModello(app)).at(-1).filter((x) => x.role === 'tool').at(-1).content;
  console.log(letto);
  expect(letto).toMatch(/riservati insieme[^\n]*20/i);
});

test('il modulo dei costi serve sia la stima del predefinito in chat sia le modalità del modello', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const tipi = await app.evaluate(() => {
    const C = globalThis.__reqMain('./services/costoModelli');
    return [typeof C.modalita, typeof C.stimaPredefinito, C.modalita('inesistente/x')];
  });
  expect(tipi).toEqual(['function', 'function', null]);
  await modelloFinto(app, [chiamata({ azione: 'gestione_imposta', chiave: 'modello.filo_chat', valore: 'beta' }), { text: 'Fatto.' }]);
  await chiedi(page, 'metti beta alla chat per tutti');
  await expect.poll(() => confirmText(page), { timeout: 20_000 }).toContain('beta');
  const t = await confirmText(page);
  console.log(t);
  expect(t).toMatch(/credit|\$|listino/i);
});
