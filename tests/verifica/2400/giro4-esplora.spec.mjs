// Verifica #2400 giro 4: esplorazione dell'app Wi-Fi con un computer finto (si cancella prima del verdetto).
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { clickConfirm, confirmText } from '../../helpers/confirm.mjs';

const SHOTS = join('tests', '.shots');
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-1234' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};
const RETI = [
  { nome: 'TIM-1234', attiva: true },
  { nome: 'FASTWEB-Ufficio', attiva: false },
  { nome: 'Albergo Roma', attiva: false },
];
const SCANSIONE = [
  { ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' },
  { ssid: 'FASTWEB-Ufficio', segnale: 40, sicurezza: 'personale' },
  { ssid: 'Bar Sole', segnale: 70, sicurezza: 'personale' },
  { ssid: 'Stazione FS', segnale: 55, sicurezza: 'aperta' },
];
const NOMI = { 'TIM-1234': ['Casa', 'casa'], 'FASTWEB-Ufficio': ['Ufficio', 'ufficio'] };

async function computerFinto(app, { reti = RETI, scansione = SCANSIONE, nomi = NOMI, stato = PARTENZA, elencoRotto = false, nuovaLenta = 0 } = {}) {
  await app.evaluate(async (_, a) => {
    await globalThis.SN_RETI_WIFI.segnaLetta();
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    globalThis.__modello = [];
    globalThis.__scan = a.scansione;
    const reti = a.reti.map((r) => ({ ...r }));
    globalThis.__reti = reti;
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    const collegata = (nome) => { for (const r of reti) r.attiva = r.nome === nome; globalThis.__pc.rete = { online: true, tipo: 'wifi', nome }; };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { traccia('radio', p); globalThis.__pc.wifi = { acceso: p.acceso }; if (!p.acceso) { for (const r of reti) r.attiva = false; } return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        traccia('wifiElenco');
        if (a.elencoRotto) return { ok: false, errore: 'nessuna-scheda' };
        const acceso = globalThis.__pc.wifi.acceso;
        return { ok: true, acceso, attuale: (reti.find((r) => r.attiva) || {}).nome || null, reti: reti.map((r) => ({ ...r })), scansione: acceso ? globalThis.__scan : [] };
      },
      async wifiCollega(p) { traccia('wifiCollega', p); collegata(p.rete); return { ok: true, confermato: true }; },
      async wifiNuova(p) {
        traccia('wifiNuova', p);
        if (a.nuovaLenta) await new Promise((r) => setTimeout(r, a.nuovaLenta));
        if (p.sicurezza !== 'aperta' && p.password !== 'giusta123') return { ok: false, errore: 'nuova-non-collegata' };
        reti.push({ nome: p.rete, attiva: false });
        collegata(p.rete);
        return { ok: true, confermato: true };
      },
      async wifiDimentica(p) { traccia('wifiDimentica', p); const i = reti.findIndex((r) => r.nome === p.rete); if (i >= 0) reti.splice(i, 1); return { ok: true }; },
      async portale() { traccia('portale'); return null; },
      apriPortale(url) { traccia('apriPortale', url); return true; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async (messaggi) => {
      const dati = messaggi[1].content;
      globalThis.__modello.push(dati.slice(0, 200));
      const k = Object.keys(a.nomi).find((n) => dati.includes(`Nome della rete: ${n}`));
      return k ? JSON.stringify({ nome: a.nomi[k][0], icona: a.nomi[k][1] }) : '{}';
    });
  }, { stato, reti, scansione, nomi, elencoRotto, nuovaLenta });
}

const chiamate = (app) => app.evaluate(() => globalThis.__pcChiamate);
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="rete"]');
const appWifi = (page) => page.locator('#wifiApp');
const riga = (page, rete) => appWifi(page).locator(`.dash-wifi-rete[data-rete="${rete}"]`);
const log = (k, v) => { test.info().annotations.push({ type: k, description: typeof v === 'string' ? v : JSON.stringify(v) }); console.log('##', k, typeof v === 'string' ? v : JSON.stringify(v)); };

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_RETI_WIFI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

async function apri(page) {
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(appWifi(page)).toBeVisible();
}

test('esplora A: otto conosciute in vista, nomi lunghi ed emoji', async ({ app }) => {
  const reti = [{ nome: 'TIM-1234', attiva: true }];
  const scansione = [{ ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' }];
  for (let i = 1; i <= 7; i++) { reti.push({ nome: `Rete-${i}`, attiva: false }); scansione.push({ ssid: `Rete-${i}`, segnale: 30 + i, sicurezza: 'personale' }); }
  scansione.push({ ssid: 'Una rete dal nome lunghissimo di 32', segnale: 80, sicurezza: 'aperta' });
  scansione.push({ ssid: '☕ Caffè 🍕 Wi‑Fi', segnale: 60, sicurezza: 'personale' });
  scansione.push({ ssid: '   ', segnale: 60, sicurezza: 'personale' });
  scansione.push({ ssid: '', segnale: 99, sicurezza: 'aperta' });
  await computerFinto(app, { reti, scansione });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(1500);
  const testo = await appWifi(page).evaluate((h) => [...h.querySelectorAll('.dash-wifi-rete, .dash-sis-gruppo, .dash-sis-titolo')].map((n) => `${n.className.split(' ').slice(-1)}|${n.dataset.rete || n.dataset.gruppo || ''}|${n.offsetParent ? 'vis' : 'nasc'}|${(n.textContent || '').slice(0, 40)}`));
  log('A righe', testo);
  await appWifi(page).screenshot({ path: join(SHOTS, 'g4-A-colonna.png') });
  const altre = appWifi(page).locator('.dash-sis-gruppo[data-gruppo="altri"]');
  log('A altre count', String(await altre.count()));
  if (await altre.count()) { await altre.click(); await page.waitForTimeout(300); }
  await appWifi(page).screenshot({ path: join(SHOTS, 'g4-A-colonna-altre.png') });
  const modello = await app.evaluate(() => globalThis.__modello.length);
  log('A chiamate modello', String(modello));
  await page.keyboard.press('Escape');
  await apri(page);
  await page.waitForTimeout(5500);
  log('A chiamate modello dopo riapertura', String(await app.evaluate(() => globalThis.__modello.length)));
});

test('esplora B: Wi-Fi spento, riacceso dall\'app; elenco che non si legge', async ({ app }) => {
  await computerFinto(app, { stato: { ...PARTENZA, wifi: { acceso: false }, rete: { online: false } }, reti: RETI.map((r) => ({ ...r, attiva: false })) });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(1500);
  await appWifi(page).screenshot({ path: join(SHOTS, 'g4-B-spento.png') });
  log('B testo spento', (await appWifi(page).innerText()).replace(/\n+/g, ' | '));
  const interruttore = appWifi(page).locator('button, .sn-select-option').filter({ hasText: /Accendi il Wi-Fi/ });
  log('B interruttore', String(await interruttore.count()));
  if (await interruttore.count()) {
    await interruttore.first().click();
    await page.waitForTimeout(6000);
    log('B dopo accensione', (await appWifi(page).innerText()).replace(/\n+/g, ' | '));
    await appWifi(page).screenshot({ path: join(SHOTS, 'g4-B-riacceso.png') });
  }
});

test('esplora C: elenco che non si legge', async ({ app }) => {
  await computerFinto(app, { elencoRotto: true });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(2000);
  log('C testo', (await appWifi(page).innerText()).replace(/\n+/g, ' | '));
  await appWifi(page).screenshot({ path: join(SHOTS, 'g4-C-rotto.png') });
});

test('esplora D: doppio clic su una rete aperta, password su due reti di fila, rinomina vuota', async ({ app }) => {
  const scansione = [...SCANSIONE, { ssid: 'Pizzeria', segnale: 65, sicurezza: 'wpa3' }];
  await computerFinto(app, { scansione, nuovaLenta: 1500 });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(800);
  await riga(page, 'Stazione FS').dblclick();
  await page.waitForTimeout(3000);
  log('D nuove aperte', (await chiamate(app)).filter((c) => c[0] === 'wifiNuova'));
  // Pannello su Bar Sole, poi clic su Pizzeria.
  await riga(page, 'Bar Sole').click();
  await page.keyboard.type('abc');
  await riga(page, 'Pizzeria').click();
  await page.waitForTimeout(300);
  log('D pannelli', String(await appWifi(page).locator('.dash-wifi-password').count()));
  log('D pannello di', await appWifi(page).locator('.dash-wifi-password').getAttribute('aria-label').catch(() => '-'));
  log('D fuoco', await page.evaluate(() => `${document.activeElement.tagName}.${document.activeElement.className}|${document.activeElement.getAttribute('aria-label')}`));
  await appWifi(page).screenshot({ path: join(SHOTS, 'g4-D-password.png') });
  await page.keyboard.press('Escape');
  // Rinomina con soli spazi.
  const casa = riga(page, 'TIM-1234');
  await casa.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  await casa.locator('.dash-sis-rinomina').fill('   ');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  log('D nome dopo spazi', await casa.locator('.dash-sis-disp-nome').textContent());
  log('D wifiNomi', await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).wifiNomi));
  // Nome lunghissimo.
  await casa.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  await casa.locator('.dash-sis-rinomina').fill('x'.repeat(300));
  await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  log('D nome lungo', (await casa.locator('.dash-sis-disp-nome').textContent()).length);
  await appWifi(page).screenshot({ path: join(SHOTS, 'g4-D-nome-lungo.png') });
  // Il menu della riga: voci.
  await riga(page, 'FASTWEB-Ufficio').click({ button: 'right' });
  await page.waitForTimeout(300);
  log('D menu riga conosciuta', await menuDi(page).voci?.() ?? (await page.locator('.sn-menu, [role="menu"]').last().innerText().catch(() => '-')));
  await page.keyboard.press('Escape');
});

test('esplora E: dimentica la collegata; rinomina a parole e annulla', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  const casa = riga(page, 'TIM-1234');
  await expect(casa.locator('.dash-sis-disp-nome')).toHaveText('Casa', { timeout: 8_000 });
  const esegui = (azione, opts = {}) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a.azione, a.opts), { azione, opts });
  const r = await esegui({ type: 'WIFI', rete: 'Casa', rinomina: 'Casa nonni' });
  log('E rinomina', r);
  await page.waitForTimeout(800);
  log('E nome', await casa.locator('.dash-sis-disp-nome').textContent());
  const rr = await esegui({ type: 'WIFI', rete: 'Ufficio', rinomina: 'TIM-1234' });
  log('E rinomina come nome vero altrui', rr);
  await page.waitForTimeout(800);
  log('E nomi', await appWifi(page).evaluate((h) => [...h.querySelectorAll('.dash-wifi-rete')].map((n) => n.querySelector('.dash-sis-disp-nome').textContent)));
  await casa.click({ button: 'right' });
  await menuDi(page).voce('Dimentica la rete…').first().click();
  log('E conferma', await confirmText(page));
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(2000);
  log('E dopo dimentica', (await appWifi(page).innerText()).replace(/\n+/g, ' | '));
  log('E chiamate', (await chiamate(app)).filter((c) => c[0] !== 'wifiElenco'));
});

test('esplora G: apri e chiudi in fretta, Bluetooth in mezzo, poi la password al buio', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  for (let i = 0; i < 6; i++) { await voce(page).click(); await page.keyboard.press('Escape'); }
  await voce(page).click();
  await page.evaluate(() => window.SN_DASH_BLUETOOTH.apri());
  await page.evaluate(() => window.SN_DASH_WIFI.apri());
  await page.waitForTimeout(6000);
  const conta = await appWifi(page).evaluate((h) => {
    const c = {};
    for (const n of h.querySelectorAll('.dash-wifi-rete')) c[n.dataset.rete] = (c[n.dataset.rete] || 0) + 1;
    return { c, nuove: h.querySelectorAll('.dash-wifi-nuove').length, titoli: [...h.querySelectorAll('.dash-sis-titolo')].map((t) => t.textContent) };
  });
  log('G righe', conta);
  log('G letture', String((await chiamate(app)).filter((c) => c[0] === 'wifiElenco').length));
  log('G modello', String(await app.evaluate(() => globalThis.__modello.length)));
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await riga(page, 'Bar Sole').click();
  await page.keyboard.type('sbagliata1');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  await appWifi(page).screenshot({ path: join(SHOTS, 'g4-G-password-scuro.png') });
  // Il Wi-Fi viene tolto dalla portata mentre si scrive: nessuna rete nuova in vista.
  await app.evaluate(() => { globalThis.__scan = globalThis.__scan.filter((s) => s.ssid !== 'Bar Sole'); });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'light' } }));
});

test('esplora F: una rete nuova con lo stesso nome vero di una nota rinominata', async ({ app }) => {
  const scansione = [...SCANSIONE, { ssid: 'Casa', segnale: 50, sicurezza: 'personale' }];
  await computerFinto(app, { scansione });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(1500);
  log('F nomi', await appWifi(page).evaluate((h) => [...h.querySelectorAll('.dash-wifi-rete')].map((n) => `${n.dataset.rete}=>${n.querySelector('.dash-sis-disp-nome').textContent}`)));
  const esegui = (azione, opts = {}) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a.azione, a.opts), { azione, opts });
  const r = await esegui({ type: 'WIFI', rete: 'Casa' }, { confirmed: true });
  log('F collega «Casa»', r);
  const r2 = await esegui({ type: 'WIFI', rete: 'casa' });
  log('F collega «casa» senza conferma', r2);
  log('F chiamate', (await chiamate(app)).filter((c) => c[0] !== 'wifiElenco'));
});
