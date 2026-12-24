// Esplorazione del giro 1 di #3431: si cancella prima del verdetto.
import { mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';
const MODELLI = {
  sanitizer: 'a', judge1: 'a', judge2: 'a', judge3: 'a', judgeDynamic: 'a', judgeDesign: 'opusAlto', judgePriority: 'a', judgeRedTeam: 'a', summary: '',
  manageSearch: '', manageSearchClassifier: '',
  judgeRegistry: { a: { provider: 'openrouter', model: 'acme/aperto-1' } },
  sharedNicknames: [{ nick: 'opusAlto', label: 'Opus alto' }],
  openrouterKeyPresent: true, judgeTimeoutMs: 60000,
};
const cella = (chiamate, spesa, senzaCosto = 0) => ({ chiamate, spesa, senzaCosto });
const RIGHE = [
  { slot: 'judge1', nome: 'giudice 1', ieri: cella(3, 0.004), settimana: cella(9, 0.031, 2), prima: cella(31, 0.12), modelli: ['<img src=x onerror=window.__xss=1>'] },
  { slot: 'judgeDesign', nome: 'giudice di design', ieri: cella(3, 0.27), settimana: cella(9, 0.81), prima: cella(1400, 1234.5), modelli: ['anthropic/claude-opus-5.5'] },
  { slot: 'menuSito', nome: '<img src=x onerror=window.__xss=1>', ieri: cella(2, 0.02), settimana: cella(5, 0.05), prima: cella(0, 0), modelli: [] },
];
const TESTA = 'No: va contro i principi di Filo.\nPrincipio: Niente movimenti inutili.\nCosa voleva: Vedere <b>subito</b> le novità.\nConsiglio: Un segno discreto accanto alla voce.';
const FB = {
  _id: 'fb-esplora', text: 'Voglio che la home lampeggi quando c’è una novità.', name: 'Home che lampeggia', seq: 9001, subSeq: 0, status: 'design',
  clientId: 'tester@example.com', createdAt: '2026-12-20T10:00:00Z', images: [], livelli: {},
  pipeline: {
    action: 'human_review', l1Category: 'clean', l2Class: 'design', stage: 'L2', filoSummary: `${TESTA}\n\nChiede che la home lampeggi.`,
    expectedJudges: ['fixed_1', 'fixed_2', 'fixed_3', 'dynamic', 'judgeDesign'],
    verdicts: [
      ...['fixed_1', 'fixed_2', 'fixed_3', 'dynamic'].map((judge) => ({ judge, class: 'aligned', reasoning: 'Niente di sospetto.' })),
      { judge: 'judgeDesign', class: 'design', forma: 'contrario', reasoning: 'Lampeggiare distrae.', principio: 'Niente movimenti inutili.', voleva: 'Vedere <b>subito</b> le novità.', consiglio: 'Un segno discreto accanto alla voce.' },
    ],
  },
};

async function apri(app, openTab, salvati) {
  const page = await openTab(URL);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(1536, 864); });
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ modelli, righe }) => {
    window.__salvati = [];
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'support_models_get') return { ok: true, models: JSON.parse(JSON.stringify(modelli)) };
      if (t === 'support_models_update') { window.__salvati.push(msg); return { ok: true, models: { ...JSON.parse(JSON.stringify(modelli)), ...msg.models } }; }
      if (t === 'costi_modelli_get') return { ok: true, righe };
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 7 * 864e5 };
      if (t === 'automation_get') return { ok: true, enabled: true, routinesEnabled: true, autoApprove: {} };
      if (t === 'automation_caps_get') return { ok: true, cap3: 3, cap2: 2, cap1: 1, fixInstructions: '', giroStretto: true };
      if (t === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 4, priorityAccount: '', accountAOff: false, accountBOff: false };
      return orig(msg);
    };
  }, { modelli: MODELLI, righe: RIGHE });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  return page;
}
const scatto = async (page, nome) => { mkdirSync('tests/.shots', { recursive: true }); await page.screenshot({ path: `tests/.shots/esplora-${nome}.png` }); };

test('modelli di supporto: prima e dopo', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgSmEditor')).toBeVisible({ timeout: 8000 });
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, tema);
    await page.locator('.mg-sm-slot[data-slot="judge3"]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await scatto(page, `slot-${tema}`);
  }
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();
  const testo = await page.locator('.mg-sm-slot[data-slot="judgeDesign"]').innerText();
  console.log('SLOT', testo);
  // Salvare senza toccare il giudice di design non lo riscrive.
  await page.locator('.mg-sm-slot[data-slot="judge1"] .sn-chain-input').first().fill('opusAlto');
  await page.locator('#mgSmSaveBtn').click();
  await expect.poll(() => page.evaluate(() => window.__salvati.length)).toBe(1);
  console.log('SALVATI', JSON.stringify(await page.evaluate(() => window.__salvati[0])));
});

test('ricevuti: il no di design', async ({ app, openTab }) => {
  const page = await apri(app, openTab);
  await page.evaluate((fbs) => window.__mgTest.setData(fbs), [FB]);
  await scatto(page, 'ricevuti-lista');
  await page.evaluate((id) => window.__mgTest.openDetail(id), FB._id);
  const t = await page.locator('#mgThread').innerText();
  console.log('THREAD', t);
  await page.locator('#mgLivelliRow .mg-dot--design').click();
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.evaluate((x) => { document.documentElement.dataset.theme = x; }, tema);
    await scatto(page, `ricevuti-${tema}`);
  }
});
