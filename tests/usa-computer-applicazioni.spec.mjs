// #1007 — quali applicazioni Filo può toccare: una segnata «mai» non compare nell'elenco delle finestre e non si tocca;
// permetterla a voce apre il riquadro con la parola scritta; una mai vista chiede la prima volta e l'OK vale per dopo;
// in Preferenze ogni applicazione ha la sua tendina. Driver finto come in usa-computer.spec.mjs; foto in tests/.shots/.
import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { home, modelloFinto, chiamateAlModello, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, confirmText, clickConfirm, fillConfirmWords, scrollConfirmToEnd } from './helpers/confirm.mjs';
import { driverFinto } from './helpers/cuaDriverFinto.mjs';

test.skip(process.platform === 'win32', 'il driver finto è uno script sh: su Windows lo coprono gli unit test');

const SHOTS = 'tests/.shots';
const D = driverFinto(test, 'filo-usacomputer-app-');
const NOTE = 'Appunti - Blocco note';
const BANCA = 'Conto corrente - Banca Sella';
const el = (i, role, label) => ({ element_index: i, element_token: `tok:${i}`, role, depth: i ? 1 : 0, ...(i ? { parent_index: 0 } : {}), label });
const ALBERO = [el(0, 'Window', NOTE), el(1, 'Button', 'Grassetto'), el(2, 'Edit', 'Testo')];

test.beforeEach(() => {
  D.scena([{ id: 4242, app: 'Blocco note', titolo: NOTE }, { id: 5151, app: 'Banca Sella', titolo: BANCA }], ALBERO);
  D.azzera();
});

const impostazioni = (app) => app.evaluate(() => globalThis.SN_STORAGE.getSettings());
const chiamata = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const usa = (id, args) => chiamata(id, 'computer', { azione: 'usa', ...args });

async function accendi(page, applicazioni) {
  await page.evaluate((a) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { enabled: true, applicazioni: a } } }), applicazioni);
  await expect.poll(async () => (await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.ALTRE_APP_STATO }))).stato.fase,
    { timeout: 20_000 }).toBe('pronto');
}
async function contaPopup(page) {
  await page.evaluate(() => {
    window.__popup = [];
    const U = window.SN_CONFIRM_UI;
    const ok = U.confirm;
    const digita = U.confirmTyped;
    U.confirm = (o) => { window.__popup.push('ok'); return ok(o); };
    U.confirmTyped = (o) => { window.__popup.push('conferma'); return digita(o); };
  });
}
async function esitoPerIlModello(app, id) {
  let testo = '';
  await expect.poll(async () => {
    for (const giro of await chiamateAlModello(app)) {
      const m = giro.find((x) => x.role === 'tool' && x.tool_call_id === id);
      if (m) { testo = String(m.content); return true; }
    }
    return false;
  }, { timeout: 20_000 }).toBe(true);
  return testo;
}
async function foto(page, nome) {
  mkdirSync(SHOTS, { recursive: true });
  for (const t of ['light', 'dark']) {
    await page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: x } }), t);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
    await page.screenshot({ path: `${SHOTS}/usa-computer-applicazioni-${nome}-${t}.png` });
  }
}

test('un\'applicazione segnata «mai» non compare fra le finestre e non si tocca: niente popup, niente al driver', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page, { 'Blocco note': 'usa', Banca: 'mai' });
  await modelloFinto(app, [
    usa('l1', { gesto: 'leggi' }),
    usa('c1', { finestra: BANCA, gesto: 'clic', ruolo: 'pulsante', nome: 'Grassetto' }),
    usa('g1', { finestra: 'Banca Sella', gesto: 'leggi' }),
    { text: 'Fatto.' },
  ]);
  await contaPopup(page);
  await chiedi(page, 'guarda cosa c\'è aperto e poi apri il conto');
  const elenco = await esitoPerIlModello(app, 'l1');
  expect(elenco).toContain(NOTE);
  expect(elenco, 'la finestra della banca non è nell\'elenco').not.toContain('Banca');
  const clic = await esitoPerIlModello(app, 'c1');
  expect(clic).toMatch(/non tocchi mai «Banca Sella»/);
  expect(await esitoPerIlModello(app, 'g1')).toMatch(/nemmeno per guardarla/);
  expect(D.atti()).toEqual([]);
  expect(await page.evaluate(() => window.__popup)).toEqual([]);
});

test('«solo guardarla»: leggere sì, cliccare no', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page, { 'Blocco note': 'guarda' });
  await modelloFinto(app, [usa('g2', { finestra: NOTE, gesto: 'leggi' }), usa('c2', { finestra: NOTE, gesto: 'clic', nome: 'Grassetto' }), { text: 'Ok.' }]);
  await chiedi(page, 'metti in grassetto nel blocco note');
  expect(await esitoPerIlModello(app, 'g2')).toContain('Grassetto');
  expect(await esitoPerIlModello(app, 'c2')).toMatch(/possa solo guardare «Blocco note»/);
  expect(D.atti()).toEqual([]);
});

test('chiedere a voce di permettere una «mai» apre il riquadro con la parola scritta; stringere costa un clic', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await accendi(page, { Banca: 'mai' });
  try {
    await modelloFinto(app, [chiamata('p1', 'IMPOSTA_PREFERENZA', { chiave: 'applicazioni_permesse', valore: 'Banca Sella: usa' }), { text: 'Serve la tua conferma.' }]);
    await chiedi(page, 'puoi usare il programma della banca');
    // Il riquadro da digitare si apre da sé o dal bottone dell'azione nella chat.
    const bottone = page.locator('.dash-bubble-actions button.dash-action-btn-primary');
    await expect(page.locator(CONFIRM_HOST).or(bottone).first()).toBeVisible({ timeout: 20_000 });
    if (!(await page.locator(CONFIRM_HOST).isVisible())) await bottone.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    expect((await confirmState(page)).hasInput, 'vuole la parola scritta').toBe(true);
    expect(await confirmText(page)).toContain('Banca');
    await foto(page, 'parola');
    // #1908: si scrive il nome dell'applicazione che si apre, il dato che una pagina letta potrebbe suggerire.
    expect(await fillConfirmWords(page)).toBe('permetti Banca');
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'danger');
    await expect.poll(async () => (await impostazioni(app)).altreApp.applicazioni.Banca, { timeout: 15_000 }).toBe('usa');

    await modelloFinto(app, [chiamata('p2', 'IMPOSTA_PREFERENZA', { chiave: 'applicazioni_permesse', valore: 'Banca: non toccare mai' }), { text: 'Fatto.' }]);
    await contaPopup(page);
    await chiedi(page, 'non toccare mai il programma della banca');
    await expect.poll(async () => (await impostazioni(app)).altreApp.applicazioni.Banca, { timeout: 15_000 }).toBe('mai');
    expect(await page.evaluate(() => window.__popup), 'stringere non chiede').toEqual([]);
  } finally {
    await ripristina(app);
  }
});

test('un\'applicazione mai vista chiede la prima volta anche per scorrere; dopo l\'OK è «può usarla» e non chiede più', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await accendi(page, {});
  await modelloFinto(app, [usa('s1', { finestra: NOTE, gesto: 'scorri', direzione: 'giu' }), { text: 'Ti chiedo l\'OK.' }]);
  await contaPopup(page);
  await chiedi(page, 'scorri il blocco note');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 20_000 });
  const testo = await confirmText(page);
  expect(testo).toContain('Col tuo sì Filo potrà usare');
  expect(testo).toContain('Blocco note');
  expect(D.atti(), 'prima dell\'OK niente').toEqual([]);
  await foto(page, 'prima-volta');
  await scrollConfirmToEnd(page);
  await clickConfirm(page, 'ok');
  await expect.poll(() => D.atti().map((a) => a.chiamata), { timeout: 15_000 }).toEqual(['scroll']);
  await expect.poll(async () => (await impostazioni(app)).altreApp.applicazioni['Blocco note'], { timeout: 10_000 }).toBe('usa');

  await modelloFinto(app, [usa('s2', { finestra: NOTE, gesto: 'scorri', direzione: 'su' }), { text: 'Fatto.' }]);
  await contaPopup(page);
  await chiedi(page, 'torna su');
  await expect.poll(() => D.atti().map((a) => a.chiamata), { timeout: 15_000 }).toEqual(['scroll', 'scroll']);
  expect(await page.evaluate(() => window.__popup), 'la seconda volta non chiede').toEqual([]);
});

test('Preferenze: le applicazioni scelte e quelle aperte, ognuna con la sua tendina che salva', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  await accendi(page, { 'Banca Sella': 'mai' });
  const prefs = await openTab('filo://preferences/preferences.html');
  await expect(prefs.locator('#altreAppFrase')).toHaveText('Il componente è installato e pronto.', { timeout: 20_000 });
  await prefs.locator('#altreAppElenco .mem-riga').nth(1).waitFor({ timeout: 8000 }).catch(() => {});
  await prefs.locator('#sec-altre-app').scrollIntoViewIfNeeded();
  // La foto prima delle asserzioni: su main (senza l'elenco) resta il «prima» del confronto.
  await foto(prefs, 'preferenze');
  const elenco = prefs.locator('#altreAppElenco');
  await expect(elenco).toBeVisible({ timeout: 20_000 });
  const riga = (nome) => elenco.locator('.mem-riga', { hasText: nome });
  await expect(riga('Banca Sella').locator('select')).toHaveValue('mai');
  await expect(riga('Blocco note').locator('select')).toHaveValue('chiede');
  await riga('Blocco note').locator('select').selectOption('guarda');
  await expect.poll(async () => (await impostazioni(app)).altreApp.applicazioni['Blocco note'], { timeout: 10_000 }).toBe('guarda');
  // Un cambio arrivato dalla chat si vede nella pagina aperta.
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { altreApp: { applicazioni: { 'Banca Sella': 'usa' } } } }));
  await expect(riga('Banca Sella').locator('select')).toHaveValue('usa', { timeout: 10_000 });
});
