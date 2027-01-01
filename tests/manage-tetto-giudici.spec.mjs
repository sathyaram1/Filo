// Gestione → Automazioni, il tetto di spesa dei giudici per i non fidati (#1515), sul main vero con un Firestore finto:
// 2 $ e 40.000 caratteri di fabbrica, la spesa di oggi accanto al tetto, un valore nuovo che arriva in
// config/automation e si ritrova riaprendo, un valore storto che non parte, una spesa ignota che non è uno zero.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const URL = 'filo://manage/manage.html';

async function preparaServer(app, { automation = {}, contatore = null, contatoreGiu = false, costi = null } = {}) {
  await app.evaluate(async (electron, cfg) => {
    const { createRequire } = process.getBuiltinModule('module');
    const path = process.getBuiltinModule('path');
    const req = createRequire(path.join(electron.app.getAppPath(), 'package.json'));
    const auth = req(path.join(electron.app.getAppPath(), 'src/main/auth/google-auth.js'));
    auth.getIdToken = async () => 'finto';
    auth.isAdmin = () => true;
    auth.isSignedIn = () => true;
    auth.getProfile = () => ({ email: 'owner@example.com', name: 'Owner' });
    const oggi = new Date().toISOString().slice(0, 10);
    const docs = { 'config/automation': { ...cfg.automation } };
    if (cfg.contatore) docs['identities/spesa-giudici'] = { giorno: oggi, ...cfg.contatore };
    const g = globalThis.__g1515 = { docs, patch: [] };
    const toFs = (v) => (typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
      : Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v });
    const risposta = (status, corpo) => ({ ok: status < 300, status, headers: new Map(), async json() { return corpo; }, async text() { return JSON.stringify(corpo); } });
    globalThis.fetch = async (url, init = {}) => {
      const u = new globalThis.URL(String(url));
      if (cfg.costi && u.pathname.endsWith('/ownerManutentore') && JSON.parse(init.body).data.op === 'costi.modelli') return risposta(200, { result: { ok: true, ...cfg.costi } });
      const percorso = decodeURIComponent(u.pathname.split('/documents/')[1] || '');
      if (!['config/automation', 'identities/spesa-giudici'].includes(percorso)) return risposta(503, {});
      if ((init.method || 'GET') === 'PATCH') {
        const maschera = u.searchParams.getAll('updateMask.fieldPaths');
        const corpo = JSON.parse(init.body).fields || {};
        g.patch.push({ percorso, maschera });
        g.docs[percorso] = g.docs[percorso] || {};
        for (const k of maschera) {
          const v = corpo[k];
          g.docs[percorso][k] = 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : Object.values(v)[0];
        }
        return risposta(200, {});
      }
      if (percorso === 'identities/spesa-giudici' && cfg.contatoreGiu) throw new Error('offline');
      if (!g.docs[percorso]) return risposta(404, {});
      const fields = {};
      for (const [k, v] of Object.entries(g.docs[percorso])) fields[k] = toFs(v);
      return risposta(200, { fields });
    };
  }, { automation, contatore, contatoreGiu, costi });
}

const sulServer = (app) => app.evaluate(() => globalThis.__g1515.docs['config/automation']);
const scritture = (app) => app.evaluate(() => globalThis.__g1515.patch);

async function pronta(page) {
  await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_SPESA_GIUDICI);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  await expect(page.locator('#panel-automation')).not.toHaveClass(/mg-in-lettura/);
  return page;
}
const apri = async (openTab) => pronta(await openTab(URL));

test('di fabbrica 2 $ e 40.000 caratteri, la spesa di oggi accanto al tetto, e un valore nuovo arriva in config/automation', async ({ app, openTab }) => {
  await preparaServer(app, { automation: { enabled: false }, contatore: { spesoUsd: 0.42 } });
  let page = await apri(openTab);

  await expect(page.locator('#mgJudgeBudget')).toHaveValue('2');
  await expect(page.locator('#mgJudgeChars')).toHaveValue('40000');
  await expect(page.locator('#mgJudgeSpesaTesto')).toHaveText('Oggi: 0,42 $ su 2,00 $');
  await expect(page.locator('#mgJudgeSpesaBarra')).toBeVisible();
  await expect(page.locator('#mgJudgeSpesaNota')).toBeHidden();
  await expect(page.locator('#mgJudgeSpesa')).toHaveAttribute('title', /Il contatore riparte da zero alle \d{2}:\d{2}\./);
  await page.locator('#mgJudgeBudgetBlock').screenshot({ path: 'tests/.shots/1515-tetto-giudici.png' });
  await page.locator('#mgJudgeCharsBlock').screenshot({ path: 'tests/.shots/1515-lunghezza.png' });

  // Invio salva il tetto; la riga della spesa segue il tetto nuovo.
  await page.locator('#mgJudgeBudget').fill('3.5');
  await page.locator('#mgJudgeBudget').press('Enter');
  await expect(page.locator('#mgJudgeBudgetMsg')).toHaveText('Salvato.');
  await expect(page.locator('#mgJudgeSpesaTesto')).toHaveText('Oggi: 0,42 $ su 3,50 $');
  expect(await sulServer(app)).toEqual({ enabled: false, judgeBudgetUsd: 3.5 });

  // Lasciare il campo salva la lunghezza, senza toccare il tetto.
  await page.locator('#mgJudgeChars').fill('60000');
  await page.locator('#mgJudgeBudgetBlock .mg-auto-field-label').click();
  await expect(page.locator('#mgJudgeCharsMsg')).toHaveText('Salvato.');
  expect(await sulServer(app)).toEqual({ enabled: false, judgeBudgetUsd: 3.5, judgeMaxChars: 60000 });
  expect(await scritture(app)).toEqual([
    { percorso: 'config/automation', maschera: ['judgeBudgetUsd'] },
    { percorso: 'config/automation', maschera: ['judgeMaxChars'] },
  ]);

  // «Rimetti com'era» riporta il tetto di prima, sul server.
  await page.locator('#mgJudgeBudgetRimetti').click();
  await expect(page.locator('#mgJudgeBudgetMsg')).toHaveText('Rimesso com’era.');
  await expect(page.locator('#mgJudgeBudget')).toHaveValue('2');
  expect((await sulServer(app)).judgeBudgetUsd).toBe(2);

  await page.reload();
  page = await pronta(page);
  await expect(page.locator('#mgJudgeBudget')).toHaveValue('2');
  await expect(page.locator('#mgJudgeChars')).toHaveValue('60000');

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.locator('#mgJudgeBudgetBlock').screenshot({ path: 'tests/.shots/1515-tetto-giudici-scuro.png' });
});

test('tetto pieno: lo dice senza hover, con l\'ora in cui riparte', async ({ app, openTab }) => {
  await preparaServer(app, { automation: { judgeBudgetUsd: 2 }, contatore: { spesoUsd: 1.95, prenotatoUsd: 0.1 } });
  const page = await apri(openTab);
  await expect(page.locator('#mgJudgeSpesaTesto')).toHaveText('Oggi: 1,95 $ su 2,00 $, più 0,10 $ prenotati per i giudizi in corso');
  await expect(page.locator('#mgJudgeSpesa')).toHaveClass(/is-pieno/);
  await expect(page.locator('#mgJudgeSpesaNota')).toHaveText(/^Tetto raggiunto\. I nuovi feedback dei non fidati aspettano te fino alle \d{2}:\d{2}\.$/);
  await page.locator('#mgJudgeBudgetBlock').screenshot({ path: 'tests/.shots/1515-tetto-pieno.png' });

  // Alzare il tetto toglie l'avviso subito.
  await page.locator('#mgJudgeBudget').fill('5');
  await page.locator('#mgJudgeBudgetSave').click();
  await expect(page.locator('#mgJudgeBudgetMsg')).toHaveText('Salvato.');
  await expect(page.locator('#mgJudgeSpesa')).not.toHaveClass(/is-pieno/);
  await expect(page.locator('#mgJudgeSpesaNota')).toBeHidden();
});

// #1515.1: il server non prenota un giudizio che con la sua stima passerebbe il tetto, e la spesa si ferma poco sotto.
test('fermo poco sotto il tetto: con la stima di un giudizio l\'avviso c\'è già a 1,95 su 2', async ({ app, openTab }) => {
  await preparaServer(app, { automation: { judgeBudgetUsd: 2 }, contatore: { spesoUsd: 1.95, prenotatoUsd: 0, stimaUsd: 0.3 } });
  const page = await apri(openTab);
  await expect(page.locator('#mgJudgeSpesaTesto')).toHaveText('Oggi: 1,95 $ su 2,00 $');
  await expect(page.locator('#mgJudgeSpesa')).toHaveClass(/is-pieno/);
  await expect(page.locator('#mgJudgeSpesaNota')).toHaveText(/^Tetto raggiunto\. /);
  await page.locator('#mgJudgeBudgetBlock').screenshot({ path: 'tests/.shots/1515-1-fermo-sotto-il-tetto.png' });

  // Con posto per un giudizio intero il server giudica ancora, e l'avviso va via.
  await page.locator('#mgJudgeBudget').fill('2.25');
  await page.locator('#mgJudgeBudgetSave').click();
  await expect(page.locator('#mgJudgeBudgetMsg')).toHaveText('Salvato.');
  await expect(page.locator('#mgJudgeSpesa')).not.toHaveClass(/is-pieno/);
  await expect(page.locator('#mgJudgeSpesaNota')).toBeHidden();
});

// #1515.2: il server non comincia nessun giudizio se il tetto è sotto la sua prima stima, nemmeno a contatore vuoto.
test('un tetto sotto il primo giudizio del giorno: l\'avviso c\'è a spesa zero, e non promette un\'ora', async ({ app, openTab }) => {
  await preparaServer(app, { automation: { judgeBudgetUsd: 0.05 } });
  const page = await apri(openTab);
  await expect(page.locator('#mgJudgeSpesa')).toHaveClass(/is-pieno/);
  await expect(page.locator('#mgJudgeSpesaNota')).toHaveText('Con questo tetto non parte nessun giudizio: i nuovi feedback dei non fidati aspettano te.');
  await page.locator('#mgJudgeBudgetBlock').screenshot({ path: 'tests/.shots/1515-2-tetto-basso.png' });
});

test('un valore storto non parte e dice perché; uno vuoto chiede un numero', async ({ app, openTab }) => {
  await preparaServer(app, { contatore: { spesoUsd: 0 } });
  const page = await apri(openTab);
  await page.locator('#mgJudgeBudget').fill('-1');
  await page.locator('#mgJudgeBudgetSave').click();
  await expect(page.locator('#mgJudgeBudgetMsg')).toHaveText('Tetto di spesa dei giudici: non può essere negativo.');
  await page.locator('#mgJudgeChars').fill('200000');
  await page.locator('#mgJudgeChars').press('Enter');
  await expect(page.locator('#mgJudgeCharsMsg')).toHaveText('Lunghezza giudicata: al massimo 130.000.');
  await page.locator('#mgJudgeChars').fill('');
  await page.locator('#mgJudgeChars').press('Enter');
  await expect(page.locator('#mgJudgeCharsMsg')).toHaveText('Lunghezza giudicata: scrivi un numero.');
  expect(await scritture(app)).toEqual([]);
});

// #3435: il budget della settimana, con accanto lo speso e il previsto; sopra il budget cambia il colore del previsto.
test('il budget della settimana: speso e previsto accanto, il colore sopra il budget, la spesa per posto e il ritorno a 20', async ({ app, openTab }) => {
  const riga = (slot, nome, chiave, extra = {}) => ({ slot, nome, settimana: { chiamate: 5, spesa: chiave, chiave }, ...extra });
  await preparaServer(app, {
    costi: {
      righe: [riga('judge1', 'giudice 1', 1.8), riga('judge2', 'giudice 2', 4.6), riga('menuSito', 'menu di filo.red', 3, { suaChiave: true })],
      conto: { settimana: { spesa: 6.4, minimo: false, giudicati: 100, medio: 0.064, aMonte: 1.2 }, prima: {}, proiezione: 14.93 },
    },
  });
  const page = await apri(openTab);
  const blocco = page.locator('#mgModelBudgetBlock');
  const previsto = page.locator('#mgModelBudgetPrevisto');
  await expect(page.locator('#mgModelBudget')).toHaveValue('20');
  await expect(page.locator('#mgModelBudgetSpesa')).toHaveText('Speso questa settimana: 6,40 $, previsto a domenica: 14,93 $');
  await expect(page.locator('#mgModelBudgetSpesa')).toHaveAttribute('title', /circa 312 segnalazioni/);
  await expect(previsto).not.toHaveClass(/is-sopra/);
  await blocco.screenshot({ path: 'tests/.shots/3435-budget.png' });

  // Un budget sotto la spesa già fatta si accetta, e si vede subito.
  await page.locator('#mgModelBudget').fill('5');
  await page.locator('#mgModelBudget').press('Enter');
  await expect(page.locator('#mgModelBudgetMsg')).toHaveText('Salvato.');
  await expect(previsto).toHaveClass(/is-sopra/);
  expect((await sulServer(app)).modelsWeeklyBudgetUsd).toBe(5);
  await blocco.screenshot({ path: 'tests/.shots/3435-budget-sopra.png' });
  await page.emulateMedia({ colorScheme: 'dark' });
  await blocco.screenshot({ path: 'tests/.shots/3435-budget-sopra-scuro.png' });

  await page.locator('#mgModelBudgetBlock .mg-auto-field-label').click({ button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toContainText('giudice 2: 4,60 $');
  await expect(menu.principale).toContainText('giudice 1: 1,80 $');
  await expect(menu.principale).not.toContainText('menu di filo.red');
  await menu.principale.screenshot({ path: 'tests/.shots/3435-budget-destro.png' });
  await menu.scegli('Torna a 20');
  await expect(page.locator('#mgModelBudget')).toHaveValue('20');
  await expect(previsto).not.toHaveClass(/is-sopra/);
  expect((await sulServer(app)).modelsWeeklyBudgetUsd).toBe(20);
});

test('la spesa che non si è potuta leggere è un trattino, non uno zero', async ({ app, openTab }) => {
  await preparaServer(app, { contatoreGiu: true });
  const page = await apri(openTab);
  await expect(page.locator('#mgJudgeSpesaTesto')).toHaveText('Oggi: — su 2,00 $');
  await expect(page.locator('#mgJudgeSpesaBarra')).toBeHidden();
  await expect(page.locator('#mgJudgeSpesaNota')).toHaveText('La spesa di oggi non si è potuta leggere.');
  await expect(page.locator('#mgModelBudgetSpesa')).toHaveText('Speso questa settimana: —, previsto a domenica: —');
  // Il tetto si legge e si cambia lo stesso.
  await expect(page.locator('#mgJudgeBudget')).toHaveValue('2');
});
