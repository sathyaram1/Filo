// Verifica #2396 giro 1: esplorazione avversariale dell'app Bluetooth della colonna destra.

import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { clickConfirm } from '../../helpers/confirm.mjs';

const SHOTS = join('tests', '.shots');
const MOUSE = '00:11:22:33:44:01';
const VECCHIA = '00:11:22:33:44:02';
const JBL = 'AA:BB:CC:DD:EE:01';
const XSS = 'AA:BB:CC:DD:EE:03';

async function computerFinto(app, { acceso = true, abbinati, nuovi, cercaErrore = null, cercaMs = 0, abbinaMs = 0 } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = {
      batteria: { livello: 70, inCarica: false, collegata: false },
      rete: { online: true, tipo: 'wifi', nome: 'Casa' },
      bluetooth: { acceso: a.acceso, dispositivi: [] },
      volume: { livello: 25, muto: false },
      wifi: { acceso: true },
    };
    globalThis.__pcChiamate = [];
    let disp = a.abbinati.map((d) => ({ ...d }));
    let nuovi = a.nuovi.map((d) => ({ ...d }));
    let acceso = a.acceso;
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { traccia('radio', p); acceso = p.acceso; globalThis.__pc.bluetooth = { acceso: p.acceso, dispositivi: [] }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { traccia('btElenco'); return { ok: true, acceso, dispositivi: acceso ? disp.map((d) => ({ ...d })) : [] }; },
      async btCerca() {
        traccia('btCerca');
        await new Promise((r) => setTimeout(r, a.cercaMs));
        if (a.cercaErrore) return { ok: false, errore: a.cercaErrore };
        if (!acceso) return { ok: true, acceso: false, dispositivi: [] };
        return { ok: true, acceso: true, dispositivi: nuovi.map((d) => ({ ...d })) };
      },
      async btAbbina(p) {
        traccia('btAbbina', p);
        await new Promise((r) => setTimeout(r, a.abbinaMs));
        if (globalThis.__pcRifiuta) return { ok: false, errore: 'bt-non-abbinato' };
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
      async btDimentica(p) { traccia('btDimentica', p); disp = disp.filter((x) => x.indirizzo !== p.indirizzo); return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, {
    acceso,
    abbinati: abbinati || [
      { indirizzo: MOUSE, nome: 'MX Master 3', collegato: true, classe: 0x002580 },
      { indirizzo: VECCHIA, nome: 'Vecchia cassa', collegato: false, visto: '2026-01-02T10:00:00.000Z' },
    ],
    nuovi: nuovi || [{ indirizzo: JBL, nome: 'JBL Go 3', le: false, segnale: -60, classe: 0x240414 }],
    cercaErrore, cercaMs, abbinaMs,
  });
}

const chiamate = (app) => app.evaluate(() => globalThis.__pcChiamate);
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
const appBt = (page) => page.locator('#bluetoothApp');
const riga = (page, nome) => appBt(page).locator('.dash-sis-disp', { hasText: nome });
const nuovo = (page, nome) => appBt(page).locator('.dash-bt-nuovi .dash-bt-nuovo', { hasText: nome });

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

test('A nome di un nuovo con markup resta testo', async ({ app }) => {
  await computerFinto(app, { nuovi: [{ indirizzo: XSS, nome: '<img src=x onerror="window.__xss=1"><b>Cassa</b>', le: true, segnale: -50 }] });
  const page = await home(app);
  await apri(page);
  await expect(appBt(page).locator('.dash-bt-nuovo')).toHaveCount(1, { timeout: 8_000 });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__xss || 0)).toBe(0);
  expect(await appBt(page).locator('.dash-bt-nuovo img[src="x"]').count()).toBe(0);
  console.log('NOME', await appBt(page).locator('.dash-bt-nuovo .dash-sis-disp-nome').innerText());
});

test('B doppio clic su un nuovo abbina una volta', async ({ app }) => {
  await computerFinto(app, { abbinaMs: 1200 });
  const page = await home(app);
  await apri(page);
  await expect(nuovo(page, 'JBL Go 3')).toBeVisible({ timeout: 8_000 });
  await nuovo(page, 'JBL Go 3').click();
  await nuovo(page, 'JBL Go 3').click({ timeout: 1000 }).catch(() => {});
  await nuovo(page, 'JBL Go 3').click({ timeout: 1000 }).catch(() => {});
  await appBt(page).screenshot({ path: join(SHOTS, 'v2396-abbina-in-corso.png') });
  await expect(nuovo(page, 'JBL Go 3')).toHaveCount(0, { timeout: 8_000 });
  await page.waitForTimeout(800);
  const c = await chiamate(app);
  console.log('CHIAMATE', JSON.stringify(c.map((x) => x[0])));
  expect(c.filter((x) => x[0] === 'btAbbina').length).toBe(1);
});

test('C ricerca fallita: frase e modo di riprovare, niente rotella eterna', async ({ app }) => {
  await computerFinto(app, { cercaErrore: 'nessuna-radio' });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(1500);
  await appBt(page).screenshot({ path: join(SHOTS, 'v2396-cerca-errore.png') });
  console.log('TESTO', await appBt(page).innerText());
  await expect(appBt(page).locator('.dash-bt-titolo .dash-sis-rotella')).toBeHidden();
  await expect(appBt(page).locator('.dash-bt-cerca')).toBeVisible();
});

test('D bluetooth spento: l\'app lo dice e lo accende', async ({ app }) => {
  await computerFinto(app, { acceso: false });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(1500);
  await appBt(page).screenshot({ path: join(SHOTS, 'v2396-spento.png') });
  console.log('TESTO', await appBt(page).innerText());
});

test('E rinomina vuota, spazi, lunga, emoji', async ({ app }) => {
  await computerFinto(app, { nuovi: [] });
  const page = await home(app);
  await apri(page);
  const rinomina = async (nome, testo) => {
    await riga(page, nome).click({ button: 'right' });
    await menuDi(page).voce('Rinomina…').first().click();
    const campo = appBt(page).locator(`.dash-sis-disp[data-indirizzo="${MOUSE}"] .dash-sis-rinomina`);
    await expect(campo).toBeFocused();
    await campo.fill(testo);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(600);
  };
  await rinomina('MX Master 3', '   ');
  console.log('DOPO SPAZI', await appBt(page).locator(`.dash-sis-disp[data-indirizzo="${MOUSE}"] .dash-sis-disp-nome`).innerText());
  await expect(appBt(page).locator(`.dash-sis-disp[data-indirizzo="${MOUSE}"] .dash-sis-disp-nome`)).not.toHaveText(/^\s*$/);
  const lungo = 'Mouse 🐭 ' + 'lunghissimo '.repeat(20);
  await rinomina('MX Master 3', lungo);
  const nome = appBt(page).locator(`.dash-sis-disp[data-indirizzo="${MOUSE}"] .dash-sis-disp-nome`);
  console.log('LUNGO', await nome.innerText(), await nome.getAttribute('title'));
  await appBt(page).screenshot({ path: join(SHOTS, 'v2396-nome-lungo.png') });
  const box = await appBt(page).boundingBox();
  const nb = await nome.boundingBox();
  expect(nb.x + nb.width).toBeLessThanOrEqual(box.x + box.width + 1);
});

test('F preferito: si toglie, e la riga lo mostra', async ({ app }) => {
  await computerFinto(app, { nuovi: [] });
  const page = await home(app);
  await apri(page);
  await riga(page, 'MX Master 3').click({ button: 'right' });
  await menuDi(page).voce('Metti fra i preferiti').first().click();
  await page.waitForTimeout(500);
  await appBt(page).screenshot({ path: join(SHOTS, 'v2396-preferito.png') });
  await riga(page, 'MX Master 3').click({ button: 'right' });
  const voci = await page.locator('.sn-select-option, [role="menuitem"]').allInnerTexts();
  console.log('VOCI', JSON.stringify(voci));
  await expect(menuDi(page).voce(/Togli dai preferiti/).first()).toBeVisible();
});

test('F2 sonda: menu dopo il preferito, nell\'app e nel riquadro', async ({ app }) => {
  await computerFinto(app, { nuovi: [] });
  const page = await home(app);
  await apri(page);
  await riga(page, 'MX Master 3').click({ button: 'right' });
  console.log('MENU1', await page.locator('.sn-menu, .sn-menu-griglia, [role="menu"]').last().innerText().catch((e) => String(e)));
  await menuDi(page).voce('Metti fra i preferiti').first().click();
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).bluetoothPreferiti)).toEqual([MOUSE]);
  await page.waitForTimeout(800);
  await riga(page, 'MX Master 3').click({ button: 'right' });
  await page.waitForTimeout(800);
  console.log('MENU2', await page.locator('.sn-menu, .sn-menu-griglia, [role="menu"]').last().innerText().catch((e) => String(e)));
  console.log('HA TOGLI app', await menuDi(page).haVoce('Togli dai preferiti'));
  await page.screenshot({ path: join(SHOTS, 'v2396-menu-preferito.png') });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  // Il riquadro rapido, stessa riga
  await voce(page).click({ button: 'right' });
  await expect(page.locator('.dash-sis-box.sn-select-pop')).toBeVisible();
  const r = page.locator('.dash-sis-box.sn-select-pop .dash-sis-disp', { hasText: 'MX Master 3' });
  await r.click({ button: 'right' });
  await page.waitForTimeout(800);
  console.log('MENU3', await page.locator('.sn-menu, .sn-menu-griglia, [role="menu"]').last().innerText().catch((e) => String(e)));
  console.log('HA TOGLI riquadro', await menuDi(page).haVoce('Togli dai preferiti'));
});

test('L abbinamento lungo si vede, uno fallito lo dice', async ({ app }) => {
  await computerFinto(app, { abbinaMs: 3000 });
  const page = await home(app);
  await apri(page);
  await expect(nuovo(page, 'JBL Go 3')).toBeVisible({ timeout: 8_000 });
  await nuovo(page, 'JBL Go 3').click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, 'v2396-abbina-attesa.png') });
  console.log('ATTESA', await appBt(page).innerText());
  await expect(nuovo(page, 'JBL Go 3')).toHaveCount(0, { timeout: 8_000 });
  // fallito
  await app.evaluate(() => {
    const c = globalThis.SN_COMANDI_SISTEMA;
    void c;
  });
});

test('M abbinamento fallito', async ({ app }) => {
  await computerFinto(app, { nuovi: [{ indirizzo: XSS, nome: 'Cassa fantasma', le: false, segnale: -50 }] });
  await app.evaluate(() => { globalThis.__pcRifiuta = true; });
  const page = await home(app);
  await apri(page);
  await expect(nuovo(page, 'Cassa fantasma')).toBeVisible({ timeout: 8_000 });
  // il finto rifiuta: tolgo il nuovo dalla lista interna prima del clic rendendo vuota la ricerca dopo
  await app.evaluate(() => {
    const vecchio = globalThis.SN_COMANDI_SISTEMA._perProve;
    void vecchio;
  });
  await page.keyboard.press('Tab');
  await nuovo(page, 'Cassa fantasma').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  console.log('DOPO INVIO', JSON.stringify((await chiamate(app)).map((x) => x[0])));
  await page.mouse.move(5, 5);
  await page.screenshot({ path: join(SHOTS, 'v2396-abbina-fallito.png') });
});

test('N manca blueutil: la ricerca dice cosa fare', async ({ app }) => {
  await computerFinto(app, { cercaErrore: 'manca-blueutil' });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(1500);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: join(SHOTS, 'v2396-manca-blueutil.png') });
});

test('P spento, poi Accendi: i nuovi si cercano da soli', async ({ app }) => {
  await computerFinto(app, { acceso: false });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(800);
  await appBt(page).locator('.sn-select-option, [role="menuitem"]', { hasText: 'Accendi il Bluetooth' }).first().click();
  await page.waitForTimeout(3000);
  await page.mouse.move(5, 5);
  console.log('CHIAMATE', JSON.stringify((await chiamate(app)).map((x) => x[0])));
  await page.screenshot({ path: join(SHOTS, 'v2396-acceso-dopo.png') });
  await expect(nuovo(page, 'JBL Go 3')).toBeVisible({ timeout: 8_000 });
});

test('O spento: cerca altri dispositivi', async ({ app }) => {
  await computerFinto(app, { acceso: false });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(800);
  await appBt(page).locator('.dash-bt-cerca').click();
  await page.waitForTimeout(1500);
  await page.mouse.move(5, 5);
  console.log('CHIAMATE', JSON.stringify((await chiamate(app)).map((x) => x[0])));
  await page.screenshot({ path: join(SHOTS, 'v2396-spento-cerca.png') });
});

test('G Esc col menu o la conferma aperti non chiude l\'app', async ({ app }) => {
  await computerFinto(app, { nuovi: [] });
  const page = await home(app);
  await apri(page);
  await riga(page, 'MX Master 3').click({ button: 'right' });
  await expect(menuDi(page).voce('Dimentica…').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('DOPO ESC MENU app visibile:', await appBt(page).isVisible());
  await expect(appBt(page)).toBeVisible();
  await riga(page, 'MX Master 3').click({ button: 'right' });
  await menuDi(page).voce('Dimentica…').first().click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('DOPO ESC CONFERMA app visibile:', await appBt(page).isVisible());
  expect((await chiamate(app)).filter((c) => c[0] === 'btDimentica')).toEqual([]);
  await expect(appBt(page)).toBeVisible();
});

test('H dimentica toglie la riga; un nuovo col tasto destro ha il suo menu', async ({ app }) => {
  await computerFinto(app, {});
  const page = await home(app);
  await apri(page);
  await riga(page, 'MX Master 3').click({ button: 'right' });
  await menuDi(page).voce('Dimentica…').first().click();
  await clickConfirm(page, 'ok');
  await expect(riga(page, 'MX Master 3')).toHaveCount(0, { timeout: 8_000 });
  await expect(nuovo(page, 'JBL Go 3')).toBeVisible({ timeout: 8_000 });
  await nuovo(page, 'JBL Go 3').click({ button: 'right' });
  await page.waitForTimeout(400);
  const voci = await page.locator('.sn-select-option, [role="menuitem"]').allInnerTexts();
  console.log('VOCI NUOVO', JSON.stringify(voci));
  await page.screenshot({ path: join(SHOTS, 'v2396-menu-nuovo.png') });
});

test('I chiudi durante la ricerca e riapri: niente rotella orfana, una ricerca sola', async ({ app }) => {
  await computerFinto(app, { cercaMs: 2000 });
  const page = await home(app);
  await apri(page);
  await expect(appBt(page).locator('.dash-bt-titolo .dash-sis-rotella')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(appBt(page)).toBeHidden();
  await apri(page);
  await expect(nuovo(page, 'JBL Go 3')).toBeVisible({ timeout: 8_000 });
  await expect(appBt(page).locator('.dash-bt-titolo .dash-sis-rotella')).toBeHidden({ timeout: 8_000 });
  await expect(nuovo(page, 'JBL Go 3')).toHaveCount(1);
  console.log('CERCHE', (await chiamate(app)).filter((c) => c[0] === 'btCerca').length);
});

test('J a parole: dimentica la cassa vecchia', async ({ app }) => {
  await computerFinto(app, { nuovi: [] });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  const azione = { type: 'BLUETOOTH', dispositivo: 'la cassa vecchia', dimentica: true };
  const r1 = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), azione);
  console.log('R1', JSON.stringify(r1));
  const r2 = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, { confirmed: true }), azione);
  console.log('R2', JSON.stringify(r2));
  expect((await chiamate(app)).filter((c) => c[0] === 'btDimentica').map((c) => c[1].indirizzo)).toEqual([VECCHIA]);
  const r3 = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, { confirmed: true }), { type: 'BLUETOOTH', dispositivo: 'mx master', rinomina: 'Topo' });
  console.log('R3', JSON.stringify(r3));
  const r4 = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, { confirmed: true }), { type: 'BLUETOOTH', dispositivo: 'Topo', preferito: true });
  console.log('R4', JSON.stringify(r4));
});

test('K tema chiaro e scuro, colonna stretta', async ({ app }) => {
  await computerFinto(app, {});
  const page = await home(app);
  await apri(page);
  await expect(nuovo(page, 'JBL Go 3')).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, 'v2396-chiaro.png') });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(SHOTS, 'v2396-scuro.png') });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'light' } }));
  await page.setViewportSize({ width: 700, height: 600 }).catch(() => {});
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, 'v2396-stretta.png') });
});
