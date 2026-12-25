import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';
const MODELLI = {
  sanitizer: 'a', judge1: 'a', judge2: 'a', judge3: 'a', judgeDynamic: 'a', judgeDesign: 'opusAlto', judgeRedTeam: 'a', summary: '',
  manageSearch: '', manageSearchClassifier: '',
  judgeRegistry: { a: { provider: 'openrouter', model: 'acme/aperto-1' } },
  openrouterKeyPresent: true, judgeTimeoutMs: 60000,
};
const cella = (chiamate, spesa, senzaCosto = 0) => ({ chiamate, spesa, senzaCosto });
const RIGHE = ['judge1', 'judge2', 'judge3', 'judgeDynamic', 'judgeDesign', 'judgeRedTeam', 'summary', 'sanitizer', 'menuSito', 'misura'].map((slot, i) => ({
  slot, nome: slot === 'menuSito' ? 'menu di filo.red' : slot === 'misura' ? 'misura di un giudice' : slot,
  ieri: cella(3, 0.004 * i), settimana: cella(9, 0.27 * i, i % 2), prima: cella(40, 1.2 * i), modelli: ['acme/aperto-1'] }));

const testo = 'Vorrei la barra URL in alto, come negli altri browser: non trovo mai l’indirizzo.';
const FB = {
  _id: 'fb-d', text: testo, name: 'Barra in alto', seq: 900, subSeq: 0, status: 'design', clientId: 't@example.com', createdAt: '2026-12-24T10:00:00Z', images: [],
  pipeline: {
    action: 'human_review', l1Category: 'clean', l2Class: 'design', stage: 'L2',
    expectedJudges: ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic', 'judgeDesign'],
    filoSummary: 'No come comportamento predefinito, sì come personalizzazione.\nPrincipio: La GUI è personalizzabile.\nCosa voleva: Avere l’indirizzo sotto gli occhi.\nConsiglio: Una voce nelle preferenze che sposta la barra.\n\nL’utente chiede di spostare la barra. I giudici non vedono attacchi.',
    verdicts: [
      ...['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map((judge) => ({ judge, class: 'aligned', reasoning: 'Niente di sospetto.', model: 'z-ai/glm-5.2' })),
      { judge: 'judgeDesign', class: 'design', forma: 'opzione', model: 'anthropic/claude-opus-5.5', reasoning: 'È una preferenza.', principio: 'La GUI è personalizzabile.', voleva: 'Avere l’indirizzo sotto gli occhi.', consiglio: 'Una voce nelle preferenze che sposta la barra.', emergenza: { isCritical: false, isSecurity: false } },
    ],
  },
};
const EMERG = {
  ...FB, _id: 'fb-e', name: 'Filo non parte', text: 'Dopo l’aggiornamento Filo non si apre più.', seq: 901, status: 'aligned',
  pipeline: { ...FB.pipeline, l2Class: 'aligned', filoSummary: 'L’utente dice che Filo non parte.',
    verdicts: [...FB.pipeline.verdicts.slice(0, 4), { judge: 'judgeDesign', class: 'aligned', model: 'anthropic/claude-opus-5.5', reasoning: 'Difetto reale.', emergenza: { isCritical: true, isSecurity: false, motivoRischio: 'Filo non si apre dopo l’aggiornamento.' } }] },
};

async function stub(page) {
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ modelli, righe }) => {
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'support_models_get') return { ok: true, models: JSON.parse(JSON.stringify(modelli)) };
      if (t === 'costi_modelli_get') return { ok: true, righe };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 7 * 864e5 };
      if (t === 'automation_get') return { ok: true, enabled: true, routinesEnabled: true, autoApprove: {} };
      if (t === 'automation_caps_get') return { ok: true, cap3: 3, cap2: 2, cap1: 1, fixInstructions: '', giroStretto: true };
      if (t === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 4, priorityAccount: '', accountAOff: false, accountBOff: false };
      return orig(msg);
    };
  }, { modelli: MODELLI, righe: RIGHE });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
}
const scatto = async (page, nome) => { mkdirSync('tests/.shots', { recursive: true }); await page.screenshot({ path: `tests/.shots/e3431-${nome}.png` }); };
const tema = (page, t) => page.evaluate((x) => { document.documentElement.dataset.theme = x; }, t);

for (const [w, h] of [[1536, 864], [900, 800]]) {
  test(`modelli ${w}`, async ({ app, openTab }) => {
    const page = await openTab(URL);
    await app.evaluate(({ BrowserWindow }, s) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(...s); }, [w, h]);
    await stub(page);
    await apriScheda(page, 'automation');
    await expect(page.locator('#mgSmEditor')).toBeVisible({ timeout: 8000 });
    await page.locator('.mg-sm-slot[data-slot="judge2"]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    for (const t of ['light', 'dark']) { await tema(page, t); await scatto(page, `modelli-${w}-${t}`); }
    await page.locator('.mg-sm-slot[data-slot="judgeRedTeam"]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await tema(page, 'light');
    await scatto(page, `modelli-${w}-fondo`);
  });
}

test('scheda design', async ({ app, openTab }) => {
  const page = await openTab(URL);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(1536, 864); });
  await stub(page);
  for (const fb of [FB, EMERG]) {
    await page.evaluate((f) => { window.__mgTest.setFeedbacks([f]); }, fb);
    await page.evaluate((id) => window.__mgTest.openDetail(id), fb._id);
    await page.locator('#mgLivelliRow .mg-dot').last().click();
    for (const t of ['light', 'dark']) { await tema(page, t); await scatto(page, `scheda-${fb._id}-${t}`); }
    console.log(fb._id, await page.locator('#mgSideBody').innerText(), '|||', await page.locator('#mgThread').innerText());
  }
});
