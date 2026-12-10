// Verifica #2396 giro 1, rilievo 1: col Bluetooth spento «Cerca altri dispositivi» c'è ma non trova niente.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';

const JBL = 'AA:BB:CC:DD:EE:01';

async function computerSpento(app) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = {
      batteria: { livello: 70, inCarica: false, collegata: false },
      rete: { online: true, tipo: 'wifi', nome: 'Casa' },
      bluetooth: { acceso: false, dispositivi: [] },
      volume: { livello: 25, muto: false },
      wifi: { acceso: true },
    };
    let acceso = false;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { acceso = p.acceso; globalThis.__pc.bluetooth = { acceso: p.acceso, dispositivi: [] }; return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso, dispositivi: [] }; },
      async btCerca() { return { ok: true, acceso, dispositivi: acceso ? [{ indirizzo: a.jbl, nome: 'JBL Go 3', le: false, segnale: -60, classe: 0x240414 }] : [] }; },
      async btAbbina() { return { ok: true }; },
      async btCollega(p) { return { ok: true, collegato: p.collega }; },
      async btDimentica() { return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { jbl: JBL });
}

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
    globalThis.SN_DISPOSITIVI_VICINI._perProve.ripristina();
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

test('r1 col Bluetooth spento, «Cerca altri dispositivi» trova i nuovi o non compare', async ({ app }) => {
  await computerSpento(app);
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="bluetooth"]');
  await expect(voce).toBeVisible({ timeout: 8_000 });
  await voce.click();
  const appBt = page.locator('#bluetoothApp');
  await expect(appBt).toBeVisible();
  await expect(appBt.getByText('Bluetooth spento', { exact: true }).first()).toBeVisible({ timeout: 8_000 });
  const cerca = appBt.locator('.dash-bt-cerca');
  if (await cerca.isVisible()) {
    await cerca.click();
    await expect(appBt.locator('.dash-bt-nuovi .dash-bt-nuovo', { hasText: 'JBL Go 3' })).toBeVisible({ timeout: 8_000 });
  }
});
