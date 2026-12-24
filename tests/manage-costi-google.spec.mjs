// Gestione → Automazioni: la riga del conto Google, ieri e gli ultimi 30 giorni, e la soglia dell'owner (#2824). Un dato
// che manca è un trattino con la sua ragione, la soglia si salva coi decimali, il tasto destro dice le funzioni più care.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';
const RIGA = '#mgGoogleRiga';

const giorno = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const PIU_CARE = [['pacemakerFire', 0.412], ['onFeedbackScritto', 0.2], ['l3Settle', 0.11], ['routineTicket', 0.05], ['mergeGate', 0.004]].map(([nome, euro]) => ({ nome, euro }));
const stima = (x = {}) => ({ ok: true, giorno: giorno(1), euro: 1.5, piuCare: PIU_CARE, trenta: { euro: 1045.3, giorni: 30 }, raccoltaMs: Date.now(), errori: [], ...x });

async function apri(openTab, { risposta, caps = {} }) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_MANAGE_COSTI_GOOGLE && window.filo);
  await page.evaluate((init) => {
    window.__caps = { cap3: 3, cap2: 1, cap1: 0, tettoVerifiche: 6, fixInstructions: '', ...init.caps };
    window.__sets = [];
    window.__stima = init.risposta;
    window.__letture = 0;
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'auth_status') return { ok: true, signedIn: true, isAdmin: true };
      if (msg && msg.type === 'costi_google_get') { window.__letture += 1; return window.__stima; }
      if (msg && msg.type === 'automation_caps_get') return { ok: true, ...window.__caps };
      if (msg && msg.type === 'automation_caps_set') {
        if ('googleSogliaGiorno' in msg) { window.__sets.push(msg.googleSogliaGiorno); window.__caps.googleSogliaGiorno = msg.googleSogliaGiorno || null; }
        return { ok: true, ...window.__caps };
      }
      return orig(msg);
    };
  }, { risposta, caps });
  await apriScheda(page, 'automation');
  await page.evaluate(async () => { window.__mgTest.setAdmin(true); await window.__mgTest.loadCaps(); await window.SN_MANAGE_COSTI_GOOGLE.carica(); });
  return page;
}
const rileggi = (page, risposta) => page.evaluate(async (r) => { window.__stima = r; await window.SN_MANAGE_COSTI_GOOGLE.carica(); }, risposta);

test('la riga dice ieri e i 30 giorni; la soglia si salva con la virgola, resta alla rilettura e vuota si toglie', async ({ openTab }) => {
  const page = await apri(openTab, { risposta: { ok: true, stima: stima() } });
  await expect(page.locator(RIGA)).toHaveText('Conto Google, ieri 1,50 € · ultimi 30 giorni 1.045,30 € · senza soglia, nessun allarme');
  await expect(page.locator('#mgGoogleErrori')).toBeHidden();

  const campo = page.locator('#mgGoogleSoglia');
  await expect(campo).toHaveValue('');
  await campo.fill('2,50');
  const t0 = Date.now();
  await page.locator('#mgGoogleSogliaSave').click();
  await expect(page.locator('#mgGoogleSogliaMsg')).toHaveText('Salvato.');
  console.log(`[misura] soglia salvata in ${Date.now() - t0} ms (main finto)`);
  await expect(campo).toHaveValue('2,5');
  await expect(page.locator(RIGA)).toHaveText('Conto Google, ieri 1,50 € · ultimi 30 giorni 1.045,30 €');
  await page.evaluate(() => window.__mgTest.loadCaps());
  await expect(campo).toHaveValue('2,5');
  await page.locator('#mgManutentoreBlock').screenshot({ path: 'tests/.shots/manage-costi-google.png' });

  // Un testo non numerico non si salva e non toglie la soglia; col punto e con Invio vale lo stesso.
  await campo.fill('tanti');
  await campo.press('Enter');
  await expect(page.locator('#mgGoogleSogliaMsg')).toContainText('non salvato');
  await campo.fill('3.456');
  await campo.press('Enter');
  await expect(page.locator('#mgGoogleSogliaMsg')).toHaveText('Salvato.');
  await expect(campo).toHaveValue('3,46');
  await campo.fill('  ');
  await campo.press('Enter');
  await expect(page.locator('#mgGoogleSogliaMsg')).toHaveText('Tolta.');
  await expect(page.locator(RIGA)).toContainText('senza soglia, nessun allarme');
  expect(await page.evaluate(() => window.__sets)).toEqual([2.5, 3.46, false]);
});

test('senza il dato c’è il trattino, mai zero, con la ragione e il comando per intero', async ({ openTab }) => {
  const comando = 'gcloud projects add-iam-policy-binding filo --member="serviceAccount:42-compute@developer.gserviceaccount.com" --role="roles/monitoring.viewer"';
  const vuota = { euro: null, piuCare: [], trenta: { euro: null, giorni: 0 } };
  const page = await apri(openTab, { caps: { googleSogliaGiorno: 2 }, risposta: { ok: true, stima: stima({ ...vuota, errori: [{ cosa: 'consumi', motivo: 'permesso', comando }] }) } });
  const guai = page.locator('#mgGoogleErrori');
  await expect(page.locator(RIGA)).toHaveText('Conto Google, ieri – · ultimi 30 giorni –');
  await expect(guai).toContainText('non ha il permesso di leggere i consumi');
  await expect(guai.locator('code')).toHaveText(comando);
  for (const tema of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-sn-theme', t), tema);
    await page.locator('#mgManutentoreBlock').screenshot({ path: `tests/.shots/manage-costi-google-permesso-${tema}.png` });
  }

  await rileggi(page, { ok: true, stima: stima({ ...vuota, raccoltaMs: null }) });
  await expect(guai).toHaveText('La prima stima arriva domattina, entro le 10.');
  // Meno di trenta giorni letti: il totale lo dice. Un giorno che non è ieri porta il suo nome.
  await rileggi(page, { ok: true, stima: stima({ trenta: { euro: 12, giorni: 9 }, giorno: '2026-03-02' }) });
  await expect(page.locator(RIGA)).toHaveText('Conto Google, lunedì 2 marzo 1,50 € · ultimi 30 giorni 12,00 € (9 misurati)');
  await expect(guai).toBeHidden();
  await rileggi(page, { ok: false, error: 'Il server non risponde: controlla la connessione e riprova.' });
  await expect(page.locator(RIGA)).toHaveText('Conto Google, ieri – · ultimi 30 giorni –');
  await expect(guai).toContainText('Il server non risponde');
  // Un nome che arriva dal server resta testo.
  await rileggi(page, { ok: true, stima: stima({ ...vuota, errori: [{ cosa: 'prezzi', motivo: 'api_spenta', comando: '<img src=x onerror=alert(1)>' }] }) });
  await expect(guai.locator('img')).toHaveCount(0);
});

test('il tasto destro sulla riga dice le cinque funzioni più care di ieri, e da lì si rilegge', async ({ openTab }) => {
  const page = await apri(openTab, { risposta: { ok: true, stima: stima() } });
  await page.locator(RIGA).click({ button: 'right' });
  const nota = page.locator('.mg-ctxmenu-nota');
  await expect(nota).toContainText('Le funzioni più care, ieri');
  for (const t of ['pacemakerFire  0,41 €', 'onFeedbackScritto  0,20 €', 'l3Settle  0,11 €', 'routineTicket  0,05 €', 'mergeGate  meno di 0,01 €']) await expect(nota).toContainText(t);
  await page.screenshot({ path: 'tests/.shots/manage-costi-google-destro.png' });
  const prima = await page.evaluate(() => window.__letture);
  await page.getByRole('menuitem', { name: 'Rileggi dal server' }).click();
  await expect.poll(() => page.evaluate(() => window.__letture)).toBe(prima + 1);
  await rileggi(page, { ok: true, stima: stima({ euro: null, piuCare: [] }) });
  await page.locator(RIGA).click({ button: 'right' });
  await expect(nota).toHaveText('Le funzioni più care, ieri: –');
});

test('chi non è owner non vede la riga e non cambia la soglia', async ({ openTab }) => {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.filo);
  await apriScheda(page, 'automation');
  await expect(page.locator('#mgGoogleSoglia')).toBeDisabled();
  await expect(page.locator('#mgGoogleSogliaSave')).toBeDisabled();
  await expect(page.locator(RIGA)).toBeHidden();
});
