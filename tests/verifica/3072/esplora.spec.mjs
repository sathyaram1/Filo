import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { apriScheda, GESTIONE } from '../../helpers/gestione.mjs';
import { home, chiedi, modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { clickConfirm, confirmText, CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { accendi, spegni, azzera, metti, stato, daOwner, rileggi, impostazioni, grezze } from './finto.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
test.beforeAll(async () => { mkdirSync(SHOTS, { recursive: true }); await accendi(); });
test.beforeEach(() => azzera());
test.afterAll(spegni);

const PREF = 'filo://preferences/preferences.html';
const pronta = (page) => page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });

test('E4 tasto destro vero sulle voci senza controllo in elenco', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({
    menuDelSito: { siti: ['uno.it'] }, tabColor: { opacita_tab: 0.2 }, autonomia: { livello: 'conservativo' }, themeTokens: { accent: '#112233' },
  }));
  const page = await openTab(PREF);
  await pronta(page);
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  const bersagli = {
    'tema (controllo)': page.locator('#theme').locator('xpath=..').locator('.sn-select-button').first(),
    'colore schede, campo': page.locator('#tabcol-opacita_tab'),
    'colore schede, nome': page.locator('.sn-token-row, div', { has: page.locator('#tabcol-opacita_tab') }).last().locator('label, span').first(),
    'accento, nome': page.locator('label[for="tok-accent"], .sn-token-row:has(#tok-accent) *').first(),
    autonomia: page.locator('label:has(#autonomia-automatico), #autonomia-automatico').first(),
    scorciatoia: page.locator('.sc-tasti').first(),
    'doppio tocco': page.locator('#sec-doppio-tocco li, #sec-doppio-tocco .mem-riga').first(),
    'in prova': page.locator('#sec-in-prova .prova-riga').first(),
    'siti del tasto destro': page.getByText('uno.it').first(),
    'sfondo home': page.locator('#sfondoHomeScegli'),
    'cartelle documenti': page.locator('#sec-documenti .mem-via').first(),
  };
  for (const [nome, loc] of Object.entries(bersagli)) {
    if (!(await loc.count())) { console.log(nome, 'NON TROVATO'); continue; }
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.click({ button: 'right', timeout: 5000 }).catch((e) => console.log(nome, 'clic no', String(e).slice(0, 120)));
    await page.waitForTimeout(700);
    const voci = await menuDi(page).voci.evaluateAll((vs) => vs.map((v) => (v.getAttribute('aria-label') || v.textContent).trim())).catch(() => []);
    console.log(nome, '→', JSON.stringify(voci));
    await page.screenshot({ path: join(SHOTS, `v3072-menu-${nome.replace(/\W+/g, '-')}.png`) });
    await page.keyboard.press('Escape');
    await page.mouse.click(5, 5);
    await page.waitForTimeout(300);
  }
});

const passo = (args) => ({ toolCalls: [{ id: `p${Math.random()}`, name: 'impostazioni', arguments: JSON.stringify(args) }] });

test('E5 a parole', async ({ app }) => {
  test.setTimeout(240_000);
  await daOwner(app);
  const h = await home(app);
  for (const [frase, args] of [
    ['sito per tutti', { azione: 'per_tutti', chiave: 'siti_filo_spento', valore: 'aggiungi banca.it' }],
    ['numero', { azione: 'per_tutti', chiave: 'durata_notifiche', valore: '8' }],
    ['fuori limite', { azione: 'per_tutti', chiave: 'durata_notifiche', valore: '9999' }],
    ['sicurezza', { azione: 'per_tutti', chiave: 'blocco_popup', valore: 'spento' }],
    ['autonomia', { azione: 'per_tutti', chiave: 'autonomia', valore: 'automatico' }],
    ['aspetto', { azione: 'per_tutti', chiave: 'accento', valore: 'rosso' }],
    ['inesistente', { azione: 'per_tutti', chiave: 'pippo', valore: 'x' }],
    ['ritorno', { azione: 'per_tutti', chiave: 'durata_notifiche', valore: 'partenza' }],
  ]) {
    await modelloFinto(app, [passo(args), { text: `Fine ${frase}.` }]);
    await chiedi(h, frase);
    const host = h.locator(CONFIRM_HOST);
    await Promise.race([host.waitFor({ state: 'visible', timeout: 12_000 }), h.getByText(`Fine ${frase}.`).waitFor({ timeout: 12_000 })]).catch(() => {});
    let testo = '';
    if (await host.isVisible()) { testo = await confirmText(h); await clickConfirm(h, 'ok'); }
    await h.getByText(`Fine ${frase}.`).waitFor({ timeout: 12_000 }).catch(() => {});
    const ult = JSON.stringify((await chiamateAlModello(app)).at(-1));
    console.log(`== ${frase}\n   conferma: ${testo.replace(/\s+/g, ' ')}\n   server: ${JSON.stringify(stato.partenze)}\n   al modello: ${ult.slice(-700)}`);
  }
  await h.screenshot({ path: join(SHOTS, 'v3072-chat.png') });
});

test('E6 scelte da altre strade e annullo', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  metti({ blocklist: ['uno.it'], 'menuDelSito.siti': ['due.it'], 'barraLaterale.bloccata': true, 'notifications.sound': 'bell', 'notifications.soundEnabled': true });
  await rileggi(app);
  console.log('partenze', JSON.stringify((await impostazioni(app)).blocklist), (await impostazioni(app)).barraLaterale.bloccata);
  const altro = await openTab('filo://options/altro.html');
  await pronta(altro);
  await altro.waitForTimeout(800);
  console.log('altro blocklist', JSON.stringify(await altro.locator('#blocklist').inputValue().catch(() => 'n/d')));
  const pref = await openTab(PREF);
  await pronta(pref);
  await pref.waitForTimeout(800);
  // La pagina aperta con un campo a fuoco mentre la partenza cambia.
  await pref.locator('#notifDuration, #notificationsDuration, input[type=number]').first().focus();
  metti({ blocklist: ['tre.it'], textScale: 1.25, theme: 'dark' });
  await rileggi(app);
  await pref.waitForTimeout(1200);
  console.log('pref tema', await pref.locator('#theme').inputValue(), 'altro', JSON.stringify(await altro.locator('#blocklist').inputValue().catch(() => 'n/d')), JSON.stringify((await grezze(app))?._toccate));
  // Cambio e annullo dal registro dei cambi.
  await pref.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'light' } }));
  await pref.waitForTimeout(400);
  console.log('dopo scelta', JSON.stringify((await grezze(app))._toccate), (await impostazioni(app)).theme);
  const r = await app.evaluate(async () => {
    const R = process.getBuiltinModule('module').createRequire(process.cwd() + '/src/main/main.js')('./services/registroCambi');
    const l = await R.lista();
    const e = l.at(-1).tipo === 'impostazioni' ? l.at(-1) : l[0];
    return { e, esito: await R.annulla(e.id, { via: 'mano' }) };
  });
  console.log('annullo', JSON.stringify(r).slice(0, 400));
  console.log('dopo annullo', JSON.stringify((await grezze(app))._toccate), (await impostazioni(app)).theme);
  // Ripristina tutto.
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'light', textScale: 0.9 }));
  await pref.evaluate(() => chrome.runtime.sendMessage({ type: SN_MSG.MSG.RESET_SETTINGS }));
  await pref.waitForTimeout(600);
  const s = await impostazioni(app);
  console.log('dopo ripristino', s.theme, s.textScale, JSON.stringify(s.blocklist), JSON.stringify((await grezze(app))._toccate));
});
