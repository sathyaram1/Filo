// #2400 giro 3 — r1: la password di una rete nuova finisce in chat quando l'elenco delle nuove si nasconde mentre si
// scrive (la rete esce dalla scansione, il Wi-Fi si spegne altrove). r2: una rete con password e pagina d'accesso.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';

const SHOTS = join('tests', '.shots');
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'TIM-1234' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 25, muto: false },
  wifi: { acceso: true },
};
const RETI = [{ nome: 'TIM-1234', attiva: true }, { nome: 'FASTWEB-Ufficio', attiva: false }];
const SCANSIONE = [
  { ssid: 'TIM-1234', segnale: 90, sicurezza: 'personale' },
  { ssid: 'FASTWEB-Ufficio', segnale: 40, sicurezza: 'personale' },
  { ssid: 'Hotel Roma', segnale: 30, sicurezza: 'personale' },
];
const PORTALE = 'http://accedi.hotel.test/';

async function computerFinto(app) {
  await app.evaluate(async (_, a) => {
    await globalThis.SN_RETI_WIFI.segnaLetta();
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__scan = a.scansione;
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
        return { ok: true, acceso, attuale: (reti.find((r) => r.attiva) || {}).nome || null, reti: reti.map((r) => ({ ...r })), scansione: acceso ? globalThis.__scan : [] };
      },
      async wifiCollega(p) { traccia('wifiCollega', p); collegata(p.rete); return { ok: true, confermato: true }; },
      async wifiNuova(p) { traccia('wifiNuova', p); reti.push({ nome: p.rete, attiva: false }); collegata(p.rete); return { ok: true, confermato: true }; },
      async wifiDimentica(p) { traccia('wifiDimentica', p); return { ok: true }; },
      // L'albergo: password alla reception, poi la pagina d'accesso con numero di camera e cognome.
      async portale() { traccia('portale'); return a.portale; },
      apriPortale(url) { traccia('apriPortale', url); return true; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async () => '{}');
  }, { stato: PARTENZA, reti: RETI, scansione: SCANSIONE, portale: PORTALE });
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_RETI_WIFI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="rete"]');
const appWifi = (page) => page.locator('#wifiApp');

async function apriPassword(app) {
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await appWifi(page).locator('.dash-wifi-rete[data-rete="Hotel Roma"]').click();
  const campo = appWifi(page).locator('.dash-wifi-password input');
  await expect(campo).toBeFocused({ timeout: 8_000 });
  return { page, campo };
}

test('r1 la rete nuova esce dalla scansione mentre si scrive la sua password: i tasti restano nel campo, non vanno in chat', async ({ app }) => {
  const { page, campo } = await apriPassword(app);
  await page.keyboard.type('gius');
  // Al limite della portata: la seconda lettura, qualche secondo dopo l'apertura, non la vede più.
  await app.evaluate(() => { globalThis.__scan = globalThis.__scan.filter((s) => s.ssid !== 'Hotel Roma'); });
  for (const c of 'ta12345') { await page.keyboard.type(c); await page.waitForTimeout(700); }
  await page.screenshot({ path: join(SHOTS, '2400-g3-r1-nuova-sparita.png') });
  await expect(page.locator('#input')).toHaveValue('');
  await expect(campo).toHaveValue('giusta12345');
});

test('r1 il Wi-Fi si spegne altrove mentre si scrive la password: nessun pezzo della password va in chat', async ({ app }) => {
  const { page } = await apriPassword(app);
  await page.keyboard.type('gius');
  await app.evaluate(async () => { globalThis.__pc.wifi = { acceso: false }; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); });
  for (const c of 'ta12345') { await page.keyboard.type(c); await page.waitForTimeout(300); }
  await expect(page.locator('#input')).toHaveValue('');
});

test('r2 una rete nuova con la password che ha anche la pagina d\'accesso (albergo): dopo il collegamento la pagina si apre', async ({ app }) => {
  const { page, campo } = await apriPassword(app);
  await campo.fill('camera1234');
  await page.keyboard.press('Enter');
  await expect(appWifi(page).locator('.dash-wifi-rete[data-rete="Hotel Roma"]')).toHaveClass(/dash-sis-attuale/, { timeout: 8_000 });
  await expect.poll(async () => (await app.evaluate(() => globalThis.__pcChiamate)).filter((c) => c[0] === 'apriPortale').map((c) => c[1]), { timeout: 8_000 })
    .toEqual([PORTALE]);
});
