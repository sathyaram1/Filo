// #2396 — il Bluetooth è un'app della colonna destra della home: il clic sulla voce le dà la colonna come a Cerca (Esc, la
// X, Indietro, il clic fuori), mostra gli abbinati in vista, i nuovi (la ricerca parte da sola) e «Non in vista», abbina
// col codice confermato nell'app, e gestisce ogni dispositivo. Il computer è finto nel main; sopra la strada vera.

import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, ripristina, modelloFinto, chiedi } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { clickConfirm, confirmText } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';

const SHOTS = join('tests', '.shots');
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};
const MOUSE = '00:11:22:33:44:01';
const VECCHIA = '00:11:22:33:44:02';
const JBL = 'AA:BB:CC:DD:EE:01';
const SONY = 'AA:BB:CC:DD:EE:02';
const ABBINATI = [
  { indirizzo: MOUSE, nome: 'MX Master 3', collegato: true, classe: 0x002580 },
  // Vista l'ultima volta mesi fa: «Non in vista».
  { indirizzo: VECCHIA, nome: 'Vecchia cassa', collegato: false, visto: '2026-01-02T10:00:00.000Z' },
];
const NUOVI = [
  { indirizzo: JBL, nome: 'JBL Go 3', le: false, segnale: -60, classe: 0x240414 },
  { indirizzo: SONY, nome: 'WH-1000XM4', le: false, segnale: -45, classe: 0x240404 },
];

// `codice`: il dispositivo nuovo chiede di confermare un codice. `cercaMs`: quanto dura la ricerca dei nuovi. `acceso`:
// la radio alla partenza; spenta, la ricerca e l'elenco lo dicono e non trovano niente, come il computer vero.
async function computerFinto(app, { abbinati = ABBINATI, nuovi = NUOVI, codice = null, cercaMs = 0, acceso = true } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    const disp = a.abbinati.map((d) => ({ ...d }));
    let nuovi = a.nuovi.map((d) => ({ ...d }));
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { traccia('radio', p); globalThis.__pc.bluetooth = { acceso: p.acceso, dispositivi: [] }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { traccia('btElenco'); return { ok: true, acceso: globalThis.__pc.bluetooth.acceso, dispositivi: disp.map((d) => ({ ...d })) }; },
      async btCerca() {
        traccia('btCerca');
        // Quello che trova lo decide la radio alla partenza: spenta a metà, la ricerca riporta lo stesso chi aveva visto.
        const accesa = globalThis.__pc.bluetooth.acceso;
        if (accesa) await new Promise((r) => setTimeout(r, a.cercaMs));
        globalThis.__pcRicercheFinite = (globalThis.__pcRicercheFinite || 0) + 1;
        return { ok: true, acceso: accesa, dispositivi: accesa ? nuovi.map((d) => ({ ...d })) : [] };
      },
      async btAbbina(p, { chiedi }) {
        traccia('btAbbina', p);
        if (a.codice) {
          const r = await chiedi({ tipo: a.codice, pin: a.codice === 'ProvidePin' ? '' : '482913' });
          traccia('codice', r);
          if (!r.si) return { ok: false, errore: r.scaduto ? 'abbina-senza-risposta' : 'abbina-annullato' };
        }
        const n = nuovi.find((x) => x.indirizzo === p.indirizzo);
        if (!n) return { ok: false, errore: 'bt-non-abbinato' };
        nuovi = nuovi.filter((x) => x !== n);
        disp.push({ indirizzo: n.indirizzo, nome: n.nome, collegato: false, classe: n.classe });
        return { ok: true };
      },
      async btCollega(p) {
        traccia('btCollega', p);
        const d = disp.find((x) => x.indirizzo === p.indirizzo);
        if (d) d.collegato = p.collega;
        return { ok: true, collegato: p.collega };
      },
      async btDimentica(p) { traccia('btDimentica', p); return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { stato: { ...PARTENZA, bluetooth: { ...PARTENZA.bluetooth, acceso } }, abbinati, nuovi, codice, cercaMs });
}

const chiamate = (app) => app.evaluate(() => globalThis.__pcChiamate);
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
const appBt = (page) => page.locator('#bluetoothApp');
const riga = (page, nome) => appBt(page).locator('.dash-sis-disp', { hasText: nome });
const nuovo = (page, nome) => appBt(page).locator('.dash-bt-nuovi .dash-bt-nuovo', { hasText: nome });

// La riga di un passo della chat, aprendo il blocco del turno se è raccolto.
async function rigaDellaChat(page, testo) {
  await expect(page.locator('#bubbles .dash-activity:not([data-phase="done"])')).toHaveCount(0, { timeout: 20_000 });
  const conRiga = { has: page.locator('.dash-activity-row', { hasText: testo }) };
  const blocco = page.locator('#bubbles .dash-activity').filter(conRiga).last();
  await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 10_000 });
  if (await blocco.getAttribute('data-filo') === 'gomitolo') await blocco.locator('.dash-activity-head').click();
  const r = blocco.locator('.dash-activity-row', { hasText: testo }).first();
  if (!(await r.isVisible())) await blocco.locator('.dash-activity-seg').filter(conRiga).last().locator('.dash-activity-seg-head').click();
  await expect(r).toBeVisible();
  return r;
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_DISPOSITIVI_VICINI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

async function apri(page) {
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(appBt(page)).toBeVisible();
}

test('#2396 il clic sulla voce Bluetooth dà la colonna all\'app; Esc, la X, Indietro e il clic fuori tornano alla colonna di prima, col fuoco nella chat', async ({ app }) => {
  await computerFinto(app, { nuovi: [] });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  // L'attesa si misura: gli abbinati sono già letti all'apertura della home, e l'app li mostra subito.
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btElenco').length, { timeout: 8_000 }).toBeGreaterThan(0);
  const t0 = Date.now();
  await voce(page).click();
  await expect(appBt(page).locator('.dash-sis-disp', { hasText: 'MX Master 3' })).toBeVisible();
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'apertura dell\'app Bluetooth', description: `${ms} ms` });
  expect(ms).toBeLessThan(1500);
  // Come Cerca: la colonna è dell'app, il resto torna dopo; e l'app entra col passo comune alle app della colonna.
  await expect(page.locator('#right')).toHaveAttribute('data-app', 'bluetooth');
  await expect(page.locator('#altro')).toBeHidden();
  await expect(appBt(page)).toHaveClass(/dash-colonna-entra/);
  await expect(riga(page, 'MX Master 3')).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, '2396-app-bluetooth.png') });

  await page.keyboard.press('Escape');
  await expect(appBt(page)).toBeHidden();
  await expect(page.locator('#altro')).toBeVisible();
  await expect(page.locator('#right')).not.toHaveAttribute('data-app', /./);
  await expect(page.locator('#input')).toBeFocused();

  await apri(page);
  await appBt(page).locator('.dash-pannello-x').click();
  await expect(appBt(page)).toBeHidden();
  await expect(page.locator('#input')).toBeFocused();

  // Indietro dal tasto del mouse: la stessa strada del main (app-command), che torna alla colonna e non lascia la home.
  await apri(page);
  const indirizzo = page.url();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w.emit('app-command', { preventDefault() {} }, 'browser-backward');
  });
  await expect(appBt(page)).toBeHidden({ timeout: 5_000 });
  await expect(page.locator('#altro')).toBeVisible();
  expect(page.url()).toBe(indirizzo);

  await apri(page);
  await page.locator('#input').click();
  await expect(appBt(page)).toBeHidden();
  // Chiusa con la X, la voce di cronologia dell'app se ne va: Indietro non la riapre e non lascia la home.
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => (history.state && history.state.filoColonna) || null)).toBeNull();

  // Il tasto destro sulla voce resta il riquadro rapido.
  await voce(page).click({ button: 'right' });
  await expect(page.locator('.dash-sis-box.sn-select-pop')).toBeVisible();
  await expect(appBt(page)).toBeHidden();
  await page.keyboard.press('Escape');

  // Una sola app per volta: il Bluetooth prende la colonna dalla ricerca, ed Esc torna alla colonna di sempre.
  await page.evaluate(() => window.SN_DASH_CERCA.apri());
  await expect(page.locator('#cercaFilo')).toBeVisible();
  await page.evaluate(() => window.SN_DASH_BLUETOOTH.apri());
  await expect(appBt(page)).toBeVisible();
  await expect(page.locator('#cercaFilo')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(appBt(page)).toBeHidden();
  await expect(page.locator('#cercaFilo')).toBeHidden();
  await expect(page.locator('#altro')).toBeVisible();
});

test('#2396 i nuovi: la ricerca parte da sola e si vede; stanno sotto gli abbinati in vista e sopra «Non in vista»; «Cerca altri dispositivi» la rilancia', async ({ app }) => {
  await computerFinto(app, { cercaMs: 1500 });
  const page = await home(app);
  await apri(page);
  const titolo = appBt(page).locator('.dash-bt-titolo');
  await expect(titolo).toHaveText('Cerco dispositivi nuovi…');
  await expect(titolo.locator('.dash-sis-rotella')).toBeVisible();
  await expect(nuovo(page, 'WH-1000XM4')).toBeVisible({ timeout: 8_000 });
  await expect(titolo).toHaveText('Nuovi in vista');
  // Il più vicino (segnale più forte) per primo, con l'icona della sua classe.
  await expect(appBt(page).locator('.dash-bt-nuovo .dash-sis-disp-nome')).toHaveText(['WH-1000XM4', 'JBL Go 3']);
  await expect(nuovo(page, 'WH-1000XM4')).toHaveAttribute('aria-label', 'WH-1000XM4, nuovo');
  // L'ordine nella colonna: abbinati in vista, nuovi, «Non in vista».
  const ordine = await appBt(page).evaluate((host) => {
    const pos = (n) => [...host.querySelectorAll('*')].indexOf(n);
    return [
      pos(host.querySelector('.dash-sis-disp[data-indirizzo="00:11:22:33:44:01"]')),
      pos(host.querySelector('.dash-bt-nuovi')),
      pos(host.querySelector('.dash-sis-gruppo[data-gruppo="lontani"]')),
    ];
  });
  expect(ordine.every((x) => x >= 0)).toBe(true);
  expect(ordine).toEqual([...ordine].sort((a, b) => a - b));
  await appBt(page).screenshot({ path: join(SHOTS, '2396-app-bluetooth-nuovi.png') });
  const prima = (await chiamate(app)).filter((c) => c[0] === 'btCerca').length;
  await appBt(page).locator('.dash-bt-cerca').click();
  await expect(titolo.locator('.dash-sis-rotella')).toBeVisible();
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btCerca').length).toBe(prima + 1);
  await expect(titolo.locator('.dash-sis-rotella')).toBeHidden({ timeout: 8_000 });
});

test('#2396 il clic su un nuovo lo abbina: il codice si conferma nell\'app, poi è fra gli abbinati e collegato; «No» annulla e lo dice', async ({ app }) => {
  await computerFinto(app, { codice: 'ConfirmPinMatch' });
  const page = await home(app);
  await apri(page);
  await nuovo(page, 'JBL Go 3').click();
  const codice = appBt(page).locator('.dash-bt-codice');
  await expect(codice).toBeVisible({ timeout: 8_000 });
  await expect(codice.locator('.dash-bt-codice-valore')).toHaveText('482 913');
  await expect(codice).toContainText('JBL Go 3');
  await appBt(page).screenshot({ path: join(SHOTS, '2396-app-bluetooth-codice.png') });
  // Col tema scuro le righe, il codice e i suoi tasti restano leggibili.
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(600);
  await appBt(page).screenshot({ path: join(SHOTS, '2396-app-bluetooth-codice-scuro.png') });
  await codice.locator('.sn-select-option', { hasText: 'Sì, è lo stesso' }).click();
  await expect(codice).toBeHidden({ timeout: 8_000 });
  await expect(nuovo(page, 'JBL Go 3')).toHaveCount(0);
  // Fra gli abbinati, collegato: la riga è il dispositivo, con l'aspetto del collegato.
  await expect(appBt(page).locator(`.dash-sis-disp[data-indirizzo="${JBL}"]:not(.dash-bt-nuovo)`)).toHaveAttribute('data-collegato', '1', { timeout: 8_000 });
  const c = await chiamate(app);
  expect(c.find((x) => x[0] === 'btAbbina')[1]).toEqual({ indirizzo: JBL, le: false });
  expect(c.find((x) => x[0] === 'codice')[1]).toEqual({ si: true });
  expect(c.find((x) => x[0] === 'btCollega')[1]).toEqual({ indirizzo: JBL, collega: true });

  await nuovo(page, 'WH-1000XM4').click();
  await expect(codice).toBeVisible({ timeout: 8_000 });
  await codice.locator('.sn-select-option', { hasText: 'No, annulla' }).click();
  await expect(appBt(page).locator('.dash-bt-nuovi .dash-sis-errore')).toContainText('annullato', { timeout: 8_000 });
  await expect(nuovo(page, 'WH-1000XM4')).toBeVisible();
  // Chiusa l'app mentre il dispositivo aspetta il codice: è un no subito, non un minuto d'attesa.
  await nuovo(page, 'WH-1000XM4').click();
  await expect(codice).toBeVisible({ timeout: 8_000 });
  await page.keyboard.press('Escape');
  await expect(appBt(page)).toBeHidden();
  await expect.poll(async () => (await chiamate(app)).filter((x) => x[0] === 'codice').map((x) => x[1].si), { timeout: 5_000 }).toEqual([true, false, false]);
});

test('#2396 un codice da scrivere si scrive nell\'app; uno vuoto non parte', async ({ app }) => {
  await computerFinto(app, { codice: 'ProvidePin', nuovi: [NUOVI[0]] });
  const page = await home(app);
  await apri(page);
  await nuovo(page, 'JBL Go 3').click();
  const campo = appBt(page).locator('.dash-bt-codice-campo');
  await expect(campo).toBeFocused({ timeout: 8_000 });
  await page.keyboard.press('Enter');
  await expect(campo).toHaveClass(/dash-bt-codice-errato/);
  await campo.fill('0000');
  await page.keyboard.press('Enter');
  await expect(nuovo(page, 'JBL Go 3')).toHaveCount(0, { timeout: 8_000 });
  expect((await chiamate(app)).find((x) => x[0] === 'codice')[1]).toEqual({ si: true, pin: '0000' });
});

test('#2396 gestione dall\'app: Rinomina dal menu della riga, Dimentica col tasto destro e la sua conferma, preferiti e copia del nome', async ({ app }) => {
  await computerFinto(app, { nuovi: [] });
  const page = await home(app);
  await apri(page);
  const mouse = riga(page, 'MX Master 3');
  await expect(mouse).toBeVisible({ timeout: 8_000 });
  await mouse.hover();
  await mouse.locator('.dash-bt-piu').click();
  for (const v of ['Scollega', 'Metti fra i preferiti', 'Rinomina…', 'Dimentica…', 'Copia il nome']) await expect(menuDi(page).voce(v).first()).toBeVisible();
  await menuDi(page).voce('Rinomina…').first().click();
  const campo = appBt(page).locator(`.dash-sis-disp[data-indirizzo="${MOUSE}"] .dash-sis-rinomina`);
  await expect(campo).toBeFocused();
  await campo.fill('Mouse del lavoro');
  await page.keyboard.press('Enter');
  await expect(riga(page, 'Mouse del lavoro')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).bluetoothNomi)).toEqual({ [MOUSE]: 'Mouse del lavoro' });
  // L'app resta aperta: Esc nel campo non l'ha chiusa, e il menu nemmeno.
  await expect(appBt(page)).toBeVisible();

  await riga(page, 'Mouse del lavoro').click({ button: 'right' });
  await menuDi(page).voce('Dimentica…').first().click();
  expect(await confirmText(page)).toContain('Mouse del lavoro');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btDimentica').map((c) => c[1].indirizzo)).toEqual([MOUSE]);
  await expect(appBt(page)).toBeVisible();

  await riga(page, 'Mouse del lavoro').click({ button: 'right' });
  await menuDi(page).voce('Metti fra i preferiti').first().click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).bluetoothPreferiti)).toEqual([MOUSE]);
});

test('#2396 trascinata in chat, una riga del Bluetooth porta il nome e lo stato del dispositivo', async ({ app }) => {
  await computerFinto(app, { nuovi: [NUOVI[0]] });
  const page = await home(app);
  await apri(page);
  await expect(riga(page, 'MX Master 3')).toBeVisible({ timeout: 8_000 });
  await riga(page, 'MX Master 3').dragTo(page.locator('#input'));
  await expect(page.locator('#input')).toHaveValue(/MX Master 3.*collegato/);
  await page.locator('#input').fill('');
  await apri(page).catch(() => {});
  await expect(nuovo(page, 'JBL Go 3')).toBeVisible({ timeout: 8_000 });
  await nuovo(page, 'JBL Go 3').dragTo(page.locator('#input'));
  await expect(page.locator('#input')).toHaveValue(/JBL Go 3.*da abbinare/);
});

const cercaAltri = (page) => appBt(page).locator('.dash-bt-cerca');
const radioBt = (page, testo) => appBt(page).locator('.sn-select-option', { hasText: testo });
const cerche = async (app) => (await chiamate(app)).filter((c) => c[0] === 'btCerca').length;

test('#2396.1 a Bluetooth spento «Cerca altri dispositivi» non c\'è; riacceso dall\'app, i nuovi si cercano da soli e la voce torna', async ({ app }) => {
  await computerFinto(app, { acceso: false });
  const page = await home(app);
  await expect(voce(page)).toHaveAttribute('title', /spento/i, { timeout: 8_000 });
  await apri(page);
  const titolo = appBt(page).locator('.dash-bt-titolo');
  await expect(titolo).toHaveText('Col Bluetooth spento non si vedono dispositivi nuovi', { timeout: 8_000 });
  await expect(titolo.locator('.dash-sis-rotella')).toHaveCount(0);
  await expect(cercaAltri(page)).toBeHidden();
  await expect(radioBt(page, 'Accendi il Bluetooth')).toBeVisible();
  // Le frecce saltano la voce che non c'è.
  await radioBt(page, 'Accendi il Bluetooth').focus();
  await page.keyboard.press('ArrowDown');
  await expect(cercaAltri(page)).not.toBeFocused();
  await page.screenshot({ path: join(SHOTS, '3710-bluetooth-spento.png') });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, '3710-bluetooth-spento-scuro.png') });

  const prima = await cerche(app);
  const t0 = Date.now();
  await radioBt(page, 'Accendi il Bluetooth').click();
  await expect(nuovo(page, 'WH-1000XM4')).toBeVisible({ timeout: 8_000 });
  test.info().annotations.push({ type: 'dall\'accensione ai nuovi in vista', description: `${Date.now() - t0} ms` });
  await expect(titolo).toHaveText('Nuovi in vista');
  await expect(cercaAltri(page)).toBeVisible();
  expect(await cerche(app)).toBe(prima + 1);
  await cercaAltri(page).click();
  await expect.poll(() => cerche(app)).toBe(prima + 2);
  await expect(nuovo(page, 'WH-1000XM4')).toBeVisible();
  await page.screenshot({ path: join(SHOTS, '3710-bluetooth-riacceso.png') });
});

test('#2396.1 spento dall\'app, i nuovi se ne vanno, anche quelli di una ricerca ancora in corso', async ({ app }) => {
  await computerFinto(app, { cercaMs: 1200 });
  const page = await home(app);
  await apri(page);
  const titolo = appBt(page).locator('.dash-bt-titolo');
  await expect(nuovo(page, 'JBL Go 3')).toBeVisible({ timeout: 8_000 });
  await radioBt(page, 'Spegni il Bluetooth').click();
  await expect(appBt(page).locator('.dash-bt-nuovo')).toHaveCount(0, { timeout: 5_000 });
  await expect(titolo).toHaveText('Col Bluetooth spento non si vedono dispositivi nuovi');
  await expect(cercaAltri(page)).toBeHidden();

  // Riacceso e spento di nuovo a ricerca partita: quello che trova arriva a radio spenta, e non vale.
  const finite = () => app.evaluate(() => globalThis.__pcRicercheFinite || 0);
  const prima = await finite();
  await radioBt(page, 'Accendi il Bluetooth').click();
  await expect(titolo).toHaveText('Cerco dispositivi nuovi…', { timeout: 5_000 });
  await radioBt(page, 'Spegni il Bluetooth').click();
  await expect(titolo).toHaveText('Col Bluetooth spento non si vedono dispositivi nuovi', { timeout: 5_000 });
  await expect.poll(finite, { timeout: 8_000 }).toBeGreaterThan(prima);
  await page.waitForTimeout(500);
  await expect(appBt(page).locator('.dash-bt-nuovo')).toHaveCount(0);
  await expect(titolo).toHaveText('Col Bluetooth spento non si vedono dispositivi nuovi');
  await expect(cercaAltri(page)).toBeHidden();
});

test('#2396.1 il nome dei nuovi: il modello lo sceglie, e la riga già in vista prende nome e icona senza un clic', async ({ app }) => {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.BT_DISPOSITIVO]: 'gemma' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__nomiChiesti = [];
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const tutto = messages.map((m) => String(m.content || '')).join('\n');
      const vero = (/Nome vero: ([^\n]+)/.exec(tutto) || [])[1];
      const base = { model: attempts[0].model, provider: attempts[0].provider, usage: {} };
      if (!vero) return { ...base, text: '' };
      globalThis.__nomiChiesti.push({ vero, nuovo: /mai abbinato/.test(tutto) });
      if (!vero.includes('WH-1000XM4')) return { ...base, text: 'non so' };
      // La risposta resta in sospeso finché la riga col nome vero non è in vista.
      await new Promise((r) => { globalThis.__rispondi = r; });
      return { ...base, text: '{"icona":"cuffie","nome":"Cuffie Sony","nomeNuovo":"Cuffie Sony nuove"}' };
    };
  });
  await computerFinto(app, { abbinati: [], nuovi: [NUOVI[1]] });
  const page = await home(app);
  await apri(page);
  const riga1 = appBt(page).locator(`.dash-bt-nuovo[data-indirizzo="${SONY}"]`);
  await expect(riga1.locator('.dash-sis-disp-nome')).toHaveText('WH-1000XM4', { timeout: 8_000 });
  await expect.poll(() => app.evaluate(() => typeof globalThis.__rispondi), { timeout: 8_000 }).toBe('function');
  expect(await app.evaluate(() => globalThis.__nomiChiesti)).toEqual([{ vero: 'WH-1000XM4', nuovo: true }]);
  await app.evaluate(() => globalThis.__rispondi());
  await expect(riga1.locator('.dash-sis-disp-nome')).toHaveText('Cuffie Sony', { timeout: 8_000 });
  await expect(riga1.locator('.dash-sis-disp-vero')).toHaveText('WH-1000XM4');
  await expect(riga1).toHaveAttribute('aria-label', 'Cuffie Sony (WH-1000XM4), nuovo');
  await appBt(page).screenshot({ path: join(SHOTS, '3710-bluetooth-nome-del-modello.png') });
});

test('#2396.1 la riga di un abbinamento nella chat si annulla: «Dimentica il dispositivo» dimentica proprio quello', async ({ app }) => {
  test.setTimeout(90_000);
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a1', name: 'BLUETOOTH', arguments: JSON.stringify({ dispositivo: 'JBL Go 3', abbina: true }) }] },
    { text: 'Abbinata.' },
  ]);
  await chiedi(page, 'abbina la cassa jbl');
  expect(await confirmText(page)).toContain('JBL Go 3');
  await clickConfirm(page, 'ok');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btAbbina').length, { timeout: 20_000 }).toBe(1);
  const riga2 = await rigaDellaChat(page, 'JBL Go 3');
  await riga2.click({ button: 'right' });
  await menuDi(page).voce('Annulla · Dimentica il dispositivo').first().click();
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btDimentica').map((c) => c[1].indirizzo), { timeout: 8_000 }).toEqual([JBL]);
  // Annullato una volta, non si offre più.
  await riga2.click({ button: 'right' });
  await expect(menuDi(page).voce('Apri il riquadro di sistema').first()).toBeVisible();
  await expect(menuDi(page).voce('Annulla · Dimentica il dispositivo')).toHaveCount(0);
});

test('#2396 a parole: «cerca dispositivi nuovi» li elenca; abbinare dalla chat chiede conferma, e il codice compare nell\'app', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  await computerFinto(app, { codice: 'ConfirmPinMatch' });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'c1', name: 'BLUETOOTH', arguments: JSON.stringify({ cerca: true }) }] },
    { text: 'Vedo due dispositivi nuovi.' },
  ]);
  await chiedi(page, 'cerca dispositivi bluetooth nuovi');
  await expect.poll(async () => (await chiamate(app)).filter((c) => c[0] === 'btCerca').length, { timeout: 10_000 }).toBeGreaterThan(0);
  await expect.poll(() => app.evaluate(() => JSON.stringify(globalThis.__chatFinta_calls.at(-1) || '')), { timeout: 10_000 }).toContain('JBL Go 3');
  await ripristina(app);

  // Abbinare chiede conferma (costo 3, che passa da un giudizio che qui non c'è): la porta della chat, chiamata direttamente.
  const azione = { type: 'BLUETOOTH', dispositivo: 'la jbl', abbina: true };
  const esegui = (opts) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a.azione, a.opts), { azione, opts });
  const chiesta = await esegui({});
  expect(chiesta.executed).toBe(false);
  expect(chiesta.needsConfirm).toBeGreaterThanOrEqual(3);
  expect(chiesta.describe).toContain('Abbinare e collegare col Bluetooth «JBL Go 3»');
  expect((await chiamate(app)).filter((c) => c[0] === 'btAbbina')).toEqual([]);
  const fatta = esegui({ confirmed: true });
  // Il codice lo chiede l'app, che si apre da sola nella colonna.
  await expect(appBt(page)).toBeVisible({ timeout: 10_000 });
  await expect(appBt(page).locator('.dash-bt-codice-valore')).toHaveText('482 913');
  await appBt(page).locator('.dash-bt-codice .sn-select-option', { hasText: 'Sì, è lo stesso' }).click();
  const esito = await fatta;
  expect(esito.executed).toBe(true);
  expect(esito.output).toMatchObject({ abbinato: true, collegato: true, indirizzo: JBL });
  await expect(appBt(page).locator('.dash-bt-codice')).toBeHidden();
});
