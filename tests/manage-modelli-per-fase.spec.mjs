// Gestione → Automazioni, modello e sforzo del worker per fase (#1193), sul main vero: owner finto e un Firestore
// finto che applica la maschera foglia per foglia come quello vero (apici inversi compresi). Quello che difendono:
// la scelta arriva in config/routines.roleModels, si ritrova riaprendo la pagina, si toglie, e mai un valore non letto.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { preparaServer, sulServer } from './helpers/configRoutinesFinta.mjs';
import '../src/shared/routineModelli.js';

// L'elenco delle fasi lo tiene tests/unit/routineModelli.test.mjs: qui la pagina deve mostrarle tutte (#2561).
const RUOLI = globalThis.SN_ROUTINE_MODELLI.RUOLI;

const URL = 'filo://manage/manage.html';


async function pronta(page) {
  await page.waitForFunction(() => window.__mgTest && window.filo && window.SN_ROUTINE_MODELLI);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  return page;
}
const apri = async (openTab) => pronta(await openTab(URL));
// Riaprire la pagina: niente resta in memoria, quello che si vede viene dal server.
async function riapri(page) {
  await page.reload();
  return pronta(page);
}

const tendina = (page, ruolo, campo) => page.locator('.sn-select-wrap', { has: page.locator(`select[data-ruolo="${ruolo}"][data-campo="${campo}"]`) });

async function scegli(page, ruolo, campo, voce) {
  const t = tendina(page, ruolo, campo);
  await t.locator('.sn-select-button').click();
  await t.locator('.sn-select-option', { hasText: voce }).click();
}

test('si sceglie un modello per una fase, si ritrova riaprendo la pagina, e si toglie', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { enabled: true, maxSessions: 2, roleModels: { secaudit: { effort: 'high' } } } });
  let page = await apri(openTab);

  // Tutte le fasi, ognuna con le sue due tendine; quello che c'è già sul server si vede.
  await expect(page.locator('#mgRoleModels select')).toHaveCount(RUOLI.length * globalThis.SN_ROUTINE_MODELLI.CAMPI.length);
  await expect(page.locator('#mgRoleModels .mg-role-name')).toHaveText(RUOLI.map((r) => r.nome));
  await expect(tendina(page, 'secaudit', 'effort').locator('.sn-select-value')).toHaveText('high');
  await expect(tendina(page, 'verifier', 'model').locator('.sn-select-value')).toHaveText('Definizione dell\'agente');
  // La verifica dopo un riallineamento dice cosa vale senza una scelta: la sua partenza, o quella della Verifica (#2344).
  await expect(tendina(page, 'verifier-riallineamento', 'effort').locator('.sn-select-value')).toHaveText('medium (partenza)');
  await expect(tendina(page, 'verifier-riallineamento', 'model').locator('.sn-select-value')).toHaveText('Come in Verifica');
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('');
  // Il costo si legge dove si sceglie, e segue la scelta (#2344).
  const stima = page.locator('.mg-role-stima[data-ruolo="verifier-riallineamento"]');
  await expect(stima).toHaveText(/^Sforzo medium: circa \d+ \$ al mese, una verifica in circa \d+ minuti\.$/);
  await expect(stima).toHaveAttribute('title', /748 \$ su 253 verifiche/);
  await expect(page.locator('#mgRoleModels .mg-role-stima')).toHaveCount(RUOLI.filter((r) => r.stima).length);
  await scegli(page, 'verifier-riallineamento', 'effort', 'low');
  await expect(stima).toHaveText(/^Sforzo low: circa \d+ \$ al mese/);
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('Verifica dopo un riallineamento: salvato.');
  expect((await sulServer(app)).roleModels['verifier-riallineamento']).toEqual({ effort: 'low' });

  await scegli(page, 'verifier', 'model', 'Sonnet');
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('Verifica: salvato.');
  // Sul server la sola foglia scelta: il resto del documento e le altre fasi non si toccano.
  expect(await sulServer(app)).toEqual({ enabled: true, maxSessions: 2, roleModels: { secaudit: { effort: 'high' }, 'verifier-riallineamento': { effort: 'low' }, verifier: { model: 'sonnet' } } });

  // Il trattino del primo lavoro arriva al server come nome, non come espressione.
  await scegli(page, 'new-work', 'effort', 'max');
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('Primo lavoro: salvato.');
  expect((await sulServer(app)).roleModels['new-work']).toEqual({ effort: 'max' });
  expect(await app.evaluate(() => globalThis.__g1193.maschere)).toEqual([['roleModels.`verifier-riallineamento`.effort'], ['roleModels.verifier.model'], ['roleModels.`new-work`.effort']]);

  page = await riapri(page);
  await expect(page.locator('select[data-ruolo="verifier"][data-campo="model"]')).toHaveValue('sonnet');
  await expect(tendina(page, 'verifier', 'model').locator('.sn-select-value')).toHaveText('Sonnet');
  await expect(page.locator('select[data-ruolo="new-work"][data-campo="effort"]')).toHaveValue('max');
  await page.locator('#mgRoleModelsBlock').screenshot({ path: 'tests/.shots/1193-modelli-per-fase.png' });

  // Tolta: torna la definizione dell'agente, e sul server la foglia non c'è più.
  await scegli(page, 'verifier', 'model', 'Definizione dell\'agente');
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('Verifica: salvato.');
  expect((await sulServer(app)).roleModels.verifier).toEqual({});

  page = await riapri(page);
  await expect(page.locator('select[data-ruolo="verifier"][data-campo="model"]')).toHaveValue('');
  await expect(tendina(page, 'verifier', 'model').locator('.sn-select-value')).toHaveText('Definizione dell\'agente');
  await expect(page.locator('select[data-ruolo="new-work"][data-campo="effort"]')).toHaveValue('max');

  await page.emulateMedia({ colorScheme: 'dark' });
  await scegli(page, 'fixer', 'model', 'Haiku');
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('Correzione: salvato.');
  await page.locator('#mgRoleModelsBlock').screenshot({ path: 'tests/.shots/1193-modelli-per-fase-scuro.png' });
});

test('«Definizione dell\'agente» si legge intera, anche nella colonna stretta', async ({ app, openTab }) => {
  await preparaServer(app);
  const page = await apri(openTab);
  for (const [w, h] of [[1536, 864], [1280, 800], [1000, 800]]) {
    await app.evaluate(({ BrowserWindow }, s) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).setSize(s[0], s[1]); }, [w, h]);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBeGreaterThan(w - 60);
    await expect(tendina(page, 'secaudit', 'effort').locator('.sn-select-value')).toHaveText('Definizione dell\'agente');
    const tagliate = await page.evaluate(() => Array.from(document.querySelectorAll('#mgRoleModels .sn-select-value'))
      .filter((v) => v.scrollWidth > v.clientWidth + 1).length);
    expect(tagliate, `${w}px`).toBe(0);
  }
  // L'ultima tendina aperta scende sotto il riquadro senza essere tagliata.
  await tendina(page, 'secaudit', 'model').locator('.sn-select-button').click();
  const pop = tendina(page, 'secaudit', 'model').locator('.sn-select-pop');
  await expect(pop).toBeVisible();
  await pop.scrollIntoViewIfNeeded();
  await expect(pop.locator('.sn-select-option')).toHaveCount(5);
  await page.screenshot({ path: 'tests/.shots/1193-tendina-aperta.png' });
});

test('due scelte di fila sulla stessa tendina: vince l\'ultima, sullo schermo e sul server', async ({ app, openTab }) => {
  await preparaServer(app);
  const page = await apri(openTab);
  await app.evaluate(() => { globalThis.__g1193.ritardi = [900, 0]; });

  await scegli(page, 'secaudit', 'model', 'Opus');
  await scegli(page, 'secaudit', 'model', 'Fable');
  // Mentre la prima risposta è per strada la tendina dice già Fable, e non torna indietro quando arriva.
  await expect(tendina(page, 'secaudit', 'model').locator('.sn-select-value')).toHaveText('Fable');
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('Controllo cieco: salvato.');
  await expect(tendina(page, 'secaudit', 'model').locator('.sn-select-value')).toHaveText('Fable');
  expect((await sulServer(app)).roleModels.secaudit).toEqual({ model: 'fable' });
});

test('impostazioni non lette: nessuna voce scelta, e la pagina lo dice; salvare si può e lo dice', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { roleModels: { verifier: { model: 'haiku' } } }, getGiu: true });
  const page = await apri(openTab);

  await expect(page.locator('#mgRoleModelsMsg')).toContainText('Non ho potuto leggere dal server');
  // «Definizione dell'agente» sarebbe già una risposta, e non l'abbiamo.
  for (const sel of await page.locator('#mgRoleModels select').all()) {
    expect(await sel.evaluate((s) => s.selectedIndex)).toBe(-1);
  }
  await expect(tendina(page, 'verifier', 'model').locator('.sn-select-value')).toHaveText('');

  await scegli(page, 'verifier', 'model', 'Sonnet');
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('Verifica: salvato. Il resto non l\'ho potuto rileggere dal server.');
  await expect(tendina(page, 'verifier', 'model').locator('.sn-select-value')).toHaveText('Sonnet');
  await expect(tendina(page, 'verifier', 'effort').locator('.sn-select-value')).toHaveText('');
  expect((await sulServer(app)).roleModels.verifier).toEqual({ model: 'sonnet' });
});

// Lo sforzo della Verifica lo sostituisce ogni fase con la sua partenza (#2506): la tendina resta, spenta, col motivo.
test('lo sforzo della Verifica non si sceglie: ogni fase della verifica ha il suo, e l\'hover lo dice', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { roleModels: { verifier: { effort: 'low' } } } });
  const page = await apri(openTab);
  const sel = page.locator('select[data-ruolo="verifier"][data-campo="effort"]');
  await expect(sel).toBeDisabled();
  await expect(sel).toHaveAttribute('title', /non conta, ogni fase qui sotto ha il suo/);
  await expect(page.locator('select[data-ruolo="verifier"][data-campo="model"]')).toBeEnabled();
});

test('un valore scritto a mano fuori elenco si vede com\'è', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { roleModels: { secaudit: { model: 'claude-opus-4' } } } });
  const page = await apri(openTab);
  await expect(tendina(page, 'secaudit', 'model').locator('.sn-select-value')).toHaveText('claude-opus-4 (fuori elenco)');
  // Cambiarlo si può; dopo, la voce scritta a mano non resta fra le scelte.
  await scegli(page, 'secaudit', 'model', 'Sonnet');
  await expect(page.locator('#mgRoleModelsMsg')).toHaveText('Controllo cieco: salvato.');
  await expect(page.locator('select[data-ruolo="secaudit"][data-campo="model"] option')).toHaveCount(5);
});

test('chi non è owner vede le tendine spente, e non si aprono', async ({ app, openTab }) => {
  await preparaServer(app, { owner: false, routines: { roleModels: { verifier: { model: 'opus' } } } });
  const page = await apri(openTab);
  await expect(page.locator('select[data-ruolo="verifier"][data-campo="model"]')).toBeDisabled();
  const t = tendina(page, 'verifier', 'model');
  await t.locator('.sn-select-button').click({ force: true });
  await expect(t.locator('.sn-select-pop')).toBeHidden();
  expect(await app.evaluate(() => globalThis.__g1193.maschere)).toEqual([]);
});

test('prima che il server risponda nessun controllo delle automazioni dice un valore', async ({ app, openTab }) => {
  await preparaServer(app, { routines: { accountAOff: true, roleModels: { secaudit: { model: 'sonnet' } } }, ritardoGet: 3000 });
  const page = await openTab(URL);
  await page.waitForFunction(() => window.__mgTest && window.SN_ROUTINE_MODELLI);
  await apriScheda(page, 'automation');
  await expect(page.locator('#panel-automation')).toHaveAttribute('aria-busy', 'true');
  // «Definizione dell'agente» e una levetta accesa sarebbero già risposte, e non le abbiamo ancora.
  await expect(tendina(page, 'secaudit', 'model').locator('.sn-select-value')).toHaveText('');
  const pallina = page.locator('#mgAccountA + .mg-switch-track .mg-switch-thumb');
  await expect(pallina).toBeHidden();
  await expect(page.locator('#mgRoutinesSwitch .mg-switch-state')).toBeHidden();
  await page.locator('.mg-auto-cols').screenshot({ path: 'tests/.shots/1193-in-lettura.png' });

  await expect(tendina(page, 'secaudit', 'model').locator('.sn-select-value')).toHaveText('Sonnet', { timeout: 15000 });
  await page.evaluate(() => window.__mgTest.whenReady());
  await expect(page.locator('#panel-automation')).not.toHaveAttribute('aria-busy', 'true');
  await expect(pallina).toBeVisible();
  await expect(page.locator('#mgAccountA')).not.toBeChecked();
});
