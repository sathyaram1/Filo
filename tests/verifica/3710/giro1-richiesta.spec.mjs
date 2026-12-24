// Giro 1 di #3710: le due segnalazioni rifatte coi passi di chi le ha scritte, col giro vero della home e un computer finto.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';

const MUTO = '00:11:22:33:44:01';
const LENTO = '00:11:22:33:44:02';
const SPENTA = '00:11:22:33:44:03';
const CASSA = '00:11:22:33:44:04';
const vecchio = (indirizzo, nome) => ({ indirizzo, nome, collegato: false, visto: '2026-01-02T10:00:00.000Z' });
const ABBINATI = [vecchio(MUTO, 'Auricolari persi'), vecchio(LENTO, 'Tastiera lenta'), vecchio(SPENTA, 'Cuffie spente'), vecchio(CASSA, 'Cassa accesa')];
const NUOVI = [{ indirizzo: 'AA:BB:CC:DD:EE:02', nome: 'WH-1000XM4', le: false, segnale: -45, classe: 0x240404 }];

async function computerFinto(app, acceso) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = {
      batteria: { livello: 70, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' },
      bluetooth: { acceso: a.acceso, dispositivi: [] }, volume: { livello: 25, muto: false }, wifi: { acceso: true },
    };
    globalThis.__cerche = 0;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { globalThis.__pc.bluetooth = { acceso: p.acceso, dispositivi: [] }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: globalThis.__pc.bluetooth.acceso, dispositivi: a.abbinati.map((d) => ({ ...d })) }; },
      async btCerca() {
        globalThis.__cerche += 1;
        const accesa = globalThis.__pc.bluetooth.acceso;
        return { ok: true, acceso: accesa, dispositivi: accesa ? a.nuovi.map((d) => ({ ...d })) : [] };
      },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => JSON.parse(JSON.stringify(globalThis.__pc)));
  }, { acceso, abbinati: ABBINATI, nuovi: NUOVI });
}

const appBt = (page) => page.locator('#bluetoothApp');
const cercaAltri = (page) => appBt(page).locator('.dash-bt-cerca');
const titolo = (page) => appBt(page).locator('.dash-bt-titolo');
const cerche = (app) => app.evaluate(() => globalThis.__cerche);
async function apri(page) {
  const voce = page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
  await expect(voce).toBeVisible({ timeout: 8_000 });
  await voce.click();
  await expect(appBt(page)).toBeVisible();
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_DISPOSITIVI_VICINI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('un dispositivo muto e uno che non risponde in tempo non fermano il giro: la cassa accesa sale fra quelli in vista da sola', async ({ app }) => {
  test.setTimeout(150_000);
  await computerFinto(app, true);
  await app.evaluate((_e, a) => {
    globalThis.__sondati = [];
    globalThis.SN_DISPOSITIVI_VICINI._perProve.azzera();
    globalThis.SN_DISPOSITIVI_VICINI.usaSonda(async (ind) => {
      globalThis.__sondati.push(ind);
      if (ind === a.MUTO) return { presente: null };
      if (ind === a.LENTO) return null;
      return { presente: ind === a.CASSA };
    }, { homeInVista: () => true });
  }, { MUTO, LENTO, CASSA });
  const page = await home(app);
  await apri(page);
  const lontani = appBt(page).locator('.dash-sis-gruppo[data-gruppo="lontani"]');
  await expect(lontani).toBeVisible({ timeout: 8_000 });
  const cassa = appBt(page).locator(`.dash-sis-disp[data-indirizzo="${CASSA}"]`);
  await expect(cassa).toBeHidden();
  // Nessuno spinge il giro: quattro dispositivi, uno ogni dieci secondi.
  await expect(cassa).toBeVisible({ timeout: 70_000 });
  const sondati = await app.evaluate(() => globalThis.__sondati);
  expect([...new Set(sondati)].sort()).toEqual([MUTO, LENTO, SPENTA, CASSA]);
  await expect(appBt(page).locator(`.dash-sis-disp[data-indirizzo="${SPENTA}"]`)).toBeHidden();
  await page.screenshot({ path: 'tests/.shots/3710-verifica-cassa.png' });
});

test('Bluetooth spento e riacceso dal sistema, fuori da Filo, con l\'app aperta: la voce sparisce, torna e la ricerca riparte', async ({ app }) => {
  test.setTimeout(90_000);
  await computerFinto(app, true);
  const page = await home(app);
  await apri(page);
  await expect(titolo(page)).toHaveText('Nuovi in vista', { timeout: 8_000 });
  await expect(cercaAltri(page)).toBeVisible();
  await app.evaluate(() => { globalThis.__pc.bluetooth.acceso = false; });
  await expect(cercaAltri(page)).toBeHidden({ timeout: 15_000 });
  await expect(titolo(page)).toHaveText('Col Bluetooth spento non si vedono dispositivi nuovi');
  await expect(appBt(page).locator('.dash-bt-nuovo')).toHaveCount(0);
  // Chiusa e riaperta a radio spenta, resta com'è.
  await page.keyboard.press('Escape');
  await expect(appBt(page)).toBeHidden();
  await apri(page);
  await expect(titolo(page)).toHaveText('Col Bluetooth spento non si vedono dispositivi nuovi');
  await expect(cercaAltri(page)).toBeHidden();
  const prima = await cerche(app);
  await app.evaluate(() => { globalThis.__pc.bluetooth.acceso = true; });
  await expect(appBt(page).locator('.dash-bt-nuovo', { hasText: 'WH-1000XM4' })).toBeVisible({ timeout: 15_000 });
  await expect(cercaAltri(page)).toBeVisible();
  expect(await cerche(app)).toBeGreaterThan(prima);
});

test('fuori da Windows, chiesto a Filo «controlla di rado i dispositivi Bluetooth» non cambia niente e non dice di averlo fatto', async ({ app }) => {
  test.skip(process.platform === 'win32', 'su Windows la voce c\'è');
  await home(app);
  const r = await app.evaluate(async () => {
    const prima = (await globalThis.SN_STORAGE.getSettings()).bluetoothSondaggio;
    const e = await globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'sondaggio_bluetooth', valore: 'di rado' }, { confirmed: true });
    return { prima, dopo: (await globalThis.SN_STORAGE.getSettings()).bluetoothSondaggio, e: JSON.parse(JSON.stringify(e || null)) };
  });
  test.info().annotations.push({ type: 'esito', description: JSON.stringify(r) });
  expect(r.dopo).toBe(r.prima);
  expect(r.e && r.e.executed).toBeFalsy();
});
