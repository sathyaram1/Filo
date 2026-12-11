// Verifica #2400 giro 1: l'app Wi-Fi presa coi casi scomodi (Wi-Fi spento, tante reti, password lunga da scrivere
// mentre l'elenco si rilegge, nomi strani).
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOTS = join('tests', '.shots');
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-1234' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};

async function computerFinto(app, { reti, scansione, stato = PARTENZA, nomi = {}, ritardoNomiMs = 0 }) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__pcChiamate = [];
    const reti = a.reti.map((r) => ({ ...r }));
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    const collegata = (nome) => { for (const r of reti) r.attiva = r.nome === nome; globalThis.__pc.rete = { online: true, tipo: 'wifi', nome }; };
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { traccia('radio', p); globalThis.__pc.wifi = { acceso: p.acceso }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        traccia('wifiElenco');
        const acceso = globalThis.__pc.wifi.acceso;
        return { ok: true, acceso, attuale: (reti.find((r) => r.attiva) || {}).nome || null, reti: reti.map((r) => ({ ...r })), scansione: acceso ? a.scansione : [] };
      },
      async wifiCollega(p) { traccia('wifiCollega', p); collegata(p.rete); return { ok: true, confermato: true }; },
      async wifiNuova(p) {
        traccia('wifiNuova', p);
        if (p.sicurezza !== 'aperta' && p.password !== 'giusta123') return { ok: false, errore: 'nuova-non-collegata' };
        reti.push({ nome: p.rete, attiva: false });
        collegata(p.rete);
        return { ok: true, confermato: true };
      },
      async wifiDimentica(p) { traccia('wifiDimentica', p); const i = reti.findIndex((r) => r.nome === p.rete); if (i >= 0) reti.splice(i, 1); return { ok: true }; },
      async portale() { return null; },
      apriPortale() { return true; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async (messaggi) => {
      if (a.ritardoNomiMs) await new Promise((r) => setTimeout(r, a.ritardoNomiMs));
      const dati = messaggi[1].content;
      const k = Object.keys(a.nomi).find((n) => dati.includes(`Nome della rete: ${n}`));
      return k ? JSON.stringify({ nome: a.nomi[k][0], icona: a.nomi[k][1] }) : '{}';
    });
  }, { stato, reti, scansione, nomi, ritardoNomiMs });
}

const chiamate = (app) => app.evaluate(() => globalThis.__pcChiamate);
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="rete"]');
const appWifi = (page) => page.locator('#wifiApp');
const riga = (page, rete) => appWifi(page).locator(`.dash-wifi-rete[data-rete="${rete}"]`);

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

test('esplora: la password scritta resta mentre l\'elenco si rilegge e arrivano i nomi del modello', async ({ app }) => {
  const scansione = [{ ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' }];
  const nomi = { 'TIM-1234': ['Casa', 'casa'] };
  for (let i = 0; i < 6; i++) {
    scansione.push({ ssid: `Rete-${i}`, segnale: 80 - i * 5, sicurezza: 'personale' });
    nomi[`Rete-${i}`] = [`Locale ${i}`, 'pubblico'];
  }
  await computerFinto(app, { reti: [{ nome: 'TIM-1234', attiva: true }], scansione, nomi, ritardoNomiMs: 700 });
  const page = await home(app);
  await apri(page);
  await riga(page, 'Rete-3').click();
  const campo = appWifi(page).locator('.dash-wifi-password input');
  await expect(campo).toBeFocused({ timeout: 8_000 });
  const tracce = [];
  for (const c of 'una-password-lunga') {
    await page.keyboard.type(c);
    tracce.push(await page.evaluate(() => {
      const a = document.activeElement;
      return `${a ? a.tagName + (a.id ? '#' + a.id : '') + '.' + a.className : 'nessuno'}`;
    }));
    await page.waitForTimeout(400);
  }
  console.log('fuoco dopo ogni tasto:', tracce.join(' | '));
  console.log('campo:', await campo.inputValue().catch(() => '(sparito)'), '— chat:', await page.locator('#input').inputValue());
  await expect(campo).toHaveValue('una-password-lunga');
  await expect(campo).toBeFocused();
  await page.keyboard.type('word');
  await expect(campo).toHaveValue('una-password');
  await page.screenshot({ path: join(SHOTS, 'v2400-password-durante-rilettura.png') });
  await page.keyboard.press('Escape');
  await expect(appWifi(page).locator('.dash-wifi-password')).toHaveCount(0);
  await expect(riga(page, 'Rete-3').locator('.dash-sis-disp-nome')).toHaveText('Locale 3', { timeout: 10_000 });
});

test('esplora: Wi-Fi spento, l\'app e il clic su una conosciuta', async ({ app }) => {
  const stato = { ...PARTENZA, rete: { online: false, tipo: null, nome: null }, wifi: { acceso: false } };
  await computerFinto(app, {
    stato,
    reti: [{ nome: 'TIM-1234', attiva: false }, { nome: 'FASTWEB-Ufficio', attiva: false }],
    scansione: [{ ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' }, { ssid: 'Bar Sole', segnale: 70, sicurezza: 'personale' }],
  });
  const page = await home(app);
  await apri(page);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(SHOTS, 'v2400-spento.png') });
  await appWifi(page).screenshot({ path: join(SHOTS, 'v2400-spento-colonna.png') });
  const testo = await appWifi(page).innerText();
  test.info().annotations.push({ type: 'app col wifi spento', description: testo });
  await riga(page, 'TIM-1234').click();
  await expect.poll(async () => (await chiamate(app)).map((c) => c[0]), { timeout: 8_000 }).toContain('wifiCollega');
  await expect(riga(page, 'TIM-1234')).toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  await page.waitForTimeout(1500);
  await appWifi(page).screenshot({ path: join(SHOTS, 'v2400-riacceso-colonna.png') });
  test.info().annotations.push({ type: 'dopo il clic', description: await appWifi(page).innerText() });
});

test('esplora: trenta reti nuove e nomi strani', async ({ app }) => {
  const scansione = [{ ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' }];
  for (let i = 0; i < 30; i++) scansione.push({ ssid: i === 5 ? '🍕 Pizzeria «Da Mario» & figli — wifi gratuito per i clienti' : `Vicino-${String(i).padStart(2, '0')}`, segnale: 95 - i * 3, sicurezza: i % 3 ? 'personale' : 'aperta' });
  const reti = [{ nome: 'TIM-1234', attiva: true }];
  for (let i = 0; i < 8; i++) { reti.push({ nome: `Casa-${i}`, attiva: false }); scansione.push({ ssid: `Casa-${i}`, segnale: 50, sicurezza: 'personale' }); }
  await computerFinto(app, { reti, scansione });
  const page = await home(app);
  await apri(page);
  await expect(appWifi(page).locator('.dash-wifi-nuove .dash-wifi-rete')).toHaveCount(30, { timeout: 8_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(SHOTS, 'v2400-trenta.png') });
  const gruppi = await appWifi(page).locator('.dash-sis-gruppo').allInnerTexts();
  test.info().annotations.push({ type: 'gruppi', description: gruppi.join(' | ') });
  const scorre = await appWifi(page).evaluate((h) => ({ sh: h.scrollHeight, ch: h.clientHeight, ov: getComputedStyle(h).overflowY }));
  test.info().annotations.push({ type: 'scorrimento', description: JSON.stringify(scorre) });
  // Rinomina con HTML e con soli spazi.
  const r = riga(page, 'TIM-1234');
  await r.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  const campo = r.locator('.dash-sis-rinomina');
  await campo.fill('<img src=x onerror=alert(1)>');
  await page.keyboard.press('Enter');
  await expect(r.locator('.dash-sis-disp-nome')).toHaveText('<img src=x onerror=alert(1)>', { timeout: 8_000 });
  await expect(appWifi(page).locator('img')).toHaveCount(0);
  await r.click({ button: 'right' });
  await menuDi(page).voce('Rinomina…').first().click();
  await r.locator('.dash-sis-rinomina').fill('   ');
  await page.keyboard.press('Enter');
  await expect(r.locator('.dash-sis-disp-nome')).toHaveText('TIM-1234', { timeout: 8_000 });
});
