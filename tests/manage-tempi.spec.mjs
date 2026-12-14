// Gestione → Contatori → Tempi di risposta (#3181): l'elenco degli elementi dal più pesante, il filtro della classe del
// computer, il confronto fra due versioni col trattino dove il dato manca, «meno di 5» sotto soglia, e la segnalazione
// già scritta dal tasto destro. Porta vera del main, Firestore finto (solo la sua risposta). Somme: contatoriTempi.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { GESTIONE, ricaricaSu } from './helpers/gestione.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SHOTS = 'tests/.shots';

// Sei copie di 0.3.13 con 8 GB, sei di 0.3.12 con 16 GB, una copia sola con un pezzo lento; ieri.
async function mainFinto(app) {
  await app.evaluate(() => {
    const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
    if (!globalThis.__tmVeri) globalThis.__tmVeri = { isAdmin: ga.isAdmin, getIdToken: ga.getIdToken, fetch: globalThis.fetch };
    ga.isAdmin = () => true;
    ga.getIdToken = async () => 'token-finto';
    const C = globalThis.SN_CONTATORI;
    const T = globalThis.SN_CONTATORI_TEMPI;
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 1);
    const ieri = C.giornoDi(d.getTime());
    const pseudo = (i) => `beef${String(i).padStart(16, '0')}`;
    const ore = [];
    const tempi = [];
    const conta = (ora, campo, chiave, n) => { for (let k = 0; k < n; k++) (campo === 'gesti' ? T.registraGesto : T.registraAttesa)(ora, chiave); };
    for (let i = 0; i < 13; i++) {
      const app = i < 6 || i === 12 ? '0.3.13' : '0.3.12';
      const base = { pseudonimo: pseudo(i), chiave: `${ieri}T09`, app, os: 'win' };
      const ora = C.oraVuota();
      C.registraAzione(ora, 'new-tab', { visto: 300, fine: 1500 });
      ore.push(C.documento({ ...base, dati: ora }));
      const t = { tempi: { ...T.vuota(), ram: app === '0.3.13' ? 'g8' : 'g16', core: 'c4' } };
      if (i === 12) conta(t, 'gesti', 'manage.altro:clic:oltre', 9);
      else if (app === '0.3.13') {
        conta(t, 'gesti', 'barra.icone.help:clic:ms50', 10);
        conta(t, 'gesti', 'barra.icone.help:clic:s1', 1);
        conta(t, 'gesti', 'shell.schede.nuova:clic:ms500', 4);
        conta(t, 'attese', 'pagina:editor:prima:nuova:disegno:ms200', 1);
      } else {
        conta(t, 'gesti', 'barra.icone.help:clic:ms50', 2);
        conta(t, 'gesti', 'barra.icone.help:clic:ms200', 2);
        conta(t, 'gesti', 'shell.schede.nuova:clic:ms50', 4);
      }
      tempi.push(T.documento({ ...base, dati: t }));
    }
    const valoreFs = (v) => {
      if (typeof v === 'string') return { stringValue: v };
      if (typeof v === 'number') return { integerValue: String(v) };
      if (Array.isArray(v)) return { arrayValue: { values: v.map(valoreFs) } };
      return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valoreFs(x)])) } };
    };
    globalThis.__tmLette = [];
    globalThis.fetch = async (url, init) => {
      let q = null;
      try { q = JSON.parse((init && init.body) || 'null').structuredQuery; } catch (_) {}
      const coll = q && q.from && q.from[0] && q.from[0].collectionId;
      if (!String(url).includes(':runQuery') || ![C.COLLEZIONE, T.COLLEZIONE].includes(coll)) return globalThis.__tmVeri.fetch(url, init);
      const filtri = q.where && q.where.compositeFilter && q.where.compositeFilter.filters;
      if (!Array.isArray(filtri) || filtri[0].fieldFilter.op !== 'GREATER_THAN_OR_EQUAL') return new Response('[{"readTime":"adesso"}]', { status: 200 });
      globalThis.__tmLette.push(coll);
      if (globalThis.__tmGuasto && coll === T.COLLEZIONE) return new Response(JSON.stringify([{ error: { status: 'PERMISSION_DENIED' } }]), { status: 403 });
      const [dal, al] = filtri.map((f) => f.fieldFilter.value.stringValue);
      const righe = (coll === T.COLLEZIONE ? tempi : ore).filter((x) => x.giorno >= dal && x.giorno <= al).map((x) => ({
        document: { name: `progetti/x/${coll}/${C.idDocumento(x)}`, fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, valoreFs(v)])) },
      }));
      return new Response(JSON.stringify(righe.length ? righe : [{ readTime: 'adesso' }]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
  });
}
async function rimetti(app) {
  await app.evaluate(() => {
    const v = globalThis.__tmVeri;
    if (!v) return;
    const ga = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./auth/google-auth');
    ga.isAdmin = v.isAdmin;
    ga.getIdToken = v.getIdToken;
    globalThis.fetch = v.fetch;
    delete globalThis.__tmVeri;
  });
}

const righe = (page) => page.locator('#mgCtTempi tr.mg-ct-riga');
const riga = (page, nome, cosa) => page.locator('#mgCtTempi tr.mg-ct-riga', { has: page.locator('td:first-child', { hasText: nome }) })
  .filter({ has: page.locator('td:nth-child(2)', { hasText: cosa }) });

test('la porta dei tempi è solo dell’owner e solo dalle pagine di Filo', async ({ app }) => {
  const negato = await app.evaluate(async () => globalThis.__filoHandlers.handleMessage(
    { type: globalThis.SN_MSG.MSG.CONTATORI_TEMPI, dal: '2026-12-01', al: '2026-12-07' }, { isShell: true }, 'filo://manage/manage.html'));
  expect(negato).toMatchObject({ ok: false, error: 'not_admin' });
  const daUnSito = await app.evaluate(async () => globalThis.__filoHandlers.handleMessage(
    { type: globalThis.SN_MSG.MSG.CONTATORI_TEMPI, dal: '2026-12-01', al: '2026-12-07' }, {}, 'https://esempio.test/'));
  expect(daUnSito).toMatchObject({ ok: false, code: 'forbidden' });
});

test('gli elementi dal più pesante, la classe del computer, il confronto col trattino, la segnalazione già scritta', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  await mainFinto(app);
  try {
    const page = await openTab(`${GESTIONE}#contatori`);
    await expect(page.locator('#panel-contatori')).toHaveClass(/mg-panel--active/, { timeout: 15_000 });
    await page.locator('#mgCtFinestra .mg-chip[data-preset="7"]').click();
    await expect(page.locator('#mgCtDati')).toBeVisible({ timeout: 15_000 });
    await expect(righe(page).first()).toBeVisible({ timeout: 15_000 });

    // Tutte le versioni: la scheda nuova pesa di più (24 volte sopra i 100 ms), poi l'Aiuto e l'apertura dell'Editor.
    await expect(righe(page).locator('td:first-child')).toHaveText(['shell.schede.nuova', 'barra.icone.help', 'apertura di editor']);
    const nuova = riga(page, 'shell.schede.nuova', 'clic');
    await expect(nuova.locator('td').nth(2)).toHaveText('48');
    await expect(nuova.locator('td').nth(3)).toHaveText('50%');
    await expect(nuova.locator('td').nth(5)).toHaveText('24');
    // La copia sola col suo pezzo lento: sotto la soglia, senza numeri, dietro il suo bottone.
    const altre = page.locator('#mgCtTempi .mg-ct-altre button');
    // Le voci dell'elenco chiuso ci sono tutte, anche mai viste: quella della copia sola non si distingue dalle altre.
    await expect(altre).toHaveText(/^Altre \d{3,} voci, ognuna contata su meno di cinque copie$/);
    await expect(page.locator('#mgCtTempi')).not.toContainText('beef');

    mkdirSync(SHOTS, { recursive: true });
    await page.locator('#mgCtTempi').scrollIntoViewIfNeeded();
    await page.locator('#mgCtTempi').screenshot({ path: `${SHOTS}/tempi-gestione-chiaro.png` });

    // La classe del computer: con 16 GB c'è solo 0.3.12.
    await page.locator('#mgCtTempiClasse').selectOption('ram:g16');
    await expect(righe(page).locator('td:first-child')).toHaveText(['barra.icone.help', 'shell.schede.nuova']);
    await expect(riga(page, 'barra.icone.help', 'clic').locator('td').nth(3)).toHaveText('50%');
    // Nessuna volta lenta: la quota non dice lo zero.
    await expect(riga(page, 'shell.schede.nuova', 'clic').locator('td').nth(3)).toHaveText('meno di 5');
    await page.locator('#mgCtTempiClasse').selectOption('');

    // Il confronto: 0.3.13 contro 0.3.12. Dove un lato non si mostra la differenza non si conosce: un trattino.
    await page.locator('#mgCtVersione').selectOption('0.3.13');
    await expect(page.locator('#mgCtTempiConfronto option[value="0.3.12"]')).toHaveCount(1, { timeout: 10_000 });
    await page.locator('#mgCtTempiConfronto').selectOption('0.3.12');
    await expect(page.locator('#mgCtTempi th', { hasText: 'Differenza' })).toBeVisible();
    const nuovaC = riga(page, 'shell.schede.nuova', 'clic');
    await expect(nuovaC.locator('td').nth(3)).toHaveText('100%');
    await expect(nuovaC.locator('td').nth(4)).toHaveText('meno di 5');
    await expect(nuovaC.locator('td').nth(5)).toHaveText('—');
    const aiutoC = riga(page, 'barra.icone.help', 'clic');
    await expect(aiutoC.locator('td').nth(3)).toHaveText('9%');
    await expect(aiutoC.locator('td').nth(4)).toHaveText('50%');
    await expect(aiutoC.locator('td').nth(5)).toHaveText('−41');
    const editor = riga(page, 'apertura di editor', 'primo disegno');
    await expect(editor.locator('td').nth(4)).toHaveText('meno di 5');
    await expect(editor.locator('td').nth(5)).toHaveText('—');
    await page.locator('#mgCtTempi').screenshot({ path: `${SHOTS}/tempi-gestione-confronto.png` });
    // La scelta si ricorda intera: rientrando nella scheda la classe e il confronto restano.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('filo_manage_tempi_scelta')))).toEqual({ classe: '', confronto: '0.3.12' });

    // Il tasto destro su una riga: la segnalazione già scritta, col nome dal codice e i numeri.
    await page.evaluate(() => {
      window.__aperta = null;
      const ui = window.SN_FEEDBACK_UI;
      const vera = ui.open;
      ui.open = (x) => { window.__aperta = x; return vera.call(ui, x); };
    });
    await nuovaC.click({ button: 'right' });
    const menu = menuDi(page);
    await expect(menu.principale).toBeVisible();
    expect(await menu.vociScritte()).toEqual(['Apri una segnalazione su questo elemento', 'Copia la riga', 'Copia la tabella', 'Rileggi']);
    await menu.scegli('Apri una segnalazione su questo elemento');
    await expect.poll(() => page.evaluate(() => window.__aperta && window.__aperta.testo)).toMatch(
      /^Tempo di risposta lento: shell\.schede\.nuova \(clic\)\.\nDal \d{4}-\d\d-\d\d al \d{4}-\d\d-\d\d, Filo 0\.3\.13, tutti i computer: 24 volte, 100% sopra i 100 ms \(fino a 50 ms: meno di 5, .*fino a 0,5 s: 24, .*\); con Filo 0\.3\.12: meno di 5 sopra i 100 ms\.$/s);

    await page.locator('#mgCtTempi').screenshot({ path: `${SHOTS}/tempi-gestione-segnalazione.png` });
    await page.evaluate(() => window.SN_FEEDBACK_UI.close());

    // Il tema scuro, ricaricando la pagina: la scelta della classe e del confronto torna com'era.
    await page.evaluate(() => chrome.runtime.sendMessage({ type: 'update_settings', settings: { theme: 'dark' } }));
    await ricaricaSu(page, 'contatori');
    await expect(page.locator('#mgCtTempiConfronto')).toHaveValue('0.3.12', { timeout: 15_000 });
    await expect(page.locator('#mgCtTempi th', { hasText: 'Differenza' })).toBeVisible({ timeout: 15_000 });
    await page.locator('#mgCtTempi').scrollIntoViewIfNeeded();
    await page.locator('#mgCtTempi').screenshot({ path: `${SHOTS}/tempi-gestione-scuro.png` });
  } finally {
    await rimetti(app);
  }
});

test('una lettura non riuscita lo dice, non lascia numeri vecchi, e le tendine dicono cosa è scelto', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await mainFinto(app);
  try {
    await app.evaluate(() => { globalThis.__tmGuasto = true; });
    const page = await openTab(`${GESTIONE}#contatori`);
    await expect(page.locator('#panel-contatori')).toHaveClass(/mg-panel--active/, { timeout: 15_000 });
    await page.locator('#mgCtFinestra .mg-chip[data-preset="7"]').click();
    await expect(page.locator('#mgCtTempiGuasto')).toHaveText(/^I tempi di risposta non si sono letti: .+\.$/, { timeout: 15_000 });
    await expect(righe(page)).toHaveCount(0);
    await expect(page.locator('#mgCtTempiClasse option')).toHaveCount(13);
    await expect(page.locator('#mgCtTempiConfronto option').first()).toHaveText('Nessun confronto');
    // Rileggi, col server tornato: i numeri arrivano.
    await app.evaluate(() => { globalThis.__tmGuasto = false; });
    await page.locator('#mgCtRileggi').click();
    await expect(righe(page).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#mgCtTempiGuasto')).toBeHidden();
  } finally {
    await app.evaluate(() => { delete globalThis.__tmGuasto; });
    await rimetti(app);
  }
});
