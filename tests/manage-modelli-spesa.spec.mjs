// Gestione → Automazioni, Modelli di supporto (#3431): lo slot del giudice di design e, sotto ogni slot del server, quanto
// si è speso ieri e nelle ultime due settimane. Server finto: il conto lo prova functions/test/costi-modelli-3431.test.js.

import { mkdirSync } from 'node:fs';
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';
const MODELLI = {
  sanitizer: 'a', judge1: 'a', judge2: 'a', judge3: 'a', judgeDynamic: 'a', judgeDesign: 'opusAlto', judgeRedTeam: 'a', summary: '',
  manageSearch: '', manageSearchClassifier: '',
  judgeRegistry: { a: { provider: 'openrouter', model: 'acme/aperto-1' }, opusAlto: { provider: 'openrouter', model: 'anthropic/claude-opus-5.5' } },
  openrouterKeyPresent: true, judgeTimeoutMs: 60000,
};
const cella = (chiamate, spesa, senzaCosto = 0) => ({ chiamate, spesa, senzaCosto });
const RIGHE = [
  { slot: 'judge1', nome: 'giudice 1', ieri: cella(3, 0.004), settimana: cella(9, 0.031, 2), prima: cella(31, 0.12), modelli: ['acme/aperto-1'] },
  { slot: 'judge2', nome: 'giudice 2', ieri: cella(3, null, 3), settimana: cella(3, null, 3), prima: cella(0, 0), modelli: ['acme/aperto-1'] },
  { slot: 'judgeDesign', nome: 'giudice di design', ieri: cella(3, 0.27), settimana: cella(9, 0.81), prima: cella(1400, 1234.5), modelli: ['anthropic/claude-opus-5.5'] },
  { slot: 'menuSito', nome: 'menu di filo.red', ieri: cella(2, 0.02), settimana: cella(5, 0.05), prima: cella(0, 0), modelli: [] },
];

async function apri(app, openTab, risposte) {
  const page = await openTab(URL);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(1536, 864); });
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate(({ modelli, risposte: r }) => {
    window.__chieste = 0;
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'auth_status') return { ok: true, signedIn: true, isAdmin: true, profile: null };
      if (t === 'support_models_get') return { ok: true, models: JSON.parse(JSON.stringify(modelli)) };
      if (t === 'costi_modelli_get') return r[Math.min(window.__chieste++, r.length - 1)];
      if (t === 'merge_approvals_get') return { ok: true, pending: [], failed: [], recent: [], preapproved: [], ttlMs: 7 * 864e5 };
      if (t === 'automation_get') return { ok: true, enabled: true, routinesEnabled: true, autoApprove: {} };
      if (t === 'automation_caps_get') return { ok: true, cap3: 3, cap2: 2, cap1: 1, fixInstructions: '', giroStretto: true };
      if (t === 'automation_sessions_get') return { ok: true, letto: true, maxSessions: 4, priorityAccount: '', accountAOff: false, accountBOff: false };
      return orig(msg);
    };
  }, { modelli: MODELLI, risposte });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgSmEditor')).toBeVisible({ timeout: 8000 });
  return page;
}

const spesa = (page, slot) => page.locator(`.mg-sm-slot[data-slot="${slot}"] .mg-sm-slot-spesa`);
const scatto = async (page, nome) => {
  mkdirSync('tests/.shots', { recursive: true });
  await page.screenshot({ path: `tests/.shots/modelli-spesa-${nome}.png` });
};

test('ogni slot del server dice la sua spesa; un costo non detto è un trattino; chiaro e scuro', async ({ app, openTab }) => {
  const page = await apri(app, openTab, [{ ok: true, righe: RIGHE }]);
  const design = page.locator('.mg-sm-slot[data-slot="judgeDesign"]');
  await expect(design.locator('label')).toHaveText('Giudice di design');
  await expect(design.locator('.sn-chain-input').first()).toHaveValue('opusAlto');
  // Il suo tempo ha un minimo che il numero di «Timeout dei giudici» non abbassa: chi lo cambia deve saperlo.
  await expect(page.locator('.mg-auto-block', { has: page.locator('#mgJudgeTimeout') }).locator('.mg-auto-block-desc')).toContainText(/giudice di design[^.]*almeno 180 secondi/);
  await expect(page.locator('#mgSmSlots label')).toHaveText(['Sanitizer feedback', 'Giudice 1', 'Giudice 2', 'Giudice 3', 'Giudice dinamico', 'Giudice di design', 'Giudice red-team', 'Riassunto']);

  await expect(spesa(page, 'judgeDesign')).toHaveText('Spesa: ieri 0,27 $, questa settimana 0,81 $, la scorsa 1.234,50 $');
  await expect(spesa(page, 'judge1')).toHaveText('Spesa: ieri meno di 0,01 $, questa settimana 0,03 $, la scorsa 0,12 $');
  await expect(spesa(page, 'judge2')).toHaveText('Spesa: ieri –, questa settimana –, la scorsa 0 $');
  await expect(spesa(page, 'summary')).toHaveText('Spesa: ieri 0 $, questa settimana 0 $, la scorsa 0 $');
  await expect(spesa(page, 'judge1')).toHaveAttribute('title', /Chiamate: ieri 3, questa settimana 9, la scorsa 31\.\nDi 2 chiamate il costo non è arrivato: la spesa vera è più alta\.\nModelli: acme\/aperto-1\./);
  // I modelli della ricerca girano nell'app dell'owner: il server non li conta, e la riga non c'è.
  await expect(spesa(page, 'manageSearch')).toHaveCount(0);
  await expect(page.locator('.mg-sm-spesa-altro')).toHaveText('Anche menu di filo.red: ieri 0,02 $, questa settimana 0,05 $, la scorsa 0 $');

  await page.locator('.mg-sm-slot[data-slot="judge1"]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  for (const tema of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: tema });
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, tema);
    await scatto(page, tema);
  }
});

test('il dollaro non va mai a capo da solo, a nessuna larghezza, nella spesa né nella stima del giudice di design', async ({ app, openTab }) => {
  const righe = ['judge1', 'judge2', 'judgeDesign', 'summary'].map((slot) => ({ slot, nome: slot, ieri: cella(3, 0.02), settimana: cella(9, 1.08), prima: cella(40, 4.8), modelli: [] }));
  const page = await apri(app, openTab, [{ ok: true, righe }]);
  await expect(spesa(page, 'judge1')).toContainText('4,80');
  for (const w of [900, 1000, 1100, 1200, 1300, 1366, 1440, 1520, 1528, 1536, 1600, 1680]) {
    await app.evaluate(({ BrowserWindow }, x) => { BrowserWindow.getAllWindows().find((b) => b._filoTabs).setSize(x, 864); }, w);
    await page.waitForFunction((x) => Math.abs(window.innerWidth - x) < 8, w);
    const staccati = await page.evaluate(() => [...document.querySelectorAll('.mg-sm-slot-desc')].flatMap((el) => {
      const testo = el.firstChild;
      if (!testo || testo.nodeType !== Node.TEXT_NODE) return [];
      const alto = (i) => { const r = document.createRange(); r.setStart(testo, i); r.setEnd(testo, i + 1); return r.getBoundingClientRect().top; };
      return [...testo.data].flatMap((c, i) => (c === '$' && Math.abs(alto(i) - alto(i - 2)) > 4 ? [testo.data.trim()] : []));
    }));
    expect(staccati, `finestra a ${w}`).toEqual([]);
  }
});

test('la spesa non arriva: una frase e «Riprova», gli slot restano usabili; riuscita, la frase sparisce', async ({ app, openTab }) => {
  const page = await apri(app, openTab, [{ ok: false, error: 'Il server non ha dato la spesa dei modelli.' }, { ok: true, righe: RIGHE.slice(0, 3) }]);
  const sotto = page.locator('.mg-sm-spesa-altro');
  await expect(sotto).toContainText('Non riesco a leggere la spesa. Il server non ha dato la spesa dei modelli.');
  await expect(spesa(page, 'judge1')).toHaveText('Spesa: ieri –, questa settimana –, la scorsa –');
  await expect(page.locator('.mg-sm-slot[data-slot="judge1"] .sn-chain-input').first()).toBeEditable();
  await sotto.scrollIntoViewIfNeeded();
  await scatto(page, 'guasto');
  await sotto.getByRole('button', { name: 'Riprova' }).click();
  await expect(spesa(page, 'judgeDesign')).toContainText('ieri 0,27 $');
  await expect(sotto).toBeHidden();
  // Riaperta la scheda i numeri si rileggono: la spesa cambia da sola.
  const prima = await page.evaluate(() => window.__chieste);
  await apriScheda(page, 'inbox');
  await apriScheda(page, 'automation');
  await expect.poll(() => page.evaluate(() => window.__chieste)).toBeGreaterThan(prima);
});
