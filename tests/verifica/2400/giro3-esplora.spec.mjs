// #2400 giro 3 — esplorazione: la password scritta nell'app quando l'elenco delle nuove si svuota o la radio si spegne.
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
  { ssid: 'Bar Sole', segnale: 30, sicurezza: 'personale' },
];

async function computerFinto(app) {
  await app.evaluate(async (_, a) => {
    await globalThis.SN_RETI_WIFI.segnaLetta();
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__scan = a.scansione;
    globalThis.__pcChiamate = [];
    const reti = a.reti.map((r) => ({ ...r }));
    const traccia = (nome, p) => globalThis.__pcChiamate.push([nome, p || {}]);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { traccia('radio', p); globalThis.__pc.wifi = { acceso: p.acceso }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() {
        traccia('wifiElenco');
        const acceso = globalThis.__pc.wifi.acceso;
        return { ok: true, acceso, attuale: (reti.find((r) => r.attiva) || {}).nome || null, reti: reti.map((r) => ({ ...r })), scansione: acceso ? globalThis.__scan : [] };
      },
      async wifiCollega(p) { traccia('wifiCollega', p); return { ok: true, confermato: true }; },
      async wifiNuova(p) { traccia('wifiNuova', p); return { ok: true, confermato: true }; },
      async wifiDimentica(p) { traccia('wifiDimentica', p); return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
    globalThis.SN_RETI_WIFI._perProve.usaModelloFinto(async () => '{}');
  }, { stato: PARTENZA, reti: RETI, scansione: SCANSIONE });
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
  await appWifi(page).locator('.dash-wifi-rete[data-rete="Bar Sole"]').click();
  const campo = appWifi(page).locator('.dash-wifi-password input');
  await expect(campo).toBeFocused({ timeout: 8_000 });
  return { page, campo };
}

test('esplora: la rete nuova esce dalla scansione mentre si scrive la sua password', async ({ app }) => {
  const { page, campo } = await apriPassword(app);
  await page.keyboard.type('gius');
  // La seconda lettura, qualche secondo dopo l'apertura, non vede più nessuna rete nuova.
  await app.evaluate(() => { globalThis.__scan = globalThis.__scan.filter((s) => s.ssid !== 'Bar Sole'); });
  for (const c of 'ta12345') { await page.keyboard.type(c); await page.waitForTimeout(700); }
  const stato = { campo: await campo.inputValue().catch(() => null), chat: await page.locator('#input').inputValue(), attivo: await page.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.className)) };
  test.info().annotations.push({ type: 'stato', description: JSON.stringify(stato) });
  await page.screenshot({ path: join(SHOTS, '2400-g3-nuova-sparita.png') });
  expect(stato.chat).toBe('');
});

test('esplora: il Wi-Fi si spegne altrove mentre si scrive la password', async ({ app }) => {
  const { page, campo } = await apriPassword(app);
  await page.keyboard.type('gius');
  await app.evaluate(async () => { globalThis.__pc.wifi = { acceso: false }; await globalThis.SN_SISTEMA_MAIN._perProve.leggiOra(); });
  for (const c of 'ta12345') { await page.keyboard.type(c); await page.waitForTimeout(300); }
  const stato = { campo: await campo.inputValue().catch(() => null), chat: await page.locator('#input').inputValue() };
  test.info().annotations.push({ type: 'stato', description: JSON.stringify(stato) });
  expect(stato.chat).toBe('');
});
