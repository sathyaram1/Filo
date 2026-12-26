// Riallineamento di #3431: lo slot del giudice di design dentro l'elenco condiviso con la chat dell'owner (#2249).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { GESTIONE } from '../../helpers/gestione.mjs';
import { serverDiGestione, entraOwner } from '../../helpers/gestioneServer.mjs';
import { home, modelloFinto, chiamateAlModello, chiedi } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmState, confirmText, fillConfirmInput, scrollConfirmToEnd } from '../../helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots', 'verifica-3431');
const DOCS = {
  'config/automation': { enabled: false, routinesEnabled: true },
  'config/supportModels': { judge1: 'alfa', judgeDesign: 'alfa', summary: 'alfa' },
  'config/models': {
    modelRegistry: { alfa: { provider: 'openrouter', model: 'deepseek/deepseek-v4-pro' }, beta: { provider: 'openrouter', model: 'deepseek/deepseek-v4-flash' } },
    models: { filo_chat: 'alfa' },
  },
};
let s;
test.beforeAll(async () => { mkdirSync(SHOTS, { recursive: true }); s = await serverDiGestione(); });
test.afterAll(async () => { await s.chiudi(); });
test.beforeEach(() => { s.azzera(DOCS); });
const chiamata = (argomenti, id = 'g1') => ({ toolCalls: [{ id, name: 'impostazioni', arguments: JSON.stringify(argomenti) }] });

test('il giudice di design si legge e si cambia dalla chat con la parola «conferma», e Automazioni aperta lo mostra', async ({ app, shell, openTab }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  const slot = (nome) => g.locator(`#mgSmChain-${nome} .sn-chain-input`).first();
  await expect(slot('judgeDesign')).toHaveValue('alfa', { timeout: 15_000 });
  const nomi = await g.locator('.mg-sm-slot > label').allTextContents();
  console.log('slot in pagina:', nomi.join(' | '));
  expect(nomi).toContain('Giudice di design');
  expect(nomi.join()).not.toMatch(/priorit/i);
  await slot('judge2').fill('in scrittura');
  await g.locator('.mg-sm-slot[data-slot="judgeDesign"]').scrollIntoViewIfNeeded();
  await g.screenshot({ path: join(SHOTS, 'slot.png') });
  await shell.locator('.tab').first().click();

  await modelloFinto(app, [chiamata({ azione: 'gestione_leggi', cerca: 'giudice' }), { text: 'Letti.' }]);
  await chiedi(page, 'che modelli hanno i giudici?');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Letti.' })).toBeVisible({ timeout: 15_000 });
  const letto = JSON.stringify((await chiamateAlModello(app)).at(-1));
  expect(letto).toMatch(/\[giudice\.judgeDesign\] Modello di «Giudice di design»[^\n]*: alfa/);
  expect(letto).not.toMatch(/judgePriority|Giudice priorit/);

  await modelloFinto(app, [chiamata({ azione: 'gestione_imposta', chiave: 'modello giudice di design', valore: 'beta' }, 'g2'), { text: 'Cambiato.' }]);
  await chiedi(page, 'metti beta al giudice di design');
  await expect.poll(() => confirmText(page), { timeout: 15_000 }).toContain('→ beta');
  expect((await confirmState(page)).hasInput, 'chiede la parola').toBe(true);
  await page.screenshot({ path: join(SHOTS, 'riquadro.png') });
  await fillConfirmInput(page, 'conferma');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => s.patch.at(-1), { timeout: 10_000 }).toEqual({ doc: 'config/supportModels', valori: { judgeDesign: 'beta' } });
  await expect(slot('judgeDesign')).toHaveValue('beta', { timeout: 10_000 });
  await expect(slot('judge2')).toHaveValue('in scrittura');
});

test('senza una scelta salvata la chat dice il modello di partenza del giudice di design, come la pagina', async ({ app, openTab }) => {
  s.azzera({ ...DOCS, 'config/supportModels': { judge1: 'alfa' } });
  await home(app);
  await entraOwner(app, s.base);
  const g = await openTab(`${GESTIONE}#automation`);
  await expect(g.locator('#mgSmChain-judgeDesign .sn-chain-input').first()).toHaveValue('opusAlto', { timeout: 15_000 });
  const v = await app.evaluate(async () => {
    const { voci } = await globalThis.__reqMain('./services/gestioneDaChat').leggi('giudice di design');
    return voci.filter((x) => x.voce.chiave === 'giudice.judgeDesign').map((x) => x.valore);
  });
  expect(v).toEqual(['opusAlto']);
});
